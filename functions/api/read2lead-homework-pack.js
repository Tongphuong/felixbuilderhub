// GET /api/read2lead-homework-pack?code=<CODE>&task=<task_id>   (R2L-OSAD-HOMEWORK-PATH, spec 4.4)
//
// The story game pack for one of the kid's assignments: {ok, story_key, title, sentences, extra:{quiz, fix}}.
// Served from the APPROVED data.json ONLY, never draft.json, and only after validateGamePack passes.
// 403 task_not_assigned; 404 game_not_ready when data.json is missing or invalid.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { findKidAssignment, loadHomeworkAccount } from '../lib/read2lead/osad-homework.mjs';
import { gamePackKey, validateGamePack } from '../lib/read2lead/osad-games.mjs';

const NOT_READY = {
  ok: false,
  error: 'game_not_ready',
  message: 'Thầy Felix đang chuẩn bị trò chơi cho truyện này. Con nghe truyện và quay video trước nhé!',
};

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', message: 'Hệ thống chưa được cấu hình.' }, 500);

  try {
    const account = await loadHomeworkAccount(env, auth.code, auth.codeRecord);
    const entry = findKidAssignment(account, String(url.searchParams.get('task') || '').trim());
    if (!entry) return json({ ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' }, 403);

    let pack = null;
    try {
      const object = await env.R2L_MEDIA.get(gamePackKey(entry.story_key, 'data.json'));
      if (object) pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
    } catch {
      pack = null;
    }
    if (!pack || !validateGamePack(pack).ok) return json(NOT_READY, 404);
    return json({
      ok: true,
      story_key: entry.story_key,
      title: account.catalogue?.stories?.get(entry.story_key)?.title || (typeof pack.title === 'string' ? pack.title : entry.story_key),
      sentences: pack.sentences,
      extra: { quiz: pack.extra.quiz, fix: pack.extra.fix },
    });
  } catch {
    return json({ ok: false, error: 'pack_unavailable', message: 'Chưa tải được trò chơi. Con thử lại nhé.' }, 502);
  }
}
