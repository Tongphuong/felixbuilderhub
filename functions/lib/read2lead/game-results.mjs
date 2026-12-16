// R2L-GAME-RESULTS: how one kid did in the games of one story (the teacher's marking screen, the board and the
// Telegram message). PURE: no network, no storage, no clock. The caller reads the record / pack and passes them in.
//
// Station values come from the SAME functions as the kid's week view and the class board (stationStates, sayFromWake):
// there is no second rule here. The access code and the video key never enter an answer.
import { stationStates } from './osad-homework.mjs';
import { sayFromWake } from './osad-wake.mjs';
import { BONUS_GAMES, STATION_GAMES } from './osad-homework-play.mjs';

/** Game titles, server constants. tests/read2lead-game-results.test.mjs keeps them equal to GAME_INFO in src/lib/osad-games/solo.mjs. */
export const GAME_TITLES = Object.freeze({
  pic: 'Which picture?',
  boss: 'Boss Battle',
  fix_mem: 'Fix the Story',
  say: 'Say it like the book',
  rain: 'Word Rain',
  train: 'Story Train',
  ghost: 'Ghost Words',
  order: 'Story order',
  boss_hard: 'Boss Hard',
});
export const WAKE_TITLE = 'Wake the Story';
export const MAX_MISSED = 30;

const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);

/** text/answer of one missed item from the approved pack, or null when the item does not exist. (Moved here from osad-board.js.) */
export function itemText(pack, item) {
  const quiz = /^quiz\.(\d+)$/.exec(item);
  if (quiz) {
    const q = pack.extra?.quiz?.[Number(quiz[1])];
    return q ? { text: q.q, answer: Array.isArray(q.a) ? q.a[0] : '' } : null;
  }
  const fix = /^fix\.(\d+)\.(\d+)$/.exec(item);
  if (fix) {
    const f = pack.extra?.fix?.[Number(fix[1])]?.[Number(fix[2])];
    return f ? { text: `“${f.fake}” → “${f.word}”`, answer: pack.sentences?.[f.s]?.text ?? '' } : null;
  }
  return null;
}

/** The wrong questions of a story: only ids the pack still has, in PACK order (quiz.0.., then fix.S.N), no repeats, at most 30.
 * A missing or damaged pack gives []. */
function missedOf(missedIds, pack) {
  if (!pack || typeof pack !== 'object' || !Array.isArray(missedIds) || !missedIds.length) return [];
  const wanted = new Set(missedIds.filter((id) => typeof id === 'string'));
  const out = [];
  const take = (item) => {
    if (out.length >= MAX_MISSED || !wanted.has(item)) return;
    const found = itemText(pack, item);
    if (found) out.push({ item, text: found.text, answer: found.answer });
  };
  const quiz = Array.isArray(pack.extra?.quiz) ? pack.extra.quiz : [];
  for (let i = 0; i < quiz.length; i++) take(`quiz.${i}`);
  const fix = Array.isArray(pack.extra?.fix) ? pack.extra.fix : [];
  for (let s = 0; s < fix.length; s++) {
    const row = Array.isArray(fix[s]) ? fix[s] : [];
    for (let n = 0; n < row.length; n++) take(`fix.${s}.${n}`);
  }
  return out;
}

/**
 * One story's results for the teacher.
 * @param {object} input
 * @param {object} input.record      the kid's osad_hw record (loadOsadRecord shape)
 * @param {object} input.entry       the assignment { task_id, story_key, title? } (title falls back to the story key)
 * @param {string} input.weekStart   the entry's week (YYYY-MM-DD): listens are counted for that week
 * @param {boolean} input.wakeOn     the story is switched on for Wake the Story (station 4 comes from the wake record)
 * @param {object|null} input.pack   the approved game pack (data.json), or null when missing / damaged
 * @param {boolean} input.gameReady  the story has an approved game pack
 * @param {object} input.video       { status, mark? } as in storyViewFor().video
 */
export function storyResults({ record, entry, weekStart, wakeOn, pack, gameReady, video }) {
  const storyKey = entry.story_key;
  const storyGames = plain(plain(record?.games)[storyKey]);
  const states = stationStates(storyGames);
  if (wakeOn) states.say = sayFromWake(storyGames);
  const stations = STATION_GAMES.map((id) => ({
    id,
    title: id === 'say' && wakeOn ? WAKE_TITLE : GAME_TITLES[id],
    best: states[id].best,
    plays: states[id].plays,
    state: states[id].state,
  }));
  const bonus = BONUS_GAMES
    .map((id) => ({ id, title: GAME_TITLES[id], best: count(plain(storyGames[id]).best), plays: count(plain(storyGames[id]).plays) }))
    .filter((g) => g.plays >= 1);
  const status = video?.status === 'marked' || video?.status === 'submitted' ? video.status : 'todo';
  return {
    task_id: entry.task_id,
    story_key: storyKey,
    title: typeof entry.title === 'string' && entry.title ? entry.title : storyKey,
    game_ready: gameReady === true,
    stations,
    bonus,
    listens: count(plain(plain(record?.listens)[weekStart])[storyKey]),
    missed: missedOf(plain(record?.missed)[storyKey], pack),
    video: status === 'marked' && Number.isInteger(video?.mark?.diamonds) ? { status, mark: { diamonds: video.mark.diamonds } } : { status },
  };
}
