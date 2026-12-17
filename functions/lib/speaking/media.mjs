// SPK-HW: signed media URLs and Range streaming from SPEAKING_MEDIA. No token on the media route: the signature is the key.
import { MEDIA_EXTS, CONTENT_TYPE_BY_EXT, MAX_SLIDES } from './validate.mjs';
import { getMediaKey } from './store.mjs';

const SIX_HOURS = 6 * 3600;
const WORK = new RegExp(`^work/s_[a-z0-9]{10}/w\\d{2}/r_[a-z0-9]{12}\\.(${MEDIA_EXTS.join('|')})$`);
const SLIDE = /^slides\/[A-Za-z0-9_-]{20,80}\/\d{13}\/([1-9]\d{0,2})\.webp$/;

/** Only these exact shapes are ever served (never .json, never a path trick). Returns the content type or null. */
export function mediaTypeFor(key) {
  if (typeof key !== 'string' || key.length > 300) return null;
  const w = WORK.exec(key);
  if (w) return CONTENT_TYPE_BY_EXT[w[1]];
  const s = SLIDE.exec(key);
  if (s && Number(s[1]) <= MAX_SLIDES) return 'image/webp';
  return null;
}

/** Next 6-hour mark, plus 6 hours: the same URL is stable (and cacheable) for hours. */
export const expiryFor = (nowMs) => Math.ceil(Math.floor(nowMs / 1000) / SIX_HOURS) * SIX_HOURS + SIX_HOURS;

const importHmacKey = (keyHex) => crypto.subtle.importKey('raw', new Uint8Array(keyHex.match(/../g).map((h) => parseInt(h, 16))), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
async function signWith(key, message) {
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}
export function timingSafeEqual(a, b) {
  const x = String(a), y = String(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

/** Builds signed URLs for one request (reads the key once). */
export async function makeUrlSigner(bucket, nowMs) {
  const key = await importHmacKey(await getMediaKey(bucket)); // imported once per signer
  const e = expiryFor(nowMs);
  return async (objectKey) => {
    const s = await signWith(key, `${objectKey}\n${e}`);
    return `/api/speaking/media?k=${encodeURIComponent(objectKey)}&e=${e}&s=${s}`;
  };
}

/** true only for a well-formed, unexpired, correctly signed request for an allowed key. */
export async function verifySignature(bucket, { k, e, s }, nowMs) {
  if (!mediaTypeFor(k) || !/^\d{1,12}$/.test(String(e ?? '')) || !/^[0-9a-f]{64}$/.test(String(s ?? ''))) return false;
  const expected = await signWith(await importHmacKey(await getMediaKey(bucket)), `${k}\n${e}`);
  const ok = timingSafeEqual(expected, s);
  return ok && Number(e) * 1000 >= nowMs;
}

function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec(String(header).trim());
  if (!m || (!m[1] && !m[2]) || !(size > 0)) return null;
  if (!m[1]) {
    const suffix = Number(m[2]);
    if (!Number.isInteger(suffix) || suffix <= 0) return null;
    const start = Math.max(0, size - suffix);
    return { start, end: size - 1, length: size - start };
  }
  const start = Number(m[1]);
  const wanted = m[2] ? Number(m[2]) : size - 1;
  if (!Number.isInteger(start) || !Number.isInteger(wanted) || start >= size || wanted < start) return null;
  const end = Math.min(size - 1, wanted);
  return { start, end, length: end - start + 1 };
}

const notFound = () => Response.json({ ok: false, error: 'media_not_found', message: 'Chưa tìm thấy tệp này.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });

/** Streams one object with Range support exactly like streamR2Video: 200, 206, 416 (Content-Range: bytes * / size). */
export async function streamObject(bucket, request, key, contentType) {
  const head = await bucket.head(key);
  if (!head) return notFound();
  const headers = new Headers({
    'Content-Type': contentType, 'Cache-Control': 'private, max-age=3600', 'Accept-Ranges': 'bytes',
    'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
  });
  if (head.httpEtag) headers.set('ETag', head.httpEtag);
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader) {
    const obj = await bucket.get(key);
    if (!obj) return notFound();
    headers.set('Content-Length', String(obj.size));
    return new Response(obj.body, { status: 200, headers });
  }
  const range = parseRange(rangeHeader, head.size);
  if (!range) {
    headers.set('Content-Range', `bytes */${head.size}`);
    return new Response(null, { status: 416, headers });
  }
  const obj = await bucket.get(key, { range: { offset: range.start, length: range.length } });
  if (!obj) return notFound();
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${head.size}`);
  headers.set('Content-Length', String(range.length));
  return new Response(obj.body, { status: 206, headers });
}
