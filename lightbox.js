/* MediaLightbox: one shared viewer for images and videos.
     MediaLightbox.open(items, index)   item = { src, alt, caption?, poster?, type? }
     MediaLightbox.close()
   type is 'video' or 'image'; left out, it comes from the file extension.
   Fires a 'lightbox' event on document ({ detail: { open } }); space.js pauses on it. */
const MediaLightbox = (() => {
  const isVideo = item => item.type ? item.type === 'video' : /\.(mp4|webm|mov|m4v)([?#]|$)/i.test(item.src);
  const pauseAll = except => document.querySelectorAll('video').forEach(v => { if (v !== except) v.pause(); });

  // one video at a time, page-wide ('play' does not bubble, so listen on capture)
  document.addEventListener('play', e => pauseAll(e.target), true);

  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const dialog = document.createElement('dialog');
  dialog.className = 'lb';
  dialog.setAttribute('aria-label', 'Media viewer');
  dialog.innerHTML = `
    <button class="lb-btn lb-close" type="button" aria-label="Close">${icon('M6 6l12 12M18 6 6 18')}</button>
    <div class="lb-stage"></div>
    <button class="lb-btn lb-prev" type="button" aria-label="Previous">${icon('M15 5l-7 7 7 7')}</button>
    <button class="lb-btn lb-next" type="button" aria-label="Next">${icon('M9 5l7 7-7 7')}</button>
    <p class="lb-cap" aria-live="polite"><span></span><span class="mono"></span></p>`;
  document.body.append(dialog);
  const [stage, prev, next, cap, count] = ['.lb-stage', '.lb-prev', '.lb-next', '.lb-cap span', '.lb-cap .mono'].map(s => dialog.querySelector(s));

  let items = [], at = 0;

  const clear = () => {
    const v = stage.querySelector('video');
    if (v) { v.pause(); v.removeAttribute('src'); v.load(); } // stops the download too
    stage.replaceChildren();
  };

  const show = (i, play) => {
    clear();
    at = (i + items.length) % items.length;
    const item = items[at], video = isVideo(item);
    const el = document.createElement(video ? 'video' : 'img');
    if (video) {
      Object.assign(el, { controls: true, playsInline: true, preload: 'metadata' });
      if (item.poster) el.poster = item.poster;
      el.setAttribute('aria-label', item.alt);
    } else el.alt = item.alt;
    el.onerror = () => {
      if (!el.isConnected) return;
      const p = document.createElement('p');
      p.textContent = `This ${video ? 'video' : 'photo'} could not be loaded.`;
      stage.replaceChildren(p);
    };
    el.src = item.src;
    stage.append(el);
    cap.textContent = item.caption || '';
    count.textContent = items.length > 1 ? `${at + 1} / ${items.length}` : '';
    if (video && play) el.play().catch(() => {}); // blocked autoplay: the controls are right there
  };

  const open = (list, index = 0) => {
    if (!list.length) return;
    items = list;
    pauseAll();
    prev.hidden = next.hidden = list.length < 2;
    if (!dialog.open) dialog.showModal();
    document.dispatchEvent(new CustomEvent('lightbox', { detail: { open: true } }));
    show(index, true);
  };
  const close = () => dialog.close();

  prev.onclick = () => show(at - 1);
  next.onclick = () => show(at + 1);
  dialog.querySelector('.lb-close').onclick = close;
  dialog.addEventListener('click', e => { if (e.target === dialog || e.target === stage) close(); });
  dialog.addEventListener('keydown', e => {
    if (items.length < 2 || e.target.tagName === 'VIDEO') return; // a focused video keeps its own arrow-key seeking
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
  });
  // 'close' also covers Esc; the browser returns focus to whatever opened the dialog
  dialog.addEventListener('close', () => {
    clear();
    pauseAll();
    document.dispatchEvent(new CustomEvent('lightbox', { detail: { open: false } }));
  });

  return { open, close, isVideo };
})();
