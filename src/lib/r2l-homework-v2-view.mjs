// Pure render/state helpers for Homework v2 (R2L-HOMEWORK-V2-R1, lane U). No DOM here, so node --test imports it.
// Shapes follow SPEC_R2L_HOMEWORK_V2 section 3 (log endpoint, home card, admin submissions).

export const MARK_SEEN_KEY = 'r2l_hw_mark_seen';
export const MAX_DIAMONDS = 100;
export const MAX_NOTE = 200;
export const QUICK_DIAMONDS = [5, 10, 20, 30];
export const QUICK_NOTES = ['Giọng rõ lắm!', 'Nói to hơn nhé', 'Kể đủ ý, giỏi!'];
export const LOG_RETRY_VI = 'Chưa mở được các tuần trước. Con bấm "Thử lại" nhé.';
export const MODE_VI = { dub: 'Lồng tiếng', retell: 'Kể lại' };
const WEEKDAY_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const vnDate = (iso) => {
  const ms = Date.parse(String(iso || ''));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 7 * 3600 * 1000);   // Vietnam is UTC+7 all year; read the UTC fields of the shifted date
};
/** "2026-12-01T03:00:00Z" -> "1/12" (Vietnam date); '' when unreadable. */
export const shortDate = (iso) => { const d = vnDate(iso); return d ? d.getUTCDate() + '/' + (d.getUTCMonth() + 1) : ''; };
/** -> "Thứ Bảy 6/12, 19:42"; '' when unreadable. */
export function submittedLabel(iso) {
  const d = vnDate(iso); if (!d) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return WEEKDAY_VI[d.getUTCDay()] + ' ' + d.getUTCDate() + '/' + (d.getUTCMonth() + 1) + ', ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes());
}

// ---- one-time celebration (AC8) ----
const readSeen = (store) => {
  try {
    const raw = store && store.getItem(MARK_SEEN_KEY);
    const value = raw ? JSON.parse(raw) : {};
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return null; }   // storage unavailable: caller falls back to the per-page-load set
};

/** The key of this mark: sub_id + marked_at. '' when the card is not a marked one. */
export function celebrationKey(hw) {
  if (!hw || hw.status !== 'marked' || !hw.mark || !hw.sub_id) return '';
  return String(hw.sub_id) + '|' + String(hw.mark.marked_at || '');
}

/** Show the celebration? True once per sub_id + marked_at; a changed mark shows again. If storage throws, at most once per page load. */
export function celebrationDue(hw, store, session) {
  const key = celebrationKey(hw);
  if (!key) return false;
  if (session && session.has(key)) return false;
  const seen = readSeen(store);
  if (!seen) return true;
  return seen[String(hw.sub_id)] !== String(hw.mark.marked_at || '');
}

/** Record that the celebration was shown/closed. Never throws. */
export function celebrationSeen(hw, store, session) {
  const key = celebrationKey(hw);
  if (!key) return;
  if (session) session.add(key);
  try {
    const seen = readSeen(store) || {};
    seen[String(hw.sub_id)] = String(hw.mark.marked_at || '');
    const ids = Object.keys(seen);
    for (const id of ids.slice(0, Math.max(0, ids.length - 50))) delete seen[id];   // keep the newest 50
    store.setItem(MARK_SEEN_KEY, JSON.stringify(seen));
  } catch { /* storage blocked: the session set above still stops a repeat in this page load */ }
}

/**
 * Open the celebration box and wire its one close button (and Escape). The close ALWAYS hides the box, even when
 * localStorage throws (AC8, "no dead end"). Returns the close function.
 */
export function openCelebration({ box, closeBtn, doc, hw, store, session }) {
  const onKey = (event) => { if (event && event.key === 'Escape') close(); };
  function close() {
    box.hidden = true;
    try { doc.removeEventListener('keydown', onKey); } catch { /* ignore */ }
    try { celebrationSeen(hw, store, session); } catch { /* ignore */ }
  }
  closeBtn.onclick = close;
  doc.addEventListener('keydown', onKey);
  box.hidden = false;
  return close;
}

// ---- kid / parent log ----
const diamondsOf = (mark) => Math.max(0, Math.round(Number(mark && mark.diamonds) || 0));

/** One row per week for the kid and parent screens. The current week (its task id) is excluded: it has its own card. */
export function logRows(weeks, currentTaskId) {
  const list = Array.isArray(weeks) ? weeks : [];
  return list.filter((w) => w && (!currentTaskId || String(w.task_id) !== String(currentTaskId))).map((w) => {
    const sent = w.status === 'submitted' || w.status === 'marked';
    const mode = MODE_VI[w.mode] || MODE_VI.retell;
    return {
      taskId: String(w.task_id || ''),
      subId: w.sub_id ? String(w.sub_id) : '',
      date: shortDate(w.assigned_at),
      title: String(w.title || w.story_key || ''),
      status: w.status === 'marked' ? 'marked' : sent ? 'submitted' : 'missed',
      pill: sent ? '✓ Đã nộp · ' + mode : '⭕ Chưa nộp',
      diamonds: w.status === 'marked' ? diamondsOf(w.mark) : null,
      note: w.status === 'marked' && w.mark && String(w.mark.note || '').trim() ? String(w.mark.note).trim() : '',
      hasVideo: sent,
    };
  });
}

