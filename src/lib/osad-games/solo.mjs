// R2L-OSAD-HOMEWORK-PATH lane UA: the pure rules of the SOLO (homework) games, ported from Phuong's story_games.html
// (reference only; no book content here). No DOM, no audio, no storage: plain functions, unit-tested.
// Star thresholds, hearts, timers and flows are the template's, exactly. Every shuffle goes through mixSeed/rngFrom
// (addendum U-1 of SPEC_R2L_OSAD_GAMES.md): never `seed + i`, never an unseeded random.
import { mixSeed, rngFrom, shuffleSeeded, answerOrder, fixModel } from './engine.mjs';

// ---------- the games ----------

// Station and bonus ids are the server's (SPEC_R2L_OSAD_HOMEWORK_PATH §4.3). `tpl` = the template mode it ports.
export const GAME_INFO = {
  pic: { station: 1, paid: true, icon: '👂', title: 'Which picture?', vi: 'Nghe câu, rồi chạm vào bức tranh đúng.', short: 'Nghe câu, chọn đúng tranh', tpl: 'Picture Detective mode 0' },
  boss: { station: 2, paid: true, icon: '⚔️', title: 'Boss Battle', vi: 'Trả lời câu hỏi về truyện để đánh bại con quái vật.', short: 'Trả lời câu hỏi về truyện · 3★ được thêm +5💎', tpl: 'Boss Battle mode 0' },
  fix_mem: { station: 3, paid: true, icon: '🧠', title: 'Fix the Story', vi: 'Tìm từ sai, không có tiếng: nhớ truyện nhé!', short: 'Tìm từ sai, không có tiếng: nhớ truyện nhé! · 2★ = +10💎', tpl: 'Fix the Story mode 1' },
  say: { station: 4, paid: false, icon: '🦜', title: 'Say it like the book', vi: 'Nghe giọng sách, rồi nói lại giống hệt nhé.', short: 'Nghe giọng sách rồi nói theo', tpl: 'new (station 4)' },
  rain: { station: 0, paid: false, icon: '🌧️', title: 'Word Rain', vi: 'Nghe câu, rồi chạm các cụm chữ đang rơi theo đúng thứ tự.', short: 'Word Rain', tpl: 'Word Rain, 3 levels' },
  train: { station: 0, paid: false, icon: '🚂', title: 'Story Train', vi: 'Xếp các câu của truyện thành các toa tàu theo đúng thứ tự.', short: 'Story Train', tpl: 'Story Train' },
  ghost: { station: 0, paid: false, icon: '👻', title: 'Ghost Words', vi: 'Nghe truyện, thấy chữ ma hiện ra thì chạm vào đúng lúc nghe thấy.', short: 'Ghost Words', tpl: 'Ghost Words' },
  order: { station: 0, paid: false, icon: '🔢', title: 'Story order', vi: 'Nghe cả truyện, rồi chạm các bức tranh theo đúng thứ tự.', short: 'Story order', tpl: 'Picture Detective mode 1' },
  boss_hard: { station: 0, paid: false, icon: '⚡', title: 'Boss Hard', vi: 'Không nghe truyện, 10 giây mỗi câu. Con nhớ lại nhé!', short: 'Boss Hard', tpl: 'Boss Battle mode 1' },
};
export const GAME_IDS = Object.keys(GAME_INFO);
export const STATION_IDS = ['pic', 'boss', 'fix_mem', 'say'];
export const BONUS_IDS = ['rain', 'train', 'ghost', 'order', 'boss_hard'];
export const PAID_IDS = ['pic', 'boss', 'fix_mem'];
export const isGameId = id => Object.prototype.hasOwnProperty.call(GAME_INFO, id);
export const NEXT_STATION = { pic: 'boss', boss: 'fix_mem', fix_mem: 'say', say: null };

// ---------- stars (the template's rules) ----------

