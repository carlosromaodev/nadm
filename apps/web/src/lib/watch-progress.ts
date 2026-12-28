export interface WatchProgress { handle: string; contentId: string; mediaId: string; seconds: number; duration: number; updatedAt: string }
export function readWatchProgress(userId: string | null): WatchProgress | null {
  try {
    const value = JSON.parse(localStorage.getItem(`nadm.watch:${userId ?? 'visitor'}`) ?? 'null') as WatchProgress | null;
    if (!value || typeof value.handle !== 'string' || typeof value.contentId !== 'string' || typeof value.mediaId !== 'string' || !Number.isFinite(value.seconds) || !Number.isFinite(value.duration) || value.seconds < 0 || value.duration <= 0) return null;
    return value;
  } catch { return null; }
}
export function saveWatchProgress(userId: string | null, value: WatchProgress) {
  try { localStorage.setItem(`nadm.watch:${userId ?? 'visitor'}`, JSON.stringify(value)); } catch { /* Playback still works with storage disabled. */ }
}
