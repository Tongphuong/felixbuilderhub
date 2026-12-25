// R2L-LIVE-MIX: a different live lesson every time. Pure rules only: no DOM, no audio, no storage access (the page does the storage).
// Spec: _ops/specs/SPEC_R2L_LIVE_MIX.md. Part 1 = the line-up (which 6 rounds, in which order). Part 2 = the rules of the 5 new rounds.
import { rngFrom, mixSeed, shuffleSeeded, applyAward, nextTurn } from './engine.mjs';
import { keyRanges } from './retell.mjs';

// ---------- the 11 rounds ----------
// `help` = the one line on the setup card; `head` / `headSolo` = the line under "Vòng N · name" at the top of the round.
export const ROUND_INFO = {
  listen: { icon: '👂', name: 'Nghe truyện', help: 'Nghe cả truyện, nhìn tranh', head: 'Nghe cả truyện, nhìn tranh' },
  pic: { icon: '🖼️', name: 'Chọn tranh', help: 'Nghe câu, chỉ đúng bức tranh', head: 'Nghe câu, chỉ đúng bức tranh' },
  tiles: { icon: '❓', name: 'Ô bí ẩn', help: 'Mỗi đội chọn 1 ô, thảo luận rồi trả lời', head: 'Mỗi đội chọn 1 ô, thảo luận rồi trả lời' },
  fix: { icon: '🛑', name: 'Dừng lại! Sửa câu', help: 'Nghe kỹ: thấy chữ sai thì hô “Stop!”', head: 'Nghe kỹ: thấy chữ sai thì hô “Stop!”' },
  echo: { icon: '🗣️', name: 'Nhắc lại', help: 'Nghe xong, cả lớp nhắc lại thật to', head: 'Nghe xong, cả lớp nhắc lại thật to' },
  retell: { icon: '📖', name: 'Kể tiếp sức', help: 'Nhìn tranh, kể lại bằng lời của con', head: 'Nhìn tranh, kể lại bằng lời của con' },
  order: { icon: '🧩', name: 'Xếp tranh', help: 'Xếp {np} bức tranh theo đúng thứ tự', head: 'Cả lớp gọi thứ tự đúng của {np} bức tranh', headSolo: 'Con gọi thứ tự đúng của {np} bức tranh' },
  battle: { icon: '⚔️', name: 'Đấu quái vật', help: 'Cả lớp cùng đấu với quái vật', head: 'Cả lớp cùng đấu một quái vật: đúng thì quái vật mất máu', headSolo: 'Con đấu với quái vật: trả lời đúng để quái vật mất máu' },
  ghost: { icon: '👻', name: 'Từ bóng ma', help: 'Sách im lặng, cả lớp hô từ còn thiếu', head: 'Sách đọc rồi im lặng: đội nào hô đúng từ còn thiếu?', headSolo: 'Sách đọc rồi im lặng: con hô đúng từ còn thiếu nhé' },
  lie: { icon: '🕵️', name: 'Ai nói dối?', help: 'Tìm câu bị đổi chữ, nói lại câu đúng', head: 'Một câu bị đổi chữ. Tìm ra rồi nói lại câu đúng nhé' },
  recall: { icon: '🔁', name: 'Nhớ truyện hôm trước', row: 'Hôm trước mình học truyện gì?', help: 'Hôm trước mình học truyện gì? Nhìn tranh và nhớ lại nhé', head: 'Hôm trước mình học truyện gì? Nhìn tranh và nhớ lại nhé', headSolo: 'Hôm trước mình học truyện gì? Nhìn tranh và nhớ lại nhé' },
  walk: { icon: '🔍', name: 'Xem tranh đoán truyện', row: 'Đoán chuyện sắp xảy ra qua tranh', help: 'Nhìn tranh, đoán xem chuyện gì sắp xảy ra', head: 'Nhìn tranh, đoán xem chuyện gì sắp xảy ra' },
  stops: { icon: '⏸️', name: 'Nghe và đoán', row: 'Truyện dừng, cả lớp đoán tiếp', help: 'Truyện dừng lại: đoán xem chuyện gì xảy ra tiếp', head: 'Truyện dừng lại: đoán xem chuyện gì xảy ra tiếp' },
  truefalse: { icon: '🧍', name: 'Đúng thì đứng', row: 'Đúng thì đứng, sai thì ngồi', help: 'Câu đúng thì đứng lên, câu sai thì ngồi xuống', head: 'Câu đúng thì đứng lên, câu sai thì ngồi xuống', headSolo: 'Con đấu với quái vật: đoán đúng thì quái vật mất máu' },
  beforeafter: { icon: '↔️', name: 'Trước hay sau?', row: 'Chuyện nào xảy ra trước?', help: 'Chuyện nào xảy ra trước trong truyện?', head: 'Chuyện nào xảy ra trước trong truyện?' },
  disappear: { icon: '🫥', name: 'Truyện biến mất', row: 'Đọc to, chữ biến mất dần', help: 'Cả lớp đọc to; mỗi lần chạm, thêm chữ biến mất', head: 'Cả lớp đọc to; mỗi lần chạm, thêm chữ biến mất', headSolo: 'Con đọc to; mỗi lần chạm, thêm chữ biến mất' },
  map: { icon: '🗺️', name: 'Bản đồ truyện', row: 'Nhớ: ai, chuyện gì, kết thúc', help: 'Cùng nhớ lại: ai, chuyện gì, kết thúc ra sao', head: 'Cùng nhớ lại: ai, chuyện gì, kết thúc ra sao' },
  missing: { icon: '❔', name: 'Tranh nào biến mất?', row: 'Nhớ chuyện trong tranh biến mất', help: 'Một bức tranh biến mất: nhớ xem trong đó có chuyện gì', head: 'Một bức tranh biến mất: nhớ xem trong đó có chuyện gì' },
  silent: { icon: '🤫', name: 'Tranh không lời', row: 'Nhìn tranh, kể bằng lời của con', help: 'Nhìn tranh, kể bằng lời của con', head: 'Nhìn tranh, kể bằng lời của con' },
  // R2L-LIVE-MAKE step 7 "Tự nói": the kids say their own English; the teacher judges.
  metoo: { icon: '🙋', name: 'Mình cũng vậy!', help: 'Nói câu thật về mình', head: 'Nói một câu thật về con, bắt đầu bằng câu mẫu' },
  whatif: { icon: '🤔', name: 'Nếu như…?', help: 'Tưởng tượng truyện khác đi', head: 'Tưởng tượng: nếu truyện khác đi thì chuyện gì xảy ra?' },
  qmaker: { icon: '🗣️', name: 'Đặt câu hỏi', help: 'Đội này hỏi, đội kia trả lời', head: 'Đội này hỏi, đội kia trả lời về truyện', headSolo: 'Con hỏi, Coach Felix trả lời về truyện' },
  ending: { icon: '🎬', name: 'Kết thúc mới', help: 'Nghĩ ra kết thúc khác', head: 'Nghĩ ra một kết thúc khác cho truyện' },
  seat: { icon: '🔥', name: 'Ghế nóng', help: 'Hỏi nhân vật, nhân vật trả lời', head: 'Một bạn là nhân vật, các đội khác hỏi nhân vật', headSolo: 'Con là nhân vật, Coach Felix hỏi con' },
  voices: { icon: '🎭', name: 'Giọng ngộ nghĩnh', help: 'Đọc câu sách bằng giọng robot, chuột…', head: 'Cả đội đọc câu sách bằng giọng quay được', headSolo: 'Con đọc câu sách bằng giọng quay được' },
};
export const MIDDLE = ['pic', 'tiles', 'fix', 'order', 'battle', 'ghost', 'lie'];
export const SPEAK = ['retell', 'echo', 'voices'];
export const FIRST = 'listen';
// Today's fixed order: an old saved game (no line-up) resumes with this one.
export const LEGACY_LINEUP = ['listen', 'pic', 'tiles', 'fix', 'echo', 'retell'];
// The round numbers the six old rounds have always had (their state lives in G.r1..G.r6).
export const LEGACY_NO = { listen: 1, pic: 2, tiles: 3, fix: 4, echo: 5, retell: 6 };
// Pairs that may not both be in one lesson (they would use the same questions / the same wrong-word data).
export const EXCLUDE = [['tiles', 'battle'], ['fix', 'lie']];

