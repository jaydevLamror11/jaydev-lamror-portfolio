/* Home page gallery, filled from media-list.js. The video and the photos share one queue.
   Whoever is first has the big tile; the next two wait in the small ones. When a turn ends, the next in line grows into
   the big tile, the others move up, and the one that left goes to the back. styles.css draws the movement from data-slot.
   Every tile is a link to its file that opens in lightbox.js. */
(() => {
  const root = document.getElementById('clips');
  if (!root || typeof MEDIA_LIST === 'undefined') return;

  const SHOWN = 3, HOLD = 3000; // tiles on screen; ms a photo stays in the big tile (a video stays until it ends)
  const MOVE = 1100;            // ms: the longest .tile transition in styles.css, delay included
  const grid = root.querySelector('.bento');
  const viewer = typeof MediaLightbox === 'undefined' ? null : MediaLightbox;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const slides = MEDIA_LIST.map(m => ({ ...m, alt: m.title, caption: [m.title, m.caption].filter(Boolean).join('. ') }));

  /* ---------- One tile per item, in list order ---------- */
  let order = MEDIA_LIST.map((m, i) => {
    const video = m.type === 'video', a = document.createElement('a'), label = document.createElement('span');
    const el = document.createElement(video ? 'video' : 'img');
    if (video) {
      // muted has to be set before src, or browsers refuse to autoplay
      Object.assign(el, { muted: true, defaultMuted: true, playsInline: true, autoplay: !i && !reduce.matches, preload: reduce.matches ? 'none' : 'auto', poster: m.poster || '', src: m.src });
      el.onended = () => advance();
      el.onplaying = () => loadRest();
      el.onerror = () => skip(el);
    } else el.alt = '';
    a.className = m.paper ? 'tile is-whole' : 'tile';
    if (m.paper) a.style.background = m.paper;
    a.dataset.slot = 'off';
    a.href = m.src;
    a.setAttribute('aria-label', `Open ${video ? 'video' : 'photo'}: ${m.title}`);
    label.textContent = m.title;
    a.append(el, label);
    a.onclick = e => {
      if (!viewer || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab or window, as with any link
      e.preventDefault();
      viewer.open(slides, i);
    };
    grid.append(a);
    return { a, el, video, src: m.src };
  });

  const place = leaving => {
    root.hidden = !order.length;
    grid.dataset.n = Math.min(order.length, SHOWN);
    order.forEach((t, i) => { t.a.dataset.slot = i < SHOWN ? i : t === leaving ? 'out' : 'off'; });
  };
  const load = t => { if (!t.video && !t.el.src) t.el.src = t.src; };
  const loadRest = () => order.forEach(load); // while the first turn runs, so nobody waits for a photo later
  const ready = async t => {
    if (t.video) return true;
    load(t);
    try { await t.el.decode(); return true; } catch { /* handled below */ }
    console.warn(`media-list.js: could not load ${t.src}`); // left out of the queue
    order = order.filter(o => o !== t);
    t.a.remove();
    return false;
  };

  /* ---------- Turns ---------- */
  let running = null, moving = false, timer = 0;
  const wait = () => { clearTimeout(timer); timer = setTimeout(advance, HOLD); };
  const skip = el => { if (running && !moving && order[0]?.el === el) wait(); }; // a video that will not play gets a photo's turn, showing its poster
  const takeTurn = () => {
    clearTimeout(timer);
    if (!running || moving || !order.length) return;
    const { video, el } = order[0];
    if (!video) { loadRest(); return wait(); }
    el.muted = true;
    el.play().catch(e => { if (e.name !== 'AbortError') skip(el); }); // AbortError is only our own pause()
  };
  const advance = async () => {
    if (moving) return;
    moving = true;
    while (order.length > SHOWN && !await ready(order[SHOWN])); // the one about to appear is fully loaded before anything moves
    const leaving = order[0];
    if (order.length > 1) {
      order.push(order.shift());
      place(leaving);
      if (document.activeElement === leaving.a) order[0].a.focus({ preventScroll: true });
      await new Promise(done => setTimeout(done, MOVE));
      place();
    }
    if (leaving.video) leaving.el.currentTime = 0; // waits its next turn on the first frame
    moving = false;
    takeTurn();
  };

  /* ---------- Run only while someone can see it ---------- */
  let inView = false, viewing = false;
  const sync = () => {
    const on = inView && !document.hidden && !viewing && !reduce.matches;
    if (on === running) return;
    running = on;
    if (on) return takeTurn();
    clearTimeout(timer);
    if (order[0]?.video) order[0].el.pause();
  };
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('lightbox', e => { viewing = e.detail.open; sync(); });
  reduce.addEventListener('change', sync);

  const fill = async () => { for (const t of order.slice(0, SHOWN)) if (!await ready(t)) { place(); return fill(); } };
  place();
  fill();
  if (order[0]?.video && !reduce.matches) order[0].el.play().catch(() => {}); // starts buffering; the real start is in takeTurn
  // a quarter of the gallery has to be in view, so nobody misses the start of the video
  new IntersectionObserver(([e]) => { inView = e.intersectionRatio >= .25; sync(); }, { threshold: .25 }).observe(grid);
})();
