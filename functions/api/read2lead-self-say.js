// POST /api/read2lead-self-say  multipart {code, story_id, panel, round, unit, audio}  (R2L-SELF-PATH, spec 9.3)
//
// The twin of read2lead-homework-say for a child reading a library story alone: the machine scores one take of one
// sentence (rounds 1-2) or one picture (round 3) of "Wake the Story". Same answers and errors as the twin, with
// 400 invalid_story_id in place of 403 task_not_assigned, plus 403 code_expired. The kid's words come from the approved pack
// on the server (data.json only: a draft serves nothing). The audio is listened to once and dropped: no audio, transcript,
// name or code is stored or logged, and the transcript is never returned.
//
// The form check, the speech engine (7 s cap) and the scoring are the homework route's own functions (imported, not copied).
// Three steps, so the slow part never holds the account queue:
//   readSayForm      (outside the queue)  size + type limits, form fields
//   prepareSelfSay   (ONE short account run) code, expiry, story id, the two counters. Nothing else is written.
//   completeSelfSay  (outside the queue)  approved pack, speech engine, scoring.
// COUNTERS (the only writes, both in the same account run, only for an ACCEPTED call; a refused call writes nothing):
//   `selfsay-rl:{CODE}` = { m:{k:minute, n}, d:{k:Vietnam date, n} }   30 a minute, 150 a Vietnam day -> 429 too_many
//   `selfsay-day`       = { date, n }                                  all children together, 5,000 a Vietnam day -> 503 scorer_unavailable
// When both would refuse, the child's own limit answers first (429). Homework's counter and limits are separate and unchanged.
import { authorizeParentCode, json } from './parent/portfolio.js';
import { resolveNow, vietnamToday } from '../lib/read2lead/osad-listen.mjs';
import { CODE_EXPIRED, isCodeExpired, storyIdToKey } from '../lib/read2lead/osad-self-read.mjs';
import { fail, loadApprovedPack, nextRateState, readCounter, readSayForm, scorePackTake, unavailable } from './read2lead-homework-say.js';

export const SELF_SAY_PER_MINUTE = 30;
export const SELF_SAY_PER_DAY = 150;
export const SELF_SAY_TOTAL_PER_DAY = 5000;
export const SELF_SAY_RATE_PREFIX = 'selfsay-rl:';
export const SELF_SAY_TOTAL_KEY = 'selfsay-day';
const RATE_TTL_SECONDS = 172_800;

/** Step 1 (outside the account queue): { response } or { form:{code, id (story id), panel, round, unit, blob} }. */
export const readSelfSayForm = (request) => readSayForm(request, 'story_id');

/** The all-children counter's next state, or null when today's 5,000 are used up. Pure. */
export function nextTotalState(stored, today, cap = SELF_SAY_TOTAL_PER_DAY) {
  const n = stored?.date === today && Number.isInteger(stored.n) && stored.n >= 0 ? stored.n : 0;
  return n >= cap ? null : { date: today, n: n + 1 };
}

/**
 * Step 2: ONE short account run. context = { request, env, now }. Returns a Response (refused: nothing written) or
 * { code, storyKey, panel, round, unit, blob }.
 */
export async function prepareSelfSay(context, form) {
  const { env } = context;
  try {
    const auth = await authorizeParentCode(context, form.code);
    if (auth.response) return auth.response;
    const now = resolveNow(context.now);
    if (isCodeExpired(auth.codeRecord, now.toISOString())) return json({ ok: false, ...CODE_EXPIRED }, 403);
    const storyKey = storyIdToKey(form.id);
    if (!storyKey) return fail(400, 'invalid_story_id', 'Truyện này không có trong thư viện.');
    const today = vietnamToday(now);
    const key = `${SELF_SAY_RATE_PREFIX}${auth.code}`;
    // Both counters are read first; nothing is written unless BOTH accept.
    const own = nextRateState(await readCounter(env.READ2LEAD_CODES, key), now.getTime(), today, { perMinute: SELF_SAY_PER_MINUTE, perDay: SELF_SAY_PER_DAY });
    if (!own) return fail(429, 'too_many', 'Hôm nay con nói nhiều lắm rồi, nghỉ một chút nhé!');
    const total = nextTotalState(await readCounter(env.READ2LEAD_CODES, SELF_SAY_TOTAL_KEY), today);
    if (!total) return unavailable();
    await env.READ2LEAD_CODES.put(key, JSON.stringify(own), { expirationTtl: RATE_TTL_SECONDS });
    await env.READ2LEAD_CODES.put(SELF_SAY_TOTAL_KEY, JSON.stringify(total), { expirationTtl: RATE_TTL_SECONDS });
    return { code: auth.code, storyKey, panel: form.panel, round: form.round, unit: form.unit, blob: form.blob };
  } catch {
    return unavailable();
  }
}

/** Steps 3-5, outside the account queue. context = { env } with R2L_MEDIA (read) and AI. */
export async function completeSelfSay(context, prepared) {
  const pack = await loadApprovedPack(context.env, prepared.storyKey);
  if (!pack) return fail(404, 'game_not_ready', 'Truyện này chưa có trò chơi. Con nghe truyện trước nhé!');
  return scorePackTake(context.env, pack, prepared);
}

export async function onRequestPost(context) {
  const read = await readSelfSayForm(context.request);
  if (read.response) return read.response;
  const prepared = await prepareSelfSay(context, read.form);
  if (prepared instanceof Response) return prepared;
  return completeSelfSay(context, prepared);
}
