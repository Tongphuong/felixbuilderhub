// "Nhắc nộp bài": who has not sent this week, and one friendly Vietnamese message per child (SPK-HW spec 6).
export function waiting(students, classId) {
  return (students || []).filter(s => !s.paused && (!classId || s.class_id === classId) && (!s.current || s.current.status === 'none'));
}
/** `origin` is e.g. https://felixbuilderhub.com; link_path already starts with /bai-noi/#. */
export function reminderMessage(student, origin) {
  const link = String(origin || '').replace(/\/$/, '') + student.link_path;
  return 'Chào ' + student.name + ', Coach Felix đang chờ bài nói tuần này của con nhé. '
    + 'Con mở link này để xem slide và gửi bài: ' + link + '\nCon nói thật tự nhiên, sai cũng không sao. Cố lên con!';
}
export function reminderAll(students, origin) {
  return students.map(s => reminderMessage(s, origin)).join('\n\n');
}
export const STATUS_VI = { none: 'Chưa nộp', sent: 'Mới nộp', marked: 'Đã chấm', unreadable: 'Không đọc được' };
export function statusLabel(status) { return STATUS_VI[status] || STATUS_VI.none; }
