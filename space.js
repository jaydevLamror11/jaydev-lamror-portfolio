/* 3D space backdrop: plain WebGL, no dependencies.
   Three layers: nebula (baked once to a texture), a starfield the page scrolls through, and a spiral galaxy centred on the portrait.
   Pauses when the tab is hidden or the lightbox is open. Reduced motion gets a still frame. Without WebGL the CSS background shows. */
(() => {
  const canvas = document.getElementById('space');
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
  if (!gl) { canvas.remove(); return; }

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.getElementById('portrait'); // home page only
  const small = matchMedia('(pointer: coarse), (max-width: 760px)').matches;
  const STARS = small ? 1800 : 4200, DISC = small ? 9000 : 30000;
  const DEPTH = 60, FOCAL = 1.25, TILT = 1.08, ROLL = 0.42; // galaxy inclination and roll, radians

  const HEAD = 'precision highp float;';
  const QUAD = HEAD + 'attribute vec4 a;void main(){gl_Position=vec4(a.xy,0.,1.);}';
  const HASH = 'float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}';
  const DOT = HEAD + 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*smoothstep(.5,.08,d),1.);}';

  const NEBULA = HEAD + HASH + `
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return v;}
    void main(){vec2 p=gl_FragCoord.xy/512.*5.;
      vec2 w=vec2(fbm(p+3.1),fbm(p+19.7))*2.2;
      gl_FragColor=vec4(smoothstep(.3,.85,fbm(p+w)),smoothstep(.38,.85,fbm(p*1.4-w+41.)),0.,1.);}`;

  const SKY = HEAD + HASH + `
    uniform sampler2D tex;uniform vec2 res,cam;uniform float travel,dim,R;uniform vec3 g;
    void main(){
      vec2 p=(gl_FragCoord.xy/res*2.-1.)*vec2(res.x/res.y,1.);
      float a=texture2D(tex,p*.15+cam*.010+vec2(.30,.20-travel*.0020)).r; // far layer
      float b=texture2D(tex,p*.24+cam*.028+vec2(.71,.55-travel*.0055)).g; // near layer drifts faster, which reads as depth
      vec3 c=mix(vec3(.0157,.0235,.0392),vec3(.0300,.0470,.0800),smoothstep(-1.2,1.6,p.y));
      c+=(vec3(.026,.042,.068)*a*a+vec3(.050,.062,.076)*b*b*b)*dim;
      vec2 q=p-g.xy;float s=sin(${ROLL}),k=cos(${ROLL});q=vec2(k*q.x+s*q.y,(-s*q.x+k*q.y)/cos(${TILT}));
      float r=dot(q,q)/(R*R);
      c+=g.z*(vec3(.24,.22,.20)*exp(-r*60.)+vec3(.060,.082,.118)*exp(-r*5.));
      gl_FragColor=vec4(c+(hash(gl_FragCoord.xy)-.5)/255.,1.); // dither: dark gradients band badly in 8 bits
    }`;

  const STAR = HEAD + `
    attribute vec4 a;uniform vec2 cam;uniform float travel,asp,px,dim,t;varying vec3 c;
    void main(){
      float z=mod(a.z*${DEPTH}.+travel,${DEPTH}.),d=${DEPTH}.-z;
      vec2 p=(a.xy*vec2(asp,1.)*${(DEPTH / FOCAL * 1.1).toFixed(2)}-cam*1.3)*${FOCAL}/d;
      gl_Position=vec4(p.x/asp,p.y,0.,1.);
      float m=pow(a.w,14.),f=fract(a.w*91.7);                          // few bright stars, many faint ones
      gl_PointSize=px*clamp((1.3+2.6*m)*mix(1.,2.6,z*z/${DEPTH * DEPTH}.),1.2,6.5);
      float glow=(.20+.8*m+.35*z/${DEPTH}.)*smoothstep(0.,10.,z)*smoothstep(.5,5.,d)*(1.-.18*sin(t*(.4+f)+f*40.));
      c=mix(vec3(1.,.955,.89),vec3(.78,.87,1.),f)*glow*dim;
    }`;

  const GALAXY = HEAD + `
    attribute vec4 a;uniform vec2 cam;uniform float asp,px,t,R;uniform vec3 g;varying vec3 c;
    void main(){
      float th=a.y+t*.018;vec3 p=vec3(a.x*cos(th),a.x*sin(th),a.z);
      p=vec3(p.x,p.y*cos(${TILT})-p.z*sin(${TILT}),p.y*sin(${TILT})+p.z*cos(${TILT}));
      p.xy=mat2(cos(${ROLL}),sin(${ROLL}),-sin(${ROLL}),cos(${ROLL}))*p.xy;
      vec2 s=g.xy+(p.xy+cam*p.z*.05)*R/(1.-p.z*.22);
      gl_Position=vec4(s.x/asp,s.y,0.,1.);
      float m=pow(a.w,10.);
      gl_PointSize=px*(1.3+1.6*m);
      c=mix(vec3(1.,.93,.84),vec3(.66,.78,.96),smoothstep(.04,.5,a.x))*(.36+.64*m)*(1.-.45*smoothstep(.3,1.15,a.x))*g.z;
    }`;

  // geometry (deterministic, so the sky is the same on every visit)
  let seed = 20261222;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2832 * rnd());
  const stars = new Float32Array(STARS * 4).map((_, i) => i % 4 < 2 ? rnd() * 2 - 1 : rnd());
  const disc = new Float32Array(DISC * 4);
  for (let i = 0; i < DISC * 4; i += 4) {
    const bulge = rnd() < 0.2;
    const r = bulge ? Math.abs(gauss()) * 0.09 : 0.06 + Math.min(-Math.log(1 - rnd()) * 0.36, 1.15);
    const arm = Math.floor(rnd() * 2) * Math.PI + (rnd() < 0.3 ? 1.25 : 0);  // two main arms, two fainter ones
    disc[i] = r;
    disc[i + 1] = bulge ? rnd() * 6.2832 : arm + Math.log(r / 0.06) * 2.5 + gauss() * 0.2;
    disc[i + 2] = gauss() * (bulge ? 0.05 : 0.014);
    disc[i + 3] = rnd();
  }

  let sky, star, galaxy, quadBuf, starBuf, discBuf;
  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.bindAttribLocation(p, 0, 'a');
    gl.linkProgram(p);
    const u = {}; // uniform locations by name
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  };
  const buffer = data => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
  const draw = (b, mode, n) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.drawArrays(mode, 0, n); };

  const init = () => {
    gl.enableVertexAttribArray(0);
    quadBuf = buffer(new Float32Array([-1, -1, 0, 0, 3, -1, 0, 0, -1, 3, 0, 0]));
    starBuf = buffer(stars); discBuf = buffer(disc);
    sky = program(QUAD, SKY); star = program(STAR, DOT); galaxy = program(GALAXY, DOT);
    gl.blendFunc(gl.ONE, gl.ONE);

    // bake the costly noise once; every frame after this only samples it
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 512, 512, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, 512, 512);
    gl.useProgram(program(QUAD, NEBULA).p);
    draw(quadBuf, gl.TRIANGLES, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  // state
  let quality = 1, asp = 1, px = 1, W = 1, H = 1, anchor = [0, 0], R = 1;
  let t = 0, last = 0, raf = 0, slow = 0, lightbox = false, lost = false;
  const cam = { x: 0, y: 0, tx: 0, ty: 0, s: scrollY };

  const resize = () => {
    W = canvas.clientWidth; H = canvas.clientHeight;
    px = Math.min(devicePixelRatio || 1, small ? 1.5 : 2) * quality;
    canvas.width = Math.round(W * px); canvas.height = Math.round(H * px);
    asp = W / H;
    if (hero) {
      const b = hero.getBoundingClientRect(); // the galaxy sits behind the portrait
      anchor = [((b.left + b.width / 2) / W * 2 - 1) * asp, 1 - (b.top + scrollY + b.height / 2) / H * 2];
      R = b.height / H * 2.7;
    }
    render();
  };

  const render = () => {
    if (lost) return;
    const still = reduce.matches, p = (still ? scrollY : cam.s) / H + (hero ? 0 : 1), move = still ? 0 : p; // other pages start one screen down: quieter sky, no galaxy
    const travel = 8 + move * 6.5;
    const dim = 1 - 0.45 * Math.min(p, 1);                       // quieter sky behind the reading sections
    // the galaxy scrolls up almost as fast as the page (2 = locked to it), so its bright core stays behind the portrait, never behind text
    const fade = Math.max(0, 1 - Math.max(0, p - 0.45) / 0.6);
    const cx = cam.x + (still ? 0 : Math.sin(t * 0.09) * 0.25), cy = cam.y + (still ? 0 : Math.cos(t * 0.07) * 0.2);
    const g = [anchor[0] - cx * 0.03, anchor[1] - cy * 0.03 + p * (still ? 2 : 1.6), fade * fade], size = R * (1 + move * 0.45);

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    gl.useProgram(sky.p);
    gl.uniform2f(sky.u.res, canvas.width, canvas.height); gl.uniform2f(sky.u.cam, cx, cy);
    gl.uniform1f(sky.u.travel, travel); gl.uniform1f(sky.u.dim, dim); gl.uniform1f(sky.u.R, size); gl.uniform3fv(sky.u.g, g);
    draw(quadBuf, gl.TRIANGLES, 3);

    gl.enable(gl.BLEND);
    gl.useProgram(star.p);
    gl.uniform2f(star.u.cam, cx, cy); gl.uniform1f(star.u.travel, travel); gl.uniform1f(star.u.asp, asp);
    gl.uniform1f(star.u.px, px); gl.uniform1f(star.u.dim, dim); gl.uniform1f(star.u.t, t);
    draw(starBuf, gl.POINTS, Math.round(STARS * quality));

    if (g[2] > 0.01) {
      gl.useProgram(galaxy.p);
      gl.uniform2f(galaxy.u.cam, cx, cy); gl.uniform1f(galaxy.u.asp, asp); gl.uniform1f(galaxy.u.px, px);
      gl.uniform1f(galaxy.u.t, t); gl.uniform1f(galaxy.u.R, size); gl.uniform3fv(galaxy.u.g, g);
      draw(discBuf, gl.POINTS, Math.round(DISC * quality));
    }
  };

  const frame = now => {
    raf = 0;
    const ms = last ? now - last : 16, dt = Math.min(ms / 1000, 0.05);
    last = now;
    t += dt;
    const ease = 1 - Math.exp(-dt * 3.2);
    cam.x += (cam.tx - cam.x) * ease; cam.y += (cam.ty - cam.y) * ease;
    cam.s += (scrollY - cam.s) * (1 - Math.exp(-dt * 9));
    // weak GPU: after ~1s of mostly slow frames, drop resolution and particle count a step
    slow = ms > 24 && ms < 250 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && quality > 0.5) { slow = 0; quality -= 0.25; resize(); } else render();
    sync();
  };

  const sync = () => {
    const run = !document.hidden && !lightbox && !reduce.matches && !lost;
    if (run && !raf) raf = requestAnimationFrame(frame);
    if (!run) { cancelAnimationFrame(raf); raf = 0; last = 0; }
    canvas.dataset.state = run ? 'running' : 'paused';
  };

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    cam.tx = e.clientX / W * 2 - 1; cam.ty = 1 - e.clientY / H * 2;
  }, { passive: true });
  addEventListener('scroll', () => { if (reduce.matches) requestAnimationFrame(render); }, { passive: true });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('lightbox', e => { lightbox = e.detail.open; sync(); });
  reduce.addEventListener('change', () => { render(); sync(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; canvas.style.visibility = 'hidden'; sync(); });
  canvas.addEventListener('webglcontextrestored', () => { lost = false; init(); resize(); canvas.style.visibility = ''; sync(); });

  init();
  new ResizeObserver(resize).observe(canvas); // also fires once now
  document.fonts.ready.then(resize);          // web fonts shift the portrait
  sync();
})();
