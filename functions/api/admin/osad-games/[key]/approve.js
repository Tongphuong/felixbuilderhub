// POST /api/admin/osad-games/[key]/approve   body { quiz, fix }
// Base = the approved pack if one exists, else the draft. Its `extra` is
// replaced by the body, the result is validated, and ONLY data.json is written
// (never the draft, audio or picture). Re-approving overwrites data.json.
import { json } from '../../_classes.js';
import { isOsadStoryKey } from '../../../../lib/read2lead/osad-homework.mjs';
import { buildApprovedPack, checksOf, gamePackKey, validateGamePack } from '../../../../lib/read2lead/osad-games.mjs';

async function readJson(bucket, key) {
  const object = await bucket.get(key);
  if (!object) return null;
  return typeof object.json === 'function' ? object.json() : JSON.parse(await object.text());
}

export async function onRequestPost(context) {
  const { env, params, request } = context;
  const key = String(params?.key || '');
  if (!isOsadStoryKey(key)) {
    return json({ ok: false, error: 'key_invalid', error_vi: 'Mã truyện không hợp lệ.' }, 400);
  }
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', error_vi: 'Kho lưu trữ chưa được cấu hình.' }, 500);
  let body;
  try { body = await request.json(); } catch { body = null; }
  if (!body || typeof body !== 'object' || !Array.isArray(body.quiz) || !Array.isArray(body.fix)) {
    return json({
      ok: false, error: 'validation_failed',
      errors: [{ item: 'body', msg_vi: 'Dữ liệu gửi lên không đúng dạng (cần quiz và fix).' }], warnings: [],
    }, 400);
  }
  let base;
  try {
    base = (await readJson(env.R2L_MEDIA, gamePackKey(key, 'data.json'))) || (await readJson(env.R2L_MEDIA, gamePackKey(key, 'draft.json')));
  } catch {
    return json({ ok: false, error: 'storage_error', error_vi: 'Chưa đọc được gói game. Thử lại nhé.' }, 502);
  }
  if (!base) {
    return json({ ok: false, error: 'no_draft', error_vi: 'Truyện này chưa có bản nháp để duyệt.' }, 404);
  }
  const approvedAt = new Date().toISOString();
  const pack = buildApprovedPack({ ...base, key }, body, approvedAt);
  const result = validateGamePack(pack);
  if (!result.ok) {
    return json({ ok: false, error: 'validation_failed', errors: result.errors, warnings: result.warnings }, 400);
  }
  pack.checks = checksOf(result);
  try {
    await env.R2L_MEDIA.put(gamePackKey(key, 'data.json'), JSON.stringify(pack), { httpMetadata: { contentType: 'application/json' } });
  } catch {
    return json({ ok: false, error: 'storage_error', error_vi: 'Chưa lưu được. Thử lại nhé.' }, 502);
  }
  return json({ ok: true, status: 'approved', approved_at: approvedAt, warnings: result.warnings });
}
