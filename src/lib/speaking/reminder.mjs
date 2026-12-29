import { MAX_TRIES } from './format.mjs';

// "Nhắc nộp bài": who has not sent this week, and one friendly Vietnamese message per child (SPK-HW spec 6).
/** True when the child's class has an open week with a speaking task (the only case where "not sent" means anything). */
export function hasHomework(student, classes) {
  const wid = student?.current?.week_id;
  if (!wid) return false;
  const c = (classes || []).find(x => x.id === student.class_id);
  if (!c || c.current !== wid) return false;
  const w = (c.weeks || []).find(x => x.id === wid);
  return !!(w && w.opened_at && w.task);
}
/** The status key for the left list: "noweek" when there is nothing to hand in yet. */
export function statusKey(student, classes) {
  const st = student?.current?.status || "none";
  if (st !== "none") return st;
  return hasHomework(student, classes) ? "none" : "noweek";
}
/** Children still to remind: not paused, class has an open week with a task, nothing sent yet or a redo loop left open. */
export function waiting(students, classId, classes) {
  return (students || []).filter(s => !s.paused && (!classId || s.class_id === classId) && hasHomework(s, classes) && (!s.current || s.current.status === "none" || s.current.status === "loop_open"));
}
/** A child who started the redo loop and stopped half way ('' for everyone else). */
export function openLoopLine(student) {
  if (student?.current?.status !== 'loop_open') return '';
  const left = MAX_TRIES - (student.current.try_n || 0);
  return 'Con đang làm dở bài tuần này' + (left > 0 ? ' (còn ' + left + ' lượt).' : '.');
}
/** `origin` is e.g. https://felixbuilderhub.com; link_path already starts with /bai-noi/#. */
export function reminderMessage(student, origin) {
  const link = String(origin || '').replace(/\/$/, '') + student.link_path;
  const half = openLoopLine(student);
  if (half) return 'Chào ' + student.name + '! ' + half + ' Con mở link này để làm tiếp: ' + link + '\nCon nói thật tự nhiên, sai cũng không sao. Cố lên con!';
  return 'Chào ' + student.name + ', Coach Felix đang chờ bài nói tuần này của con nhé. '
    + 'Con mở link này để xem slide và gửi bài: ' + link + '\nCon nói thật tự nhiên, sai cũng không sao. Cố lên con!';
}
export function reminderAll(students, origin) {
  return students.map(s => reminderMessage(s, origin)).join('\n\n');
}
export const STATUS_VI = { noweek: 'Chưa có bài', none: 'Chưa nộp', sent: 'Mới nộp', marked: 'Đã chấm', unreadable: 'Không đọc được' };
export function statusLabel(status) { return STATUS_VI[status] || STATUS_VI.none; }
