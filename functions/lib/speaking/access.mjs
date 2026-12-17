// SPK-HW: answers, storage guard, child token check and the admin same-origin check. Shared by every route.
import { BadPlan, BadRoster, loadRoster, sha256Hex } from './store.mjs';
import { timingSafeEqual } from './media.mjs';

export const NO_STORE = { 'Cache-Control': 'no-store' };

export function ok(body = {}, status = 200) {
  return Response.json({ ok: true, ...body }, { status, headers: NO_STORE });
}
export function fail(status, error, message, extra = {}) {
  return Response.json({ ok: false, error, message, ...extra }, { status, headers: NO_STORE });
}

export const clock = (context) => (typeof context.now === 'function' ? context.now() : Date.now());

const STORAGE_VI = 'Hệ thống lưu bài đang bận. Con thử lại sau một chút nhé.';
const STORAGE_ADMIN_VI = 'Chưa nối được kho lưu bài nói (SPEAKING_MEDIA). Thầy kiểm tra cài đặt nhé.';

/** { bucket } or { response: 503 storage_unavailable }. No fallback to any other storage, ever. */
export function requireStorage(env, admin = false) {
  const bucket = env?.SPEAKING_MEDIA;
  if (!bucket || typeof bucket.get !== 'function') return { response: fail(503, 'storage_unavailable', admin ? STORAGE_ADMIN_VI : STORAGE_VI) };
  return { bucket };
}

/** Runs a route body; a storage hiccup or a damaged roster becomes a clean JSON answer, never a crash. */
export async function guarded(fn, { admin = false } = {}) {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof BadRoster) {
      return fail(503, 'roster_unreadable', admin ? 'Danh sách học sinh đang bị lỗi, thầy báo kỹ thuật giúp nhé.' : STORAGE_VI);
    }
    if (error instanceof BadPlan) return fail(503, 'plan_unreadable', 'Kế hoạch của lớp này đang bị lỗi nên thầy chưa sửa được. Thầy báo kỹ thuật giúp nhé.');
    return fail(502, 'storage_error', admin ? 'Kho lưu bài đang gặp lỗi. Thầy thử lại nhé.' : STORAGE_VI);
  }
}

export const busy = (admin = false) => fail(409, 'busy_retry', admin ? 'Có người vừa sửa cùng lúc. Thầy bấm lại giúp nhé.' : 'Mạng đang bận một chút. Con thử lại nhé.');

/** Child routes: X-Speaking-Token. { bucket, roster, student, cls } or { response }. Same work for every unknown token. */
export async function authChild(context) {
  const stor = requireStorage(context.env);
  if (stor.response) return stor;
  const roster = await loadRoster(stor.bucket);
  const presented = String(context.request.headers.get('x-speaking-token') ?? '').slice(0, 200);
  const want = await sha256Hex(presented);
  let found = null;
  for (const s of roster.students) {
    const have = await sha256Hex(s.token);
    if (timingSafeEqual(have, want) && presented !== '' && !found) found = s; // no early exit: same time for every token
  }
  const invalid = () => ({ response: fail(401, 'link_invalid', 'Link này chưa đúng hoặc đã được thay mới. Con mở lại link Coach Felix gửi nhé.') });
  if (!found) return invalid();
  if (found.paused) return { response: fail(403, 'link_paused', 'Link của con đang tạm dừng. Con nhắn Coach Felix nhé.') };
  const cls = roster.classes.find((c) => c.id === found.class_id);
  if (!cls) return invalid();
  return { bucket: stor.bucket, roster, student: found, cls };
}

/** Admin routes: storage present, and every non-GET must be same-origin. { bucket } or { response }. */
export function adminGate(context) {
  const { request, env } = context;
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) {
    return { response: fail(403, 'bad_origin', 'Yêu cầu không đến từ trang quản lý.') };
  }
  return requireStorage(env, true);
}

export async function readBody(request) {
  try {
    const body = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch { return null; }
}
export const badBody = () => fail(400, 'bad_request', 'Yêu cầu không đọc được.');
