/**
Playback rate factor (relative to the master player's rate) for the FFmpeg-assisted preview, given how far it is behind the master (`diff` media seconds, negative if ahead).
Corrects gently and stops correcting once back in sync, so that it plays at exactly the selected rate (no time-stretching) most of the time.
Differences above 1s are handled by seeking instead.
*/
export function getPreviewRateFactor(diff: number, currentFactor: number, masterRate = 1) {
  // At high playback rates, the same wall-clock jitter becomes a bigger difference in media time, so use wall-clock seconds for the thresholds
  // (but scale by at most 3x, so that all thresholds stay below the 1s seek threshold)
  const wallDiff = diff / Math.min(3, Math.max(1, masterRate));
  if (wallDiff > 0.3) return 1.5;
  if (wallDiff < -0.3) return 0.75;
  if (wallDiff > 0.1) return 1.05;
  if (wallDiff < -0.1) return 0.95;
  // hysteresis: keep correcting until almost in sync, but stop if we overshoot
  if (Math.abs(wallDiff) >= 0.03 && (wallDiff > 0 ? currentFactor > 1 : currentFactor < 1)) return wallDiff > 0 ? 1.05 : 0.95;
  return 1;
}