export const HEARTS = 3;
// Picture Detective, Boss Battle, Fix the Story: stars follow the hearts left (template heartStars). Out of hearts = 0 stars.
export const heartStars = hearts => (hearts >= 3 ? 3 : hearts >= 2 ? 2 : 1);
export const rainStars = wrong => (wrong === 0 ? 3 : wrong <= 4 ? 2 : 1);
export const trainStars = wrong => (wrong === 0 ? 3 : wrong <= 3 ? 2 : 1);
export function ghostStars(caught, total) {
  const p = total > 0 ? caught / total : 0;
  return p >= 0.85 ? 3 : p >= 0.6 ? 2 : p >= 0.3 ? 1 : 0;
}
// Station 4 (spec 5.1): the average sentence score >= 80 -> 3, >= 50 -> 2, otherwise 1 (once every sentence is done).
export function sayStars(scores) {
  const n = Array.isArray(scores) ? scores.length : 0;
  if (!n) return 1;
  const avg = scores.reduce((a, b) => a + (Number(b) || 0), 0) / n;
  return avg >= 80 ? 3 : avg >= 50 ? 2 : 1;
}
export const sentenceStars = score => (score >= 80 ? 3 : score >= 50 ? 2 : 1);
export const END_TITLES = ['Keep trying!', 'Good job!', 'Great listening!', 'Perfect!'];
export const endTitle = stars => END_TITLES[Math.max(0, Math.min(3, stars | 0))];
export const clampStars = n => Math.max(0, Math.min(3, Math.trunc(Number(n) || 0)));

// ---------- shared helpers ----------

