// Preview fix: paste at the very end of the main script block.
// These functions replace the earlier ones with the same names.

function getPooledVideo(clipId) {
  if (state.videoPool.has(clipId)) return state.videoPool.get(clipId);
  const clip = getClipById(clipId);
  if (!clip) return null;
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
  // Keep it inside the viewport: some mobile browsers won't decode off-screen video
  v.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;opacity:0.01;pointer-events:none;';
  // Repaint as soon as a frame arrives, instead of waiting on a timeout
  const repaint = () => {
    if (!state.isPlaying && !state.isExporting && state.step === 3) renderPreviewFrame(state.playheadTime);
  };
  ['loadeddata', 'seeked', 'error'].forEach((name) => v.addEventListener(name, repaint));
  v.src = clip.url;
  document.body.appendChild(v);
  state.videoPool.set(clipId, v);
  // Mobile browsers often load no picture until play() has been called once
  v.play().then(() => { if (!state.isPlaying && !state.isExporting) v.pause(); }).catch(() => {});
  return v;
}

function syncVideo(v, time, live) {
  if (!v || v.error) return;
  const target = Math.max(0, Math.min(time, (v.duration || time + 1) - 0.05));
  if (live && v.paused) v.play().catch(() => {});
  if (!live && !v.paused) v.pause();
  // Never start a new seek while one is running, or it may never finish
  if (!v.seeking && Math.abs(v.currentTime - target) > (live ? 0.35 : 0.08)) v.currentTime = target;
}

function renderPreviewFrame(t, canvas = document.getElementById('preview-canvas')) {
  const ctx = canvas.getContext('2d'), w = canvas.width, h = canvas.height;
  const errorBadge = document.getElementById('preview-error-badge');
  const seg = findActiveSegment(t);
  if (!seg) {
    ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, w, h);
    errorBadge.classList.add('hidden');
    return;
  }
  const badge = document.getElementById('preview-clip-badge');
  badge.classList.remove('hidden');
  badge.textContent = `Clip ${seg.index + 1} / ${state.timeline.length}`;

  const live = state.isPlaying || state.isExporting;
  const { item, index, localTime } = seg;
  const fadeOf = (it) => (it && it.transitionType !== 'cut' ? it.transitionDur : 0);
  const lead = fadeOf(state.timeline[index - 1]); // already shown during the fade in
  const next = state.timeline[index + 1];
  const fade = next ? Math.min(fadeOf(item), item.duration) : 0;
  const remaining = item.duration - localTime;

  const cur = getPooledVideo(item.clipId);
  const nxt = next && remaining < 1.5 ? getPooledVideo(next.clipId) : null;
  state.videoPool.forEach((v) => { if (v !== cur && v !== nxt && !v.paused) v.pause(); });

  errorBadge.classList.toggle('hidden', !(cur && cur.error));
  if (cur && cur.error) {
    errorBadge.textContent = `This browser can't play ${getClipById(item.clipId).name}. Convert it to H.264 MP4.`;
  }

  syncVideo(cur, item.startIn + lead + localTime, live);
  const fading = nxt && fade > 0 && remaining < fade;
  if (fading) syncVideo(nxt, next.startIn + fade - remaining, live);
  else if (nxt) syncVideo(nxt, next.startIn, false);

  // Keep the last good frame on screen until the new one is ready (no black flashes)
  if (!cur || cur.readyState < 2) return;
  ctx.fillStyle = '#09090b'; ctx.fillRect(0, 0, w, h);
  const p = fading && nxt.readyState >= 2 ? 1 - remaining / fade : 0;
  const zoom = item.transitionType === 'zoom' ? 1 + p * 0.12 : 1;
  drawCoverFrame(ctx, cur, w, h, item.cropX, item.cropY, 1, zoom);
  if (p > 0) drawCoverFrame(ctx, nxt, w, h, next.cropX, next.cropY, p, 1);
}
