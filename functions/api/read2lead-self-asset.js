// GET /api/read2lead-self-asset?code=<CODE>&story=<library story id>&name=<a100.mp3|a85.mp3|pic.jpg>
// (R2L-SELF-READ, spec 3)
//
// Like read2lead-homework-asset (Range stream, existence by list(), never get()), but a story serves NOTHING
// unless its approved data.json exists: a draft-only pack is 404 for every file.
// 400 asset_invalid | invalid_story_id, 403 code_expired, 404 asset_not_found.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { listGamePackFiles, streamR2Video } from '../lib/read2lead/osad-homework.mjs';
import { GAME_ASSETS, gamePackKey, isGameAssetName } from '../lib/read2lead/osad-games.mjs';
import { resolveNow } from '../lib/read2lead/osad-listen.mjs';
import { isCachedReady } from '../lib/read2lead/osad-self-ready.mjs';
import { CODE_EXPIRED, isCodeExpired, storyIdToKey } from '../lib/read2lead/osad-self-read.mjs';

const MISSING = { ok: false, error: 'asset_not_found', message: 'Chưa có tệp này cho truyện. Con báo thầy giúp nhé.' };

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;
  if (isCodeExpired(auth.codeRecord, resolveNow(context.now).toISOString())) return json({ ok: false, ...CODE_EXPIRED }, 403);

  const name = String(url.searchParams.get('name') || '');
  if (!isGameAssetName(name)) return json({ ok: false, error: 'asset_invalid', message: 'Tên tệp không hợp lệ.' }, 400);
  const storyId = String(url.searchParams.get('story') || '').trim();
  const storyKey = storyIdToKey(storyId);
  if (!storyKey) return json({ ok: false, error: 'invalid_story_id', message: 'Truyện này không có trong thư viện.' }, 400);
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', message: 'Hệ thống chưa được cấu hình.' }, 500);

  // A story in the fresh cached ready list needs no R2 list; a missing file then falls out of the stream as a 404.
  if (!isCachedReady(storyId, resolveNow(context.now).getTime())) {
    let files;
    try {
      files = await listGamePackFiles(env, storyKey);
    } catch {
      return json({ ok: false, error: 'asset_unavailable', message: 'Chưa tải được tệp. Con thử lại nhé.' }, 502);
    }
    if (!files.has('data.json') || !files.has(name)) return json(MISSING, 404);
  }
  const response = await streamR2Video(env, request, gamePackKey(storyKey, name), GAME_ASSETS[name]);
  return response.status === 404 ? json(MISSING, 404) : response;
}
