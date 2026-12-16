// GET /api/read2lead-self-pack?code=<CODE>&story=<library story id>   (R2L-SELF-READ, spec 3)
//
// Same body as read2lead-homework-pack plus story_id: {ok, story_id, story_key, title, sentences, extra:{quiz, fix}}.
// Served from the APPROVED data.json ONLY (never draft.json), after validateGamePack passes.
// 400 invalid_story_id; 404 game_not_ready when data.json is missing or invalid; 403 code_expired.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { gamePackKey, validateGamePack } from '../lib/read2lead/osad-games.mjs';
import { resolveNow } from '../lib/read2lead/osad-listen.mjs';
import { CODE_EXPIRED, isCodeExpired, storyIdToKey } from '../lib/read2lead/osad-self-read.mjs';

export const NOT_READY = {
  ok: false,
  error: 'game_not_ready',
  message: 'Truyện này chưa có trò chơi. Con nghe truyện trước nhé!',
};

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const auth = await authorizeParentCode(context, url.searchParams.get('code'));
  if (auth.response) return auth.response;
  if (isCodeExpired(auth.codeRecord, resolveNow(context.now).toISOString())) return json({ ok: false, ...CODE_EXPIRED }, 403);
  const storyId = String(url.searchParams.get('story') || '').trim();
  const storyKey = storyIdToKey(storyId);
  if (!storyKey) return json({ ok: false, error: 'invalid_story_id', message: 'Truyện này không có trong thư viện.' }, 400);
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', message: 'Hệ thống chưa được cấu hình.' }, 500);

  try {
    let pack = null;
    try {
      const object = await env.R2L_MEDIA.get(gamePackKey(storyKey, 'data.json'));
      if (object) pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
    } catch {
      pack = null;
    }
    if (!pack || !validateGamePack(pack).ok) return json(NOT_READY, 404);
    return json({
      ok: true,
      story_id: storyId,
      story_key: storyKey,
      title: typeof pack.title === 'string' && pack.title ? pack.title : storyId,
      sentences: pack.sentences,
      extra: { quiz: pack.extra.quiz, fix: pack.extra.fix },
    });
  } catch {
    return json({ ok: false, error: 'pack_unavailable', message: 'Chưa tải được trò chơi. Con thử lại nhé.' }, 502);
  }
}
