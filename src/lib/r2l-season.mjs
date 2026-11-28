// Christmas 2026 season switch (R2L-XMAS-OSAD). Pure helpers; the DOM wiring is src/scripts/r2l-season.ts.
// The look is on from 1 Dec to 1 Jan inclusive, by the calendar date in Vietnam (UTC+7), same window the
// server uses for progress.christmas.active.
const VN_OFFSET_MS = 7 * 3600 * 1000;

/** "YYYY-MM-DD" for the Vietnam calendar date of `now` (ms since epoch, ISO string or Date). */
export function vietnamDate(now = Date.now()) {
  const ms = now instanceof Date ? now.getTime() : typeof now === 'string' ? Date.parse(now) : Number(now);
  if (!Number.isFinite(ms)) return '';
  return new Date(ms + VN_OFFSET_MS).toISOString().slice(0, 10);
}

/** True on the Vietnam dates 1 Dec .. 31 Dec, and 1 Jan. */
export function isChristmasSeason(now = Date.now()) {
  const d = vietnamDate(now);
  if (!d) return false;
  const [, month, day] = d.split('-').map(Number);
  return month === 12 || (month === 1 && day === 1);
}

/** Test seam: an injected global, never a URL parameter. Falls back to the real clock. */
export function seasonNow(win) {
  try {
    const seam = win && win.__R2L_SEASON_NOW__;
    if (seam !== undefined && seam !== null && Number.isFinite(typeof seam === 'string' ? Date.parse(seam) : Number(seam))) return seam;
  } catch { /* fall through */ }
  return Date.now();
}

/** Sets data-season="christmas" on <html> when the season is on; removes it otherwise. Returns the state. */
export function applySeason(win) {
  const doc = win && win.document;
  const on = isChristmasSeason(seasonNow(win));
  try {
    if (doc && doc.documentElement) {
      if (on) doc.documentElement.setAttribute('data-season', 'christmas');
      else doc.documentElement.removeAttribute('data-season');
    }
  } catch { /* decoration only */ }
  return on;
}
