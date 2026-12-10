// GET /api/admin/osad-games/[key]/asset/[name]   name: a100.mp3 | a85.mp3 | pic.jpg
// Range-streamed from private R2, only when the pack has a draft.json OR a
// data.json (the admin listens to drafts while approving).
import { json } from '../../../_classes.js';
import { isOsadStoryKey, listGamePackFiles, streamR2Video } from '../../../../../lib/read2lead/osad-homework.mjs';
import { GAME_ASSETS, gamePackKey, isGameAssetName } from '../../../../../lib/read2lead/osad-games.mjs';

const MISSING = { ok: false, error: 'asset_not_found', message: 'Chưa có tệp này cho truyện. Hãy chạy lại bước chuẩn bị gói game.' };

export async function onRequestGet(context) {
  const { env, params, request } = context;
  const key = String(params?.key || '');
  const name = String(params?.name || '');
  if (!isOsadStoryKey(key) || !isGameAssetName(name)) {
    return json({ ok: false, error: 'asset_invalid', error_vi: 'Đường dẫn không hợp lệ.' }, 400);
  }
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', error_vi: 'Kho lưu trữ chưa được cấu hình.' }, 500);
  // Existence via list() (S-2 follow-up 1), not get(): a pack exists when it has a draft.json OR a data.json.
  let files;
  try {
    files = await listGamePackFiles(env, key);
  } catch {
    return json({ ok: false, error: 'storage_error', error_vi: 'Chưa đọc được kho lưu trữ. Thử lại nhé.' }, 502);
  }
  if (!files.has('data.json') && !files.has('draft.json')) return json(MISSING, 404);
  const response = await streamR2Video(env, request, gamePackKey(key, name), GAME_ASSETS[name]);
  return response.status === 404 ? json(MISSING, 404) : response;
}
