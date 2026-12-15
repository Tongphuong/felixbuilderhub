// "Wake the Story" rules (R2L-OSAD-WAKE, spec 4). PURE: no I/O, no clock reads (callers pass `nowIso`).
//
// The kid's wake state lives in the `osad_hw:{CODE}` record at games[story_key].wake:
//   { awake:[panel], voiced:[panel], np, plays, paid, secs, first_at, last_at }
// (sorted unique ints; voiced is a subset of awake). 10 diamonds are paid ONCE per story, when every picture
// has been voiced, only while the task's week is open. This file must stay free of network and background calls.

export const WAKE_PAY = 10;
export const WAKE_REASON = 'Đánh thức truyện';
export const WAKE_DEFAULT_NP = 5;
export const WAKE_MAX_SECS_PER_EVENT = 1800;

const isInt = (n) => Number.isInteger(n);
const plainObject = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const sortedUnique = (list) => [...new Set((Array.isArray(list) ? list : []).filter((n) => isInt(n) && n >= 0))].sort((a, b) => a - b);

/** The story's pictures: the DISTINCT `si` values of a (valid) pack, sorted. */
export const panelsOf = (pack) => sortedUnique((Array.isArray(pack?.sentences) ? pack.sentences : []).map((s) => s?.si));

/** `secs` of an event: an integer >= 0 capped at 1800; anything else counts as 0 (ignored). */
export const cleanSecs = (secs) => (isInt(secs) && secs >= 0 ? Math.min(secs, WAKE_MAX_SECS_PER_EVENT) : 0);

export const WAKE_MAX_TRIES_PER_EVENT = 60;
const TRIES_FIELDS = ['said', 'low', 'off'];

/**
 * The speaking tries an event reports (R2L-OSAD-SAY-SOLO 3.5): { said, low, off } holding only the fields that are whole numbers
 * 0..60. Anything else is ignored, never an error. `null` when no field is valid (an old page sends none).
 * said = steps that ended with a score; low = ended by "Đi tiếp" after 3 low tries; off = passed because the scorer gave no answer.
 */
export function cleanTries(event) {
  const src = plainObject(event);
  const out = {};
  for (const field of TRIES_FIELDS) {
    const v = src[field];
    if (isInt(v) && v >= 0 && v <= WAKE_MAX_TRIES_PER_EVENT) out[field] = v;
  }
  return Object.keys(out).length ? out : null;
}

/** The running totals stored at wake.tries ({ said, low, off }), or null when none are stored. Never part of a kid's answer. */
export function storedTries(storyGames) {
  const t = plainObject(plainObject(plainObject(storyGames).wake).tries);
  if (!TRIES_FIELDS.some((f) => t[f] !== undefined)) return null;
  return Object.fromEntries(TRIES_FIELDS.map((f) => [f, isInt(t[f]) && t[f] > 0 ? t[f] : 0]));
}

/** A stored wake entry, normalised. */
export function readWake(storyGames) {
  const w = plainObject(plainObject(storyGames).wake);
  const awake = sortedUnique(w.awake);
  return {
    awake,
    voiced: sortedUnique(w.voiced).filter((p) => awake.includes(p)),
    np: isInt(w.np) && w.np > 0 ? w.np : WAKE_DEFAULT_NP,
    plays: isInt(w.plays) && w.plays > 0 ? w.plays : 0,
    paid: isInt(w.paid) && w.paid > 0 ? w.paid : 0,
    secs: isInt(w.secs) && w.secs > 0 ? w.secs : 0,
    first_at: typeof w.first_at === 'string' ? w.first_at : undefined,
    last_at: typeof w.last_at === 'string' ? w.last_at : undefined,
  };
}

/** True when `list` holds every one of `panels` (and there is at least one picture). */
export const coversAll = (list, panels) => panels.length > 0 && panels.every((p) => list.includes(p));

/**
 * Applies one wake event (pure; returns a new record). awake gets `panel`; voiced gets it only when `voiced`;
 * plays += 1; secs += cleanSecs; np = the pack's picture count. `paid` is carried over (the caller adds what was applied).
 */
export function applyWake(record, { storyKey, panels, panel, voiced, secs, nowIso, tries }) {
  const games = plainObject(record.games);
  const story = plainObject(games[storyKey]);
  const prev = readWake(story);
  // `tries` (cleanTries output): added to the running totals only when the event has a valid number or totals are already stored.
  const was = storedTries(story);
  const add = tries ? cleanTries(tries) : null;
  const totals = add || was
    ? Object.fromEntries(TRIES_FIELDS.map((f) => [f, (was?.[f] || 0) + (add?.[f] || 0)]))
    : null;
  const next = {
    awake: sortedUnique([...prev.awake, panel]),
    voiced: voiced ? sortedUnique([...prev.voiced, panel]) : prev.voiced,
    np: panels.length,
    plays: prev.plays + 1,
    paid: prev.paid,
    secs: prev.secs + cleanSecs(secs),
    first_at: prev.first_at || nowIso,
    last_at: nowIso,
    ...(totals ? { tries: totals } : {}),
  };
  return { ...record, games: { ...games, [storyKey]: { ...story, wake: next } } };
}

/** The diamonds still owed: WAKE_PAY when every picture is voiced, nothing paid yet and the week is open; else 0. */
export function wakeDelta(record, { storyKey, panels, open }) {
  const w = readWake(plainObject(plainObject(record.games)[storyKey]));
  return open && w.paid === 0 && coversAll(w.voiced, panels) ? WAKE_PAY : 0;
}

/** Adds what the reward really applied to games[story].wake.paid (pure). */
export function addWakePaid(record, storyKey, applied) {
  const games = plainObject(record.games);
  const story = plainObject(games[storyKey]);
  const prev = plainObject(story.wake);
  const paid = (isInt(prev.paid) ? prev.paid : 0) + (isInt(applied) && applied > 0 ? applied : 0);
  return { ...record, games: { ...games, [storyKey]: { ...story, wake: { ...prev, paid } } } };
}

/** `wake` of a story view: {enabled:true, awake, voiced, np, paid, done}. done = awake covers np (a count, as only valid pictures are stored). */
export function wakeViewOf(storyGames) {
  const w = readWake(storyGames);
  return { enabled: true, awake: w.awake, voiced: w.voiced, np: w.np, paid: w.paid, done: w.awake.length >= w.np };
}

/** `stations.say` of a switched-on story: best 3 voiced all, 1 awake all, else 0; never locked. */
export function sayFromWake(storyGames) {
  const w = readWake(storyGames);
  const best = w.voiced.length >= w.np ? 3 : w.awake.length >= w.np ? 1 : 0;
  const state = best >= 2 ? 'passed' : w.plays >= 1 ? 'tried' : 'open';
  return { best, plays: w.plays, paid: w.paid, state };
}

/** The event response's `wake` ({awake, voiced, np, paid, done}) for a switched-on story. */
export function wakeEventView(storyGames) {
  const { enabled, ...rest } = wakeViewOf(storyGames);
  return rest;
}
