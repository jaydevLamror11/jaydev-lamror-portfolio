/* Shooting star: with a mouse, trackpad or pen the cursor is a star that burns a trail through the page and lights it up.
   The star is a real cursor image, so it never lags behind the hand. The trail, the sparks and the light are drawn on a canvas above
   the page that only ever adds light, so nothing under it is hidden or blocked. It rests whenever the cursor does.
   Touch screens have no cursor and get nothing. Reduced motion gets the star without a trail. space.js lights the planets near it. */
(() => {
  /* ---------- The star itself ---------- */
  const star = (px, hand) => { // hand: over something that can be pressed, the star turns and gets a ring
    const c = document.createElement('canvas'), g = c.getContext('2d'), glow = (r, stops) => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
      stops.forEach((s, i) => f.addColorStop(i / (stops.length - 1), s));
      g.fillStyle = f; g.fillRect(-16, -16, 32, 32);
    };
    c.width = c.height = px;
    g.scale(px / 32, px / 32); g.translate(16, 16);
    glow(16, ['rgba(4,8,20,.75)', 'rgba(4,8,20,.42)', 'rgba(4,8,20,0)']); // a little shade, so it also shows on white
    glow(11, ['rgba(190,215,255,1)', 'rgba(110,160,255,.5)', 'rgba(90,130,255,0)']);
    if (hand) {
      g.beginPath(); g.arc(0, 0, 11.5, 0, 7);
      g.lineWidth = 3.6; g.strokeStyle = 'rgba(6,14,38,.7)'; g.stroke(); // a dark edge, for white buttons
      g.lineWidth = 1.6; g.strokeStyle = '#DCE9FF'; g.stroke();
      g.rotate(Math.PI / 4); g.scale(.78, .78);
    }
    g.beginPath(); g.moveTo(0, -14);
    for (let i = 1; i <= 4; i++) { const a = i * Math.PI / 2; g.quadraticCurveTo(0, 0, 14 * Math.sin(a), -14 * Math.cos(a)); }
    g.lineWidth = 1.6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,14,38,.7)'; g.stroke();
    g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.arc(0, 0, 3.2, 0, 7); g.fill();
    return `url(${c.toDataURL()})`;
  };
  for (const [name, hand, plain] of [['--star', false, 'auto'], ['--star-hand', true, 'pointer']]) {
    const sharp = `image-set(${star(32, hand)} 1x, ${star(64, hand)} 2x) 16 16, ${plain}`;
    document.documentElement.style.setProperty(name, CSS.supports('cursor', sharp) ? sharp : `${star(32, hand)} 16 16, ${plain}`);
  }

  /* ---------- The light it gives off: soft round dots in one draw call, thousands along the path ---------- */
  const LIFE = 620, TAIL = 760, MAX = 3000; // how long the trail burns (ms), how long it can get (px), dots per frame
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const dots = new Float32Array(MAX * 7), path = [], sparks = []; // path: where the cursor has been, oldest first
  let canvas, gl, size, n = 0, raf = 0, last = 0, on = false, light = 0, heat = 0, shed = 0;

  const make = () => {
    canvas = document.createElement('canvas');
    canvas.className = 'star';
    canvas.ariaHidden = 'true';
    gl = canvas.getContext('webgl2', { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return;
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, `in vec3 a;in vec4 b;uniform vec2 size;out vec4 c;void main(){c=b;gl_Position=vec4(a.x/size.x*2.-1.,1.-a.y/size.y*2.,0,1);gl_PointSize=a.z;}`],
      // c.a: 0 is a soft dot, 1 a glint with four long points. The alpha it writes is 0: the page keeps all its own light and gets this on top
      [gl.FRAGMENT_SHADER, `precision highp float;in vec4 c;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.,q=abs(p);float d=dot(p,p),s=exp(-d*4.5);
        if(c.a>.5)s=exp(-q.x*q.x*900.-q.y*4.)+exp(-q.y*q.y*900.-q.x*4.);
        o=vec4(c.rgb*s*(1.-smoothstep(.6,1.,d)),0);}`]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\n' + code); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, dots.byteLength, gl.DYNAMIC_DRAW);
    [['a', 3, 0], ['b', 4, 12]].forEach(([name, k, at]) => { const i = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 28, at); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    size = gl.getUniformLocation(p, 'size');
    canvas.addEventListener('webglcontextlost', () => { canvas.remove(); canvas = gl = null; }); // the next move makes a new one
    document.body.append(canvas);
    raise();
  };
  const raise = () => { // the top layer is the only place above an open lightbox, and the last to enter it is on top
    if (!canvas?.isConnected || !canvas.showPopover) return;
    canvas.popover = 'manual';
    if (canvas.matches(':popover-open')) canvas.hidePopover();
    canvas.showPopover();
  };

  const dot = (x, y, d, r, g, b, glint = 0) => { if (n < MAX) dots.set([x * k, y * k, d * k, r, g, b, glint], n++ * 7); };
  let k = 1; // device pixels per CSS pixel
  const mix = (a, b, x) => a + (b - a) * x, step = (a, b, x) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };

  const trail = now => {
    let far = 0, next = 0; // px from the head: so far, and where the next dot goes
    for (let i = path.length - 1; i > 0 && far < TAIL; i--) {
      const p1 = path[i], p0 = path[i - 1], p2 = path[i + 1] || p1, p = path[i - 2] || p0, len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      for (; next < far + len; next += 1.5) {
        const u = 1 - (next - far) / len, v = u * u, w = v * u; // Catmull-Rom: a smooth curve through every point the mouse reported
        const at = c => .5 * (2 * p0[c] + (p1[c] - p[c]) * u + (2 * p[c] - 5 * p0[c] + 4 * p1[c] - p2[c]) * v + (3 * p0[c] - p[c] - 3 * p1[c] + p2[c]) * w);
        const age = Math.max((now - mix(p0.t, p1.t, u)) / LIFE, next / TAIL), left = 1 - age;
        if (left <= 0) return;
        const x = at('x'), y = at('y'), blue = step(0, .3, age), deep = step(.3, 1, age), i1 = .55 * left ** 1.5; // white-hot, then ice blue, then a last violet glow
        const r = mix(mix(1, .50, blue), .30, deep), g = mix(mix(1, .74, blue), .34, deep);
        dot(x, y, 1.8 + 7.5 * left ** 1.6, r * i1, g * i1, i1);
        if (next % 9 < 1.5) dot(x, y, 14 + 58 * left, .030 * left * r, .042 * left * g, .080 * left);
      }
      far += len;
    }
  };

  const frame = now => {
    raf = 0;
    if (!gl) return;
    const dt = Math.min((now - last) / 1000, .05) || .016, W = canvas.clientWidth, H = canvas.clientHeight, head = path[path.length - 1];
    last = now;
    k = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(W * k) || canvas.height !== Math.round(H * k)) { canvas.width = Math.round(W * k); canvas.height = Math.round(H * k); }
    while (path.length > 1 && now - path[1].t > LIFE) path.shift();
    const prev = path[path.length - 2], fast = prev && now - head.t < 40 ? Math.hypot(head.x - prev.x, head.y - prev.y) / Math.max(head.t - prev.t, 1) : 0; // px per ms
    heat += (Math.min(fast / 1.6, 1) - heat) * (1 - Math.exp(-dt * (fast ? 14 : 5)));
    light += (+on - light) * (1 - Math.exp(-dt * 9));
    n = 0;
    if (path.length > 1) trail(now);
    for (let i = sparks.length; i--;) {
      const s = sparks[i], left = 1 - (now - s.t) / s.life;
      if (left <= 0) { sparks.splice(i, 1); continue; }
      const drag = Math.exp(-dt * 2.6);
      s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= drag; s.vy *= drag;
      const i1 = left * left * (.65 + .35 * Math.sin(now * .03 + s.life)) * 1.1; // embers: white, then gold, then red
      dot(s.x, s.y, s.d, i1, i1 * mix(.28, .92, left), i1 * mix(.05, .78, left * left));
      dot(s.x, s.y, s.d * 4, i1 * .10, i1 * .06, i1 * .04);
    }
    if (head) {
      const { x, y } = head, a = light;
      const lamp = .016 * a * (.7 + heat);
      for (let i = 0; i < 6; i++) dot(x + 105 * Math.cos(i * Math.PI / 3), y + 105 * Math.sin(i * Math.PI / 3), 250, lamp, lamp * 1.45, lamp * 2.5); // the light it throws on the page: seven dots, because some GPUs stop at 511 pixels each
      dot(x, y, 250, lamp, lamp * 1.45, lamp * 2.5);
      dot(x, y, 84, .13 * a * (.7 + heat), .20 * a * (.7 + heat), .36 * a * (.7 + heat));
      dot(x, y, 22, .5 * a, .6 * a, .8 * a);
      dot(x, y, 70 + 70 * heat, .55 * a * heat, .65 * a * heat, .9 * a * heat, 1);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(size, canvas.width, canvas.height);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots, 0, n * 7);
    gl.drawArrays(gl.POINTS, 0, n);
    if (path.length > 1 || sparks.length || heat > .004 || Math.abs(on - light) > .004) raf = requestAnimationFrame(frame);
    else last = 0; // nothing changes until the cursor moves: the still light stays on screen
  };
  const wake = () => { if (!raf) { if (!last) last = performance.now() - 16; raf = requestAnimationFrame(frame); } };

  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch' || reduce.matches) return;
    if (!canvas) make();
    if (!gl) return;
    const points = e.getCoalescedEvents?.() || []; // every point the mouse reported since the last frame
    for (const { clientX: x, clientY: y, timeStamp: t } of points.length ? points : [e]) {
      const was = on && path[path.length - 1], d = was ? Math.hypot(x - was.x, y - was.y) : 0;
      if (was && !d) continue;
      if (!was) path.length = 0; // it came back somewhere else: no trail across the gap
      path.push({ x, y, t });
      on = true;
      const ms = was ? Math.max(t - was.t, 1) : 1;
      for (shed += d; shed > 13; shed -= 13) if (sparks.length < 140 && d / ms > .12) { // sparks break off, keep a little of its speed and drift
        const u = Math.random(), a = Math.random() * 6.283, s = 12 + 46 * Math.random() ** 2, vx = (x - was.x) / ms * 1000, vy = (y - was.y) / ms * 1000, carry = .10 * Math.min(1, 900 / Math.hypot(vx, vy));
        sparks.push({ x: mix(was.x, x, u), y: mix(was.y, y, u), vx: vx * carry + Math.cos(a) * s, vy: vy * carry + Math.sin(a) * s, d: 2 + 2.6 * Math.random() ** 2, t, life: 350 + 750 * Math.random() });
      }
    }
    wake();
  }, { passive: true });
  const off = () => { on = false; if (gl) wake(); };
  document.documentElement.addEventListener('pointerleave', off);
  addEventListener('pagehide', off); // or Back would bring the page back with the light still on
  addEventListener('pointerover', e => { if (e.target.tagName === 'IFRAME') off(); }); // a live preview has its own cursor
  reduce.addEventListener('change', off);
  addEventListener('resize', () => { if (gl) wake(); });
  addEventListener('toggle', e => { if (e.target !== canvas) raise(); }, true); // a dialog opened
  document.addEventListener('lightbox', raise);
})();
