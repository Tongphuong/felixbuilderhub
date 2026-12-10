// Pure helpers for the kid homework page (R2L-XMAS-OSAD). No DOM here, so tests import them directly.
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const VIDEO_BITS_PER_SECOND = 1_000_000;   // about 1 Mbps, 480p: ~7.5 MB a minute
export const AUDIO_BITS_PER_SECOND = 64_000;
export const MAX_RECORD_SECONDS = 300;

const VIETNAMESE = /[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

/** The first container the browser can record: webm where supported (Chrome, Firefox), mp4 on Safari. */
export function pickRecorderMime(Recorder) {
  const candidates = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4'];
  if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return '';
  return candidates.find((type) => { try { return Recorder.isTypeSupported(type); } catch { return false; } }) || '';
}

export const extensionFor = (type) => (/mp4|quicktime/i.test(String(type)) ? 'mp4' : 'webm');

/** VID-1: the type sent as the raw upload's Content-Type. An empty or odd blob.type (iOS) falls back to the file extension. */
export function uploadContentType(blob, name = '') {
  const type = String(blob?.type || '').split(';')[0].trim().toLowerCase();
  if (/^video\/(mp4|webm|quicktime)$/.test(type)) return type;
  const ext = /\.([a-z0-9]+)$/i.exec(String(name))?.[1]?.toLowerCase();
  return ext === 'mov' ? 'video/quicktime' : ext === 'webm' ? 'video/webm' : 'video/mp4';
}

/** VID-1: the upload address; the raw video is the request body, the rest rides in the query. */
export function homeworkUploadUrl({ code, taskId, replace = false }) {
  const query = new URLSearchParams({ code: String(code), task_id: String(taskId) });
  if (replace) query.set('replace', '1');
  return '/api/read2lead-homework-submit?' + query.toString();
}

/** Size check BEFORE uploading a picked file. Returns a Vietnamese message, or '' when it is fine. */
export function fileProblem(file, max = MAX_VIDEO_BYTES) {
  if (!file || !file.size) return 'Video này đang trống. Con quay lại hoặc chọn video khác nhé.';
  if (file.size > max) return 'Video lớn hơn 80 MB. Con chọn video ngắn hơn, hoặc nhờ ba mẹ quay lại khoảng 1 phút nhé.';
  const type = String(file.type || '').split(';')[0].trim().toLowerCase();
  if (type && !/^video\/(mp4|webm|quicktime)$/.test(type)) return 'Con hãy chọn video MP4, WebM hoặc MOV nhé.';
  return '';
}

export const formatDuration = (seconds) => {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

/** Vietnamese-only messages: a server message is shown only when it is Vietnamese; the gateway's 409/503 carry none. */
export function submitErrorVi(status, body) {
  const message = body && typeof body.message === 'string' && VIETNAMESE.test(body.message) ? body.message : '';
  if (message) return message;
  if (status === 409 || status === 503 || body?.error === 'account_changed_retry' || body?.error === 'account_transaction_unavailable') return 'Mạng đang bận một chút. Con bấm “Gửi lại” nhé, video của con vẫn còn đây.';
  if (status === 413) return 'Video lớn hơn 80 MB. Con quay ngắn hơn hoặc chọn video nhẹ hơn nhé.';
  if (status === 415) return 'Con hãy chọn video MP4, WebM hoặc MOV nhé.';
  if (status === 429) return 'Con thử lại sau ít phút nhé.';
  if (status === 403) return 'Bài này chưa được giao cho con. Con về trang nhà xem nhé.';
  return 'Chưa gửi được bài. Con bấm “Gửi lại” nhé, video của con vẫn còn đây.';
}

/** What the page does with the video preflight (Range 0-0) answer. */
export function videoProblem(status, body) {
  if (status === 404) return { kind: 'missing', message: 'Chưa có video cho bài này.' };
  if (status === 403) return { kind: 'not-assigned', message: 'Bài này chưa được giao cho con.' };
  if (status >= 200 && status < 300) return null;
  const message = body && typeof body.message === 'string' && VIETNAMESE.test(body.message) ? body.message : 'Chưa mở được video. Con thử lại nhé.';
  return { kind: 'error', message };
}

/** The line under the door card after a hand-in: "Lịch Giáng sinh: N / 24 cửa. Đủ 24 cửa được mũ Giáng sinh." */
export const doorLine = (christmas) => 'Lịch Giáng sinh: ' + ((christmas && christmas.doors_open && christmas.doors_open.length) || 0) + ' / 24 cửa. Đủ 24 cửa được mũ Giáng sinh.';
