// R2L-SELF-READ (lane S): the rules for a child reading a library story on their own, plus the three
// homework games and a shared daily 💎 limit. PURE: ids, pay and record changes take plain objects and a
// `today` / `nowIso` the caller supplies (never read from the request). The only I/O here is the three small
// KV helpers at the bottom (load / save / count).
//
// The record lives at `osad_self:{CODE}` (same KV binding as `osad_hw:`) and is NEVER mixed with it:
//   games:  { [story_id]: { [game]: { best, plays, first_at, last_at } } }
//   listens:{ [story_id]: n }
//   weeks:  { [monday]: [story_id...] }   distinct stories listened to or played, newest 12 weeks
//   day:    { date, paid, n }             paid = 💎 from self-reading today (Vietnam date); n = events
//
// Dependency note: read2lead-library-complete imports this file and must keep a SMALL dependency set (no R2,
// no media streamer). So this file imports nothing, and does not reuse osad-homework.mjs date helpers.

export const SELF_RECORD_PREFIX = 'osad_self:';
export const SELF_PAID_PER_DAY = 200;
export const SELF_LISTEN_DIAMONDS = 10;
export const SELF_GAMES = Object.freeze(['pic', 'boss', 'fix_mem']);
export const SELF_PAY_BY_STARS = Object.freeze([0, 0, 10, 15]);
export const SELF_DAILY_EVENT_CAP = 400;
export const SELF_LISTEN_GUARD_MS = 20 * 1000;
export const SELF_WEEKS_KEPT = 12;

export const CODE_EXPIRED = Object.freeze({ error: 'code_expired', message: 'Mã đã hết hạn. Vui lòng liên hệ Felix qua Zalo để gia hạn.' });

const isInt = (n) => Number.isInteger(n);
const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

// ---------------------------------------------------------------------------
// Ids: library `c{L}-b{MM}-s{DD}`  <->  story key `L{L}_{Mon}_{DD}`
// ---------------------------------------------------------------------------

const MONTHS = Object.freeze(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
const DAYS_IN_MONTH = Object.freeze([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]); // Feb has 28: the stories have no leap day
const ID_PATTERN = /^c([123])-b(\d{2})-s(\d{2})$/;
const KEY_PATTERN = /^L([123])_([A-Z][a-z]{2})_(\d{2})$/;
const pad2 = (n) => String(n).padStart(2, '0');

/** `c1-b01-s05` -> `L1_Jan_05`, or null for anything that is not a calendar-valid level 1-3 id. */
export function storyIdToKey(id) {
  const m = typeof id === 'string' ? ID_PATTERN.exec(id) : null;
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return `L${m[1]}_${MONTHS[month - 1]}_${m[3]}`;
}

/** `L1_Jan_05` -> `c1-b01-s05`, or null. The exact inverse of storyIdToKey. */
export function storyKeyToId(key) {
  const m = typeof key === 'string' ? KEY_PATTERN.exec(key) : null;
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]) + 1;
  const day = Number(m[3]);
  if (month < 1 || day < 1 || day > DAYS_IN_MONTH[month - 1]) return null;
  return `c${m[1]}-b${pad2(month)}-s${m[3]}`;
}

export const isSelfStoryId = (id) => storyIdToKey(id) !== null;
export const isSelfGame = (game) => SELF_GAMES.includes(game);
export const isStars = (n) => isInt(n) && n >= 0 && n <= 3;

// ---------------------------------------------------------------------------
// Dates (Vietnam dates arrive as `today`; this file never reads a clock)
// ---------------------------------------------------------------------------

const DAY_MS = 86400000;
const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
/** The Monday of the week that holds `date` (YYYY-MM-DD). */
export const weekStartOf = (date) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

// ---------------------------------------------------------------------------
// The record
// ---------------------------------------------------------------------------

export const selfRecordKey = (code) => `${SELF_RECORD_PREFIX}${String(code || '').trim().toUpperCase()}`;

export const emptySelfRecord = () => ({ schema_version: 1, games: {}, listens: {}, weeks: {}, day: { date: null, paid: 0, n: 0 } });

/** Defensive read of whatever is stored: anything unusable is dropped, never thrown. */
export function normalizeSelfRecord(raw) {
  const out = emptySelfRecord();
  const src = plain(raw);
  for (const [id, byGame] of Object.entries(plain(src.games))) {
    if (!isSelfStoryId(id)) continue;
    const kept = {};
    for (const game of SELF_GAMES) {
      const g = plain(plain(byGame)[game]);
      if (!isStars(g.best) || !isInt(g.plays) || g.plays < 0) continue;
      kept[game] = { best: g.best, plays: g.plays, first_at: typeof g.first_at === 'string' ? g.first_at : null, last_at: typeof g.last_at === 'string' ? g.last_at : null };
    }
    if (Object.keys(kept).length) out.games[id] = kept;
  }
  for (const [id, n] of Object.entries(plain(src.listens))) if (isSelfStoryId(id) && isInt(n) && n > 0) out.listens[id] = n;
  const weeks = Object.keys(plain(src.weeks)).filter((w) => /^\d{4}-\d{2}-\d{2}$/.test(w)).sort().reverse().slice(0, SELF_WEEKS_KEPT);
  for (const w of weeks) {
    const ids = Array.isArray(src.weeks[w]) ? src.weeks[w].filter((id) => isSelfStoryId(id)) : [];
    out.weeks[w] = [...new Set(ids)];
  }
  const day = plain(src.day);
  out.day = {
    date: typeof day.date === 'string' ? day.date : null,
    paid: isInt(day.paid) && day.paid >= 0 ? day.paid : 0,
    n: isInt(day.n) && day.n >= 0 ? day.n : 0,
  };
  return out;
}

