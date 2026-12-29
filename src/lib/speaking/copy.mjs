// Words on the child page (SPK-HW spec 5, SPK-LOOP spec 5). Every word is warm Vietnamese for every class;
// checks, fixes and transcripts arrive from the server in English.
import { dayVi, lengthWords } from './format.mjs';

const talk = {
  lang: 'vi', brand: 'Talk Lab',
  tabs: { week: 'Bài tuần này', lessons: 'Bài học', recs: 'Bài đã nộp' },
  lastFix: 'Coach Felix dặn con lần trước',
  steps: 'Các bước gợi ý',
  record: 'Bắt đầu quay', recordAudio: 'Bắt đầu ghi âm', stop: 'Dừng', stopNote: n => 'Tự dừng sau ' + n,
  recordNote: 'Con quay lại bao nhiêu lần cũng được',
  pickFile: 'Chọn video có sẵn', pickAudio: 'Chọn file có sẵn',
  sent: 'Đã gửi', sentNote: 'Coach Felix sẽ xem và nhắn lại cho con.',
  again: 'Quay lại bài khác',
  review: 'Con xem lại và tự kiểm tra', reviewNote: 'Video chỉ có Coach Felix xem', reviewNoteAudio: 'Bài nói chỉ có Coach Felix nghe',
  send: 'Gửi cho Coach Felix', retake: 'Quay lần nữa', retakeAudio: 'Thu lần nữa', resend: 'Gửi lại', cancel: 'Dừng gửi',
  sending: 'Đang gửi bài…',
  good: 'Điều con làm tốt', fix: 'Điều con sửa lần sau',
  marked: 'Coach Felix đã chấm bài của con',
  level: { not_yet: 'Chưa', with_help: 'Có giúp', alone: 'Tự làm' }, levelLabel: 'Con kể được câu chuyện có bước ngoặt',
  correct: n => 'Câu đúng: ' + n + '/10', weakest: { flow: 'Mạch nói', grammar: 'Ngữ pháp', words: 'Từ vựng', sound: 'Phát âm' }, weakestLabel: 'Phần con cần luyện nhất',
  band: 'Band',
  noTask: 'Tuần này chưa có bài nói mới. Con xem lại slide ở mục Bài học nhé.', toLessons: 'Xem Bài học',
  lessonsTitle: 'Bài học', noLessons: 'Chưa có slide nào. Con quay lại sau nhé.', slidesCount: n => n + ' slide',
  notReady: 'Slide chưa có. Con quay lại sau nhé.',
  recsTitle: 'Bài đã nộp', noRecs: 'Con chưa nộp bài nào. Bài đầu tiên sẽ hiện ở đây.', note: 'Lời nhắn của Coach Felix', notMarked: 'Coach Felix chưa chấm.',
  close: 'Đóng', prev: 'Slide trước', next: 'Slide sau', retry: 'Thử lại', slideFail: 'Slide này chưa mở được.',
  loading: 'Đang mở bài của con…',
  due: (task) => (task.media === 'audio' ? 'Thu âm ' : 'Quay video ') + lengthWords(task.max_s, 'vi') + '. Nộp trước ' + dayVi(task.due) + '.',
  week: 'Tuần', lastTime: s => 'Lần trước con nói ' + s,
  leaveAsk: 'Con chưa gửi bài. Rời đi thì bài sẽ mất. Con muốn làm gì?', leaveStay: 'Ở lại', leaveGo: 'Rời đi',
  prep: 'Con đang xem trước. Chỉ mình con thấy hình này.',
};
// IELTS is Vietnamese too (SPK-LOOP, Phương 2026-12-29); only its brand, its marking words and its counting differ.
const ielts = {
  ...talk, brand: 'IELTS Loop',
  level: { not_yet: 'Chưa', with_help: 'Có giúp', alone: 'Tự làm' }, levelLabel: 'Mức độ',
};
export const COPY = { talk, ielts };
export const copyFor = kind => (kind === 'ielts' ? ielts : talk);

// Vietnamese in both looks: broken link, mic/camera trouble, network, upload errors.
export const VI = {
  noToken: 'Con mở lại link Coach Felix gửi nhé.',
  linkInvalid: 'Link này chưa mở được. Con nhờ Coach Felix gửi link mới nhé.',
  linkPaused: 'Link này đang tạm nghỉ. Con nhắn Coach Felix nhé.',
  offline: 'Mạng đang chậm hoặc mất kết nối. Con thử lại nhé.',
  storage: 'Bài học đang được sửa. Con quay lại sau một lát nhé.',
  retry: 'Thử lại',
  inAppTitle: 'Mở bằng Safari hoặc Chrome',
  inAppText: 'Trong Zalo hoặc Facebook, máy có thể không cho dùng micro và camera. Con bấm nút bên dưới để chép link, rồi dán vào Safari hoặc Chrome nhé.',
  copyLink: 'Chép link', copied: 'Đã chép link',
  noMicApi: 'Máy này chưa cho quay trực tiếp. Con chọn một file đã quay sẵn nhé.',
  permTitle: 'Máy chưa cho dùng micro hoặc camera',
  permHelp: 'Con bấm biểu tượng ổ khóa cạnh địa chỉ trang, chọn cho phép micro và camera, rồi thử lại.',
  permWait: "Con bấm Cho phép để bắt đầu nhé.", permBack: "Hủy bỏ",
  noDevice: 'Máy không thấy micro hoặc camera. Con cắm lại hoặc chọn một file đã quay sẵn nhé.',
  pickFile: 'Chọn file có sẵn',
  silent: 'Máy chưa nghe thấy tiếng. Con kiểm tra micro nhé.',
  wrongType: 'File này không gửi được. Con chọn video hoặc file ghi âm nhé.',
  wrongTypeAudio: 'File này không gửi được. Con chọn file ghi âm nhé.',
  tooBig: 'File lớn quá. Con quay ngắn hơn hoặc chọn file nhỏ hơn nhé.',
  empty: 'Bài ghi đang trống. Con quay lại nhé.',
  uploadLost: 'Mạng bị gián đoạn. Bài của con vẫn còn đây, con bấm Gửi lại nhé.',
  uploadFail: 'Chưa gửi được. Bài của con vẫn còn đây, con bấm Gửi lại nhé.',
  already: 'Coach Felix đã chấm bài này rồi nên con không gửi lại được nữa.',
  recErr: 'Chưa ghi được. Con thử lại hoặc chọn file có sẵn nhé.',
  sentOk: 'Đã gửi bài cho Coach Felix!',
  cantPlay: 'Chưa mở được bài này. Con thử lại sau nhé.',
};
