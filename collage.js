/* Home page collage, filled from media-list.js. It runs by itself, one thing at a time:
   the video plays to its end and holds its last frame, then the photos change one after another, then the video plays again.
   Every tile is a link to its file that opens in lightbox.js. */
(() => {
  const root = document.getElementById('clips');
  if (!root || typeof MEDIA_LIST === 'undefined') return;

  const TILES = 2, FADE = 800, HOLD = 2200; // photo tiles; ms: how long a photo takes to fade in, and the wait before the next one
  const grid = root.querySelector('.bento');
  const viewer = typeof MediaLightbox === 'undefined' ? null : MediaLightbox;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const slides = MEDIA_LIST.map(m => ({ ...m, alt: m.title, caption: [m.title, m.caption].filter(Boolean).join('. ') }));

  const addTile = (...layers) => {
    const a = document.createElement('a'), label = document.createElement('span');
    a.className = 'tile';
    a.append(...layers, label);
    grid.append(a);
    const tile = {
      a, layers, label,
      set(m) {
        tile.item = m;
        a.href = m.src;
        a.setAttribute('aria-label', `Open ${m.type === 'video' ? 'video' : 'photo'}: ${m.title}`);
        label.textContent = m.title;
      },
    };
    a.onclick = e => {
      if (!viewer || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab or window, as with any link
      e.preventDefault();
      viewer.open(slides, MEDIA_LIST.indexOf(tile.item));
    };
    return tile;
  };

  /* ---------- Big tile ---------- */
  const clip = MEDIA_LIST.find(m => m.type === 'video'); // shortcut: more videos only show in the viewer, give them tiles if there are ever two
  const video = clip && document.createElement('video');
  if (video) {
    // muted has to be set before src, or browsers refuse to autoplay
    Object.assign(video, { muted: true, defaultMuted: true, playsInline: true, autoplay: !reduce.matches, preload: reduce.matches ? 'none' : 'auto', poster: clip.poster || '', src: clip.src });
    addTile(video).set(clip);
  }

  /* ---------- Photo tiles ---------- */
  // `waiting` holds the photos that are not on screen, longest wait first. Tiles only take from it, so no photo is ever in two tiles.
  const waiting = MEDIA_LIST.filter(m => m.type !== 'video');
  const tiles = waiting.slice(0, TILES).map(() => addTile(new Image(), new Image()));

  const change = async tile => {
    if (tile.busy || !waiting.length) return;
    tile.busy = true;
    const [next, now] = tile.layers, old = tile.item, m = waiting.shift();
    next.alt = '';
    next.src = m.src;
    next.style.objectPosition = m.focus || '';
    try {
      await next.decode(); // fully ready before it shows, so nothing flickers
      tile.set(m);
      now.after(next); // on top of the current photo, which stays solid underneath
      if (old) await next.animate({ opacity: [0, 1], transform: ['scale(1.04)', 'none'] }, { duration: FADE, easing: 'ease-out' }).finished;
      tile.layers.reverse();
      if (old) waiting.push(old); // only now is it really off screen
    } catch {
      console.warn(`media-list.js: could not load ${m.src}`); // left out of the rotation
      tile.busy = false;
      if (!old) waiting.length ? change(tile) : tile.a.remove();
      return;
    }
    tile.busy = false;
  };

  /* ---------- Take turns: video, then photos ---------- */
  let running = null, photosTurn = !video, left = 0, turn = 0, timer = 0; // left = photo changes still to come before the video plays again
  const wait = ms => { clearTimeout(timer); timer = setTimeout(step, ms); };
  const step = async () => {
    if (video && !left) { photosTurn = false; return play(); }
    left--;
    await change(tiles[turn++ % tiles.length]);
    if (running) wait(HOLD);
  };
  const startPhotos = ms => {
    if (photosTurn) return;
    photosTurn = true;
    left = waiting.length; // every photo that is not on screen gets one turn
    if (running) wait(ms);
  };
  const play = () => {
    video.muted = true;
    // refused (iPhone low power mode) or broken file: the poster stays and the photos carry on. AbortError is only our own pause().
    video.play().catch(e => { if (running && e.name !== 'AbortError') startPhotos(HOLD); });
  };
  if (video) {
    video.onended = () => startPhotos(0);
    // fetch the photos while the video plays, so the first one is ready the moment it ends
    video.addEventListener('playing', () => { for (const m of waiting) (m.ahead = new Image()).src = m.src; }, { once: true });
    video.onerror = () => startPhotos(HOLD);
  }

  /* ---------- Run only while someone can see it ---------- */
  let inView = false, viewing = false;
  const sync = () => {
    const on = inView && !document.hidden && !viewing && !reduce.matches;
    if (on === running) return;
    running = on;
    clearTimeout(timer);
    if (!on) video?.pause();
    else if (photosTurn) wait(HOLD);
    else play();
  };
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('lightbox', e => { viewing = e.detail.open; sync(); });
  reduce.addEventListener('change', sync);

  root.hidden = !grid.children.length;
  tiles.forEach(change);
  if (video && !reduce.matches) play();
  // a quarter of the collage has to be in view, so nobody misses the start of the video
  new IntersectionObserver(([e]) => { inView = e.intersectionRatio >= .25; sync(); }, { threshold: .25 }).observe(grid);
})();
