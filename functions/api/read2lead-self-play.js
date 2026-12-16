// POST /api/read2lead-self-play  JSON {code, story_id, game:'pic'|'boss'|'fix_mem', stars, wrong?}
// (R2L-SELF-READ, spec 3)
//
// One finished game of a library story the child reads on their own. Pays by the stars of THIS play,
// [0,0,10,15], every time, inside the shared 200 a day (listening and games together, Vietnam date):
// award = min(value, 200 - paid today). The stars always save, even at the limit. The record save
// (`osad_self:{CODE}`, never `osad_hw:`) and rewardStudent share the account transaction, like the
// homework play route. Only for a story with an approved data.json (a draft-only pack: 404).
// `context.now` is the test clock seam; "today" is never a request value. `wrong` is accepted and ignored.
// 200 {ok, game:{best,plays}, diamonds_awarded, diamonds, day:{paid,cap}, daily_limit_reached?}
// Errors (Vietnamese): 400 invalid_json | invalid_story_id | game_invalid | stars_invalid, 403 code_expired,
// 404 game_not_ready, 429 too_many, 502 storage_error.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { classKv, rewardStudent } from './admin/_classes.js';
import { loadProgressState, publicProgressState } from './_read2lead-v2-state.js';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import { listGamePackFiles } from '../lib/read2lead/osad-homework.mjs';
import { isCachedReady } from '../lib/read2lead/osad-self-ready.mjs';
import {
  CODE_EXPIRED,
  addSelfPaid,
  applySelfGame,
  awardFor,
  countSelfEvent,
  dayView,
  gameValue,
  isCodeExpired,
  isSelfGame,
  isStars,
  loadSelfRecord,
  saveSelfRecord,
  storyIdToKey,
  weekStartOf,
} from '../lib/read2lead/osad-self-read.mjs';

const TOO_MANY_VI = 'Hôm nay con chơi nhiều lắm rồi, mai chơi tiếp nhé!';
const LIMIT_VI = 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!';

export async function onRequestPost(context) {
  const { request, env } = context;
  let body;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, error: 'invalid_json', message: 'Dữ liệu gửi lên không hợp lệ.' }, 400);
  }

  const auth = await authorizeParentCode(context, body.code);
  if (auth.response) return auth.response;
  const code = auth.code;
  const now = resolveNow(context.now);
  const nowIso = now.toISOString();
  if (isCodeExpired(auth.codeRecord, nowIso)) return json({ ok: false, ...CODE_EXPIRED }, 403);

  const storyId = typeof body.story_id === 'string' ? body.story_id.trim() : '';
  const storyKey = storyIdToKey(storyId);
  if (!storyKey) return json({ ok: false, error: 'invalid_story_id', message: 'Truyện này không có trong thư viện.' }, 400);
  if (!isSelfGame(body.game)) return json({ ok: false, error: 'game_invalid', message: 'Trò chơi không hợp lệ.' }, 400);
  if (!isStars(body.stars)) return json({ ok: false, error: 'stars_invalid', message: 'Số sao không hợp lệ.' }, 400);
  if (!env.R2L_MEDIA) return json({ ok: false, error: 'config_error', message: 'Hệ thống chưa được cấu hình.' }, 500);

  try {
    // A story in the fresh cached ready list needs no R2 call; otherwise ask R2 about this one story
    // (a story approved minutes ago still works).
    const ready = isCachedReady(storyId, now.getTime()) || (await listGamePackFiles(env, storyKey)).has('data.json');
    if (!ready) {
      return json({ ok: false, error: 'game_not_ready', message: 'Truyện này chưa có trò chơi. Con nghe truyện trước nhé!' }, 404);
    }

    const kv = classKv(env);
    const today = vietnamToday(now);
    const counted = countSelfEvent(await loadSelfRecord(kv, code), today);
    if (!counted.ok) return json({ ok: false, error: 'too_many', message: TOO_MANY_VI }, 429);
    let record = applySelfGame(counted.record, { storyId, game: body.game, stars: body.stars, weekStart: weekStartOf(today), nowIso });

    const { award, limited } = awardFor(record, today, gameValue(body.stars));
    let awarded = 0;
    let state;
    if (award > 0) {
      const result = await rewardStudent(env, code, { diamondDelta: award, coinsDelta: 0, reason: 'Trò chơi tự đọc', kind: 'positive' });
      if (result.error) {
        return json({ ok: false, error: result.error, message: 'Không cộng được kim cương. Thử lại nhé.' }, result.error === 'code_not_found' ? 404 : 400);
      }
      awarded = Number(result.applied?.diamond_delta) || 0;
      state = result.read2lead_state;
      record = addSelfPaid(record, today, awarded);
    }
    await saveSelfRecord(kv, code, record);

    if (!state) {
      const codeData = await kv.get(code, { type: 'json' });
      state = publicProgressState(await loadProgressState(env, code, codeData));
    }
    const saved = record.games[storyId][body.game];
    return json({
      ok: true,
      game: { best: saved.best, plays: saved.plays },
      diamonds_awarded: awarded,
      diamonds: Number(state?.diamonds) || 0,
      day: dayView(record, today),
      ...(limited ? { daily_limit_reached: true, message: LIMIT_VI } : {}),
    });
  } catch {
    return json({ ok: false, error: 'storage_error', message: 'Chưa lưu được kết quả. Con thử lại nhé.' }, 502);
  }
}
