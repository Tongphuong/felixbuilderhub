// R2L-XMAS-OSAD Lane B: One Story a Day library listening + the Christmas 2026 countdown.
// Pure functions only (no storage, no request): the route and Lane H's homework submit
// own the reads/writes, so every rule here is testable with plain objects.
//
// State lives at the TOP LEVEL of the account record (`christmas_2026`,
// `library_completions`), never inside `progress`: normalizeProgressState() drops
// unknown fields (takeover map, landmine 5).
import { isStoryPack } from './story-catalogue.mjs';
import { applyPackCompletion, vietnamDateKey } from '../../api/_read2lead-v2-state.js';

export const LIBRARY_STORY_DIAMONDS = 10;      // 5 per page x 2 pages (Phuong, 2026-11-27)
export const CHRISTMAS_DOORS = 24;
export const CHRISTMAS_FIRST_DAY = '2026-12-01'; // inclusive, Vietnam date
export const CHRISTMAS_LAST_DAY = '2027-01-01';  // inclusive, Vietnam date

const REVIEWED = new Set(['reviewed_pass', 'reviewed_retry', 'reviewed_pass_web', 'reviewed_retry_web', 'reviewed_pass_web_v2']);
const STORY_ID = /^c[123]-b\d{2}-s\d{2}$/;
export const isLibraryStoryId = value => typeof value === 'string' && STORY_ID.test(value);

/** An original (StoryWeaver) book the child has not finished: retired, never resumed. */
export function isUnfinishedOriginalPack(pack) {
  return Boolean(pack?.pack_id) && !isStoryPack(pack)
    && pack.status !== 'generation_in_progress' && !REVIEWED.has(pack.status);
}

/** `now` is a test seam only: a Date, epoch ms, ISO string or a function returning one. Never a request value. */
export function resolveNow(now) {
  const value = typeof now === 'function' ? now() : now;
  const date = value === undefined || value === null ? new Date() : new Date(value);
  if (!Number.isFinite(date.getTime())) throw Error('invalid_now');
  return date;
}

/** Vietnam calendar day (UTC+7, no DST) as YYYY-MM-DD. */
export const vietnamToday = now => vietnamDateKey(resolveNow(now).toISOString());

export const christmasActive = now => {
  const day = vietnamToday(now);
  return day >= CHRISTMAS_FIRST_DAY && day <= CHRISTMAS_LAST_DAY;
};

/** Highest door that may be open today: door n is not available before n December. */
export function maxDoorToday(now) {
  const day = vietnamToday(now);
  if (day < CHRISTMAS_FIRST_DAY || day > CHRISTMAS_LAST_DAY) return 0;
  return day.startsWith('2026-12-') ? Math.min(CHRISTMAS_DOORS, Number(day.slice(8))) : CHRISTMAS_DOORS;
}

/** Defensive read of the stored state: 1..24, unique, sorted; the hat only counts with all 24 doors. */
export function readChristmasState(account) {
  const raw = account?.christmas_2026;
  const doors = [...new Set((Array.isArray(raw?.doors) ? raw.doors : [])
    .filter(n => Number.isInteger(n) && n >= 1 && n <= CHRISTMAS_DOORS))].sort((a, b) => a - b);
  const opened = raw?.opened && typeof raw.opened === 'object' && !Array.isArray(raw.opened) ? raw.opened : {};
  return { doors, opened, hat_unlocked: raw?.hat_unlocked === true || doors.length === CHRISTMAS_DOORS };
}

/** The server-side hat lock reads this: true for good once all 24 doors were opened, in or out of season. */
export const santaHatUnlocked = account => readChristmasState(account).hat_unlocked;

/** What the progress response carries: only 1 Dec - 1 Jan (Vietnam), null otherwise. */
export function christmasView(account, { now } = {}) {
  if (!christmasActive(now)) return null;
  const state = readChristmasState(account);
  return {
    active: true,
    today_vn: vietnamToday(now),
    doors_open: state.doors,
    // Next door in sequence (each finished activity opens the next one); null when all 24 are open.
    next_door: state.doors.length < CHRISTMAS_DOORS ? state.doors.length + 1 : null,
    hat_unlocked: state.hat_unlocked,
  };
}

/**
 * Open the next door for one finished activity (a library story listened to the end, or a
 * submitted homework). The caller invokes it ONCE per activity that actually paid, so "one door
 * per activity" holds; this function never opens more than one. No diamonds, ever.
 * Returns { ok, door, reason, account, doors_open, hat_unlocked }; the input is never mutated.
 */
export function openChristmasDoor(account, { now } = {}) {
  const state = readChristmasState(account);
  const refuse = reason => ({ ok: false, door: null, reason, account, doors_open: state.doors, hat_unlocked: state.hat_unlocked });
  if (!christmasActive(now)) return refuse('not_in_season');
  const door = state.doors.length + 1;
  if (door > CHRISTMAS_DOORS) return refuse('all_doors_open');
  if (door > maxDoorToday(now)) return refuse('door_not_yet');
  const doors = [...state.doors, door];
  const hat = doors.length === CHRISTMAS_DOORS;
  return {
    ok: true, door, reason: null, doors_open: doors, hat_unlocked: hat,
    account: { ...account, christmas_2026: { doors, opened: { ...state.opened, [door]: resolveNow(now).toISOString() }, hat_unlocked: hat } },
  };
}

/**
 * Library completion, pure. Pays LIBRARY_STORY_DIAMONDS once per story_id through the existing
 * per-pack diamond ledger (page_diamonds_paid) via applyPackCompletion, so completed_packs, the
 * pack history and the weekly Stars reading board credit it exactly like one finished book.
 * The account-level `library_completions[story_id]` is the authority for "already paid"
 * (completed_pack_ids only remembers the last 100).
 */
export function applyLibraryCompletion({ account, state, story, now }) {
  const id = story.id, key = 'library:' + id, at = resolveNow(now).toISOString();
  const done = account.library_completions && typeof account.library_completions === 'object' ? account.library_completions : {};
  if (Object.hasOwn(done, id)) return { already: true, paid: 0, account, state };
  let nextState = state, paid = 0;
  // Recovery: a previous attempt saved the balance but not the account record.
  if (!state.completed_pack_ids.includes(key)) {
    const applied = applyPackCompletion(state, {
      packId: key, completedAt: at, pageDiamonds: LIBRARY_STORY_DIAMONDS,
      rewardsEarned: { diamonds: 0, xp: 0 }, learningSource: key, learningKind: 'story_questions',
    });
    paid = applied.diamonds_credited;
    // Titles for the parent surfaces: pack_history rows are free-form.
    nextState = { ...applied.state, pack_history: [{ ...applied.state.pack_history[0], story_title: story.title,
      library_story_id: id, review_summary: { completed: true } }, ...applied.state.pack_history.slice(1)] };
  }
  const progress = account.progress || {};
  const nextAccount = {
    ...account,
    library_completions: { ...done, [id]: { at, diamonds: paid, title: story.title } },
    progress: { ...progress, completed_packs: nextState.completed_packs, last_activity_at: at,
      review_history: [{ pack_id: key, status: 'reviewed_library_listen', title: story.title, topic: '',
        level: nextState.current_level, reviewed_at: at, library_story_id: id, schema_version: 2 },
      ...(Array.isArray(progress.review_history) ? progress.review_history : [])].slice(0, 20) },
  };
  return { already: false, paid, account: nextAccount, state: nextState };
}
