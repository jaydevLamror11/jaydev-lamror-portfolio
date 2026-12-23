/* Personal photos & videos. Add files here and the section appears; while the list is empty it stays hidden.
   w and h are the file's pixel size: they shape the tile, so nothing is cropped and nothing jumps while loading.
     { src: 'media/football.jpg', w: 1600, h: 1067, alt: 'What the photo shows', caption: 'Optional line' },
     { src: 'media/goal.mp4', w: 1080, h: 1920, alt: 'What happens in the video', poster: 'media/goal.jpg' }, */
const PERSONAL_MEDIA = [
];

const PLAY_BADGE = '<span class="tile-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5Z"/></svg></span>';

/* Proof strips in index.html. Each thumbnail links to its file, so it still works without this script.
   For a video, point the link at the .mp4 and the <img> at a poster; the play badge is added here. */
document.querySelectorAll('[data-proof]').forEach(strip => {
  const shots = [...strip.querySelectorAll('.shot')];
  const items = shots.map(a => {
    const img = a.querySelector('img');
    return { src: a.getAttribute('href'), alt: img.alt, caption: a.parentNode.querySelector('b').textContent, poster: img.src };
  });
  shots.forEach((a, i) => {
    const video = MediaLightbox.isVideo(items[i]);
    a.setAttribute('aria-label', (video ? 'Play video: ' : 'View photo: ') + items[i].alt);
    if (video) a.insertAdjacentHTML('beforeend', PLAY_BADGE);
    a.onclick = e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // new tab or window, as with any link
      e.preventDefault();
      MediaLightbox.open(items, i);
    };
  });
});

(() => {
  if (!PERSONAL_MEDIA.length) return;
  const canPreview = () => matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.getElementById('gallery').append(...PERSONAL_MEDIA.map((item, i) => {
    const video = MediaLightbox.isVideo(item);
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'tile';
    tile.style.setProperty('--ar', item.w / item.h);
    tile.setAttribute('aria-label', (video ? 'Play video: ' : 'View photo: ') + item.alt);
    tile.onclick = () => MediaLightbox.open(PERSONAL_MEDIA, i);

    const el = document.createElement(video ? 'video' : 'img');
    if (video) {
      Object.assign(el, { muted: true, loop: true, playsInline: true, preload: 'metadata', tabIndex: -1 });
      if (item.poster) el.poster = item.poster;
      el.src = item.src + '#t=0.1'; // iOS paints no first frame without a start time
      tile.addEventListener('pointerenter', () => { if (canPreview()) el.play().catch(() => {}); });
      tile.addEventListener('pointerleave', () => { el.pause(); el.currentTime = 0.1; });
    } else {
      Object.assign(el, { alt: '', loading: 'lazy', decoding: 'async' });
      el.src = item.src;
    }
    tile.append(el);
    if (video) tile.insertAdjacentHTML('beforeend', PLAY_BADGE);
    return tile;
  }));
  document.getElementById('moments').hidden = false;
})();
