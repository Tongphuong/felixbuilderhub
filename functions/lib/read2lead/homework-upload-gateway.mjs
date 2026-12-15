// R2L-OSAD-HOMEWORK-PATH VID-1: stream a homework video to R2 in the Pages gateway (one isolate per
// request), so the shared account object only ever sees two small JSON calls (begin / finish).
// Pure and injectable: the bucket (env.R2L_MEDIA) and the account call come from the caller.
// The body is NEVER buffered: no arrayBuffer()/formData()/clone()/text() on it, only a hand-off to R2.
import { validateVideoFile, MAX_VIDEO_BYTES } from '../../api/admin/portfolio/upload.js';

export const HOMEWORK_SUBMIT_PATH = '/api/read2lead-homework-submit';
export const HOMEWORK_UPLOAD_HEADER = 'X-R2L-Homework-Upload';
export const MAX_LEGACY_MULTIPART_BYTES = 25 * 1024 * 1024;
const RETRIES = 2; // finish is retried this many extra times on account_changed_retry

export const VIDEO_ERRORS_VI = {
  video_required: 'Con chưa chọn video. Con quay hoặc chọn một video nhé.',
  video_type_invalid: 'Con hãy chọn video MP4, WebM hoặc MOV nhé.',
  video_empty: 'Video này đang trống. Con quay lại hoặc chọn video khác nhé.',
  video_too_large: 'Video lớn hơn 80MB. Con quay ngắn hơn hoặc chọn video nhẹ hơn nhé.',
};
const RELOAD_VI = 'Con tải lại trang rồi gửi lại nhé.';
const STORAGE_VI = 'Chưa lưu được video. Con thử lại nhé.';
const BUSY_VI = 'Mạng đang bận một chút. Con bấm “Gửi lại” nhé, video của con vẫn còn đây.';

const refuse = (status, error, message) => Response.json({ ok: false, error, message }, { status, headers: { 'Cache-Control': 'no-store' } });
const bareType = (value) => String(value ?? '').split(';')[0].trim().toLowerCase();

/** A raw video upload: POST to the submit path with a video/* body. */
export function isHomeworkVideoUpload(request, pathname) {
  return request.method === 'POST' && pathname === HOMEWORK_SUBMIT_PATH && bareType(request.headers.get('content-type')).startsWith('video/');
}

/** Old pages still post multipart: refuse the big ones here, before the account object parses them twice. */
export function oversizedLegacyMultipart(request, pathname) {
  if (request.method !== 'POST' || pathname !== HOMEWORK_SUBMIT_PATH) return null;
  if (bareType(request.headers.get('content-type')) !== 'multipart/form-data') return null;
  const length = request.headers.get('content-length');
  if (!/^\d+$/.test(length ?? '') || Number(length) <= MAX_LEGACY_MULTIPART_BYTES) return null;
  request.body?.cancel().catch(() => {});
  return refuse(413, 'video_too_large', RELOAD_VI);
}

async function peek(response) {
  try { return await response.clone().json(); } catch { return null; }
}

/**
 * @param request     the incoming POST (raw video body)
 * @param url         its URL (query: code, task_id, replace)
 * @param bucket      env.R2L_MEDIA (put/delete)
 * @param callAccount async (phase, jsonBody) => Response | null. null = receipt check failed. May throw.
 * @param unavailable () => Response, the gateway's own 503
 * @param onSaved     optional (alert) => void. Called once with the `alert` a saved finish answer carries; a throw
 *                    is swallowed. The kid's browser never receives `alert`.
 */
export async function streamHomeworkVideo({ request, url, bucket, callAccount, unavailable, onSaved }) {
  const drop = () => { try { request.body?.cancel().catch(() => {}); } catch { /* nothing to cancel */ } };
  const refusal = (status, error, message) => { drop(); return refuse(status, error, message); };

  const header = request.headers.get('content-length');
  if (!/^\d+$/.test(header ?? '') || !Number.isSafeInteger(Number(header))) return refusal(411, 'length_required', RELOAD_VI);
  const size = Number(header);
  const contentType = bareType(request.headers.get('content-type'));
  const check = validateVideoFile({ size, type: contentType });
  if (!check.ok) return refusal(check.status, check.error, VIDEO_ERRORS_VI[check.error]);
  if (!bucket) return refusal(503, 'storage_unavailable', BUSY_VI);

  const code = url.searchParams.get('code') ?? url.searchParams.get('access_code') ?? '';
  const taskId = url.searchParams.get('task_id') ?? '';
  const replace = ['1', 'true'].includes(String(url.searchParams.get('replace') ?? '').trim().toLowerCase());

  // begin: every refusal (already submitted, marked, not assigned...) comes back before any upload.
  let begun;
  try { begun = await callAccount('begin', { code, task_id: taskId, replace, size, content_type: contentType }); } catch { begun = null; }
  if (!begun) { drop(); return unavailable(); }
  const grant = await peek(begun);
  const upload = grant?.ok === true && begun.status === 200 ? grant.upload : null;
  if (!upload || typeof upload.video_key !== 'string' || typeof upload.id !== 'string') { drop(); return begun; }

  const discard = async () => { try { await bucket.delete(upload.video_key); } catch { /* unreferenced private object */ } };

  let stored = null;
  try { stored = await bucket.put(upload.video_key, request.body, { httpMetadata: { contentType } }); } catch { stored = null; }
  if (!stored || Number(stored.size) !== size) {
    await discard();
    return refuse(502, 'storage_error', STORAGE_VI);
  }

  const finishBody = { code, task_id: taskId, replace, video_key: upload.video_key, id: upload.id, size, content_type: contentType };
  let final = null;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    let response;
    // A throw or a bad receipt is AMBIGUOUS: the account may have committed, so the object stays.
    try { response = await callAccount('finish', finishBody); } catch { response = null; }
    if (!response) return unavailable();
    if (response.status === 409 && attempt < RETRIES && (await peek(response))?.error === 'account_changed_retry') {
      await response.body?.cancel();
      continue;
    }
    final = response;
    break;
  }
  const data = await peek(final);
  // Delete only when the record is certainly NOT committed. Any other 5xx (e.g. 503 after the handler committed,
  // from the account host's post-commit work) keeps the object: an orphan is free, a dangling record is lost homework.
  // 502 storage_error is the handler's own answer from inside the transaction, which never commits a 5xx.
  const status = final.status;
  const notCommitted = (status >= 200 && status < 300 && data?.already_submitted === true) ||
    (status >= 400 && status < 500) || (status === 502 && data?.error === 'storage_error');
  if (notCommitted) await discard();
  return data && Object.hasOwn(data, 'alert') ? withoutAlert(final, data, onSaved) : final;
}

/** The finish answer carries `alert` for the teacher, never for the kid: hand it over, then answer without it
 * (same status and headers, content-length/-encoding dropped because the body changes). */
function withoutAlert(final, data, onSaved) {
  const { alert, ...answer } = data;
  const saved = (final.status === 200 || final.status === 201) && data.ok === true && data.already_submitted !== true;
  if (saved && alert && typeof alert === 'object' && typeof onSaved === 'function') {
    try { Promise.resolve(onSaved(alert)).catch(() => {}); } catch { /* the teacher's alert never costs the kid an answer */ }
  }
  const headers = new Headers(final.headers);
  headers.delete('content-length');
  headers.delete('content-encoding');
  final.body?.cancel().catch(() => {});
  return new Response(JSON.stringify(answer), { status: final.status, statusText: final.statusText, headers });
}

export { MAX_VIDEO_BYTES };
