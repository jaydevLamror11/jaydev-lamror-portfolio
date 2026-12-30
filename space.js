/* 3D solar system backdrop, drawn with Three.js on the #space canvas behind all five pages.
   No image textures: every surface is a fragment shader, so nothing can 404 and planets stay sharp at any size.
   While someone reads, the cursor and the scroll steer the camera gently. The Explore button hands them the camera.
   Pauses when the tab is hidden or the lightbox is open. Reduced motion gets a still frame. Without WebGL the CSS background shows. */
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BufferGeometry, Color, CubeCamera, DoubleSide, Euler, Float32BufferAttribute, Group, IcosahedronGeometry,
  InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Points, Quaternion, RingGeometry, Scene,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, Vector3, WebGLCubeRenderTarget, WebGLRenderer
} from 'three';

/* ---------- Shaders ---------- */

const VERT = `
  varying vec3 vO,vN,vP; // unit-sphere position, then normal and position in view space (the Sun is the world origin)
  void main(){vO=position;vN=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}`;

const LIB = `
  uniform float uT,uDim,uSoft,uGo,uPx;uniform vec4 uBox[4]; // time; the reading scrim: how dim, how soft its edges are, and the blocks of text it lies under, the menu bar last (left, right, top, bottom in pixels). uGo: the camera is travelling
  uniform float uWake; // 0 while reading, 1 in Explore mode, where the Sun and its planets travel through the galaxy
  uniform vec3 uStar,uFlash; // the shooting star at the cursor (star.js): the ray it is on, and how brightly it lights what it passes
  varying vec3 vO,vN,vP;
  vec3 N,V,L;float day,nv;

  vec3 h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
  // Gradient noise, about -1 to 1, in three unrelated channels. It hashes the 8 corners of a cell together (Brian Sharpe's FAST32): noise is nearly all of a planet's cost.
  vec3 gn3(vec3 p){
    vec3 i=floor(p),f=p-i,g=f-1.,u=f*f*f*(f*(f*6.-15.)+10.);i-=floor(i/69.)*69.;
    vec3 j=step(i,vec3(67.5))*(i+1.),A=vec3(635.298681,682.357502,668.926525),B=vec3(48.500388,65.294118,63.934599),a=1./(A+i.z*B),b=1./(A+j.z*B);
    vec4 P=vec4(i.xy,j.xy)+vec4(50,161,50,161),X=vec4(f.x,g.x,f.x,g.x),Y=vec4(f.y,f.y,g.y,g.y);P*=P;P=P.xzxz*P.yyww;
    vec4 x=fract(P*a.x)-.5,y=fract(P*a.y)-.5,z=fract(P*a.z)-.5,r=fract(P*b.x)-.5,s=fract(P*b.y)-.5,t=fract(P*b.z)-.5;
    vec4 k=mix(x*X+y*Y+z*f.z,r*X+s*Y+t*g.z,u.z),l=mix(y*X+z*Y+x*f.z,s*X+t*Y+r*g.z,u.z),m=mix(z*X+x*Y+y*f.z,t*X+r*Y+s*g.z,u.z);
    return 2.6*mix(mix(vec3(k.x,l.x,m.x),vec3(k.z,l.z,m.z),u.y),mix(vec3(k.y,l.y,m.y),vec3(k.w,l.w,m.w),u.y),u.x);}
  float gn(vec3 p){return gn3(p).x;}
  float sq(float x){return x*x;}
  float fbm(vec3 p,int n,float w){ // skips octaves finer than a pixel (w wide): crisp up close, no shimmer far away
    float a=.5,v=0.;
    for(int i=0;i<n;i++){float k=1.-smoothstep(.22,.6,w);if(k<=0.)break;v+=a*k*gn(p);p=p*2.03+17.1;w*=2.03;a*=.5;}
    return v;}
  float fbm(vec3 p,int n){return fbm(p,n,length(fwidth(p)));}
  vec3 fbm3(vec3 p,int n){float w=length(fwidth(p)),a=.5;vec3 v=vec3(0);for(int i=0;i<n;i++){float k=1.-smoothstep(.22,.6,w);if(k<=0.)break;v+=a*k*gn3(p);p=p*2.03+17.1;w*=2.03;a*=.5;}return v;}
  float crater(vec3 p){ // height: bowl below zero, rim above
    float w=length(fwidth(p)),h=0.;vec3 q=floor(p-.5);
    for(int i=0;i<8&&w<.6;i++){ // not an early return: on some GPUs that draws the mesh's edges as lines
      vec3 c=q+vec3(i&1,(i>>1)&1,i>>2),r=h3(c+7.);
      float R=.2+.42*r.x*r.x,d=length(p-c-.5-(h3(c+31.)-.5)*.5),x=d/R,k=1.-x*x;
      h+=step(.35,r.y)*R*(.45*exp(-14.*(x-1.)*(x-1.))-.5*(k+sqrt(k*k+.03)))*(1.-smoothstep(.6,.75,d));} // gone before .75, the reach of these 8 cells
    return h*(1.-smoothstep(.15,.6,w));}

  void begin(){N=normalize(vN);V=normalize(-vP);L=normalize((viewMatrix*vec4(0,0,0,1)).xyz-vP);nv=clamp(dot(N,V),0.,1.);}
  void bump(float h){
    vec3 x=dFdx(vP),y=dFdy(vP),a=cross(y,N),b=cross(N,x);float d=dot(x,a);
    N=normalize(mix(N,normalize(abs(d)*N-sign(d)*(dFdx(h)*a+dFdy(h)*b)),smoothstep(.04,.45,nv)));} // eased off at the edge, where pixels cover too much ground
  // Sunlight has no distance decay, so Pluto is lit as well as Mercury. soft widens the terminator; a faint blue fill keeps the night side round.
  vec3 lit(vec3 c,float soft){
    float d=dot(N,L);day=smoothstep(-soft,1.,d);day*=mix(1.25,1.,day);
    vec3 warm=mix(vec3(1.),vec3(1.,.62,.38),soft*2.2*exp(-d*d*30.));
    vec3 s=uStar*vP.z*-.965-vP;float k=sq(vP.z*.05),near=k/(k+dot(s,s))*max(dot(N,normalize(s)),0.);
    return c*vec3(1.72,1.66,1.56)*day*warm+(c*.9+.03)*vec3(.16,.195,.28)*(.4+.6*nv)+(c+.02)*uFlash*near;}
  vec3 rim(vec3 c,float power){return c*pow(1.-nv,power)*smoothstep(-.35,.55,dot(normalize(vN),L));}

  float veil(){
    vec2 p=gl_FragCoord.xy;float k=0.;
    for(int i=0;i<4;i++){vec4 b=uBox[i];float s=i<3?uSoft:uSoft*.15;k=max(k,smoothstep(b.x-s,b.x,p.x)*(1.-smoothstep(b.y,b.y+s,p.x))*(1.-smoothstep(b.z,b.z+s,p.y))*smoothstep(b.w-s,b.w,p.y));}
    return mix(1.,uDim,k);}
  void show(vec3 c,float a,float v){ // v: the veil, applied to the final picture so text on top keeps its contrast
    gl_FragColor=vec4(c,a);
    #include <tonemapping_fragment>
    gl_FragColor.rgb*=v;
    #include <colorspace_fragment>
    gl_FragColor.rgb+=(h3(vec3(gl_FragCoord.xy,1.)).x-.5)/255.; // dither: dark gradients band badly in 8 bits
  }`;

