// POST /api/read2lead-homework-play  JSON {code, task_id, event:'listen'|'game', game?, stars?, wrong?, tap?}
// (R2L-OSAD-HOMEWORK-PATH, spec 4.5)
//
// A listen or a finished game of one of the kid's assigned stories. The record save and rewardStudent share
// the account transaction (pattern: admin/classes/[id]/osad-grade.js). Pay: only pic/boss/fix_mem, only while
// THAT task's week is open, target [0,0,10,15][best], keyed by story_key (so a story assigned again in a later
// week never pays twice). say and the bonus games give stars only. Listening never pays.
// `context.now` is the test clock seam; "today" is never a request value.
// 200 {ok, counted?, game?:{best,plays,paid}, wake?:{awake,voiced,np,paid,done}, diamonds_awarded, diamonds, story}
// Errors (Vietnamese): 400 invalid_json | event_invalid | game_invalid | stars_invalid, 403 task_not_assigned,
// 429 too_many, 502 storage_error.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { classKv, rewardStudent } from './admin/_classes.js';
import { loadProgressState, publicProgressState } from './_read2lead-v2-state.js';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import {
  findKidAssignment,
  loadHomeworkAccount,
  loadWakeStories,
  saveOsadRecord,
  storyViewFor,
  weekStartOf,
} from '../lib/read2lead/osad-homework.mjs';
import {
  addPaid,
  applyGameResult,
  applyListen,
  countEvent,
  isGameId,
  isPaidGame,
  isStars,
  payDelta,
} from '../lib/read2lead/osad-homework-play.mjs';
import { gamePackKey, validateGamePack } from '../lib/read2lead/osad-games.mjs';
import { WAKE_REASON, addWakePaid, applyWake, cleanTries, panelsOf, wakeDelta, wakeEventView } from '../lib/read2lead/osad-wake.mjs';

const TOO_MANY_VI = 'Hôm nay con chơi nhiều lắm rồi, mai chơi tiếp nhé!';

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

  try {
    const account = await loadHomeworkAccount(env, code, auth.codeRecord);
    const entry = findKidAssignment(account, String(body.task_id || '').trim());
    if (!entry) return json({ ok: false, error: 'task_not_assigned', message: 'Bài này chưa được giao cho lớp của con.' }, 403);

    const event = body.event;
    // Wake the Story (R2L-OSAD-WAKE spec 4.2): one R2 get of the switch per request; off for this class/story = game_invalid.
    const wakeStories = await loadWakeStories(env, account.class_id);
    let wakePanels = [];
    if (event === 'wake') {
      if (!wakeStories.has(entry.story_key)) return json({ ok: false, error: 'game_invalid', message: 'Trò chơi không hợp lệ.' }, 400);
      let pack = null;
      try {
        const object = await env.R2L_MEDIA.get(gamePackKey(entry.story_key, 'data.json'));
        if (object) pack = typeof object.json === 'function' ? await object.json() : JSON.parse(await object.text());
      } catch {
        pack = null;
      }
      if (!pack || !validateGamePack(pack).ok) {
        return json({ ok: false, error: 'game_not_ready', message: 'Thầy Felix đang chuẩn bị trò chơi cho truyện này. Con nghe truyện và quay video trước nhé!' }, 404);
      }
      wakePanels = panelsOf(pack);
      if (!Number.isInteger(body.panel) || !wakePanels.includes(body.panel) || typeof body.voiced !== 'boolean') {
        return json({ ok: false, error: 'panel_invalid', message: 'Bức tranh không hợp lệ.' }, 400);
      }
    } else if (event !== 'listen' && event !== 'game') {
      return json({ ok: false, error: 'event_invalid', message: 'Sự kiện không hợp lệ.' }, 400);
    }
    if (event === 'game') {
      if (!isGameId(body.game)) return json({ ok: false, error: 'game_invalid', message: 'Trò chơi không hợp lệ.' }, 400);
      if (!isStars(body.stars)) return json({ ok: false, error: 'stars_invalid', message: 'Số sao không hợp lệ.' }, 400);
    }

    const now = resolveNow(context.now);
    const nowIso = now.toISOString();
    const today = vietnamToday(now);
    const kv = classKv(env);

    // Daily cap: nothing changes above it.
    const counted = countEvent(account.record, today);
    if (!counted.ok) return json({ ok: false, error: 'too_many', message: TOO_MANY_VI }, 429);
    let record = counted.record;

    let listenCounted;
    let game;
    let wakeView;
    let awarded = 0;
    let state;

    if (event === 'listen') {
      // Listening to an owed or past story counts in THIS week's bucket.
      const result = applyListen(record, { storyKey: entry.story_key, weekStart: weekStartOf(today), nowIso });
      record = result.record;
      listenCounted = result.counted;
    } else if (event === 'wake') {
      record = applyWake(record, { storyKey: entry.story_key, panels: wakePanels, panel: body.panel, voiced: body.voiced, secs: body.secs, nowIso, tries: cleanTries(body) });
      const open = entry.week_start <= today && today <= entry.due_date;
      const delta = wakeDelta(record, { storyKey: entry.story_key, panels: wakePanels, open });
      if (delta > 0) {
        const result = await rewardStudent(env, code, { diamondDelta: delta, coinsDelta: 0, reason: WAKE_REASON, kind: 'positive' });
        if (result.error) {
          return json({ ok: false, error: result.error, message: 'Không cộng được kim cương. Thử lại nhé.' }, result.error === 'code_not_found' ? 404 : 400);
        }
        awarded = Number(result.applied?.diamond_delta) || 0;
        state = result.read2lead_state;
        record = addWakePaid(record, entry.story_key, awarded);
      }
      wakeView = wakeEventView(record.games[entry.story_key]);
    } else {
      record = applyGameResult(record, {
        storyKey: entry.story_key,
        game: body.game,
        stars: body.stars,
        wrong: body.wrong,
        tap: body.tap,
        nowIso,
      });
      const open = entry.week_start <= today && today <= entry.due_date;
      const delta = isPaidGame(body.game) && open ? payDelta(record, entry.story_key, body.game) : 0;
      if (delta > 0) {
        const result = await rewardStudent(env, code, { diamondDelta: delta, coinsDelta: 0, reason: 'Trò chơi bài về nhà', kind: 'positive' });
        if (result.error) {
          return json({ ok: false, error: result.error, message: 'Không cộng được kim cương. Thử lại nhé.' }, result.error === 'code_not_found' ? 404 : 400);
        }
        awarded = Number(result.applied?.diamond_delta) || 0;
        state = result.read2lead_state;
        record = addPaid(record, entry.story_key, body.game, awarded);
      }
      const saved = record.games[entry.story_key][body.game];
      game = { best: saved.best, plays: saved.plays, paid: saved.paid };
    }

    await saveOsadRecord(kv, code, record);

    if (!state) {
      const codeData = await kv.get(code, { type: 'json' });
      state = publicProgressState(await loadProgressState(env, code, codeData));
    }
    const story = storyViewFor({ entry, record, submissions: record.submissions, catalogue: account.catalogue, today, wake: wakeStories });
    return json({
      ok: true,
      ...(event === 'listen' ? { counted: listenCounted } : {}),
      ...(game ? { game } : {}),
      ...(wakeView ? { wake: wakeView } : {}),
      diamonds_awarded: awarded,
      diamonds: Number(state?.diamonds) || 0,
      story,
    });
  } catch {
    return json({ ok: false, error: 'storage_error', message: 'Chưa lưu được kết quả. Con thử lại nhé.' }, 502);
  }
}