export function roundText(id, kind, { solo = false, np = 5 } = {}) {
  const r = ROUND_INFO[id];
  if (!r) return '';
  const t = kind === 'head' ? (solo && r.headSolo ? r.headSolo : r.head) : kind === 'row' ? (r.row || r.help) : r[kind];
  return String(t || '').replace('{np}', String(np));
}

// ---------- the line-up ----------
const clash = (a, b) => EXCLUDE.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
export function isLegal(lineup) {
  if (!Array.isArray(lineup) || lineup.length !== 6) return false;
  if (lineup[0] !== FIRST) return false;
  const mid = lineup.slice(1, 5);
  if (!mid.every(id => MIDDLE.includes(id))) return false;
  if (!SPEAK.includes(lineup[5])) return false;
  if (new Set(lineup).size !== 6) return false;
  return !EXCLUDE.some(([x, y]) => lineup.includes(x) && lineup.includes(y));
}

// Six known round ids, none twice. The old fixed order (LEGACY_LINEUP) is playable but NOT legal (Echo sits in slot 5): it is only for
// an old saved game, and for the e2e test hook that pins today's order.
export const isPlayable = l => Array.isArray(l) && l.length === 6 && new Set(l).size === 6 && l.every(id => Object.prototype.hasOwnProperty.call(ROUND_INFO, id));

// How many of the 4 middle slots hold a different round than in `last`.
export const middleDiff = (a, b) => (Array.isArray(a) && Array.isArray(b) ? [1, 2, 3, 4].filter(i => a[i] !== b[i]).length : 4);

function draw(seed, attempt) {
  const pool = shuffleSeeded(MIDDLE, mixSeed(seed, 'lineup-mid', attempt));
  const mid = [];
  for (const id of pool) { if (mid.length < 4 && mid.every(m => !clash(m, id))) mid.push(id); }
  if (mid.length < 4) return null;
  const sp = shuffleSeeded(SPEAK, mixSeed(seed, 'lineup-speak', attempt))[0];
  return [FIRST, ...mid, sp];
}
const sameLineup = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

// Every legal line-up (used only as the safe fallback; the random draw nearly always succeeds first time).
export function allLineups() {
  const out = [];
  const rec = (acc, rest) => {
    if (acc.length === 4) { SPEAK.forEach(s => out.push([FIRST, ...acc, s])); return; }
    rest.forEach((id, i) => { if (acc.every(m => !clash(m, id))) rec([...acc, id], [...rest.slice(0, i), ...rest.slice(i + 1)]); });
  };
  rec([], MIDDLE);
  return out;
}

