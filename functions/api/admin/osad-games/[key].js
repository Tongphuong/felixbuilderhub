// GET /api/admin/osad-games/[key] -> { ok, key, status, draft?, approved?, checks }
// `checks` = validateGamePack on the approved pack if there is one, else the draft.
import { json } from '../_classes.js';
import { isOsadStoryKey } from '../../../lib/read2lead/osad-homework.mjs';
import { checksOf, gamePackKey, validateGamePack } from '../../../lib/read2lead/osad-games.mjs';

async function readJson(bucket, key) {
  const object = await bucket.get(key);
  if (!object) return null;
  return typeof object.json === 'function' ? object.json() : JSON.parse(await object.text());
}

export async function onRequestGet(context) {
  const { env, params } = context;
  const key = String(params?.key || '');
  if (!isOsadStoryKey(key)) {
    return json({ ok: false, error: 'key_invalid', error_vi: 'Mã truyện không hợp lệ.' }, 400);
  }
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', error_vi: 'Kho lưu trữ chưa được cấu hình.' }, 500);
  let draft;
  let approved;
  try {
    [draft, approved] = await Promise.all([readJson(env.R2L_MEDIA, gamePackKey(key, 'draft.json')), readJson(env.R2L_MEDIA, gamePackKey(key, 'data.json'))]);
  } catch {
    return json({ ok: false, error: 'storage_error', error_vi: 'Chưa đọc được gói game. Thử lại nhé.' }, 502);
  }
  if (!draft && !approved) {
    return json({ ok: false, error: 'pack_missing', error_vi: 'Truyện này chưa có gói game.' }, 404);
  }
  const checks = checksOf(validateGamePack(approved || draft));
  const body = { ok: true, key, status: approved ? 'approved' : 'draft', checks };
  if (draft) body.draft = draft;
  if (approved) body.approved = approved;
  return json(body);
}
