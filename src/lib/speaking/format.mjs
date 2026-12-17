// Pure helpers for the speaking-homework screens (SPK-HW). No DOM, no network: tested in node.
const WD_VI = ['Chủ nhật', 'thứ Hai', 'thứ Ba', 'thứ Tư', 'thứ Năm', 'thứ Sáu', 'thứ Bảy'];
const WD_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 72 -> "1:12". Bad input -> "0:00". */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

/** 'YYYY-MM-DD' -> {y,m,d,wd} or null. */
export function parseDay(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || ''));
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return { y, m: mo, d, wd: date.getUTCDay() };
}

/** "Chủ nhật, 10/1" */
export function dayVi(text) {
  const p = parseDay(text);
  return p ? WD_VI[p.wd] + ', ' + p.d + '/' + p.m : '';
}
/** "Sunday, 27 Dec" */
export function dayEn(text) {
  const p = parseDay(text);
  return p ? WD_EN[p.wd] + ', ' + p.d + ' ' + MON_EN[p.m - 1] : '';
}

/** ISO timestamp -> Vietnam wall clock "20:14, thứ Bảy 10/1" (UTC+7, no DST). */
export function whenVi(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const v = new Date(t + 7 * 3600 * 1000);
  const hh = String(v.getUTCHours()).padStart(2, '0'), mm = String(v.getUTCMinutes()).padStart(2, '0');
  return hh + ':' + mm + ', ' + WD_VI[v.getUTCDay()] + ' ' + v.getUTCDate() + '/' + (v.getUTCMonth() + 1);
}
export function whenEn(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const v = new Date(t + 7 * 3600 * 1000);
  return WD_EN[v.getUTCDay()].slice(0, 3) + ' ' + v.getUTCDate() + ' ' + MON_EN[v.getUTCMonth()] + ', ' + String(v.getUTCHours()).padStart(2, '0') + ':' + String(v.getUTCMinutes()).padStart(2, '0');
}

/** 60 -> "60 giây", 90 -> "1 phút 30 giây" / "90 seconds"... */
export function lengthWords(seconds, lang) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (lang === 'en') {
    if (s % 60 === 0 && s >= 60) return s / 60 === 1 ? '1 minute' : s / 60 + ' minutes';
    return s + ' seconds';
  }
  if (s >= 120 && s % 60 === 0) return s / 60 + ' phút';
  if (s > 120) return Math.floor(s / 60) + ' phút ' + (s % 60) + ' giây';
  return s + ' giây';
}

/** Strip parameters: "video/webm;codecs=vp8,opus" -> "video/webm". */
export function baseType(type) {
  return String(type || '').split(';')[0].trim().toLowerCase();
}

const BY_EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4a: 'audio/x-m4a', aac: 'audio/aac', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg' };
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg'];
export const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

/** The Content-Type to send: the blob's own type, else a guess from the file name. '' when unknown. */
export function uploadType(type, fileName) {
  const t = baseType(type);
  if (t) return t;
  const ext = /\.([a-z0-9]+)$/i.exec(String(fileName || ''));
  return ext ? BY_EXT[ext[1].toLowerCase()] || '' : '';
}

/** Mirrors the server rule: audio tasks take audio/* and video/mp4; video tasks take video/*. */
export function typeAllowed(media, type) {
  const t = baseType(type);
  if (media === 'audio') return AUDIO_TYPES.includes(t) || t === 'video/mp4';
  return VIDEO_TYPES.includes(t);
}
export function capFor(type) {
  return baseType(type).startsWith('audio/') ? MAX_AUDIO_BYTES : MAX_VIDEO_BYTES;
}
/** Why a recording/file cannot be sent, as a code (null = fine). The page turns the code into words. */
export function fileProblem(media, type, size) {
  const t = baseType(type);
  if (!t || !typeAllowed(media, t)) return 'type';
  if (!size) return 'empty';
  if (size > capFor(t)) return 'big';
  return null;
}

export function extFor(type) {
  const t = baseType(type);
  if (t === 'video/quicktime') return 'mov';
  if (t === 'audio/mpeg') return 'mp3';
  if (t === 'audio/x-m4a' || t === 'audio/m4a') return 'm4a';
  const tail = t.split('/')[1] || 'bin';
  return tail.replace(/[^a-z0-9]/g, '') || 'bin';
}

/** Zalo / Facebook / Messenger / Instagram in-app browsers: camera and mic are often blocked there. */
export function isInAppBrowser(ua) {
  return /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Line\//i.test(String(ua || ''));
}

export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{16,64}$/;
/** '#abc' or 'abc' -> 'abc'; '' when it cannot be a token. */
export function tokenFromHash(hash) {
  const raw = String(hash || '').replace(/^#/, '').trim();
  return TOKEN_SHAPE.test(raw) ? raw : '';
}
