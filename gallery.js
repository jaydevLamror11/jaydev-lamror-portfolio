/* Personal photos & videos. Add files here and the section appears; while the list is empty it stays hidden.
   w and h are the file's pixel size: they shape the tile, so nothing is cropped and nothing jumps while loading.
     { src: 'media/football.jpg', w: 1600, h: 1067, alt: 'What the photo shows', caption: 'Optional line' },
     { src: 'media/goal.mp4', w: 1080, h: 1920, alt: 'What happens in the video', poster: 'media/goal.jpg' }, */
const PERSONAL_MEDIA = [
];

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
    if (video) tile.insertAdjacentHTML('beforeend', '<span class="tile-play" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5Z"/></svg></span>');
    return tile;
  }));
  document.getElementById('moments').hidden = false;
})();
