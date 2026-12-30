/* Shared by all 5 pages. Every page-specific feature checks that its element exists first. */
(() => {
  // Portrait: one entrance on first view; the idle float lives in CSS. For mouse/pen, damped springs
  // write --p-x/--p-y (pointer across the card, -1..1) and --p-h (hover, 0..1); the rAF loop runs only until they settle.
  const fig = document.getElementById('portrait');
  if (fig) {
    const media = fig.querySelector('.portrait-media');
    const photo = fig.querySelector('img');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const fine = matchMedia('(hover: hover) and (pointer: fine)');

    // open the curtain once the photo is decoded (at most 2.5s wait), so it never reveals an empty tile
    const decoded = Promise.race([photo.decode().catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
    new IntersectionObserver(entries => {
      const e = entries[entries.length - 1];
      fig.classList.toggle('is-visible', e.isIntersecting);
      if (e.isIntersecting) decoded.then(() => fig.classList.add('is-in'));
    }, { threshold: 0.2 }).observe(fig);

    const K = 170, C = 21, STEP = 1 / 240; // stiffness, damping (ζ≈0.8: settles in ~0.5s, barely any overshoot)
    const springs = ['x', 'y', 'h'].map(k => ({ k, v: 0, vel: 0, to: 0 }));
    const [sx, sy, sh] = springs;
    let raf = 0, last = 0, rect = null;
    const tick = now => {
      const dt = last ? Math.min(Math.max(now - last, 0) / 1000, 0.05) : 1 / 60;
      last = now;
      let busy = false;
      for (const s of springs) {
        for (let t = dt; t > 1e-6; t -= STEP) { // fixed substeps keep the spring identical at any frame rate
          const h = Math.min(STEP, t);
          s.vel += (K * (s.to - s.v) - C * s.vel) * h;
          s.v += s.vel * h;
        }
        if (Math.abs(s.to - s.v) < 1e-4 && Math.abs(s.vel) < 1e-3) { s.v = s.to; s.vel = 0; } else busy = true;
        media.style.setProperty('--p-' + s.k, s.v.toFixed(4));
      }
      raf = busy ? requestAnimationFrame(tick) : 0;
    };
    const kick = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
    const clamp = v => Math.max(-1, Math.min(1, v));
    const aim = e => {
      if (e.pointerType === 'touch' || !fine.matches || reduce.matches) return;
      if (!rect) rect = media.getBoundingClientRect(); // the untransformed box, so tilting never feeds back into the aim
      sx.to = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1);
      sy.to = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1);
      sh.to = 1;
      kick();
    };
    const rest = () => { sx.to = sy.to = sh.to = 0; rect = null; kick(); };
    media.addEventListener('pointerenter', aim);
    media.addEventListener('pointermove', aim);
    media.addEventListener('pointerleave', rest);
    addEventListener('blur', rest);
    // Safari < 14 has only the older addListener on MediaQueryList
    [reduce, fine].forEach(mq => mq.addEventListener ? mq.addEventListener('change', rest) : mq.addListener(rest));
    addEventListener('scroll', () => { rect = null; }, { passive: true });
    addEventListener('resize', () => { rect = null; }, { passive: true });
  }

  // Nav background after scrolling
  const nav = document.getElementById('nav');
  if (nav) {
    const onScroll = () => nav.classList.toggle('scrolled', scrollY > 24);
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  // Music. Nothing is downloaded until someone turns it on. It then carries on from the same second on the next page,
  // and waits while the tab is hidden. The player is not in the document, so lightbox.js never takes it for a page video.
  const sound = document.getElementById('sound');
  if (sound) {
    const audio = Object.assign(new Audio(), { preload: 'none', loop: true, src: 'media/progress-in-space.mp3' });
    let on = false, away = false;
    const show = () => sound.setAttribute('aria-pressed', on && !audio.paused);
    const start = () => {
      if (!on || !audio.paused || away) return;
      if (audio.error) audio.load(); // it could not be loaded before
      audio.play().catch(show);
    };
    audio.onplay = () => { on = true; show(); };
    audio.onpause = () => { if (audio.paused && !away) on = false; show(); }; // media keys and unplugged headphones work the button too
    audio.onerror = () => { on = false; audio.pause(); }; // only another press tries again, never the page by itself
    sound.onclick = () => { on = audio.paused; if (on) start(); else audio.pause(); };

    const leave = () => {
      away = true;
      try { sessionStorage.setItem('sound', on ? audio.currentTime : ''); } catch { /* storage is blocked: the next page starts silent */ }
      audio.pause();
    };
    const back = () => {
      let at = '';
      try { at = sessionStorage.getItem('sound'); } catch { /* same */ }
      away = document.hidden;
      on = !!at;
      if (on) audio.currentTime = +at;
      start();
    };
    addEventListener('pagehide', leave);
    addEventListener('pageshow', e => { if (e.persisted) back(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); else back(); });
    back();
    // some browsers keep a new page silent until it is touched: go on then
    for (const n of ['click', 'touchend', 'keydown']) addEventListener(n, e => { if (!sound.contains(e.target)) start(); });
  }

  // Reveal on scroll
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -12% 0px' }); // not a ratio threshold: a card taller than the screen may never reach one
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));

  // Mobile drawer: a native dialog, so focus trapping and Esc come with it. Links, the close button and the backdrop all close it.
  const drawer = document.getElementById('drawer');
  const menu = document.getElementById('menu');
  if (drawer && menu) {
    menu.addEventListener('click', () => drawer.showModal());
    drawer.addEventListener('click', e => { if (e.target === drawer || e.target.closest('a, button')) drawer.close(); });
    matchMedia('(min-width:901px)').addEventListener('change', e => { if (e.matches) drawer.close(); });
  }

  // Live previews: the iframe exists only between Launch and Close, and one runs at a time
  let closeLive = null;
  document.querySelectorAll('[data-live]').forEach(btn => btn.addEventListener('click', () => {
    const card = btn.closest('.product'), state = card.querySelector('.win-state');
    const wasLive = card.classList.contains('is-live');
    if (closeLive) closeLive();
    if (!wasLive) {
      const frame = document.createElement('iframe');
      frame.title = btn.dataset.title;
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
      frame.addEventListener('load', () => { card.classList.add('is-loaded'); state.textContent = 'Live'; });
      frame.src = btn.dataset.live;
      card.querySelector('.win-view').append(frame);
      card.classList.add('is-live');
      state.textContent = 'Loading…';
      btn.textContent = 'Close Live Preview';
      closeLive = () => {
        frame.remove();
        card.classList.remove('is-live', 'is-loaded');
        state.textContent = 'Screenshot';
        btn.textContent = 'Launch Live Interactive UI';
        closeLive = null;
      };
    }
    // the card changes height, so bring its window back into view
    if (wasLive) card.querySelector('.win').scrollIntoView({ block: 'center' });
    else card.scrollIntoView();
  }));

  // Copy email
  const copy = document.getElementById('copy');
  if (copy) copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(copy.dataset.email); copy.textContent = 'Copied'; }
    catch { copy.textContent = 'Copy failed'; }
    setTimeout(() => (copy.textContent = 'Copy'), 1800);
  });
})();
