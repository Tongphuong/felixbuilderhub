// GET /api/read2lead-homework-asset?code=<CODE>&task=<task_id>&name=<a100.mp3|a85.mp3|pic.jpg>
// (R2L-OSAD-HOMEWORK-PATH, spec 4.4)
//
// Range-streams one game asset of one of the kid's stories. Draft-only packs DO serve assets (listening
// works before the questions are approved). Existence is checked with list(), never get() (S-2 follow-up 1).
// 400 asset_invalid, 403 task_not_assigned, 404 asset_not_found.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { findKidAssignment, listGamePackFiles, loadHomeworkAccount, streamR2Video } from '../lib/read2lead/osad-homework.mjs';
import { GAME_ASSETS, gamePackKey, isGameAssetName } from '../lib/read2lead/osad-games.mjs';

const MISSING = { ok: false, error: 'asset_not_found', message: 'Chưa có tệp này cho truyện. Con báo thầy giúp nhé.' };

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;

  const name = String(url.searchParams.get('name') || '');
  if (!isGameAssetName(name)) return json({ ok: false, error: 'asset_invalid', message: 'Tên tệp không hợp lệ.' }, 400);
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', message: 'Hệ thống chưa được cấu hình.' }, 500);

  let entry;
  try {
    const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord, { catalogue: null });
    entry = findKidAssignment(account, String(url.searchParams.get('task') || '').trim());
  } catch {
    return json({ ok: false, error: 'asset_unavailable', message: 'Chưa tải được tệp. Con thử lại nhé.' }, 502);
  }
  if (!entry) return json({ ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' }, 403);

  let files;
  try {
    files = await listGamePackFiles(env, entry.story_key);
  } catch {
    return json({ ok: false, error: 'asset_unavailable', message: 'Chưa tải được tệp. Con thử lại nhé.' }, 502);
  }
  if (!files.has(name)) return json(MISSING, 404);
  const response = await streamR2Video(env, request, gamePackKey(entry.story_key, name), GAME_ASSETS[name]);
  return response.status === 404 ? json(MISSING, 404) : response;
}