export const norm = t => String(t == null ? '' : t).toLowerCase().replace(/[^a-z' ]/g, '').replace(/\s+/g, ' ').trim();
const shuffleWith = (arr, rng) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// A fresh seed per play (the page passes Date.now() + a play counter; tests pass fixed ones).
export const playSeed = (now, n = 0) => ((Math.trunc(Number(now) || 0) + Math.imul(n | 0, 7919)) % 900000) + 1;

// ---------- Picture Detective ----------

// Mode 0 ("pic"): one question per unit (a unit = sentence + its lower-case continuations), in seeded order.
export const detQueue = (units, seed) => shuffleSeeded(units.map((_, k) => k), mixSeed(seed, 'det-queue', 0));
// The panels in a seeded order (a different one each round, k = round index).
export const panelOrder = (np, seed, k = 0) => shuffleSeeded([...Array(np).keys()], mixSeed(seed, 'det-panels', k));
export const DET_TIMER_MS = 9000;

// ---------- Boss Battle ----------

export const BOSS_TIMER_MS = { boss: 20000, boss_hard: 10000 };
// Questions in seeded order; every question carries its original number `qi` (the server's item id is `quiz.${qi}`)
// and its 4 answers in a seeded display order (a[0] is the right one).
export function bossQuestions(quiz, seed, round = 0) {
  const order = shuffleSeeded((quiz || []).map((_, i) => i), mixSeed(seed, 'boss-q', round));
  return order.map(qi => ({ ...quiz[qi], qi, opts: answerOrder(quiz[qi].a, mixSeed(seed, 'boss-opts', round * 64 + qi)), left: false }));
}
// Template: when the queue runs out, the questions that were answered wrong or timed out come back once more, reshuffled.
export function bossRecycle(qs, seed, round) {
  const again = qs.filter(q => q.left);
  if (!again.length) return qs;
  const back = shuffleSeeded(again.map(q => q.qi), mixSeed(seed, 'boss-again', round));
  return qs.concat(back.map(qi => {
    const q = qs.find(x => x.qi === qi);
    return { ...q, left: false, opts: answerOrder(q.a, mixSeed(seed, 'boss-opts', (round + 1) * 64 + qi)) };
  }));
}
export const quizItemId = qi => `quiz.${qi}`;
export const bossWrongIds = qs => [...new Set(qs.filter(q => q.everWrong).map(q => quizItemId(q.qi)))];

// ---------- Fix the Story (from memory = fix[1]) ----------

// `fix.S.J` for every wrong word of a set, parallel to fixModel(sentences, set).errs (J = the entry's index in the set).
export function fixItemIds(sentences, set, setIndex = 1) {
  const m = fixModel(sentences, set);
  const ids = [];
  let k = 0;
  (set || []).forEach((f, j) => {
    const e = m.errs[k];
    if (e && e.s === f.s && e.word === f.word && e.fake === f.fake) { ids[k] = `fix.${setIndex}.${j}`; k++; }
  });
  return ids;
}
export const fixPickerOptions = (err, seed, n) => shuffleSeeded(err.opts, mixSeed(seed, 'fix-opts', n));

// ---------- Word Rain ----------

export const RAIN_LEVELS = [
  { name: '1 Easy', vi: 'Dễ: thấy chữ trên kệ', fast: false, fall: 8.5, show: true, stream: false, decoys: 2 },
  { name: '2 Hidden', vi: 'Chữ trên kệ bị ẩn', fast: false, fall: 7, show: false, stream: true },
  { name: '3 Real speed', vi: 'Nghe tốc độ thật', fast: true, fall: 5, show: false, stream: true, tricky: true },
];
export const rainLanes = width => (width < 520 ? 2 : width < 900 ? 3 : 4);
export const rainRng = (seed, si, wave = 0) => rngFrom(mixSeed(seed, 'rain', si * 1000 + wave));

export function decoyPool(sentences, si) {
  const mine = new Set(sentences[si].chunks.map(c => norm(c.text)));
  const seen = new Set();
  const out = [];
  sentences.forEach(o => o.chunks.forEach(c => {
    const k = norm(c.text);
    if (!mine.has(k) && !seen.has(k)) { seen.add(k); out.push(c.text); }
  }));
  return out;
}
// A look-alike of a phrase: one longer word swapped for a word that is in the story ("Real speed" level).
export function trickyText(text, sentences, rng) {
  const words = sentences.flatMap(o => o.text.replace(/[^A-Za-z' ]/g, ' ').split(/\s+/)).filter(w => w.length > 3);
  const ws = text.split(' ');
  const idx = ws.map((w, i) => i).filter(i => ws[i].replace(/[^A-Za-z']/g, '').length > 3);
  if (!idx.length) return null;
  const i = idx[Math.floor(rng() * idx.length)];
  const core = ws[i].replace(/[^A-Za-z']/g, '');
  const alts = words.filter(w => w.toLowerCase() !== core.toLowerCase());
  if (!alts.length) return null;
  let alt = alts[Math.floor(rng() * alts.length)];
  if (core[0] === core[0].toLowerCase()) alt = alt.toLowerCase();
  ws[i] = ws[i].replace(core, alt);
  return ws.join(' ');
}
const similar = (a, b) => { const A = new Set(norm(a).split(' ')); return norm(b).split(' ').filter(w => A.has(w)).length; };
export function pickDecoys({ sentences, si, target, n, rng, tricky }) {
  const pool = shuffleWith(decoyPool(sentences, si), rng).sort((x, y) => similar(target, y) - similar(target, x));
  const h = Math.ceil(n / 2);
  const out = pool.slice(0, h).concat(shuffleWith(pool.slice(h), rng)).slice(0, n);
  if (tricky) {
    const t = trickyText(target, sentences, rng);
    if (t && norm(t) !== norm(target)) { if (out.length) out[0] = t; else out.push(t); }
  }
  return out;
}
// A wave of the Easy level: the needed phrase + decoys, one per lane, in seeded lanes.
export function rainWave({ sentences, si, need, level, lanes, rng }) {
  const c = sentences[si].chunks[need];
  const texts = [c.text, ...pickDecoys({ sentences, si, target: c.text, n: level.decoys, rng, tricky: level.tricky })].slice(0, lanes);
  const order = shuffleWith(texts.map((t, i) => i), rng);
  return texts.map((text, i) => ({ text, ci: i === 0 ? need : -1, lane: order[i], delay: rng() * 120 }));
}
// One drop of the streaming levels (2 and 3), or null when nothing may spawn now.
export function rainStream({ sentences, si, need, level, lanes, onScreen, usedLanes, rng }) {
  const s = sentences[si];
  const free = [...Array(lanes).keys()].filter(l => !usedLanes.has(l));
  if (!free.length) return null;
  const lane = free[Math.floor(rng() * free.length)];
  const needT = s.chunks[need].text;
  const r = rng();
  if (!onScreen.has(needT) && r < 0.55) return { text: needT, ci: need, lane };
  if (r < 0.75 && need + 1 < s.chunks.length) {
    const k = need + 1 + Math.floor(rng() * (s.chunks.length - need - 1));
    return { text: s.chunks[k].text, ci: k, lane };
  }
  const text = pickDecoys({ sentences, si, target: needT, n: 3, rng, tricky: level.tricky }).find(t => !onScreen.has(t));
  return text ? { text, ci: -1, lane } : null;
}
// What a tap on a drop does: 'right' (it is the needed phrase), 'early' (a later phrase of the sentence: "Not yet!"), 'wrong'.
export function rainTapKind({ dropText, dropCi, need, sentence }) {
  if (norm(dropText) === norm(sentence.chunks[need].text)) return 'right';
  return dropCi > need ? 'early' : 'wrong';
}

// ---------- Story Train ----------

export const TRAIN_MODES = [{ name: 'Listen & find', vi: 'Nghe câu rồi tìm đúng toa tàu' }, { name: 'What comes next?', vi: 'Nhìn tranh, tìm câu tiếp theo (nghe gợi ý khi sai)' }];
export const trainYard = (sentences, seed) => shuffleSeeded(sentences.map((_, i) => i), mixSeed(seed, 'train-yard', 0));
// The same sentence can appear twice: the wagon that was tapped leaves the yard, the yard keeps its copy in order.
export function trainTap(sentences, yard, need, i) {
  if (norm(sentences[i].text) !== norm(sentences[need].text)) return { ok: false, yard };
  const y = [...yard];
  y.splice(y.indexOf(i), 1);
  if (i !== need) { const k = y.indexOf(need); if (k >= 0) y[k] = i; }
  return { ok: true, yard: y };
}

// ---------- Ghost Words ----------

export const GHOST_ROUNDS = [0.25, 0.45, 0.7, 0.9];
const GHOST_STOP = new Set('a an the and but or so to of in on at is are am be it its he she we you they i my me his her our your their this that there with for do does did not can will'.split(' '));
export const ghostWords = sentences => sentences.flatMap((s, si) => s.words.map(([w, a, b]) => ({ w, a, b, si })));
// Content words first (seeded order), small words after: the rounds take a growing slice of this order.
export function ghostOrder(words, seed) {
  const content = [], small = [];
  words.forEach((x, k) => {
    const c = x.w.replace(/[^A-Za-z']/g, '').toLowerCase();
    if (c) (GHOST_STOP.has(c) || c.length < 3 ? small : content).push(k);
  });
  return shuffleSeeded(content, mixSeed(seed, 'ghost-content', 0)).concat(shuffleSeeded(small, mixSeed(seed, 'ghost-small', 0)));
}
export const ghostSet = (order, round) => new Set(order.slice(0, Math.round(GHOST_ROUNDS[round] * order.length)));
export const ghostCanTap = (t, word) => t >= word.a - 0.7;
export const ghostMissed = (t, word) => t >= 0 && t > word.b + 1.8;

// ---------- Station 4: say it like the book ----------

export const SAY_TRIES = 3;
// Warm feedback for one try (never shaming). `r` = scoreTranscript(...) of the sentence; `empty` = nothing was heard.
export function sayFeedback(r, empty = false) {
  if (empty) return { tone: 'none', stars: 0, head: 'Chưa nghe thấy giọng con', hint: 'Con nói to hơn một chút rồi thử lại nhé.' };
  const score = r.score_percent;
  const stars = sentenceStars(score);
  const weak = (r.words_missed || [])[0] || (r.words_close || [])[0] || '';
  const head = score >= 80 ? 'Giỏi!' : score >= 50 ? 'Gần đúng rồi!' : 'Mình thử lại nhé!';
  const hint = weak ? `Nghe lại chữ “${String(weak).replace(/[^A-Za-z'-]/g, '')}” rồi thử lần nữa nhé.` : 'Con nói rất rõ!';
  return { tone: score >= 80 ? 'great' : score >= 50 ? 'close' : 'retry', stars, head: `${head} ${r.exact_count}/${r.total_count} từ`, hint };
}
// A sentence is finished when the child moves on: after a try (any score) or a tap-skip (score 0).
export const sayCanAdvance = s => s.tries > 0 || s.skipped;
export const sayScoreOf = s => (s.skipped ? 0 : s.best);

// ---------- view helpers (the week list, the path, the home card) ----------

const MONTH_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export function dmy(date) {
  const m = MONTH_RE.exec(String(date || ''));
  return m ? `${+m[3]}/${+m[2]}` : '';
}
const WD = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
export function weekdayDmy(date) {
  const m = MONTH_RE.exec(String(date || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(d.getTime()) || d.getUTCMonth() !== +m[2] - 1) return '';
  return `${WD[d.getUTCDay()]} ${+m[3]}/${+m[2]}`;
}
export const weekRangeText = (start, end) => (dmy(start) && dmy(end) ? `Tuần ${dmy(start)} – ${dmy(end)} · hạn Chủ nhật` : '');
export const listenPct = l => {
  const goal = Math.max(0, Number(l && l.goal) || 0), count = Math.max(0, Number(l && l.count) || 0);
  return goal ? Math.min(100, Math.round((count / goal) * 100)) : 0;
};
export const listenText = l => `${Math.max(0, Number(l && l.count) || 0)}/${Math.max(0, Number(l && l.goal) || 0)}`;
// The 4 station dots + the video dot of a story: each { n, kind: 'ok'|'now'|'idle'|'vid', label }.
export function miniDots(story) {
  const st = (story && story.stations) || {};
  const out = STATION_IDS.map((id, i) => {
    const state = st[id] && st[id].state;
    const kind = state === 'passed' ? 'ok' : state === 'locked' ? 'idle' : 'idle';
    return { n: i + 1, kind, id };
  });
  const firstOpen = out.findIndex(d => d.kind !== 'ok');
  if (firstOpen >= 0) out[firstOpen].kind = 'now';
  const v = story && story.video && story.video.status;
  out.push({ n: 5, kind: v === 'submitted' || v === 'marked' ? 'okvid' : 'vid', id: 'video' });
  return out;
}
export const doneCount = story => Math.max(0, Math.min(5, Number(story && story.done) || 0));
// The one-line summary under a story card: which stations have stars.
export function starSummary(story) {
  const st = (story && story.stations) || {};
  return STATION_IDS.map((id, i) => ({ n: i + 1, best: clampStars(st[id] && st[id].best), plays: Math.max(0, Number(st[id] && st[id].plays) || 0) })).filter(x => x.plays > 0);
}
// One row of the path (picture 3): kind = 'done' | 'now' | 'lock' | 'off' (game not ready); `go` = what sits on the right.
export function stationRow(story, id, packReady = true) {
  const st = ((story && story.stations) || {})[id] || { best: 0, plays: 0, paid: 0, state: 'open' };
  const n = GAME_INFO[id].station;
  if (!packReady) return { id, n, kind: 'off', go: 'off', best: 0, paid: 0, note: 'Game chưa sẵn sàng' };
  if (st.state === 'locked') return { id, n, kind: 'lock', go: 'lock', best: 0, paid: 0, note: `mở sau trạm ${n - 1}` };
  const passed = st.state === 'passed';
  return { id, n, kind: passed ? 'done' : 'now', go: passed ? 'stars' : 'play', best: clampStars(st.best), plays: st.plays | 0, paid: Math.max(0, st.paid | 0), state: st.state };
}
export function videoRow(story) {
  const v = (story && story.video) || { status: 'todo' };
  if (v.status === 'marked') return { status: 'marked', label: 'Xem lại', gems: Math.max(0, Math.round(Number(v.mark && v.mark.diamonds) || 0)) };
  if (v.status === 'submitted') return { status: 'submitted', label: 'Xem lại' };
  return { status: 'todo', label: 'Quay' };
}
export function bonusRow(story, id) {
  const b = ((story && story.bonus) || {})[id] || { best: 0 };
  return { id, best: clampStars(b.best) };
}
// 💎 line of a station row: what the child has been paid for it so far.
export const paidText = paid => (paid > 0 ? `+${paid}` : '');

// ---------- the win popup (picture 5) ----------

// The diamond box shows the SERVER's diamonds_awarded only. 0 (or missing) = no box, stars only.
export function winView({ game, stars, hearts, resp, weekOpen = true }) {
  const info = GAME_INFO[game];
  const awarded = Math.max(0, Math.trunc(Number(resp && resp.diamonds_awarded) || 0));
  const paid = Math.max(0, Math.trunc(Number(resp && resp.game && resp.game.paid) || 0));
  let hint = '';
  if (info.paid && weekOpen && resp && resp.ok) {
    if (paid === 10) hint = 'Đạt 3★ lần sau: thêm +5';
    else if (paid === 0) hint = 'Đạt 2★ để nhận 10 kim cương';
  }
  return {
    title: endTitle(stars), stars: clampStars(stars), hearts: typeof hearts === 'number' ? hearts : null,
    gemBox: awarded > 0, awarded, hint, saved: Boolean(resp && resp.ok),
    next: NEXT_STATION[game] || null,
  };
}

// ---------- the play POST body ----------

export function playBody({ code, taskId, game, stars, wrong = [], tap }) {
  const body = { code, task_id: taskId, event: 'game', game, stars: clampStars(stars), wrong: [...new Set(wrong)].filter(x => /^(quiz\.\d{1,2}|fix\.[01]\.\d{1,2})$/.test(x)).slice(0, 30) };
  if (game === 'say' && Number.isInteger(tap)) body.tap = Math.max(0, Math.min(50, tap));
  return body;
}