const SURFACE = {
  sun: `void main(){begin();
    vec3 q=gn3(vO*3.2+uT*.04);
    float big=fbm(vO*2.6+q*.7+uT*.02,4),w=length(fwidth(vO));
    float close=smoothstep(.006,.0015,w),grain=fbm(vO*26.+q*2.+vec3(0,uT*.16,0),7),veins=1.-abs(fbm(vO*11.+q*1.8+uT*.03,5,w*11.))*2.6; // boiling granules over slow magnetic filaments
    float spots=smoothstep(.40,.62,fbm(vO*2.3+vec3(40.,uT*.01,7.),4)*1.5);
    float mu=sqrt(nv),heat=.80+big*.42+grain*.34+veins*.13-spots*.62;                          // mu: darker and redder towards the edge, like the real one
    vec3 c=mix(vec3(1.,.26,.03),vec3(1.,.50,.10),smoothstep(.05,.55,mu*heat));
    c=mix(c,vec3(1.,.74,.34),smoothstep(.45,1.1,mu*heat));
    show(c*(1.9+2.7*mu)*(.22+.95*max(heat+close*(grain+veins*.2),0.))*mix(1.,.36,close),1.,mix(1.,veil(),uGo));}` /* at rest the Sun is never behind text; on the way there it can be */,

  rock: `uniform vec3 uA,uB;uniform float uR;void main(){begin(); // Mercury and the Moon
    float n=fbm(vO*2.4+uR*13.,5),big=crater(vO*2.6+uR*9.),mid=crater(vO*6.3+3.),fine=crater(vO*15.+5.),grit=fbm(vO*22.,6),tiny=crater(vO*37.+1.);
    float h=big*.55+mid*.3+fine*.14+tiny*.045+grit*.03+n*.05;
    vec3 c=mix(uA,uB,smoothstep(-.35,.4,n+grit*.35));
    c*=1.+clamp(big*.9+mid*.8+fine*.7+tiny*.35,-.45,.5);
    c+=uB*.5*smoothstep(.12,.3,mid+big*.4);                                       // pale fresh rims
    bump(h*uR*.34);show(lit(c,.03),1.,veil());}`,

  venus: `void main(){begin();
    vec3 p=vec3(vO.x,vO.y*2.6,vO.z);float a=uT*.010;p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
    vec3 q=fbm3(p*1.4,4);
    float s=fbm(p*1.9+q*2.6,9),b=fbm(vec3(p.x*.5,p.y*3.4,p.z*.5)+q*1.5,8);
    vec3 c=mix(vec3(.46,.27,.10),vec3(.82,.64,.36),smoothstep(-.4,.35,s+b*.7));
    c=mix(c,vec3(.95,.86,.64),smoothstep(.08,.5,b+s*.4));
    show((lit(c*.92,.22)+rim(vec3(1.5,.92,.34),3.)),1.,veil());}`,

  earth: `void main(){begin();
    vec3 p=vO*1.55+vec3(3.7,1.2,8.4);
    float h=fbm(p+gn3(p*1.1)*.22,10)+.02,e=max(fwidth(h),.004),land=smoothstep(-e,e,h-.03),lat=abs(vO.y),w=length(fwidth(vO));
    float dry=land>0.?fbm(vO*2.7+30.,6,w*2.7):0.,up=smoothstep(.12,.42,h);
    vec3 sea=mix(vec3(.004,.020,.085),vec3(.012,.075,.14),smoothstep(-.16,.04,h));
    vec3 g=mix(vec3(.035,.085,.022),vec3(.36,.24,.11),smoothstep(-.12,.2,dry+.34*(1.-smoothstep(.0,.22,abs(lat-.4)))-.12)); // deserts near the tropics
    g=mix(g,vec3(.10,.105,.06),smoothstep(.55,.8,lat));g=mix(g,vec3(.25,.20,.155),up*.7);
    vec3 c=mix(sea,g,land);
    float ice=lat>.6?smoothstep(.83,.90,lat+fbm(vO*5.,5,w*5.)*.16+land*.03):0.;c=mix(c,vec3(.80,.87,.93),ice);
    vec3 S=N;bump(land*h*.07);vec3 o=lit(c,.10);
    float k=max(dot(S,normalize(L+V)),0.),wet=(1.-land)*(1.-ice);
    float night=smoothstep(.12,-.16,dot(S,L));if(night>0.&&land>0.){float town=fbm(vO*9.+60.,4,w*9.),lamp=fbm(vO*380.,3,w*380.)+.3*smoothstep(.3,.9,w*380.); // city lights: clusters near the coasts
      o+=vec3(1.,.62,.26)*night*land*(1.-ice)*smoothstep(.02,.35,town)*smoothstep(.08,.42,lamp)*(1.-up)*.9;}
    o+=vec3(1.,.93,.80)*wet*(pow(k,200.)*.55+pow(k,26.)*.05)*smoothstep(0.,.2,dot(S,L)); // sun glint on water only
    show((o+rim(vec3(.18,.48,1.25),2.6)),1.,veil());}`,

  cloud: `void main(){begin();
    vec3 p=vec3(vO.x,vO.y*1.5,vO.z)*2.1;vec3 q=fbm3(p+uT*.006,3);
    float d=fbm(p*1.25+q*1.9,7)+.14*sin(vO.y*9.+q.x*3.);
    float a=smoothstep(-.03,.36,d);
    show(lit(vec3(.88,.90,.94),.12),a*.92,veil());}`,

  mars: `void main(){begin();
    float n=fbm(vO*1.7+vec3(2.,6.,1.),7),m=fbm(vO*5.+n*2.,7),cr=crater(vO*4.+2.)*.45+crater(vO*10.)*.16;
    vec3 c=mix(vec3(.21,.055,.019),vec3(.42,.118,.043),smoothstep(-.4,.4,m+n*.5));
    c=mix(c,vec3(.075,.034,.024),smoothstep(-.02,.24,n+m*.35)*.85);                 // dark volcanic plains
    c*=1.+clamp(cr,-.3,.35);
    float w=length(fwidth(vO)),cap=abs(vO.y)>.8?smoothstep(.0,.035,abs(vO.y)-(vO.y>0.?.885:.925)+fbm(vO*6.,5,w*6.)*.07):0.;
    c=mix(c,vec3(.88,.88,.87),cap);
    bump((m*.05+cr*.10+cap*.02)*.7);show((lit(c,.07)+rim(vec3(.95,.44,.17),3.2)*.7),1.,veil());}`,

  jupiter: `const vec3 SPOT=vec3(-.533,-.37,.761);void main(){begin();
    vec2 s=vec2(dot(vO,normalize(vec3(-SPOT.z,0,SPOT.x))),vO.y-SPOT.y)/vec2(.27,.125);
    float d=length(s)+(dot(vO,SPOT)<0.?9.:0.),near=exp(-d*d*.42);
    vec3 p=vec3(vO.x,vO.y*3.2,vO.z);
    vec3 q=vec3(fbm3(p*2.6+vec3(uT*.012,0,0),5).xy,0);
    float y=vO.y+q.x*.075+q.y*.045+near*.085*sign(s.y)*smoothstep(1.7,.7,d);        // storm shear bends the bands, most of all round the spot
    float b=sin(y*17.+1.6*sin(y*6.+.6))+.45*sin(y*41.+2.),f=fbm(vec3(vO.x*1.3,y*17.,vO.z*1.3)+q*1.8,8);
    float t=fbm(vec3(vO.x*4.5,y*24.,vO.z*4.5)+q*7.,9),v=b*.62+f*1.25+t*.55-.16;          // band, streaks, filaments
    vec3 c=mix(vec3(.21,.085,.035),vec3(.47,.225,.095),smoothstep(-1.15,-.35,v));     // dark belts to rust
    c=mix(c,vec3(.66,.48,.30),smoothstep(-.45,.12,v));                               // tan
    c=mix(c,vec3(.72,.62,.47),smoothstep(.10,.80,v));                               // cream zones
    c*=1.+t*.55;
    c=mix(c,vec3(.42,.44,.48),smoothstep(.10,.02,abs(vO.y-.075))*smoothstep(.05,.4,t)*.55); // blue-grey festoons by the equator
    c=mix(c,vec3(.33,.30,.29)*(1.+f*.5),smoothstep(.62,.95,abs(vO.y)));
    float a=atan(s.y,s.x),swirl=sin(d*13.-a*2.+q.x*7.);
    c=mix(c,vec3(.88,.78,.64),smoothstep(1.55,1.15,d)*.8);
    c=mix(c,mix(vec3(.52,.115,.040),vec3(.70,.26,.115),.5+.5*swirl*smoothstep(.0,.5,d)),smoothstep(1.06,.86,d));
    show((lit(c,.14)+rim(vec3(.60,.42,.26),3.2)*.45),1.,veil());}`,

  saturn: `void main(){begin();
    vec3 q=vec3(fbm(vec3(vO.x,vO.y*3.,vO.z)*2.2+vec3(uT*.01,0,0),5));
    float y=vO.y+q.x*.018,b=sin(y*24.+1.3*sin(y*9.)),f=fbm(vec3(vO.x*.7,y*26.,vO.z*.7),8);
    vec3 c=mix(vec3(.47,.325,.165),vec3(.80,.645,.41),smoothstep(-.9,.9,b*.7+f*1.6));
    c=mix(c,vec3(.93,.84,.63),smoothstep(.22,.02,abs(vO.y))*.55);
    c=mix(c,vec3(.44,.40,.30),smoothstep(.70,1.,abs(vO.y))*.7);
    vec3 o=lit(c,.15);                                                              // the night side also gets sunlight off the rings
    show(o+c*vec3(.21,.165,.10)*(1.-min(day,1.))*(.45+.55*nv)+rim(vec3(.85,.66,.36),3.)*.4,1.,veil());}`,

  ice: `uniform vec3 uA,uB,uRim;uniform float uStorm;void main(){begin(); // Uranus and Neptune
    vec3 p=vec3(vO.x,vO.y*3.4,vO.z);float q=fbm(p*1.8+vec3(uT*.012,0,0),5),y=vO.y+q*.05*uStorm;
    float b=sin(y*9.+2.*sin(y*4.))*.5+fbm(vec3(vO.x*.8,y*13.,vO.z*.8),5)*1.2*uStorm;
    vec3 c=mix(uA,uB,smoothstep(-.8,.9,b*(.35+.65*uStorm)+vO.y*.4*(1.-uStorm)));
    vec2 s=vec2(dot(vO,vec3(-.5,0.,.866)),vO.y+.34)/vec2(.25,.115);float d=length(s)+(dot(vO,vec3(.866,0,.5))<0.?9.:0.);
    c=mix(c,uA*.35,smoothstep(1.1,.55,d)*.75*uStorm);                              // Neptune's dark spot
    float w=fbm(vec3(vO.x*2.2,vO.y*15.,vO.z*2.2)+vec3(q*2.6,q*1.5,uT*.02),6);
    w=smoothstep(.20,.52,w+.16*smoothstep(.45,.05,abs(d-1.3)))*smoothstep(.92,.55,abs(vO.y));
    c=mix(c,vec3(.86,.93,1.),w*.85*uStorm);
    show((lit(c,.17)+rim(uRim,2.6)),1.,veil());}`,

  pluto: `void main(){begin();
    vec3 H=normalize(vec3(.17,.12,.978));vec2 s=vec2(dot(vO,normalize(vec3(H.z,0,-H.x))),dot(vO,normalize(vec3(-H.x*H.y,1.-H.y*H.y,-H.z*H.y))))/.37;
    float n=fbm(vO*2.1+4.,7),m=fbm(vO*6.+11.,8),cr=crater(vO*5.)*.6+crater(vO*13.)*.3;
    s+=vec2(m,n)*.09;s.y+=.12;float k=dot(s,s)-1.,heart=k*k*k-s.x*s.x*s.y*s.y*s.y+(dot(vO,H)<0.?9.:0.);
    vec3 c=mix(vec3(.15,.095,.072),vec3(.42,.285,.185),smoothstep(-.35,.35,n+m*.4));
    c=mix(c,vec3(.085,.052,.045),smoothstep(.05,.3,m*.6-n*.5+smoothstep(.5,.1,abs(vO.y+.28))*.22-.10)*.85); // dark slate belt
    c=mix(c,vec3(.60,.55,.50),smoothstep(.62,.9,vO.y+n*.3)*.7);
    c*=1.+clamp(cr,-.35,.35);
    float ice=smoothstep(.12,-.22,heart)*.9;c=mix(c,vec3(.56,.475,.375)*(1.+m*.4),ice);
    bump((m*.05+cr*.13)*.5*(1.-ice));show((lit(c,.05)+rim(vec3(.30,.42,.62),4.)*.35),1.,veil());}`,

  // glow just outside a planet: brightest at the edge, fading to nothing at the shell
  air: `uniform vec3 uRim;uniform float uShell,uR;varying vec3 vC;void main(){begin();
    vec3 r=normalize(vP),n=r*dot(vC,r)-vC;float x=clamp((length(n)/uR-1.)/(uShell-1.),0.,1.);
    show(uRim*pow(1.-x,2.6)*smoothstep(-.4,.65,dot(normalize(n),L)),1.,veil());}`,

  ring: `uniform float uFlat,uIcy;varying vec3 vS;void main(){begin();
    float r=length(vO.xz),w=fwidth(r),a;vec3 c;
    if(uIcy>.5){ // Uranus: a few faint threads
      a=.10*smoothstep(1.55,1.7,r)*smoothstep(2.05,1.95,r)+.42*exp(-sq((r-1.98)/max(.022,w)))+.16*exp(-sq((r-1.72)/max(.015,w)));
      c=vec3(.52,.62,.68);
    }else{
      float t=fbm(vec3(r*26.,3.,1.),6)*.55+fbm(vec3(r*7.,9.,4.),3)*.6;
      a=.16*smoothstep(1.22,1.30,r)*smoothstep(1.56,1.50,r);                       // C ring
      a+=(.88+t*.35)*smoothstep(1.50,1.56,r)*smoothstep(1.955,1.935,r);            // B ring
      a+=(.62+t*.30)*smoothstep(2.025,2.045,r)*smoothstep(2.27,2.25,r);            // A ring; the Cassini Division is the dark gap between
      a*=1.-.8*exp(-sq((r-2.21)/max(.008,w)));                                 // Encke gap
      a+=.05*smoothstep(1.95,1.97,r)*smoothstep(2.03,2.01,r);
      c=mix(vec3(.50,.385,.26),vec3(.90,.78,.58),clamp(.55+t*1.1,0.,1.));
    }
    // Saturn's shadow: does the ray from here to the Sun pass through the flattened planet?
    vec3 P=vec3(vO.x,vO.y/uFlat,vO.z),D=normalize(vec3(vS.x,vS.y/uFlat,vS.z)-P);float b=dot(P,D);
    float shade=b<0.?smoothstep(.95,1.04,sqrt(max(dot(P,P)-b*b,0.))):1.;
    float back=dot(N,L)*dot(N,V)<0.?.62:1.;                                         // seen from the unlit side
    show(c*(1.5*shade*back+.06),clamp(a,0.,1.)*mix(.8,1.,shade),veil());}`,

  corona: `uniform float uShell;void main(){
    float l=length(vO.xy),r=max(l*uShell,1.),e=r-1.,k=1.-smoothstep(.45,1.,l);if(k<=0.)discard;
    vec2 d=vO.xy/max(l,1e-4);float rays=.5+.9*gn(vec3(d*2.6,r*.24-uT*.035));
    vec3 c=vec3(1.,.50,.15)*.95*exp(-e*6.5)+vec3(1.,.46,.15)*.34*exp(-e*2.2)*(.5+.8*rays)+vec3(1.,.50,.24)*.070*exp(-e*.70)*(.4+rays); // the glare
    if(e<.45){vec3 f=gn3(vec3(d*9.,r*3.-uT*.10));c+=vec3(1.,.33,.06)*1.1*smoothstep(0.,.8,f.x+.5*gn(vec3(d*21.+f.yz,r*6.-uT*.16)))*exp(-e*17.);} // flames along the edge
    show(c*k,1.,veil());}`,

  // the deep sky, painted once into a cube map: the Milky Way with its dust lanes, and a little glowing hydrogen
  sky: `void main(){
    vec3 d=normalize(vO),q=fbm3(d*3.1+4.,6),k=fbm3(d*9.+q*1.5+30.,6);
    float y=dot(d,vec3(.541,.479,.692))+q.x*.10+k.x*.035,g=.5+.5*dot(d,vec3(.867,-.412,-.281)),band=exp(-y*y*26.),mid=exp(-y*y*210.); // y: height above the galaxy's plane, g: towards its bright middle
    float cloud=.55+1.1*fbm(d*8.+q*2.2,8)+.8*k.y,dust=smoothstep(-.10,.36,fbm(d*10.+q*3.4+k*.9+20.,8)+.34*exp(-y*y*900.)-.06);
    vec3 c=mix(vec3(.13,.30,1.),vec3(.40,.31,1.),smoothstep(-.35,.35,q.z))*band*.55;
    c=(c+mix(vec3(.45,.55,.95),vec3(1.,.74,.56),g*mid)*mid*(.25+.75*g*g))*max(cloud,.04);
    c*=mix(vec3(1.),vec3(.10,.075,.09),dust*smoothstep(.02,.45,band));
    c+=(vec3(.95,.16,.42)*sq(max(k.z+.08,0.))*1.5+vec3(.08,.55,.75)*sq(max(-k.z+.02,0.)))*band*(1.-.7*dust); // glowing hydrogen and oxygen
    c=c*.115+vec3(.0016,.0036,.0105)*(1.1+1.5*q.y);
    gl_FragColor=vec4(sqrt(clamp(c*4.,0.,1.)),1.);}`,
  far: `uniform samplerCube uSky;void main(){vec3 c=textureCube(uSky,vO).rgb;show(c*c*.25,1.,mix(veil(),1.,.2));}`,

  // sunlight on the fine dust between the planets: it ties the Sun to the space around it
  haze: `void main(){float r=length(vO.xz);show((vec3(1.,.52,.20)*.24*exp(-r*.26)+vec3(.22,.36,.95)*.034*exp(-r*.035))*smoothstep(46.,20.,r)*smoothstep(1.,12.,abs(cameraPosition.y)),1.,veil());}`,

  // an orbit: a hairline, with a trail of light behind the planet that shows which way it goes
  orbit: `varying vec3 vS,vC;varying float vR;void main(){
    float lag=fract(vS.z-vS.y),k=exp(-lag*9.)*(1.-uWake),x=abs(vS.x),r=uPx*mix(.40,.85,k),clear=smoothstep(.9,1.5,min(lag,1.-lag)/vR); // it stops at the planet's edge
    show((mix(vec3(.50,.64,.92)*.085,vC,k)*(1.-smoothstep(r-.6,r+.6,x))+vC*.35*k*k*exp(-sq(x/(uPx*1.8))))*clear*vO.x*(1.-.55*uWake),1.,veil());}`,

  // the path a planet has really taken: round the Sun while the Sun itself moves on
  wake: `varying vec3 vC;varying vec2 vS;varying float vA;void main(){show(vC*vA*exp(-sq(vS.x/vS.y)*2.5),1.,veil());}`,

  asteroid: `varying float vK;void main(){begin();N=normalize(cross(dFdx(vP),dFdy(vP)));
    show(lit(mix(vec3(.17,.145,.125),vec3(.36,.30,.24),vK),.05),1.,veil());}`,

  mote: `varying vec3 vC;void main(){show(vC*smoothstep(.5,.0,length(gl_PointCoord-.5)),1.,veil());}`,

  star: `varying vec3 vC;void main(){float d=length(gl_PointCoord-.5);show(vC*smoothstep(.5,.06,d),1.,mix(veil(),1.,.3));}`
};