/** The day counters as they stand on `today`: a new Vietnam day starts at 0. */
export const dayOf = (record, today) => (record.day?.date === today ? { date: today, paid: record.day.paid || 0, n: record.day.n || 0 } : { date: today, paid: 0, n: 0 });

/** What the screens show: { paid, cap }. */
export const dayView = (record, today) => ({ paid: dayOf(record, today).paid, cap: SELF_PAID_PER_DAY });

/** One event against the daily event cap (400). Over the cap: {ok:false} and the record comes back unchanged. */
export function countSelfEvent(record, today) {
  const day = dayOf(record, today);
  if (day.n >= SELF_DAILY_EVENT_CAP) return { ok: false, record };
  return { ok: true, record: { ...record, day: { ...day, n: day.n + 1 } } };
}

/** The diamonds a play of `value` pays today: min(value, 200 - paid today). `limited` = the cap cut it short. */
export function awardFor(record, today, value) {
  const want = Math.max(0, Number(value) || 0);
  const award = Math.min(want, Math.max(0, SELF_PAID_PER_DAY - dayOf(record, today).paid));
  return { award, limited: award < want };
}

/** Adds what was really paid to today's total (pure). */
export function addSelfPaid(record, today, applied) {
  const day = dayOf(record, today);
  return { ...record, day: { ...day, paid: day.paid + (isInt(applied) && applied > 0 ? applied : 0) } };
}

/** The 💎 value of ONE play, by the stars of THIS play. */
export const gameValue = (stars) => SELF_PAY_BY_STARS[isStars(stars) ? stars : 0];

function touchWeek(record, weekStart, storyId) {
  const weeks = { ...plain(record.weeks) };
  const ids = Array.isArray(weeks[weekStart]) ? weeks[weekStart] : [];
  weeks[weekStart] = ids.includes(storyId) ? ids : [...ids, storyId];
  const kept = {};
  for (const w of Object.keys(weeks).sort().reverse().slice(0, SELF_WEEKS_KEPT)) kept[w] = weeks[w];
  return kept;
}

/** One finished game: best = max, plays + 1, times, and the story joins this week's list. Pure. */
export function applySelfGame(record, { storyId, game, stars, weekStart, nowIso }) {
  const games = plain(record.games);
  const story = plain(games[storyId]);
  const prev = plain(story[game]);
  const next = {
    best: Math.max(isStars(prev.best) ? prev.best : 0, stars),
    plays: (isInt(prev.plays) ? prev.plays : 0) + 1,
    first_at: prev.first_at || nowIso,
    last_at: nowIso,
  };
  return { ...record, games: { ...games, [storyId]: { ...story, [game]: next } }, weeks: touchWeek(record, weekStart, storyId) };
}

/** One full listen that counts: listens[story] + 1 and the story joins this week's list. Pure. */
export function applySelfListen(record, { storyId, weekStart }) {
  const listens = plain(record.listens);
  return { ...record, listens: { ...listens, [storyId]: (isInt(listens[storyId]) ? listens[storyId] : 0) + 1 }, weeks: touchWeek(record, weekStart, storyId) };
}

/** True when the last listen of THIS story was under 20 seconds before `nowIso`. */
export function listenTooSoon(lastIso, nowIso) {
  const last = Date.parse(lastIso);
  const now = Date.parse(nowIso);
  return Number.isFinite(last) && Number.isFinite(now) && now - last < SELF_LISTEN_GUARD_MS;
}

/** Distinct stories listened to or played in the week that starts on `weekStart`. */
export const selfReadCountOf = (record, weekStart) => {
  const ids = normalizeSelfRecord(record).weeks[weekStart];
  return Array.isArray(ids) ? ids.length : 0;
};

/** Best stars per game and the listen count for the screens: { listens, pic, boss, fix_mem }. */
export function mineView(record) {
  const out = {};
  const ids = new Set([...Object.keys(record.listens || {}), ...Object.keys(record.games || {})]);
  for (const id of ids) {
    const g = plain(record.games?.[id]);
    out[id] = { listens: record.listens?.[id] || 0, pic: g.pic?.best || 0, boss: g.boss?.best || 0, fix_mem: g.fix_mem?.best || 0 };
  }
  return out;
}

/** Same rule as read2lead-library-complete: a code with expires_at before today (UTC date) is expired. */
export const isCodeExpired = (codeRecord, nowIso) => Boolean(codeRecord?.expires_at && codeRecord.expires_at < String(nowIso).slice(0, 10));

// ---------------------------------------------------------------------------
// KV helpers (the only I/O in this file)
// ---------------------------------------------------------------------------

/**
 * Loads the record. A damaged value (not valid JSON) reads as empty; a storage failure is NOT swallowed,
 * so a network problem can never look like an empty record and let the daily limit start over.
 */
export async function loadSelfRecord(kv, code) {
  let raw;
  try {
    raw = await kv.get(selfRecordKey(code), { type: 'json' });
  } catch (error) {
    if (error instanceof SyntaxError) return emptySelfRecord();
    throw error;
  }
  return normalizeSelfRecord(raw);
}

export async function saveSelfRecord(kv, code, record) {
  const { schema_version, games, listens, weeks, day } = normalizeSelfRecord(record);
  await kv.put(selfRecordKey(code), JSON.stringify({ schema_version, games, listens, weeks, day, updated_at: new Date().toISOString() }));
}

/** The class board count: never throws, a missing or damaged record is 0. */
export async function loadSelfReadCount(kv, code, weekStart) {
  try {
    return selfReadCountOf(await loadSelfRecord(kv, code), weekStart);
  } catch {
    return 0;
  }
}
