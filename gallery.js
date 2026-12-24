/* Proof thumbnails that open in the viewer. Each one is a link to its file, so it still opens if lightbox.js did not load. */
(() => {
  const viewer = typeof MediaLightbox === 'undefined' ? null : MediaLightbox;
  /* ---------- Proof strips: for a video, point the link at the .mp4 and the <img> at a poster; the play badge is added here ---------- */
  const PLAY_BADGE = '<span class="tile-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5Z"/></svg></span>';
  document.querySelectorAll('[data-proof]').forEach(strip => {
    const shots = [...strip.querySelectorAll('.shot')];
    const items = shots.map(a => {
      const img = a.querySelector('img');
      return { src: a.getAttribute('href'), alt: img.alt, caption: a.parentNode.querySelector('b').textContent, poster: img.src };
    });
    shots.forEach((a, i) => {
      const video = viewer?.isVideo(items[i]);
      a.setAttribute('aria-label', (video ? 'Play video: ' : 'View photo: ') + items[i].alt);
      if (video) a.insertAdjacentHTML('beforeend', PLAY_BADGE);
      a.onclick = e => {
        if (!viewer || e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab or window, as with any link
        e.preventDefault();
        viewer.open(items, i);
      };
    });
  });
})();