const VERTEX = {
  air: VERT.replace('void main(){', 'varying vec3 vC;void main(){vC=modelViewMatrix[3].xyz;'),
  ring: VERT.replace('void main(){', 'varying vec3 vS;void main(){vS=(inverse(modelMatrix)*vec4(0,0,0,1)).xyz;'),
  corona: 'varying vec3 vO,vN,vP;uniform float uSize;void main(){vO=position;vec4 m=modelViewMatrix*vec4(0,0,0,1);vN=m.xyz;vec3 n=normalize(m.xyz),u=normalize(cross(n,vec3(0,1,0)));m.xyz+=(u*position.x+cross(u,n)*position.y)*uSize;vP=m.xyz;gl_Position=projectionMatrix*m;}', // square to the line of sight, so this flat sheet never cuts into the Sun
  orbit: `attribute vec3 aTo,aC;attribute vec4 aS;uniform vec2 uRes;uniform float uPx,uAt[9];varying vec3 vO,vN,vP,vS,vC;varying float vR;void main(){ // a ribbon with a fixed width on screen. aS: side, how far round, which planet, how much of the round that planet covers
    vO=vN=vP=vec3(0);vC=aC;vR=aS.w;mat4 m=projectionMatrix*modelViewMatrix;vec4 a=m*vec4(position,1.),b=m*vec4(aTo,1.);
    vec2 d=normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-6);float w=uPx*3.4;
    a.xy+=vec2(-d.y,d.x)*aS.x*w*2./uRes*a.w;vS=vec3(aS.x*w,aS.y,uAt[int(aS.z)]);vO.x=smoothstep(1.,3.,a.w*(projectionMatrix[2][2]-1.)/projectionMatrix[3][2]);gl_Position=a;}`,
  wake: `attribute vec4 aS,aP;attribute vec3 aC;uniform vec2 uRes;uniform vec3 uDrift;uniform float uT,uPx,uWake;varying vec3 vO,vN,vP,vC;varying vec2 vS;varying float vA; // aS: side, how far back in time, radius, width. aP: orbit, start angle, seconds per turn, ellipse
    vec3 was(float ago){
      float M=aP.y+6.2831853*fract((uT-ago)/aP.z),e=aP.w,E=M;for(int i=0;i<4;i++)E=M+e*sin(E);
      vec3 p=vec3(aP.x*(cos(E)-e),0.,-aP.x*sqrt(1.-e*e)*sin(E));if(e>0.)p.xy=p.x*vec2(LEAN);
      return p-uDrift*ago*uWake;}
    void main(){
      vO=vN=vP=vec3(0);vC=aC;float ago=aS.y*aS.y*AGE;vec3 p=was(ago);mat4 m=projectionMatrix*modelViewMatrix;vec4 a=m*vec4(p,1.),b=m*vec4(was(ago+.05),1.);
      vec2 d=normalize((b.xy/b.w-a.xy/a.w)*uRes*sign(a.w*b.w)+1e-6);float w=max(uPx*aS.w,1.);
      a.xy+=vec2(-d.y,d.x)*aS.x*w*3.*2./uRes*a.w;vS=vec2(aS.x*w*3.,w);
      vA=uWake*exp(-ago*3./AGE)*(1.-aS.y)*smoothstep(1.,1.35,length(p-was(0.))/aS.z)*smoothstep(1.,3.,a.w*(projectionMatrix[2][2]-1.)/projectionMatrix[3][2]);gl_Position=a;}`,
  mote: `attribute vec2 aS;uniform float uPx,uWake;uniform vec3 uFlow;varying vec3 vO,vN,vP,vC;void main(){vO=vN=vP=vec3(0); // a box of specks that stand still in the galaxy while the system flies through them; it wraps round the camera
    vec3 p=mod(position-uFlow-cameraPosition,BOX)-BOX*.5;float d=length(p),k=1.-smoothstep(BOX*.3,BOX*.5,d);
    vC=vec3(.62,.74,1.)*aS.y*k*smoothstep(4.,16.,d)*uWake;gl_PointSize=uPx*clamp(aS.x*60./d,1.1,3.);gl_Position=projectionMatrix*viewMatrix*vec4(p+cameraPosition,1.);}`,
  asteroid: 'varying vec3 vO,vN,vP;varying float vK;void main(){vO=position;vN=normal;vK=fract(instanceMatrix[3].x*7.3);vec4 m=modelViewMatrix*instanceMatrix*vec4(position,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}',
  star: `attribute vec3 aC;attribute vec2 aS;uniform float uT,uPx;varying vec3 vO,vN,vP,vC;void main(){vO=vN=vP=vec3(0);
    vC=aC*(1.-.22*(.5+.5*sin(uT*(.5+fract(aS.y*7.))+aS.y*40.)));gl_PointSize=uPx*aS.x;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
};

/* ---------- The system: art-directed sizes and orbits, real order, tilts and Kepler speeds ---------- */

const DEG = Math.PI / 180;
const BODIES = [ // hue: its trail, r: radius, a: orbit, at: start angle, tilt: axis, day: spin in seconds per turn
  { name: 'Mercury', hue: [.62,.56,.50], kind: 'rock', r: .56, a: 6.9, at: 165, tilt: 0, day: 90, u: { uA: [.070, .064, .060], uB: [.25, .23, .215] } },
  { name: 'Venus', hue: [.95,.72,.40], kind: 'venus', r: .92, a: 9.8, at: 30, tilt: 3, day: -120, air: [1.10, [.95, .62, .24]] },
  { name: 'Earth', hue: [.36,.66,1.15], kind: 'earth', r: 1.02, a: 13.4, at: 325, tilt: 23.4, day: 40, air: [1.13, [.22, .55, 1.35]] },
  { name: 'Mars', hue: [1.05,.42,.22], kind: 'mars', r: .72, a: 17, at: 355, tilt: 25.2, day: 42, air: [1.09, [.62, .30, .13]] },
  { name: 'Jupiter', hue: [.95,.70,.46], kind: 'jupiter', r: 2.65, a: 26, at: 22, tilt: 3.1, day: 26, flat: .935 },
  { name: 'Saturn', hue: [1.0,.82,.52], kind: 'saturn', r: 2.1, a: 34, at: 268, tilt: 26.7, day: 28, flat: .91, ring: [1.22, 2.28] },
  { name: 'Uranus', hue: [.42,.92,.98], kind: 'ice', r: 1.5, a: 40.5, at: 332, tilt: 97.8, day: -44, ring: [1.55, 2.06], air: [1.08, [.30, .74, .80]],
    u: { uA: [.22, .52, .58], uB: [.44, .74, .76], uRim: [.32, .80, .88], uStorm: 0 } },
  { name: 'Neptune', hue: [.32,.50,1.25], kind: 'ice', r: 1.45, a: 45.5, at: 190, tilt: 28.3, day: 40, air: [1.10, [.16, .42, 1.30]],
    u: { uA: [.010, .040, .27], uB: [.030, .135, .56], uRim: [.10, .34, 1.15], uStorm: 1 } },
  { name: 'Pluto', hue: [.60,.52,.50], kind: 'pluto', r: .56, a: 50, at: 265, tilt: 12, day: 60, e: .22, lean: 17 }
];
const SUN = 3.7, BELT = [19.8, 22.2], DIST = 140; // DIST: camera to Sun
const YEAR = 1.4;                                 // seconds per turn = YEAR * a^1.5, Kepler's third law
const LENS = .364;                                // tan of half the field of view while exploring (40 degrees)
const DRIFT = new Vector3(.541, .479, .692).cross(new Vector3(.867, -.412, -.281)).normalize(); // where the Sun is heading: along the Milky Way, at right angles to its bright middle, which is steeply up out of the planets' plane, as in reality
const SPEED = .6, AGE = 80, BOX = 170; // units per second (the real Sun is about 8 times faster than Earth's orbit, too fast to show the spirals), how many seconds of its path each body shows, and the size of the box of specks
const VIEWS = { // each page's own viewpoint. turn: round the Sun, el: height above the orbits, span: units across the screen, sun: a free spot for it, y: how far down
  home:       { turn: 5.2, el: .43, roll: .05, span: 95 },
  projects:   { turn: 2.2, el: .43, roll: .2,  span: 85, y: .21 },
  hackathons: { turn: 3.9, el: .85, roll: -.25, span: 76, y: .3 },
  about:      { turn: 5.2, el: .26, roll: -.2, span: 88, y: .5, sun: 'left' },
  contact:    { turn: 1.2, el: .55, roll: .3,  span: 62, y: .3, sun: 'open' }
};

const canvas = document.getElementById('space');
const small = matchMedia('(pointer: coarse), (max-width: 760px)').matches;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, stencil: false, failIfMajorPerformanceCaveat: true });
if (gl) start(); else canvas.remove();

function start() {
  const renderer = new WebGLRenderer({ canvas, context: gl });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.setClearColor(0x04060a);
  renderer.setOpaqueSort((a, b) => a.renderOrder - b.renderOrder || a.z - b.z); // nearest first, so what a planet hides is never painted
  canvas.style.visibility = 'hidden'; // the CSS background shows until the shaders are ready

  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 10, 1500);
  const shared = { uT: { value: 0 }, uPx: { value: 1 }, uDim: { value: 1 }, uSoft: { value: 1 }, uGo: { value: 0 }, uWake: { value: 0 }, uDrift: { value: DRIFT.clone().multiplyScalar(SPEED) }, uFlow: { value: new Vector3() }, uRes: { value: [1, 1] }, uAt: { value: new Float32Array(9) }, uStar: { value: new Vector3(0, 0, -1) }, uFlash: { value: new Vector3() }, uBox: { value: new Float32Array(16) } };
  const material = (kind, uniforms = {}, options = {}) => new ShaderMaterial({
    vertexShader: (VERTEX[kind] || VERT).replace(/\bAGE\b/g, AGE.toFixed(1)).replace(/\bBOX\b/g, BOX.toFixed(1)).replace('LEAN', `${Math.cos(BODIES[8].lean * DEG)},${Math.sin(BODIES[8].lean * DEG)}`), fragmentShader: LIB + SURFACE[kind], ...options,
    uniforms: { ...shared, ...Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) }
  });
  const GLOW = { transparent: true, blending: AdditiveBlending, depthWrite: false };
  const add = (parent, geometry, mat, scale = 1) => { const m = new Mesh(geometry, mat); m.scale.setScalar(scale); parent.add(m); return m; };

  // deterministic, so the sky is the same on every visit
  let seed = 20261222;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());

  const ball = new SphereGeometry(1, small ? 64 : 128, small ? 40 : 80);
  const sun = add(scene, ball, material('sun'), SUN);
  const corona = add(scene, new PlaneGeometry(2, 2), material('corona', { uShell: 6.5, uSize: SUN * 6.5 }, { ...GLOW, transparent: false })); // not `transparent`, or it would be drawn after the planets and bleach those behind the Sun
  corona.frustumCulled = false; sun.renderOrder = -2; corona.renderOrder = -1;

  /* Planets: a group carries the orbit position and axial tilt; the surface spins inside it */
  const place = (b, turn, out) => { // Kepler ellipse with the Sun at one focus, counterclockwise from above
    const M = b.at * DEG + turn * 2 * Math.PI, e = b.e || 0;
    let E = M;
    for (let i = 0; i < 4; i++) E = M + e * Math.sin(E);
    const x = b.a * (Math.cos(E) - e), z = -b.a * Math.sqrt(1 - e * e) * Math.sin(E), i = (b.lean || 0) * DEG;
    return out.set(x * Math.cos(i), x * Math.sin(i), z);
  };
  const planets = BODIES.map(b => {
    const group = new Group();
    group.name = b.name;
    group.rotation.z = -b.tilt * DEG;
    const surface = add(group, ball, material(b.kind, { uR: b.r, ...b.u }), b.r);
    surface.scale.y *= b.flat || 1;
    if (b.air) add(group, ball, material('air', { uRim: b.air[1], uShell: b.air[0], uR: b.r }, { ...GLOW, side: BackSide }), b.r * b.air[0]);
    if (b.ring) {
      const flat = new RingGeometry(...b.ring, small ? 96 : 192).rotateX(-Math.PI / 2);
      add(group, flat, material('ring', { uFlat: b.flat || 1, uIcy: b.flat ? 0 : 1 }, { transparent: true, side: DoubleSide, depthWrite: false }), b.r);
    }
    scene.add(group);
    return { b, group, surface };
  });
  const earth = planets[2].group;
  const clouds = add(earth, ball, material('cloud', {}, { transparent: true, depthWrite: false }), 1.02 * 1.014);
  const moon = add(scene, ball, material('rock', { uR: .29, uA: [.13, .127, .122], uB: [.40, .39, .37] }), .29);
  moon.name = 'Moon';

  /* All nine orbital paths in one draw call */
  const travel = [], v = new Vector3(), at = [], to2 = [], hue = [], side = [], index = [], N = 256;
  BODIES.forEach((b, k) => {
    for (let i = 0; i <= N; i++) for (const s of [-1, 1]) {
      at.push(...place(b, i / N, v)); to2.push(...place(b, (i + .01) / N, v)); hue.push(...b.hue); side.push(s, i / N, k, b.r / (6.2832 * b.a));
      const n = side.length / 4 - 1;
      if (i && s > 0) index.push(n - 3, n - 2, n - 1, n - 2, n, n - 1);
    }
  });
  const path = new BufferGeometry().setIndex(index);
  for (const [n, a] of [['position', at], ['aTo', to2], ['aC', hue], ['aS', side]]) path.setAttribute(n, new Float32BufferAttribute(a, n === 'aS' ? 4 : 3));
  const orbits = add(scene, path, material('orbit', {}, { ...GLOW, transparent: false, side: DoubleSide })); // like the corona: before the planets, so no trail is drawn across a planet's face
  orbits.renderOrder = -1;
  orbits.frustumCulled = false;

  /* Explore mode: the true paths. Planets circle a Sun that is itself moving, so each one draws a spiral through space */
  {
    const S = [], P = [], C = [], I = [], n = small ? 200 : 360;
    [{ hue: [.30, .17, .075], a: 0, at: 0, r: SUN, wide: 7 }, ...BODIES].forEach(b => {
      for (let i = 0; i <= n; i++) for (const s of [-1, 1]) {
        S.push(s, i / n, b.r, b.wide || .85); P.push(b.a, b.at * DEG, YEAR * (b.a || 1) ** 1.5, b.e || 0); C.push(...b.hue);
        const k = S.length / 4 - 1;
        if (i && s > 0) I.push(k - 3, k - 2, k - 1, k - 2, k, k - 1);
      }
    });
    const g = new BufferGeometry().setIndex(I);
    for (const [k, a, d] of [['position', C, 3], ['aS', S, 4], ['aP', P, 4], ['aC', C, 3]]) g.setAttribute(k, new Float32BufferAttribute(a, d)); // it needs a `position` to be drawn at all, but works its own out
    const wake = add(scene, g, material('wake', {}, { ...GLOW, transparent: false, side: DoubleSide }));
    const specks = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(Array.from({ length: (small ? 500 : 1400) * 3 }, () => rnd() * BOX), 3))
      .setAttribute('aS', new Float32BufferAttribute(Array.from({ length: (small ? 500 : 1400) * 2 }, (_, i) => i % 2 ? .08 + .5 * rnd() ** 3 : .8 + 1.2 * rnd()), 2)), material('mote', {}, GLOW));
    scene.add(specks);
    wake.renderOrder = -1;
    wake.frustumCulled = specks.frustumCulled = false;
    travel.push(wake, specks);
  }

  /* Asteroid belt: one instanced draw call that turns as a whole */
  const belt = new InstancedMesh(new IcosahedronGeometry(1, 0), material('asteroid'), small ? 600 : 1500);
  const m4 = new Matrix4(), q = new Quaternion(), scale = new Vector3();
  for (let i = 0; i < belt.count; i++) {
    const a = rnd() * 6.2832, r = (BELT[0] + BELT[1]) / 2 + gauss() * (BELT[1] - BELT[0]) * .27, s = .035 + .13 * rnd() ** 5;
    q.set(gauss(), gauss(), gauss(), gauss()).normalize();
    belt.setMatrixAt(i, m4.compose(v.set(Math.cos(a) * r, gauss() * .3, Math.sin(a) * r), q, scale.set(s, s * (.55 + rnd() * .5), s * (.6 + rnd() * .5))));
  }
  belt.frustumCulled = false;
  scene.add(belt);

  /* Stars: three shells of depth plus a loose Milky Way band, coloured by temperature */
  const STAR_COLORS = [[.10, 0xffb38a], [.26, 0xffd9b0], [.50, 0xfff3e6], [.78, 0xe4ebff], [1, 0xb4c8ff]].map(([k, c]) => [k, new Color(c)]); // about 3,500 K to 15,000 K
  const pos = [], col = [], size = [];
  q.setFromUnitVectors(v.set(0, 1, 0), scale.set(.541, .479, .692).normalize()); // the same plane as in the sky shader
  for (let i = 0, n = small ? 7000 : 20000; i < n; i++) {
    const band = rnd() < .5, R = [420, 640, 980][i % 3];
    v.set(gauss(), gauss() * (band ? .16 : 1), gauss()).normalize();
    if (band) v.applyQuaternion(q);
    pos.push(v.x * R, v.y * R, v.z * R);
    const mag = rnd() ** 14, heat = rnd(), c = STAR_COLORS.find(([k]) => heat <= k)[1], glow = (.05 + 1.5 * mag + .22 * rnd() ** 3) * 1.6;
    col.push(c.r * glow, c.g * glow, c.b * glow);
    size.push(1.15 + 2.1 * mag + .35 * rnd(), rnd());
  }
  const stars = new Points(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
    .setAttribute('aC', new Float32BufferAttribute(col, 3)).setAttribute('aS', new Float32BufferAttribute(size, 2)), material('star', {}, GLOW));
  stars.frustumCulled = false;
  scene.add(stars);

  /* Behind everything: the dust in the plane of the planets, and the painted sky wherever nothing covers it */
  const deep = new WebGLCubeRenderTarget(small ? 512 : 1024), dark = new Scene(), brush = new CubeCamera(.1, 10, deep);
  add(dark, ball, material('sky', {}, { side: BackSide }));
  const haze = add(scene, new RingGeometry(SUN * .9, 46, 96).rotateX(-Math.PI / 2), material('haze', {}, { ...GLOW, transparent: false, depthTest: false, side: DoubleSide }));
  const far = add(scene, new SphereGeometry(1, 16, 12), material('far', { uSky: deep.texture }, { ...GLOW, transparent: false, side: BackSide }), 1000);
  haze.renderOrder = -3; far.renderOrder = 1; far.frustumCulled = haze.frustumCulled = false;

  /* ---------- Page layout: where the Sun sits and which column holds the text ---------- */

  const hero = document.getElementById('portrait'); // home page only
  const V = VIEWS[location.pathname.match(/projects|hackathons|about|contact/)?.[0]] || VIEWS.home;
  let quality = 1, W = 1, H = 1, px = 1, unit = 10, roll = 0, sunAt = [0, 0], text = [], bar = null, ratio = 1;
  let t = 0, last = 0, raf = 0, ready = false, lost = false, lightbox = !!document.querySelector('dialog.lb[open]');
  const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);
  const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

  const resize = () => {
    const turned = W > H !== canvas.clientWidth > canvas.clientHeight;
    W = canvas.clientWidth; H = canvas.clientHeight; ratio = devicePixelRatio;
    px = Math.min(ratio || 1, 2, Math.sqrt((exploring ? 4e6 : 8.3e6) / (W * H))) * quality; // the screen's own pixels, up to a 4K picture. A planet that fills the screen costs far more, so exploring gets half as many from the start
    renderer.setPixelRatio(px);
    renderer.setSize(W, H, false);
    shared.uRes.value = [canvas.width, canvas.height];
    if (exploring) { // the page has been moved away: it is measured again on the way out
      if (turned) { const o = anchor; overview(); if (o !== bodies[0]) visit(o); } // a phone turned on its side needs a new framing
      return render();
    }
    // the Sun always goes to a part of the page with no text
    const wrap = document.querySelector('.hero .wrap, main .wrap').getBoundingClientRect(), pad = 32, tall = H > W, L = wrap.left + pad, R = wrap.right - pad;
    unit = Math.max(W, H) / V.span; // pixels per scene unit at the Sun
    const box = e => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }; // the text itself, not its container
    const h1 = document.querySelector('main h1').getBoundingClientRect(), heads = [...document.querySelectorAll('.lede,.sec-head h1,.sec-head .sec-sub,.contact h1')].map(e => box(e).right);
    const label = box(document.querySelector('main .sec-num')), wide = document.querySelector('.facts,main .card,.contact-row,.roadmap').getBoundingClientRect().top;
    // blocks of text, in page coordinates: the heading, everything below it, and the small section label
    text = [[L, heads.length && W > 960 ? Math.max(...heads) : R, h1.top - 16, wide], [L, R, wide - 16, 1e6], hero ? [0, 0, -9e5, -9e5] : [label.left, label.right, label.top - 32, tall ? h1.top : label.bottom + 8]];
    bar = document.querySelector('.nav-bar').getBoundingClientRect();
    const end = text[0][1], beyond = (SUN + 1.8) * unit; // beyond: the Sun's radius plus the sway of the camera
    if (hero) {
      const b = hero.getBoundingClientRect(), top = b.top + scrollY, beside = b.left > W * .4;
      sunAt = beside ? [b.left + b.width * .1, top - b.height * .015] : [b.right - b.width * .12, top + b.height * .04]; // behind the photo, rising over its corner
      text[0][2] = beside ? -9e5 : b.bottom + 40;
    } else {
      const x = V.sun === 'left' && !tall ? Math.min(L * .42, L - beyond) : V.sun === 'open' && W > 960 ? end + (W - end) * .56 : R + Math.max((W - R) * .62, heads.length || tall ? 0 : beyond);
      sunAt = [x, tall ? 104 : H * V.y];
      if (V.sun === 'left' && W > 960) text[0][0] = h1.left - pad; // the column beside the text is free
    }
    for (const b of text) {
      b[2] += scrollY; b[3] += scrollY;
      if (tall && b[1]) { b[0] = 0; b[1] = W; } // phones: text runs edge to edge
    }
    roll = tall ? 1.05 : V.roll;
    render();
  };

  /* ---------- Camera poses: the browsing view and the explore view are both a pose, and `here` is the blend of the two ---------- */

  // at: the point it looks at, q: the way it faces, d: log of its distance, lens: tan of half the field of view, x and y: where that point sits on screen
  const pose = () => ({ at: new Vector3(), q: new Quaternion(), d: 0, lens: LENS, x: 0, y: 0 });
  const mix = (out, a, b, k) => {
    out.at.lerpVectors(a.at, b.at, k);
    out.q.slerpQuaternions(a.q, b.q, k);
    for (const n of ['d', 'lens', 'x', 'y']) out[n] = a[n] + (b[n] - a[n]) * k;
    return out;
  };
  const euler = new Euler(), face = (q, turn, el, roll) => q.setFromEuler(euler.set(-el, turn, -roll, 'YXZ'));
  const here = pose(), browse = pose(), view = pose(), from = pose(), to = pose(); // view runs from -> to while it glides

  /* Browsing: the cursor steers through damped springs; without one the camera drifts */
  const aim = { on: false, x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0 }, leanX = { v: 0, d: 0 }, leanY = { v: 0, d: 0 };
  let scroll = scrollY, flash = 0; // flash: how brightly the star at the cursor shines
  // critically damped and solved exactly, so it moves the same at any frame rate
  const spring = (s, goal, w, dt) => { const g = s.v - goal, c = (s.d + w * g) * dt, e = Math.exp(-w * dt); s.v = goal + (g + c) * e; s.d = (s.d - w * c) * e; };
  const steer = dt => {
    const x = aim.on ? aim.x : .55 * Math.sin(t * .19) + .35 * Math.sin(t * .071 + 2), y = aim.on ? aim.y : .5 * Math.sin(t * .13 + 1) + .3 * Math.sin(t * .059);
    const k = 1 - Math.exp(-dt * 8), w = aim.on ? 3.6 : 1.2, lead = .07; // the cursor's speed carries the camera a little further the way it is heading
    aim.vx += ((x - aim.px) / dt - aim.vx) * k; aim.px = x;
    aim.vy += ((y - aim.py) / dt - aim.vy) * k; aim.py = y;
    spring(leanX, x + clamp(aim.vx * lead, -.3, .3), w, dt);
    spring(leanY, y + clamp(aim.vy * lead, -.3, .3), w, dt);
    scroll += (scrollY - scroll) * (1 - Math.exp(-dt * 9));
    flash += ((aim.on ? .2 + Math.min(Math.hypot(aim.vx, aim.vy) * .25, .6) : 0) - flash) * k;
  };
  const browsing = () => {
    // the Sun leaves with the page and then rests just above the top edge, while the camera climbs and glides in so the orbits open up below it
    const still = reduce.matches, s = still ? scrollY : scroll, p = s / H, climb = still ? 0 : ease(0, 1.4, p), x = still ? 0 : leanX.v, y = still ? 0 : leanY.v;
    face(browse.q, V.turn + (still ? 0 : p * .1) + x * .16, V.el + climb * .26 + y * .09, roll + (still ? 0 : x * .02 + leanX.d * .012));
    browse.at.set(x * 1.5, y, 0).applyQuaternion(browse.q);
    browse.d = Math.log(DIST * (1 - climb * .1) * (1 + y * .05));
    browse.lens = H / (2 * DIST * unit);
    const rest = H * (still ? -1.2 : -.14), d = sunAt[1] - s - rest;
    browse.x = sunAt[0] / W - .5;
    browse.y = (rest + (d + Math.hypot(d, 60)) / 2) / H - .5;
    shared.uSoft.value = clamp(W * .12, 36, 200) * px;
    [...text, [bar.left + 7, bar.right - 7, bar.top + 7 + scrollY, bar.bottom - 7 + scrollY]].forEach((b, i) => shared.uBox.value.set([b[0], b[1], H - b[2] + scrollY, H - b[3] + scrollY].map(n => n * px), i * 4));
  };

  /* Exploring: the camera circles a body. Drags go into `push` and drain out of it, which is what gives them weight */
  const bodies = [{ group: sun, b: { name: 'Sun', r: SUN } }, ...planets];
  const solid = [...bodies, { group: moon, b: { r: .29 } }]; // what the camera must stay out of
  const push = { x: 0, y: 0, panX: 0, panY: 0, zoom: 0 }, fingers = new Map(), COAST = 4.5; // COAST: how fast a throw dies down, per second
  let exploring = false, blend = 0, clear = 0, glide = 1, hop = 0, lift = 0, wide = DIST, anchor = bodies[0], heading = 0, tilt = 0, moved = 0, multi = false, session = null;
  let point = null, net = 0, total = 0, zoomed = 0, aimed = false, spot = null; // a zoom gesture: where, how much, and what it heads for
  const step = new Quaternion(), headingOf = o => Math.atan2(o.group.position.x, o.group.position.z);

  const pick = (x, y, slack) => { // the body at a point on the screen; the front one where they overlap
    let best = null, score = slack;
    for (const o of bodies) {
      const z = -v.copy(o.group.position).applyMatrix4(camera.matrixWorldInverse).z;
      if (z <= 0) continue;
      v.applyMatrix4(camera.projectionMatrix);
      const gap = Math.hypot((v.x + 1) / 2 * W - x, (1 - v.y) / 2 * H - y) - o.b.r * H / (2 * here.lens * z), s = gap > 0 ? gap : z - 1e6;
      if (s < score) { best = o; score = s; }
    }
    return best;
  };
  const along = k => { // the view at one point of a glide, 0 to 1
    const a = Math.exp(from.d), b = Math.exp(to.d);
    mix(view, from, to, k);
    if (Math.abs(a / b - 1) > .05) view.at.lerpVectors(from.at, to.at, (a - Math.exp(view.d)) / (a - b)); // turns as fast as it closes in, so the target stays on screen
    view.at.add(anchor.group.position);
    view.at.y += lift * Math.sin(Math.PI * k);
    view.d += hop * Math.sin(Math.PI * k);
  };
  const hold = (o, label = o.b.name) => { // the same view, but centred on and measured from another body
    anchor = o; heading = headingOf(o); name.textContent = label;
    mix(to, view, view, 0).at.sub(o.group.position);
    const near = Math.exp(to.d), far = near + to.at.dot(v.set(0, 0, 1).applyQuaternion(to.q));
    if (far > 0) { to.at.addScaledVector(v, near - far); to.d = Math.log(far); }
    mix(from, to, to, 0);
    to.lens = LENS; to.x = to.y = hop = lift = glide = 0;
  };
  const go = (o, turn, el, roll, d, label) => { // glide to a new view of a body
    hold(o, label);
    mix(from, view, view, 0).at.sub(o.group.position);
    face(to.q, turn, el, roll);
    to.at.set(0, 0, 0); to.d = Math.log(d); to.lens = LENS; to.x = to.y = 0;
    hop = Math.max(0, Math.log(from.at.length() * .7 + 1e-6) - Math.max(from.d, to.d)); // long trips rise out of the plane on the way
    let near = SUN * 2.5; // a way that would lead through the Sun is lifted over it
    for (let i = 0; i <= 16; i++) { along(1 - i / 16); near = Math.min(near, v.set(0, 0, Math.exp(view.d)).applyQuaternion(view.q).add(view.at).length()); } // ends where it starts: at the present view
    if (o !== bodies[0]) lift = SUN * 2.5 - near;
    glide = 0;
    for (const k in push) push[k] = 0;
  };
  const turnOf = q => { v.set(0, 0, 1).applyQuaternion(q); return Math.atan2(v.x, v.z); };
  const overview = () => {
    const roll = H > W ? .5 : .08, el = .42, now = turnOf(here.q), side = Math.atan2(DRIFT.x, DRIFT.z) + Math.PI / 2, turn = Math.cos(now - side) < 0 ? side + Math.PI : side; // the Sun's way runs across the screen, seen from the nearer side
    const back = DRIFT.clone().multiplyScalar(-SPEED * AGE * .2); // how much of the spirals has to fit
    face(step, turn, el, roll).conjugate();
    wide = 0; // far enough back for all nine orbits, wherever the planets are on them
    for (const b of BODIES) for (let i = 0; i < 128; i++) {
      const r = b.r * (b.ring?.[1] || 1);
      place(b, i / 64, v).addScaledVector(back, i < 64 ? -.5 : .5).applyQuaternion(step);
      wide = Math.max(wide, v.z + Math.max((Math.abs(v.x) + r) * H / W, Math.abs(v.y) + r) / (LENS * .95));
    }
    go(bodies[0], turn, el, roll, wide * .85, '');
    to.at.copy(back).multiplyScalar(.5);
  };
  const visit = o => {
    const now = turnOf(here.q), noon = headingOf(o) + Math.PI, r = o.b.r * (o.b.ring ? 1.8 : 1);
    const turn = o === bodies[0] ? now : noon + (Math.sin(now - noon) < 0 ? -.75 : .75), dir = new Vector3(Math.sin(turn), .3, Math.cos(turn)); // the sunlit side, whichever half is nearer
    if (o.b.ring) { // and well above the lit face of the rings, or they would be a thin line
      v.set(0, 1, 0).applyQuaternion(o.group.quaternion);
      const lit = Math.sign(-v.dot(o.group.position)) || 1;
      dir.addScaledVector(v, -dir.dot(v)).normalize().addScaledVector(v, lit * .5);
    }
    dir.normalize();
    go(o, Math.atan2(dir.x, dir.z), Math.asin(dir.y), 0, r / (.46 * LENS * Math.min(1, W / H)));
  };
  const zoom = (a, x, y) => { // a: change in log distance
    a = clamp(a, -.6, .6);
    push.zoom = clamp(push.zoom + a, -1, 1);
    net += a; point = [x, y];
  };
  const target = () => { // zooming in heads for whatever is under the cursor. Judged per frame and per gesture: two fingers that only pan report tiny zooms that cancel out
    if (last - zoomed > 250) { total = 0; aimed = false; }
    total = Math.min(total + net, .02);
    if (total > 0) aimed = false;
    if (!aimed) spot = point;
    if (total < -.08 && !aimed) {
      const o = pick(...point, 60);
      if (o && o !== anchor) hold(o);
      if (o) spot = null;
      aimed = true;
    }
    zoomed = last; net = 0; point = null;
  };

  const explore = dt => {
    const still = reduce.matches, dir = exploring ? 1 : -1;
    const low = Math.max(0, Math.asin(Math.min(1, anchor.b.r / Math.exp(view.d))) - .24); // close to a planet the camera looks up, so its horizon stays in the picture
    tilt += (low - tilt) * (still ? 1 : 1 - Math.exp(-dt * 4));
    blend = still ? +exploring : clamp(blend + dir * dt / 1.5);
    clear = still ? +exploring : clamp(clear + dir * dt / .6);
    if (!blend && quality < 1) { quality = 1; resize(); } // close-ups cost more than the page does
    glide = still ? 1 : Math.min(1, glide + dt / 1.8);
    const k = still ? 1 : 1 - Math.exp(-dt * (fingers.size ? 16 : COAST)), drain = n => { const a = push[n] * k; push[n] -= a; return a; };
    const perPx = Math.exp(view.d) * view.lens * 2 / H, ends = [from, to];
    step.setFromEuler(euler.set(-drain('y') * 6.2832 / H, -drain('x') * 6.2832 / H, 0, 'XYZ')); // about the camera's own axes, so there is no pole to lock at
    for (const e of ends) e.q.multiply(step).normalize();
    v.set(-drain('panX') * perPx, drain('panY') * perPx, 0).applyQuaternion(view.q);
    for (const e of ends) e.at.add(v).clampLength(0, 110);
    if (point) target();
    if (push.zoom > 0 && Math.exp(to.d) > anchor.b.a * 1.5) hold(bodies[0], ''); // far out, the view belongs to the whole system again
    const z = drain('zoom'), closest = Math.log(anchor.b.r * (anchor === bodies[0] ? 1.7 : 1.3)), room = z < 0 ? to.d - closest : Math.log(wide * 1.25) - to.d;
    const a = z * clamp(room / .6); // it slows down into both ends instead of hitting a stop
    if (a < 0 && spot) v.set((spot[0] - W / 2) * perPx, (H / 2 - spot[1]) * perPx, 0).applyQuaternion(view.q).add(view.at).sub(anchor.group.position); else v.set(0, 0, 0);
    for (const e of ends) { e.d += a; e.at.sub(v).multiplyScalar(Math.exp(a < 0 ? a * (spot ? 1 : 1.3) : a * (anchor === bodies[0] ? -3 : -.7))).add(v); }
  };

  const render = () => {
    if (!ready || lost) return;
    planets.forEach(({ b, group, surface }, i) => {
      const turn = t / (YEAR * b.a ** 1.5);
      place(b, turn, group.position);
      shared.uAt.value[i] = turn % 1;
      surface.rotation.y = t / b.day * 6.2832;
    });
    clouds.rotation.y = t / 31 * 6.2832;
    sun.rotation.y = t / 160 * 6.2832;
    belt.rotation.y = t / (YEAR * 21 ** 1.5) * 6.2832;
    const o = -t / 18 * 6.2832 + 2.4;
    moon.position.set(Math.cos(o) * 2.05, Math.sin(o) * .18, Math.sin(o) * 2.05).add(earth.position);
    moon.rotation.y = -o;

    browsing();
    if (blend || exploring) {
      if (anchor !== bodies[0]) { // travel round the Sun with the planet, so its lit side stays in view
        const now = headingOf(anchor);
        step.setFromAxisAngle(v.set(0, 1, 0), now - heading);
        heading = now;
        for (const e of [from, to]) { e.q.premultiply(step); e.at.applyQuaternion(step); }
      }
      along(ease(0, 1, glide));
    }
    mix(here, browse, view, ease(0, 1, blend));
    camera.quaternion.copy(here.q);
    camera.position.set(0, 0, Math.exp(here.d)).applyQuaternion(here.q).add(here.at);
    camera.quaternion.multiply(step.setFromAxisAngle(v.set(1, 0, 0), tilt * ease(0, 1, blend)));
    let gap = 1e3; // to the nearest surface
    for (const { b, group } of solid) {
      let d = camera.position.distanceTo(group.position);
      if (d < b.r * 1.18) camera.position.sub(group.position).setLength(d = b.r * 1.18).add(group.position); // never inside a planet
      gap = Math.min(gap, d - b.r);
    }
    camera.near = Math.min(10, gap * .2);
    camera.fov = 2 * Math.atan(here.lens) / DEG;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, -here.x * W, -here.y * H, W, H);
    far.position.copy(camera.position);
    v.set(aim.x, aim.y, .5).applyMatrix4(camera.projectionMatrixInverse);
    shared.uStar.value.copy(v).divideScalar(-v.z);
    shared.uFlash.value.set(1.5, 1.9, 2.6).multiplyScalar(flash);

    shared.uT.value = t; shared.uPx.value = px; shared.uDim.value = .02 + .98 * clear; shared.uGo.value = ease(0, .3, blend);
    shared.uWake.value = ease(0, 1, blend);
    for (const o of travel) o.visible = blend > 0;
    shared.uFlow.value.copy(DRIFT).multiplyScalar(SPEED * t); for (const k of 'xyz') shared.uFlow.value[k] %= BOX;
    renderer.render(scene, camera);
  };

  let frames = 0, slow = 0, sum = 0, worst = 0, before = 0, limit = 20, calm = 0, patience = 12;

  /* Slow GPU: when a fifth of the last third of a second came late, draw fewer pixels, by as much as it is over. If that does not help,
     something else sets the pace (a phone in low-power mode, say), so take the pixels back. After a calm spell try them again, each time later */
  const pace = ms => {
    ms = Math.min(ms, 250);
    frames++; sum += ms; worst = Math.max(worst, ms); slow += ms > limit;
    if (frames < 20 && sum < 450) return;
    const now = slow > 3 || slow === frames ? sum / frames : 0, was = quality;
    if (before && glide === 1 && Math.abs(push.zoom) < .01 && now > before * .95) { limit = Math.max(now * 1.2, worst * 1.1); quality = 1; }
    else if (now) quality = Math.max(.4, quality * clamp(Math.sqrt(13 / now), .5, .9));
    else if (quality < 1 && ++calm >= patience) { quality = 1; patience *= 2; }
    before = quality < was ? now : 0;
    if (quality !== was) { calm = 0; resize(); }
    frames = slow = sum = worst = 0;
  };

  const frame = now => {
    raf = 0;
    const ms = last ? now - last : 16, dt = clamp(ms / 1000, .001, .05);
    last = now;
    if (!reduce.matches) { t += dt; steer(dt); }
    if (blend || exploring) explore(dt);
    pace(ms);
    if (devicePixelRatio !== ratio) resize(); // the window moved to another screen
    render();
    sync();
  };

  const sync = () => {
    const run = ready && !document.hidden && !lightbox && !lost && (exploring || !reduce.matches);
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    canvas.dataset.state = run ? 'running' : 'paused';
  };

  /* ---------- Explore mode: a button above the page links; styles.css fades the page while <html> has .exploring ---------- */

  const ui = document.createElement('div');
  ui.className = 'space-ui';
  ui.innerHTML = `<p role="status"></p><button type="button" hidden>Reset view</button><button type="button" aria-label="Explore the solar system in 3D">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="5.6"/><ellipse cx="12" cy="12" rx="11" ry="3.6" transform="rotate(-24 12 12)"/></svg><span>Explore</span></button>`;
  const [name, reset, toggle] = ui.children, word = toggle.lastElementChild;
  reset.onclick = overview;

  const drop = () => { // let go of everything that is held
    for (const id of fingers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    fingers.clear();
    for (const k in push) push[k] = 0;
  };
  const down = e => {
    if (fingers.size === 2) return;
    if (!fingers.size) { // a press on a moving scene stops it, and is not a click
      moved = Math.hypot(push.x, push.y) > 20 ? 99 : 0; multi = false;
      for (const k in push) push[k] = 0;
    } else multi = true;
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = '';
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, vx: 0, vy: 0, time: e.timeStamp });
  };
  const move = e => {
    const f = fingers.get(e.pointerId);
    if (!f) { if (e.pointerType !== 'touch') canvas.style.cursor = pick(e.clientX, e.clientY, 22) ? 'var(--star-hand,pointer)' : ''; return; }
    if (e.pointerType === 'mouse' && !e.buttons) return up(e); // the release happened somewhere we could not see
    const other = [...fingers.values()].find(o => o !== f), before = other && Math.hypot(f.x - other.x, f.y - other.y);
    const dx = e.clientX - f.x, dy = e.clientY - f.y, ms = Math.max(e.timeStamp - f.time, 1);
    f.x = e.clientX; f.y = e.clientY; f.time = e.timeStamp;
    moved = Math.max(moved, Math.hypot(f.x - f.x0, f.y - f.y0));
    if (other) {
      push.panX += dx / 2; push.panY += dy / 2; // each finger moves the midpoint half as far
      zoom(Math.log(Math.max(before, 1) / Math.max(Math.hypot(f.x - other.x, f.y - other.y), 1)), (f.x + other.x) / 2, (f.y + other.y) / 2);
    } else if (e.buttons & 2 || e.shiftKey) { push.panX += dx; push.panY += dy; f.vx = f.vy = 0; }
    else if (!multi) { // what is left of a pinch does not turn the scene
      push.x += dx; push.y += dy;
      f.vx += (dx / ms - f.vx) * .4; f.vy += (dy / ms - f.vy) * .4;
    }
  };
  const up = e => {
    const f = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (f && !multi && !fingers.size && e.type === 'pointerup' && e.timeStamp - f.time < 60 && !reduce.matches) { push.x = f.vx * 1e3 / COAST; push.y = f.vy * 1e3 / COAST; } // thrown: keeps its speed, then coasts to a stop
  };
  const KEYS = { ArrowLeft: ['x', -90], ArrowRight: ['x', 90], ArrowUp: ['y', -90], ArrowDown: ['y', 90], '+': ['zoom', -.35], '=': ['zoom', -.35], '-': ['zoom', .35] };

  const setExploring = on => {
    if (on === exploring) return;
    exploring = on;
    document.documentElement.classList.toggle('exploring', on);
    for (const e of document.querySelectorAll('.skip,.brand,.links,.menu,main>section,.roadmap,footer')) e.inert = on; // no Tab stops or live previews behind the scene
    toggle.title = on ? 'Drag to turn, scroll to zoom, click a planet to visit it. Keys: arrows, + and -, 0 to 9, Escape' : '';
    toggle.setAttribute('aria-label', on ? 'Exit the solar system' : 'Explore the solar system in 3D');
    word.textContent = on ? 'Exit' : 'Explore';
    drop();
    session?.abort();
    if (on) {
      limit = 20; calm = 0; patience = 12;
      resize();
      overview();
      if (!blend) glide = 1; // the page's view blends straight into the overview
      session = new AbortController();
      const o = { signal: session.signal }, act = { signal: session.signal, passive: false };
      canvas.addEventListener('pointerdown', down, o);
      canvas.addEventListener('pointermove', move, o);
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, up, o);
      canvas.addEventListener('click', e => { const b = moved < 8 && pick(e.clientX, e.clientY, 22); if (b) visit(b); }, o);
      canvas.addEventListener('contextmenu', e => e.preventDefault(), act);
      canvas.addEventListener('wheel', e => { // a trackpad pinch arrives as ctrl + wheel
        e.preventDefault();
        zoom(e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? .01 : .002), e.clientX, e.clientY);
      }, act);
      let pinch = 1; // Safari's trackpad pinch has its own events
      const page = visualViewport, zoomedPage = () => page.scale > 1.01; // someone who had the page itself pinched larger can still pinch it back
      const touch = () => { canvas.style.touchAction = zoomedPage() ? 'pinch-zoom' : ''; };
      touch();
      page.addEventListener('resize', touch, o);
      canvas.addEventListener('gesturestart', e => { if (!zoomedPage()) e.preventDefault(); pinch = 1; }, act);
      canvas.addEventListener('gesturechange', e => { if (zoomedPage()) return; e.preventDefault(); if (!fingers.size) zoom(Math.log(pinch / e.scale), e.clientX, e.clientY); pinch = e.scale; }, act);
      addEventListener('blur', drop, o);
      addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); return setExploring(false); }
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const k = KEYS[e.key], o = /^\d$/.test(e.key) && bodies[e.key]; // 0 is the Sun, 1 to 9 the planets
        if (!k && !o) return;
        e.preventDefault();
        if (o) visit(o); else if (k[0] === 'zoom') zoom(k[1], W / 2, H / 2); else push[k[0]] = clamp(push[k[0]] + k[1], -120, 120);
      }, act);
    } else {
      resize();
      toggle.focus({ preventScroll: true });
      name.textContent = '';
      canvas.style.cursor = '';
    }
    reset.hidden = !on;
    if (reduce.matches) explore(0), render(); // no glide, no loop: one cut to the other view
    sync();
  };
  toggle.onclick = () => setExploring(!exploring);

  /* ---------- One journey across the pages: the time and the camera carry over to the next one ---------- */

  const save = () => {
    if (ready) try { sessionStorage.setItem('space', JSON.stringify([t, ...here.at.toArray(), ...here.q.toArray(), here.d, here.lens, here.x, here.y])); } catch { /* storage is blocked: the next page starts fresh */ }
  };
  const restore = () => {
    let s;
    try { s = JSON.parse(sessionStorage.getItem('space')); } catch { /* same */ }
    if (!Array.isArray(s) || s.length !== 12 || !s.every(Number.isFinite)) return;
    t = s[0];
    if (reduce.matches) return;
    hold(bodies[0], ''); // the last page's view, which then blends into this page's own
    for (const e of [from, to]) { e.at.fromArray(s, 1); e.q.fromArray(s, 4).normalize(); [e.d, e.lens, e.x, e.y] = s.slice(8); }
    hop = 0; glide = blend = 1;
  };
  addEventListener('pagehide', save);
  addEventListener('pageshow', e => { if (e.persisted) { setExploring(false); restore(); } }); // back or forward to a page the browser kept

  addEventListener('pointermove', e => {
    aim.on = e.pointerType !== 'touch';
    aim.x = clamp(e.clientX / W * 2 - 1, -1); aim.y = clamp(1 - e.clientY / H * 2, -1);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { aim.on = false; });
  addEventListener('scroll', () => { if (reduce.matches) requestAnimationFrame(render); }, { passive: true });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('lightbox', e => { lightbox = e.detail.open; sync(); });
  reduce.addEventListener('change', () => { explore(0); render(); sync(); });
  canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.style.visibility = 'hidden'; sync(); }); // Three.js rebuilds its GPU state on restore
  canvas.addEventListener('webglcontextrestored', () => { lost = false; renderer.setClearColor(0x04060a); brush.update(renderer, dark); resize(); canvas.style.visibility = ''; sync(); });

  sync();
  renderer.setRenderTarget(deep); // shaders compile in parallel off the main thread, each for the surface it will draw on
  const painted = renderer.compileAsync(dark, camera);
  renderer.setRenderTarget(null);
  Promise.all([painted, renderer.compileAsync(scene, camera)]).then(() => {
    ready = true;
    brush.update(renderer, dark);
    restore();
    new ResizeObserver(resize).observe(canvas); // also fires once now
    document.fonts.ready.then(resize);          // web fonts shift the portrait
    resize();
    canvas.style.visibility = '';
    if (!reduce.matches) canvas.animate({ opacity: [0, 1] }, 500);
    document.querySelector('.roadmap').before(ui);
    sync();
  });
}
