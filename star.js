/* Shooting star: with a mouse, trackpad or pen the cursor is a star, and moving it quickly leaves a thin streak like a real meteor's:
   white at the star, turning yellow-green, tapering to nothing. Slow movement leaves almost none.
   The star is a real cursor image, so it never lags behind the hand. The streak is drawn on a canvas above the page that only ever adds
   light, so nothing under it is hidden or blocked. It rests whenever the cursor does.
   Touch screens have no cursor and get nothing. Reduced motion gets the star without a streak. space.js lights the planets near it. */
(() => {
  /* ---------- The star itself ---------- */
  const star = (px, hand) => { // hand: over something that can be pressed, the star gets a ring
    const c = document.createElement('canvas'), g = c.getContext('2d'), glow = (r, stops) => {
      const f = g.createRadialGradient(0, 0, 0, 0, 0, r);
      stops.forEach((s, i) => f.addColorStop(i / (stops.length - 1), s));
      g.fillStyle = f; g.fillRect(-16, -16, 32, 32);
    };
    c.width = c.height = px;
    g.scale(px / 32, px / 32); g.translate(16, 16);
    glow(9, ['rgba(4,8,20,.8)', 'rgba(4,8,20,.5)', 'rgba(4,8,20,0)']); // a little shade, so it also shows on white
    glow(7.5, ['rgba(225,235,255,.95)', 'rgba(150,185,255,.38)', 'rgba(120,160,255,0)']);
    if (hand) for (const [w, c] of [[3.2, 'rgba(6,14,38,.7)'], [1.3, '#DCE9FF']]) { // a dark edge, for white buttons
      g.beginPath(); g.arc(0, 0, 10, 0, 7); g.lineWidth = w; g.strokeStyle = c; g.stroke();
    }
    g.beginPath(); g.moveTo(0, -7.5);
    for (let i = 1; i <= 4; i++) { const a = i * Math.PI / 2; g.quadraticCurveTo(0, 0, 7.5 * Math.sin(a), -7.5 * Math.cos(a)); }
    g.lineWidth = 1; g.lineJoin = 'round'; g.strokeStyle = 'rgba(6,14,38,.55)'; g.stroke();
    g.fillStyle = '#fff'; g.fill();
    g.beginPath(); g.arc(0, 0, 2.3, 0, 7); g.fill();
    return `url(${c.toDataURL()})`;
  };
  for (const [name, hand, plain] of [['--star', false, 'auto'], ['--star-hand', true, 'pointer']]) {
    const sharp = `image-set(${star(32, hand)} 1x, ${star(64, hand)} 2x) 16 16, ${plain}`;
    document.documentElement.style.setProperty(name, CSS.supports('cursor', sharp) ? sharp : `${star(32, hand)} 16 16, ${plain}`);
  }

  /* ---------- The light it gives off: soft round dots in one draw call, hundreds along the path ---------- */
  const LIFE = 480, TAIL = 520, MAX = 600; // how long the streak lasts (ms), how long it can get (px), dots per frame
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const dots = new Float32Array(MAX * 6), path = []; // path: where the cursor has been and how fast (px per ms), oldest first
  let canvas, gl, size, n = 0, raf = 0, last = 0, on = false, light = 0;

  const make = () => {
    canvas = document.createElement('canvas');
    canvas.className = 'star';
    canvas.ariaHidden = 'true';
    gl = canvas.getContext('webgl2', { antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    if (!gl) return;
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, `in vec3 a;in vec3 b;uniform vec2 size;out vec3 c;void main(){c=b;gl_Position=vec4(a.x/size.x*2.-1.,1.-a.y/size.y*2.,0,1);gl_PointSize=a.z;}`],
      // the alpha it writes is 0: the page keeps all its own light and gets this on top
      [gl.FRAGMENT_SHADER, `precision highp float;in vec3 c;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float d=dot(p,p);o=vec4(c*exp(-d*4.5)*(1.-smoothstep(.6,1.,d)),0);}`]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, '#version 300 es\n' + code); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p); gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, dots.byteLength, gl.DYNAMIC_DRAW);
    [['a', 3, 0], ['b', 3, 12]].forEach(([name, k, at]) => { const i = gl.getAttribLocation(p, name); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, 24, at); });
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

  const dot = (x, y, d, r, g, b) => { if (n < MAX) dots.set([x * k, y * k, d * k, r, g, b], n++ * 6); };
  let k = 1; // device pixels per CSS pixel
  const mix = (a, b, x) => a + (b - a) * x, step = (a, b, x) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };

  const trail = now => {
    let far = 0, next = 0; // px from the head: so far, and where the next dot goes
    for (let i = path.length - 1; i > 0 && far < TAIL; i--) {
      const p1 = path[i], p0 = path[i - 1], p2 = path[i + 1] || p1, p = path[i - 2] || p0, len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      for (; next < far + len; next++) {
        const u = 1 - (next - far) / len, v = u * u, w = v * u; // Catmull-Rom: a smooth curve through every point the mouse reported
        const at = c => .5 * (2 * p0[c] + (p1[c] - p[c]) * u + (2 * p[c] - 5 * p0[c] + 4 * p1[c] - p2[c]) * v + (3 * p0[c] - p[c] - 3 * p1[c] + p2[c]) * w);
        const age = Math.max((now - mix(p0.t, p1.t, u)) / LIFE, next / TAIL), left = 1 - age;
        if (left <= 0) return;
        const green = step(.1, .75, age), bright = mix(p0.v, p1.v, u) * step(0, 14, next) * left ** 1.1 * .95; // the colours are from photographs of meteors
        dot(at('x'), at('y'), 2.6 + 1.7 * left, bright * mix(1, .56, green), bright * mix(1, .84, green), bright * mix(.95, .26, green));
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
    light += (+on - light) * (1 - Math.exp(-dt * 9));
    n = 0;
    if (path.length > 1) trail(now);
    if (head) dot(head.x, head.y, 90, .045 * light, .055 * light, .075 * light); // the light it throws on the page
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(size, canvas.width, canvas.height);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, dots, 0, n * 6);
    gl.drawArrays(gl.POINTS, 0, n);
    if (path.length > 1 || Math.abs(on - light) > .004) raf = requestAnimationFrame(frame);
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
      const v = was ? step(.25, 2.2, d / Math.max(t - was.t, 1)) : 0;
      path.push({ x, y, t, v: was ? mix(was.v, v, .35) : 0 }); // smoothed, or uneven reports would show as dashes
      on = true;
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
