// Pure helpers for the Christmas home (R2L-XMAS-OSAD). Kept out of the .ts so tests import them directly.

const WEEKDAY_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

/** "2026-12-07" -> "Thứ Hai" (calendar date, no time zone); '' when the date is missing or malformed. */
export function weekdayVi(date) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
  if (!m) return '';
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  // reject rolled-over dates such as 2026-13-45
  if (Number.isNaN(day.getTime()) || day.getUTCMonth() !== +m[2] - 1 || day.getUTCDate() !== +m[3]) return '';
  return WEEKDAY_VI[day.getUTCDay()];
}

/** The task's mode: tag text on home + tip text on the homework page (contract texts_mode). */
export function homeworkMode(mode) {
  return mode === 'dub'
    ? { mode: 'dub', tag: 'Lồng tiếng', tip: 'Con xem video, rồi nói lại lời của bạn nhỏ trong truyện nhé.' }
    : { mode: 'retell', tag: 'Kể lại', tip: 'Con xem video, rồi kể lại truyện bằng lời của con nhé.' };
}

/** Door states from progress.christmas: open / today (the next door, when it is due) / closed. */
export function doorStates(christmas) {
  const today = String(christmas?.today_vn || '');
  const day = Number(today.slice(8, 10)) || 0, month = Number(today.slice(5, 7)) || 12;
  const maxToday = month === 12 ? Math.min(24, day) : 24;
  const open = new Set((Array.isArray(christmas?.doors_open) ? christmas.doors_open : []).filter(n => Number.isInteger(n)));
  const next = Number.isInteger(christmas?.next_door) ? christmas.next_door : null;
  return Array.from({ length: 24 }, (_, i) => {
    const n = i + 1;
    return { n, maxToday, state: open.has(n) ? 'open' : (n === next && n <= maxToday) ? 'today' : 'closed' };
  });
}

/** The home may open the lesson page or the homework page, same origin only. */
export function homeLinkAllowed(url, origin) {
  return url.origin === origin && (url.pathname === '/read2lead/lesson' || url.pathname === '/read2lead/homework');
}

/** localStorage key of the "prize seen" acknowledgement, per child. */
export const prizeSeenKey = code => 'r2l_xmas_prize_seen:' + String(code || '').toUpperCase();

/** The server's "no story for you right now" answer (generate-read2lead-pack 503/409). Home matches the same text. */
export const isNoStoryMessage = message => /^Chưa có truyện phù hợp/.test(String(message || ''));

/** Where a child goes when no story can be made: the library or home, never only "retry". */
export function noStoryLinks(code) {
  const q = code ? '?code=' + encodeURIComponent(code) : '';
  return [
    { text: 'Mở thư viện', href: '/read2lead/library' + q },
    { text: 'Về trang nhà', href: '/read2lead' + q },
  ];
}

/** Parent "Truyện đã đọc": a library story (pack_id "library:<id>") has no lesson to redo, so it links to the library story instead. */
export function libraryStoryHref(story) {
  const pack = String(story?.pack_id || '');
  if (!pack.startsWith('library:')) return '';
  const id = pack.slice('library:'.length);
  if (!id) return '';
  let code = '';
  try { code = new URL(String(story.lesson_path || ''), 'https://x.invalid').searchParams.get('code') || ''; } catch { code = ''; }
  return '/read2lead/library?story=' + encodeURIComponent(id) + (code ? '&code=' + encodeURIComponent(code) : '');
}