// A random legal line-up from the seed. Never equal to `last`, and at least 2 of slots 2-5 differ from `last` (when `last` is a legal line-up).
export function chooseLineup({ seed = 1, last = null } = {}) {
  const hasLast = isLegal(last);
  for (let k = 0; k < 400; k++) {
    const l = draw(seed, k);
    if (!l || !isLegal(l)) continue;
    if (!hasLast || (!sameLineup(l, last) && middleDiff(l, last) >= 2)) return l;
  }
  const all = allLineups().filter(l => !hasLast || (!sameLineup(l, last) && middleDiff(l, last) >= 2));
  const pick = all.length ? all : allLineups();
  return pick[Math.floor(rngFrom(mixSeed(seed, 'lineup-fallback', 0))() * pick.length)];
}

// Change ONE slot (1-based, as the setup screen counts: 2..6; slot 1 is locked). The new id is picked by the seed from the ids of that
// slot's pool that are not already in the line-up and keep it legal. If nothing fits, the line-up comes back unchanged.
export function swapSlot(lineup, slot, seed = 1) {
  if (!isLegal(lineup)) return lineup;
  const n = Math.trunc(Number(slot));
  if (!(n >= 2 && n <= 6)) return [...lineup];
  const pool = n === 6 ? SPEAK : MIDDLE;
  const cands = pool.filter(id => !lineup.includes(id) && isLegal(lineup.map((x, i) => (i === n - 1 ? id : x))));
  if (!cands.length) return [...lineup];
  const id = cands[Math.floor(rngFrom(mixSeed(seed, 'swap', n))() * cands.length)];
  return lineup.map((x, i) => (i === n - 1 ? id : x));
}

// ---------- remembering the last line-up per class (localStorage key osad-live-last = { [classKey]: lineup }) ----------
export const LAST_KEY = 'osad-live-last';
export function readLast(raw, classKey) {
  try {
    const o = JSON.parse(raw || 'null');
    const l = o && typeof o === 'object' ? o[classKey || 'default'] : null;
    return isLegal(l) ? l : null;
  } catch (e) { return null; }
}
export function writeLast(raw, classKey, lineup) {
  let o = {};
  try { const p = JSON.parse(raw || 'null'); if (p && typeof p === 'object' && !Array.isArray(p)) o = p; } catch (e) { o = {}; }
  o[classKey || 'default'] = [...lineup];
  return JSON.stringify(o);
}

