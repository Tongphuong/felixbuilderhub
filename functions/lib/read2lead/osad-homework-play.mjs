// One Story a Day homework play rules (R2L-OSAD-HOMEWORK-PATH, lane S). PURE: no I/O, no clock reads.
//
// The kid's game results live in the `osad_hw:{CODE}` record (see osad-homework.mjs):
//   games:  { [story_key]: { [game]: { best, plays, paid, first_at, last_at, tap? } } }
//   missed: { [story_key]: [item ids] }       listens: { [week_start]: { [story_key]: n } }
//   listen_last: { [story_key]: ISO }          day: { date, n }
// Diamonds are paid ONCE per story (not per task) for pic/boss/fix_mem, only while that task's week is open.
// This file must stay free of network and background calls: the account-route matrix test scans dependencies.

export const STATION_GAMES = Object.freeze(['pic', 'boss', 'fix_mem', 'say']);
export const BONUS_GAMES = Object.freeze(['rain', 'train', 'ghost', 'order', 'boss_hard']);
export const GAME_IDS = Object.freeze([...STATION_GAMES, ...BONUS_GAMES]);
export const PAID_GAMES = Object.freeze(['pic', 'boss', 'fix_mem']);
export const PAY_BY_STARS = Object.freeze([0, 0, 10, 15]);
export const ITEM_ID_PATTERN = /^(quiz\.\d{1,2}|fix\.[01]\.\d{1,2})$/;
export const MAX_MISSED_PER_STORY = 30;
export const DAILY_EVENT_CAP = 400;
export const LISTEN_GUARD_MS = 20 * 1000;
export const LISTEN_WEEKS_KEPT = 12;
export const MAX_TAP = 50;

const isInt = (n) => Number.isInteger(n);
const plainObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export const isGameId = (value) => GAME_IDS.includes(value);
export const isPaidGame = (value) => PAID_GAMES.includes(value);
export const isStars = (value) => isInt(value) && value >= 0 && value <= 3;

/** Valid item ids only, de-duplicated, at most MAX_MISSED_PER_STORY. Anything else is dropped. */
export function cleanWrong(wrong) {
  if (!Array.isArray(wrong)) return [];
  const out = [];
  for (const id of wrong) {
    if (typeof id === 'string' && ITEM_ID_PATTERN.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_MISSED_PER_STORY) break;
  }
  return out;
}

/** The diamonds a game's best stars are worth in total: [0, 0, 10, 15][best]. */
export const payTarget = (best) => PAY_BY_STARS[Math.max(0, Math.min(3, Number(best) || 0))];

/** The tap count (say only): an integer 0..50, else undefined (ignored). */
export const cleanTap = (tap) => (isInt(tap) && tap >= 0 && tap <= MAX_TAP ? tap : undefined);

/**
 * Applies one finished game to the kid's record (pure; returns a new record).
 * best = max, plays += 1, first_at/last_at, tap (latest, say only), wrong ids unioned into missed[story_key].
 * `paid` is carried over untouched: the caller adds what rewardStudent really applied (addPaid).
 */
export function applyGameResult(record, { storyKey, game, stars, wrong, tap, nowIso }) {
  const games = plainObject(record.games);
  const story = plainObject(games[storyKey]);
  const prev = plainObject(story[game]);
  const next = {
    best: Math.max(isInt(prev.best) ? prev.best : 0, stars),
    plays: (isInt(prev.plays) ? prev.plays : 0) + 1,
    paid: isInt(prev.paid) ? prev.paid : 0,
    first_at: prev.first_at || nowIso,
    last_at: nowIso,
  };
  const cleanedTap = game === 'say' ? cleanTap(tap) : undefined;
  if (cleanedTap !== undefined) next.tap = cleanedTap;
  else if (isInt(prev.tap)) next.tap = prev.tap;

  const missed = plainObject(record.missed);
  const union = [...(Array.isArray(missed[storyKey]) ? missed[storyKey] : [])];
  for (const id of cleanWrong(wrong)) if (!union.includes(id)) union.push(id);
  return {
    ...record,
    games: { ...games, [storyKey]: { ...story, [game]: next } },
    missed: { ...missed, [storyKey]: union.slice(0, MAX_MISSED_PER_STORY) },
  };
}

/** What is still owed for this game: target - paid, never negative. */
export function payDelta(record, storyKey, game) {
  const entry = plainObject(plainObject(plainObject(record.games)[storyKey])[game]);
  return Math.max(0, payTarget(entry.best) - (isInt(entry.paid) ? entry.paid : 0));
}

/** Adds what the reward really applied to games[story][game].paid (pure). */
export function addPaid(record, storyKey, game, applied) {
  const games = plainObject(record.games);
  const story = plainObject(games[storyKey]);
  const entry = plainObject(story[game]);
  const paid = (isInt(entry.paid) ? entry.paid : 0) + (isInt(applied) && applied > 0 ? applied : 0);
  return { ...record, games: { ...games, [storyKey]: { ...story, [game]: { ...entry, paid } } } };
}

/**
 * A full listen of a story. Ignored (counted:false) when the last counted listen of THIS story was under
 * 20 seconds ago. Otherwise +1 in listens[weekStart][storyKey] and listen_last is set. Keeps the newest 12 weeks.
 * @returns {{record:object, counted:boolean}}
 */
export function applyListen(record, { storyKey, weekStart, nowIso }) {
  const lastMap = plainObject(record.listen_last);
  const last = Date.parse(lastMap[storyKey]);
  const now = Date.parse(nowIso);
  if (Number.isFinite(last) && Number.isFinite(now) && now - last < LISTEN_GUARD_MS) return { record, counted: false };
  const listens = { ...plainObject(record.listens) };
  const bucket = { ...plainObject(listens[weekStart]) };
  bucket[storyKey] = (isInt(bucket[storyKey]) ? bucket[storyKey] : 0) + 1;
  listens[weekStart] = bucket;
  const weeks = Object.keys(listens).sort().reverse().slice(0, LISTEN_WEEKS_KEPT);
  const kept = {};
  for (const w of weeks) kept[w] = listens[w];
  return { record: { ...record, listens: kept, listen_last: { ...lastMap, [storyKey]: nowIso } }, counted: true };
}

/** One event against the daily cap. Over the cap: {ok:false} and the record is returned unchanged. */
export function countEvent(record, today) {
  const day = plainObject(record.day);
  const n = day.date === today && isInt(day.n) ? day.n : 0;
  if (n >= DAILY_EVENT_CAP) return { ok: false, record };
  return { ok: true, record: { ...record, day: { date: today, n: n + 1 } } };
}