/** "3/4 tuần đã nộp" and the diamonds total. Uses the server totals when they are numbers, else counts the weeks. */
export function logSummary(weeks, totals) {
  const list = Array.isArray(weeks) ? weeks : [];
  const sentCount = list.filter((w) => w && (w.status === 'submitted' || w.status === 'marked')).length;
  const sumDiamonds = list.reduce((n, w) => n + (w && w.status === 'marked' ? diamondsOf(w.mark) : 0), 0);
  const num = (v, fallback) => (v !== null && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : fallback);
  return { weeks: num(totals && totals.weeks, list.length), submitted: sentCount, diamonds: num(totals && totals.diamonds, sumDiamonds) };
}

/** The diamond balance as text ("355"), or '' when the server sent no usable number (the chip then stays hidden). */
export function walletText(value) {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return '';
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? String(Math.round(n)) : '';
}

/** The states of the "Bài tuần này" card, from the home card (homework_today). */
export function weekCardState(hw) {
  if (!hw) return 'none';
  if (hw.status === 'marked') return 'marked';
  if (hw.status === 'submitted') return 'submitted';
  return 'todo';
}

/** Marked-card text: the diamonds and the note. */
export function markedView(hw) {
  const mark = (hw && hw.mark) || {};
  return { diamonds: diamondsOf(mark), note: String(mark.note || '').trim() };
}

// ---- admin marking ----
/** Whole number 0..100 from a text box, or null. */
export function parseDiamonds(text) {
  const s = String(text ?? '').trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 0 && n <= MAX_DIAMONDS ? n : null;
}
export const noteProblem = (text) => (String(text ?? '').trim().length > MAX_NOTE ? 'Nhận xét tối đa ' + MAX_NOTE + ' ký tự.' : '');

/**
 * Split one week into the marking queues. `submissions` are the rows of GET osad-submissions (each has task_id, code, mark|null),
 * `students` is [{code, student_name}]. "Chưa nộp" = every class student without a submission for this task.
 * unmarked: oldest first (the order Phương works through); marked: newest first; notSubmitted: class order.
 */
export function markingQueue({ submissions, students, taskId, codes }) {
  const rows = (Array.isArray(submissions) ? submissions : []).filter((s) => s && String(s.task_id) === String(taskId));
  const unmarked = rows.filter((s) => !s.mark).sort((a, b) => String(a.submitted_at).localeCompare(String(b.submitted_at)));
  const marked = rows.filter((s) => s.mark).sort((a, b) => String(b.submitted_at).localeCompare(String(a.submitted_at)));
  const sent = new Set(rows.map((s) => String(s.code)));
  // Only kids who were given THIS week (the assignment's `codes`) can be "chưa nộp"; a kid who joined later is not listed.
  // `codes` undefined (an older server) falls back to the whole class.
  const given = Array.isArray(codes) ? new Set(codes.map((c) => String(c).toUpperCase())) : null;
  const notSubmitted = (Array.isArray(students) ? students : []).filter((s) => s && !sent.has(String(s.code)) && (!given || given.has(String(s.code).toUpperCase())));
  return { unmarked, marked, notSubmitted };
}

/** After saving `currentId`, the next video to open: the following unmarked row, else any other unmarked one, else null (all done). */
export function nextUnmarked(queueUnmarked, currentId) {
  const list = (Array.isArray(queueUnmarked) ? queueUnmarked : []).filter((s) => s && !s.mark);
  const at = list.findIndex((s) => s.id === currentId);
  const rest = list.filter((s) => s.id !== currentId);
  if (!rest.length) return null;
  return at >= 0 && at < list.length - 1 ? list[at + 1] : rest[0];
}

/** Week chooser: newest first. */
export function weekOptions(assignments, titleOf) {
  return (Array.isArray(assignments) ? assignments : []).map((a) => ({
    taskId: String(a.task_id),
    date: shortDate(a.assigned_at),
    title: String((titleOf && titleOf(a)) || a.title || a.story_key || ''),
    mode: MODE_VI[a.mode] || MODE_VI.retell,
    due: /^\d{4}-\d{2}-\d{2}$/.test(String(a.due_date || '')) ? WEEKDAY_VI[new Date(a.due_date + 'T00:00:00Z').getUTCDay()] : '',
  }));
}