// ---------- shared helpers ----------
const coreWord = w => String(w).toLowerCase().replace(/[^a-z']/g, '');
const SMALL = new Set('a an the and but or so to of in on at is are am be it its he she we you they i my me his her our your their this that there with for do does did not can will was were has have had how what who'.split(' '));
const isContent = w => { const c = coreWord(w); return c.length >= 3 && !SMALL.has(c); };
const escRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// `k` indexes spread evenly over `len` things (k = 0..n-1).
const spread = (len, n) => Array.from({ length: n }, (_, j) => Math.min(len - 1, Math.floor(((j + 0.5) * len) / n)));

// ---------- Xếp tranh (order) ----------
// The panels as they are shown, A..E: a seeded shuffle that is never the story order (when there are 2 or more panels).
export function orderLayout(np, seed) {
  const idx = Array.from({ length: Math.max(1, np) }, (_, i) => i);
  let sh = shuffleSeeded(idx, mixSeed(seed, 'order-layout', 0));
  if (np > 1 && sh.every((p, i) => p === i)) sh = [...sh.slice(1), sh[0]];
  return sh;
}
export const ORDER_LETTERS = 'ABCDEFGHIJKL';
export function orderInit(np, seed, n) {
  return { shown: orderLayout(np, seed), k: 0, tried: [], turn: 0, np, n, nums: Array(np).fill(0), revealAll: false, free: [] };
}
// The team (or the kid) names the next picture and is right: +10, or +5 when another team already got it wrong. The panel gets its number.
export function orderRight(st, team) {
  if (st.k >= st.np || st.tried.includes(team)) return { st, pts: 0, team: -1 };
  const pts = st.tried.length ? 5 : 10;
  const panel = st.k; // the story panel that comes next
  const nums = [...st.nums]; nums[panel] = st.k + 1;
  return { st: { ...st, k: st.k + 1, nums, tried: [], turn: nextTurn(team, st.n) }, pts, team };
}
// The named picture was wrong: the next team (not yet tried) may try. Everyone tried: the picture is shown without points (never a dead end).
export function orderWrong(st) {
  if (st.k >= st.np) return { st, over: false, gave: -1 };
  const tried = st.tried.includes(st.turn) ? st.tried : [...st.tried, st.turn];
  if (tried.length >= st.n) {
    const nums = [...st.nums]; nums[st.k] = st.k + 1;
    return { st: { ...st, k: st.k + 1, nums, tried: [], free: [...st.free, st.k] }, over: true, gave: st.k };
  }
  let t = st.turn;
  for (let i = 0; i < st.n; i++) { t = nextTurn(t, st.n); if (!tried.includes(t)) break; }
  return { st: { ...st, tried, turn: t }, over: false, gave: -1 };
}
// The order as letters, e.g. ['D','B','E','A','C']: for each story panel 0.., the letter it is shown under.
export const orderSequence = shown => shown.map((_, p) => ORDER_LETTERS[shown.indexOf(p)]);

// ---------- Đấu quái vật (battle) ----------
export const BATTLE_HP = 7, BATTLE_HEARTS = 5, BATTLE_HEARTS_SOLO = 3;
export function battleInit(quizCount, seed, solo) {
  const queue = shuffleSeeded(Array.from({ length: quizCount }, (_, i) => i), mixSeed(seed, 'battle-queue', 0));
  return { queue, k: 0, hp: BATTLE_HP, hearts: solo ? BATTLE_HEARTS_SOLO : BATTLE_HEARTS, tapped: -1, res: '', over: '', paid: false };
}
// The 3 options of one question: the right one plus 2 of the 3 wrong ones, in a seeded order. `a[0]` is the right answer.
export function battleOptions(answers, seed, qi = 0) {
  const wrong = shuffleSeeded(answers.slice(1).map(text => ({ text, correct: false })), mixSeed(seed, 'battle-wrong', qi)).slice(0, 2);
  return shuffleSeeded([{ text: answers[0], correct: true }, ...wrong], mixSeed(seed, 'battle-order', qi));
}
// The class (or kid) chose option `i` of `opts`. One answer per question: a second tap changes nothing.
export function battleAnswer(st, opts, i) {
  if (st.res || st.over || !(i >= 0 && i < opts.length)) return st;
  const right = !!opts[i].correct;
  const hp = right ? Math.max(0, st.hp - 1) : st.hp, hearts = right ? st.hearts : Math.max(0, st.hearts - 1);
  const over = hp === 0 ? 'win' : hearts === 0 ? 'lose' : '';
  return { ...st, tapped: i, res: right ? 'right' : 'wrong', hp, hearts, over };
}
// Next question; when the questions run out with the Monster still standing the round ends gently ('out').
export function battleNext(st) {
  if (!st.res || st.over) return st;
  if (st.k + 1 >= st.queue.length) return { ...st, tapped: -1, res: '', over: 'out' };
  return { ...st, k: st.k + 1, tapped: -1, res: '' };
}
// A win pays every team +10 (the kid +10 when solo). Nothing else in this round pays points.
export function battlePay(scores, solo) { return solo ? applyAward(scores, 0, 10) : scores.map(s => s + 10); }

// ---------- Từ bóng ma (ghost) ----------
// Up to 6 sentences spread over the story. Each: the index of the LAST content word and where the voice stops (seconds on the 100% file).
// Uses the word timings when the sentence has them (same count as the words on screen); otherwise spreads evenly inside the sentence.
export function ghostPlan(sentences, count = 6) {
  const cand = [];
  (sentences || []).forEach((s, si) => {
    const toks = String(s.text || '').split(/\s+/).filter(Boolean);
    let wi = -1;
    for (let j = toks.length - 1; j >= 0; j--) { if (isContent(toks[j])) { wi = j; break; } }
    if (wi < 2) return; // something must be heard before the silence
    const w = Array.isArray(s.words) && s.words.length === toks.length ? s.words[wi] : null;
    const stop = w && Number.isFinite(w[1]) ? Math.max(s.s + 0.3, w[1] - 0.04) : s.s + (wi / toks.length) * (s.e - s.s);
    cand.push({ si, wi, word: toks[wi], toks, stop: Math.min(stop, s.e - 0.05), timed: !!w });
  });
  const n = Math.min(count, cand.length);
  return spread(cand.length, n).map(i => cand[i]);
}
// The sentence with the missing word as `____`-style gap: { before, word (with its punctuation stripped), after (punctuation) }.
export function ghostSplit(item) {
  const tok = item.toks[item.wi];
  const m = tok.match(/^([^A-Za-z']*)(.*?)([^A-Za-z']*)$/);
  const rest = item.toks.slice(item.wi + 1).join(' ');
  return { before: item.toks.slice(0, item.wi).join(' ') + (m && m[1] ? ' ' + m[1] : ''), word: m ? m[2] : tok, after: (m ? m[3] : '') + (rest ? ' ' + rest : '') };
}

// ---------- Giọng ngộ nghĩnh (voices) ----------
export const VOICES = [
  { id: 'robot', icon: '🤖', name: 'Robot', hint: 'Từng chữ một, đều đều như người máy' },
  { id: 'giant', icon: '🧌', name: 'Khổng lồ', hint: 'Thật to, thật trầm như người khổng lồ' },
  { id: 'mouse', icon: '🐭', name: 'Chuột', hint: 'Nhỏ xíu, cao cao, líu lo như chú chuột' },
  { id: 'whisper', icon: '🤫', name: 'Thì thầm', hint: 'Nói thật khẽ như đang kể một bí mật' },
  { id: 'opera', icon: '🎤', name: 'Opera', hint: 'Hát lên thật kêu như ca sĩ opera' },
];
// A voice picked at random by the seed and the spin number; a respin is never the voice that is showing.
export function spinVoice(seed, spin, prev = -1) {
  const r = rngFrom(mixSeed(seed, 'voice', spin))();
  const pool = VOICES.map((_, i) => i).filter(i => i !== prev);
  return pool[Math.floor(r * pool.length)];
}
// 2 sentences per team (solo: 6). Book sentences (units) spread over the story; if the story is short they repeat from the start.
export function voicesTurns(teamCount, solo) { return solo ? 6 : Math.max(1, teamCount) * 2; }
export function voicesPlan(units, turns) {
  const ok = (units || []).map((u, i) => i).filter(i => String(units[i].text).split(/\s+/).length >= 3);
  const pool = ok.length ? ok : (units || []).map((u, i) => i);
  if (!pool.length) return [];
  const n = Math.min(turns, pool.length);
  const base = spread(pool.length, n).map(i => pool[i]);
  return Array.from({ length: turns }, (_, j) => base[j % base.length]);
}
// Round-robin: team 0, 1, .. n-1, 0, 1, ..
export const voicesTeam = (turn, n) => (n > 0 ? turn % n : 0);

// ---------- Ai nói dối? (lie) ----------
// The sentence with `word` swapped for `fake`, keeping a capital first letter and the punctuation around it (same rule as Stop! Fix it).
// Where `word` is in `text` as a WHOLE word (the first one): { i, len } or null. "hat" is not found inside "that".
export function lieLocate(text, word) {
  const m = new RegExp(`(^|[^A-Za-z'])(${escRe(word)})(?![A-Za-z'])`, 'i').exec(String(text));
  return m ? { i: m.index + m[1].length, len: m[2].length } : null;
}
export function lieSwap(text, word, fake) {
  const t = String(text), at = lieLocate(t, word);
  if (!at) return t;
  const was = t.slice(at.i, at.i + at.len), f = was[0] === was[0].toUpperCase() ? fake[0].toUpperCase() + fake.slice(1) : fake;
  return t.slice(0, at.i) + f + t.slice(at.i + at.len);
}
// A window of 3 real sentences around s: s with its two neighbours (s-1, s+1), or the next two at the start, or the two before at the end.
export function lieWindow(s, total) {
  if (total < 3 || s < 0 || s >= total) return null;
  const start = s === 0 ? 0 : s === total - 1 ? total - 3 : s - 1;
  return [start, start + 1, start + 2];
}
// Turns: one per team (at least 3; solo 4), from the `fix` items whose word is really in sentence s. Never invents a sentence.
export function lieTurns(teamCount, solo) { return solo ? 4 : Math.max(3, teamCount); }
export function liePlan(sentences, fixSets, turns, seed) {
  const seen = new Set(), cand = [];
  (fixSets || []).forEach(set => (set || []).forEach(f => {
    const sent = sentences[f.s];
    if (!sent || seen.has(f.s) || !f.fake || !f.word) return;
    if (!lieLocate(sent.text, f.word)) return;
    const win = lieWindow(f.s, sentences.length);
    if (!win) return;
    seen.add(f.s);
    cand.push({ s: f.s, word: f.word, fake: f.fake, win, pos: win.indexOf(f.s) });
  }));
  return shuffleSeeded(cand, mixSeed(seed, 'lie-plan', 0)).slice(0, turns);
}

// ---------- 1 kid against the Monster: points for the new rounds (side 0 = the kid, side 1 = the Monster) ----------
// Each entry is [kid, Monster]. The old rounds keep their own table in engine.mjs (SOLO_POINTS).
export const LIVE_SOLO_POINTS = {
  order: { right: [10, 0], right2: [5, 0], wrong: [0, 5] },
  ghost: { shout: [10, 0], show: [0, 5] },
  voices: { read: [10, 0], help: [5, 0] },
  lie: { say: [10, 0], help: [5, 0], wrong: [0, 5] },
  // R2L-LIVE-LADDER: the kid is paid, the Monster never gets points for a wrong guess here (nothing harsh in the memory rounds).
  recall: { right: [10, 0] },
  walk: { say: [10, 0] },
  stops: { right: [10, 0] },
  beforeafter: { right: [10, 0] },
  disappear: { done: [10, 0] },
  map: { say: [10, 0] },
  missing: { right: [10, 0] },
  silent: { say: [10, 0], help: [5, 0] },
  // R2L-LIVE-MAKE: speaking rounds, only the kid is ever paid.
  metoo: { say: [10, 0] },
  whatif: { say: [10, 0] },
  qmaker: { ask: [10, 0], answer: [10, 0] },
  ending: { tell: [10, 0] },
  seat: { answer: [10, 0] },
};
export function liveSoloAward(scores, round, result) {
  const row = Object.prototype.hasOwnProperty.call(LIVE_SOLO_POINTS, round) ? LIVE_SOLO_POINTS[round] : null;
  const pts = row && Object.prototype.hasOwnProperty.call(row, result) ? row[result] : null;
  if (!pts || scores.length < 2) return [...scores];
  return applyAward(applyAward(scores, 0, pts[0]), 1, pts[1]);
}

// =====================================================================================================================
// R2L-LIVE-LADDER (+ R2L-LIVE-MAKE step 7): the 7-step memory ladder (replaces the random line-up) and the pure rules of the 9 new rounds.
// Spec: _ops/specs/SPEC_R2L_LIVE_LADDER.md. A line-up is a list of { step, id }, 6-8 long.
// =====================================================================================================================
export const STEP_ORDER = ['recall', 'guess', 'listen', 'understand', 'remember', 'tell', 'make'];
export const STEPS = {
  recall: { no: 1, name: 'Nhớ lại', pool: ['recall'], manual: [], min: 4 },
  guess: { no: 2, name: 'Đoán', pool: ['walk'], manual: [], min: 5 },
  listen: { no: 3, name: 'Nghe', pool: ['listen', 'stops'], manual: [], min: 6 },
  understand: { no: 4, name: 'Hiểu', pool: ['battle', 'order', 'lie', 'tiles', 'pic', 'fix', 'truefalse', 'beforeafter'], manual: [], min: 8 },
  remember: { no: 5, name: 'Ghi nhớ', pool: ['disappear', 'map', 'missing', 'ghost'], manual: [], min: 8 },
  tell: { no: 6, name: 'Kể lại', pool: ['retell', 'silent'], manual: ['echo', 'voices'], min: 10 },
  make: { no: 7, name: 'Tự nói', pool: ['metoo', 'whatif', 'qmaker', 'ending', 'seat'], manual: [], min: 8 },
};
export const LESSON_MINUTES = 60;
export const MAKE_IDS = ['metoo', 'whatif', 'qmaker', 'ending', 'seat'];
export const NEW_IDS = ['recall', 'walk', 'stops', 'truefalse', 'beforeafter', 'disappear', 'map', 'missing', 'silent', ...MAKE_IDS];
export const STEP_OF = Object.fromEntries(STEP_ORDER.flatMap(k => [...STEPS[k].pool, ...STEPS[k].manual].map(id => [id, k])));
// What a step falls back to when nothing in its pool can be played with this story (step 2 always works).
export const STEP_FALLBACK = { guess: 'walk', listen: 'listen', understand: 'battle', remember: 'ghost', tell: 'retell', make: 'qmaker' };
// Pairs that may not both be in one lesson: they would use the same questions (tiles/battle) or the same wrong-word data (fix/lie/truefalse).
export const CLASH = [...EXCLUDE, ['fix', 'truefalse'], ['lie', 'truefalse']];
const clashes = (a, b) => CLASH.some(([x, y]) => (a === x && b === y) || (a === y && b === x));
const hasFn = avail => (avail == null ? () => true : avail instanceof Set ? id => avail.has(id) : Array.isArray(avail) ? id => avail.includes(id) : () => true);

// The pure test of "what can this story play": the page counts, this decides.
export function availIds({ np = 5, quizCount = 0, hasRetell = false, hasMap = false, tfCount = 0, yestQuiz = 0, hasTalk = false } = {}) {
  const all = Object.keys(ROUND_INFO).filter(id => !NEW_IDS.includes(id));
  const out = new Set([...all, 'walk', 'qmaker']);
  if (np >= 2) out.add('ending');
  if (hasTalk) { out.add('metoo'); out.add('whatif'); out.add('seat'); }
  if (yestQuiz >= 3) out.add('recall');
  if (hasRetell && np >= 2) { out.add('stops'); out.add('missing'); out.add('disappear'); out.add('silent'); }
  if (hasRetell && np >= 3) out.add('beforeafter');
  if (tfCount >= 4) out.add('truefalse');
  if (hasMap) out.add('map');
  return out;
}

const sameIds = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x && b[i] && x.id === b[i].id);
// The first "Hiểu" game (step 4); the extra "4b" is the second one.
const understandIdx = l => l.map((e, i) => (e && e.step === 'understand' ? i : -1)).filter(i => i >= 0);
export function ladderLegal(l) {
  if (!Array.isArray(l) || l.length < 6 || l.length > 8) return false;
  const steps = l.map(e => (e && typeof e === 'object' ? e.step : ''));
  const want = [...(steps[0] === 'recall' ? ['recall'] : []), 'guess', 'listen', 'understand'];
  const extra = steps.filter(x => x === 'understand').length === 2;
  const exp = [...want, ...(extra ? ['understand'] : []), 'remember', 'tell', 'make'];
  if (steps.length !== exp.length || steps.some((x, i) => x !== exp[i])) return false;
  const ids = l.map(e => e.id);
  if (new Set(ids).size !== ids.length) return false;
  if (!l.every(e => { const d = STEPS[e.step]; return d && (d.pool.includes(e.id) || d.manual.includes(e.id)); })) return false;
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (clashes(ids[i], ids[j])) return false;
  return true;
}
// A class's last lesson saved before step 7 existed (5-7 rows, no `make`) still counts: it is checked with a stand-in step 7.
const savedLegal = l => ladderLegal(l) || (Array.isArray(l) && !l.some(e => e && e.step === 'make') && ladderLegal([...l, { step: 'make', id: 'qmaker' }]));
// A looser check for a saved game or a test pin: known ids, no id twice, 1-12 long (the pools are not checked).
export const isPlayableLadder = (ids, steps) => Array.isArray(ids) && Array.isArray(steps) && ids.length === steps.length && ids.length >= 1 && ids.length <= 12
  && new Set(ids).size === ids.length && ids.every(id => Object.prototype.hasOwnProperty.call(ROUND_INFO, id)) && steps.every(s => typeof s === 'string');
export const ladderIds = l => l.map(e => e.id);
export const ladderSteps = l => l.map(e => e.step);
export const ladderMinutes = l => l.reduce((n, e) => n + (STEPS[e.step] ? STEPS[e.step].min : 0), 0);
// "1".."6", and "4b" for the extra Hiểu game.
export function ladderNo(l, i) {
  const e = l[i];
  if (!e) return '';
  const u = understandIdx(l);
  return e.step === 'understand' && u.length === 2 && u[1] === i ? '4b' : String(STEPS[e.step].no);
}
export const stepName = step => (STEPS[step] ? STEPS[step].name : '');

function pickFor(step, seed, attempt, has, taken, tag = '') {
  const d = STEPS[step];
  const cands = shuffleSeeded(d.pool.filter(id => has(id) && !taken.includes(id) && taken.every(t => !clashes(t, id))), mixSeed(seed, 'ladder-' + step + tag, attempt));
  if (cands.length) return cands[0];
  const fb = STEP_FALLBACK[step];
  return fb && !taken.includes(fb) && taken.every(t => !clashes(t, fb)) ? fb : null;
}
function drawLadder(seed, attempt, extra, has) {
  const out = [], taken = [];
  const add = (step, tag) => { const id = pickFor(step, seed, attempt, has, taken, tag); if (!id) return false; out.push({ step, id }); taken.push(id); return true; };
  if (has('recall')) out.push({ step: 'recall', id: 'recall' }), taken.push('recall');
  for (const step of ['guess', 'listen', 'understand']) if (!add(step, '')) return null;
  if (extra && !add('understand', '-b')) return null;
  for (const step of ['remember', 'tell', 'make']) if (!add(step, '')) return null;
  return out;
}
// A fresh legal line-up from the seed. `avail` = the ids this story can play. Never equal to `last`; the step 4 game differs from last's
// step 4 whenever another is possible.
export function chooseLadder({ seed = 1, last = null, extra = false, avail = null } = {}) {
  const has = hasFn(avail), hasLast = savedLegal(last);
  const u4 = l => { const i = understandIdx(l)[0]; return i === undefined ? '' : l[i].id; };
  let first = null;
  for (const strict of [true, false]) {
    for (let k = 0; k < 300; k++) {
      const l = drawLadder(seed, k, extra, has);
      if (!l || !ladderLegal(l)) continue;
      if (!first) first = l;
      if (!hasLast || (!sameIds(l, last) && (!strict || u4(l) !== u4(last)))) return l;
    }
  }
  return first || drawLadder(seed, 0, false, () => true);
}
// Change ONE row to the next game of that step's pool + manual list that is not in the line-up, does not clash and can be played.
// The manual-only games (echo, voices) are reachable here, never by the dice. If nothing fits the line-up comes back unchanged.
export function swapStep(l, index, seed = 1, avail = null) {
  if (!Array.isArray(l) || !l[index]) return Array.isArray(l) ? [...l] : l;
  const has = hasFn(avail), e = l[index], d = STEPS[e.step];
  if (!d) return [...l];
  const list = [...d.pool, ...d.manual], at = list.indexOf(e.id), others = l.filter((_, i) => i !== index).map(x => x.id);
  for (let k = 1; k <= list.length; k++) {
    const id = list[(at + k + list.length) % list.length];
    if (id === e.id) continue;
    if (others.includes(id) || others.some(o => clashes(o, id))) continue;
    if (!d.manual.includes(id) && !has(id)) continue;
    return l.map((x, i) => (i === index ? { step: x.step, id } : x));
  }
  return [...l];
}
export function withExtra(l, seed = 1, avail = null) {
  if (!ladderLegal(l) || understandIdx(l).length === 2) return l;
  const has = hasFn(avail), ids = l.map(e => e.id), at = understandIdx(l)[0];
  const cands = shuffleSeeded(STEPS.understand.pool.filter(id => has(id) && !ids.includes(id) && ids.every(t => !clashes(t, id))), mixSeed(seed, 'ladder-extra', 0));
  if (!cands.length) return l;
  return [...l.slice(0, at + 1), { step: 'understand', id: cands[0] }, ...l.slice(at + 1)];
}
export function withoutExtra(l) {
  const u = Array.isArray(l) ? understandIdx(l) : [];
  return u.length === 2 ? l.filter((_, i) => i !== u[1]) : l;
}

// ---------- remembering the last lesson per class (localStorage osad-live-ladder-last = { [classKey]: { lineup, story } }) ----------
export const LADDER_LAST_KEY = 'osad-live-ladder-last';
export function readLadderLast(raw, classKey) {
  try {
    const o = JSON.parse(raw || 'null');
    const e = o && typeof o === 'object' ? o[classKey || 'default'] : null;
    if (!e || typeof e !== 'object') return null;
    const story = typeof e.story === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(e.story) ? e.story : '';
    const lineup = Array.isArray(e.lineup) && savedLegal(e.lineup) ? e.lineup.map(x => ({ step: x.step, id: x.id })) : null;
    return story || lineup ? { lineup, story } : null;
  } catch (err) { return null; }
}
export function writeLadderLast(raw, classKey, lineup, story) {
  let o = {};
  try { const p = JSON.parse(raw || 'null'); if (p && typeof p === 'object' && !Array.isArray(p)) o = p; } catch (err) { o = {}; }
  o[classKey || 'default'] = { lineup: lineup.map(x => ({ step: x.step, id: x.id })), story: String(story || '') };
  return JSON.stringify(o);
}

// ---------- shared text rules of the 9 rounds ----------
// A retell line shown as a CHOICE loses its starter ("After that, ...") so the order is not given away.
export function stripStarter(say) {
  const t = String(say || '').replace(/^(First|Then|After that|Next|In the end),\s*/, '');
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}
// Every kid in a team round is paid once per item: `paid` is a list of team numbers.
export const payOnce = (paid, team) => (Array.isArray(paid) && !paid.includes(team) ? { ok: true, paid: [...paid, team] } : { ok: false, paid: paid || [] });

// Nghe và đoán: the pauses are before the first sentence of picture floor(np/2) and of picture np-1 (one stop when np < 3).
export function stopPlan(sentences, np) {
  if (!Array.isArray(sentences) || np < 2) return [];
  const pics = np < 3 ? [np - 1] : [...new Set([Math.floor(np / 2), np - 1])];
  return pics.map(pic => ({ pic, si: sentences.findIndex(s => s.si === pic) })).filter(x => x.si > 0);
}
// 3 choices for "What happens next?": the retell line of the next picture + 2 others (seeded), shuffled.
export function stopChoices(lines, pic, seed) {
  const others = shuffleSeeded(lines.map((_, i) => i).filter(i => i !== pic), mixSeed(seed, 'stop-wrong', pic)).slice(0, 2);
  return shuffleSeeded([pic, ...others].map(i => ({ text: stripStarter(lines[i].say), correct: i === pic })), mixSeed(seed, 'stop-order', pic));
}

// Đúng thì đứng: up to 8 sentences from the fix sets, at most one per sentence, about half of them FALSE (the fake word shown).
export function truefalseItems(sentences, fixSets, seed, max = 8) {
  const seen = new Set(), cand = [];
  (fixSets || []).forEach(set => (set || []).forEach(f => {
    const sent = sentences && sentences[f && f.s];
    if (!sent || seen.has(f.s) || !f.word || !f.fake) return;
    if (!lieLocate(sent.text, f.word)) return;
    const swapped = lieSwap(sent.text, f.word, f.fake);
    if (swapped === sent.text || String(f.fake).toLowerCase() === String(f.word).toLowerCase()) return;
    seen.add(f.s);
    cand.push({ s: f.s, word: f.word, fake: f.fake, text: sent.text, swapped });
  }));
  const pick = shuffleSeeded(cand, mixSeed(seed, 'tf-pick', 0)).slice(0, max);
  const nFalse = Math.floor(pick.length / 2);
  const falses = new Set(shuffleSeeded(pick.map((_, i) => i), mixSeed(seed, 'tf-false', 0)).slice(0, nFalse));
  return pick.map((it, i) => ({ ...it, isFalse: falses.has(i), shown: falses.has(i) ? it.swapped : it.text }));
}

// Trước hay sau?: up to 5 different pairs i < j; A/B order shuffled. np < 3 gives one pair at most.
export function pairsPlan(np, seed, count = 5) {
  const all = [];
  for (let i = 0; i < np; i++) for (let j = i + 1; j < np; j++) all.push([i, j]);
  return shuffleSeeded(all, mixSeed(seed, 'ba-pairs', 0)).slice(0, count).map(([i, j], k) => {
    const flip = rngFrom(mixSeed(seed, 'ba-flip', k))() < 0.5;
    return { a: flip ? j : i, b: flip ? i : j, first: Math.min(i, j) };
  });
}

// Tranh nào biến mất?: 3 turns, a different picture hidden each time.
export function missingPlan(np, seed) { return shuffleSeeded(Array.from({ length: np }, (_, i) => i), mixSeed(seed, 'missing', 0)).slice(0, Math.min(3, np)); }

// Truyện biến mất: the words of one retell line with their kind, then which are hidden at each of the 5 stages.
export function disTokens(say, keys) {
  const text = String(say || ''), keyAt = [];
  let pos = 0;
  for (const seg of keyRanges(text, keys)) { if (seg.key) keyAt.push([pos, pos + seg.t.length]); pos += seg.t.length; }
  const comma = text.indexOf(','), starterEnd = comma >= 0 ? comma + 1 : 0, out = [];
  for (const m of text.matchAll(/\S+/g)) {
    out.push({ w: m[0], i: m.index, starter: m.index < starterEnd, key: keyAt.some(([a, b]) => m.index < b && m.index + m[0].length > a) });
  }
  return out;
}
// stage 1 all shown, 2 key words hidden, 3 + half of the other words (seeded), 4 only the starter, 5 nothing.
export function disHidden(tokens, stage, seed, lineIdx = 0) {
  const others = tokens.map((t, i) => (!t.starter && !t.key ? i : -1)).filter(i => i >= 0);
  const half = new Set(shuffleSeeded(others, mixSeed(seed, 'dis', lineIdx)).slice(0, Math.ceil(others.length / 2)));
  return tokens.map((t, i) => (stage <= 1 ? false : stage === 2 ? t.key : stage === 3 ? t.key || half.has(i) : stage === 4 ? !t.starter : true));
}

// ---------- R2L-LIVE-MAKE: who does what in step 7 ----------
// Đặt câu hỏi, turn k: team k asks, the next team answers; 2 turns per team (one kid: 4 turns, the kid asks).
export const qmakerTurns = (n, solo) => (solo ? 4 : 2 * n);
export const qmakerTurn = (k, n) => ({ asker: k % n, answerer: (k + 1) % n });
// Ghế nóng: each team sits once (seat k = team k). The asking team moves round, skipping the team on the seat.
export const SEAT_MAX = 3; // each of the two seat buttons pays at most this often per seat
export function nextAsker(asker, seated, n) {
  let t = asker;
  for (let i = 0; i < n; i++) { t = (t + 1) % n; if (t !== seated) return t; }
  return asker;
}
// Kết thúc mới: the class vote takes exactly one tap. `win` is -1 until then.
export const endingVote = (win, team, n) => (win < 0 && team >= 0 && team < n ? { ok: true, win: team } : { ok: false, win });
