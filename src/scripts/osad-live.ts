// R2L-OSAD-GAMES lane U: Live mode (/admin/live). A team game for the class TV: teacher-paced, no kid devices.
// Nothing is saved about any child. The game state lives only in this tab (sessionStorage, every access in try/catch).
// Game rules are in src/lib/osad-games/engine.mjs, sound in audio.mjs. Everything after Start works with no network:
// the pack JSON, both recordings (decoded) and the picture (a blob URL) are fully loaded before Start is enabled.
import {
  SURPRISE_INFO, buildUnits, unitIndexOf, panelCount, panelPosition, shuffleSeeded, mixSeed, answerOrder, tileBoard, nextTurn, applyAward,
  applySurprise, fixModel, fixRender, fixMarkFound, fixErrIn, echoGap, podium, missedList,
  SOLO_SURPRISE_INFO, soloSetTap, soloBumpSide, soloAward, soloName, soloResult, soloHeights, soloAnswer2, soloCloseSet,
} from '../lib/osad-games/engine.mjs';
import { monsterSvg } from '../lib/osad-games/monster.mjs';
import { createAudio } from '../lib/osad-games/audio.mjs';
import {
  ROUND_INFO, LEGACY_LINEUP, LEGACY_NO, roundText, isPlayable, liveSoloAward, NEW_IDS, STEP_OF, STEPS, LESSON_MINUTES, stepName, availIds, truefalseItems,
  MAKE_IDS, chooseLadder, swapStep, withExtra, withoutExtra, ladderLegal, ladderMinutes, ladderNo, ladderIds, ladderSteps, isPlayableLadder, readLadderLast, writeLadderLast, LADDER_LAST_KEY,
} from '../lib/osad-games/live-mix.mjs';
import { parseRetell } from '../lib/osad-games/retell.mjs';
import { parseMap } from '../lib/osad-games/storymap.mjs';
import { parseTalk } from '../lib/osad-games/talk.mjs';
import { createOrder } from './live-games/order';
import { createBattle } from './live-games/battle';
import { createGhost } from './live-games/ghost';
import { createVoices } from './live-games/voices';
import { createLie } from './live-games/lie';
import { createRecall } from './live-games/recall';
import { createWalk } from './live-games/walk';
import { createStops } from './live-games/stops';
import { createTrueFalse } from './live-games/truefalse';
import { createBeforeAfter } from './live-games/beforeafter';
import { createDisappear } from './live-games/disappear';
import { createMap } from './live-games/map';
import { createMissing } from './live-games/missing';
import { createSilent } from './live-games/silent';
import { createMetoo } from './live-games/metoo';
import { createWhatif } from './live-games/whatif';
import { createQmaker } from './live-games/qmaker';
import { createEnding } from './live-games/ending';
import { createSeat } from './live-games/seat';

const API = '/api/admin/osad-games';
const STORE_KEY = 'osad-live-v1';
const LAST_KEY = LADDER_LAST_KEY; // kept beyond this tab: only the class's last lesson (line-up + story). The old osad-live-last is no longer read.
const TEAMS = [{ name: 'Sun', icon: '☀' }, { name: 'Sky', icon: '☁' }, { name: 'Leaf', icon: '❦' }, { name: 'Berry', icon: '❤' }];
const MONTH_NO: Record<string, number> = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const MSG_PACK = 'Không tải được gói game của truyện này. Bấm Thử lại.';
const MSG_LOAD = 'Không tải được tiếng của truyện. Bấm Thử lại.';

const app = document.getElementById('app') as HTMLElement;
const audio = createAudio({ win: window });
const win = window as any;

// The surprise cards and their result line in Vietnamese (the engine's are English).
const SP_NAME: Record<string, string> = { double: 'Nhân đôi!', steal5: 'Lấy 5!', give5: 'Tặng 5!', swap: 'Đổi điểm!' };
function viNote(before: number[], after: number[], team: number, kind: string, target: number, names: string[]) {
  const n = (i: number) => (G && G.solo && i === 1 ? 'Quái vật' : names[i] ?? `Đội ${i + 1}`);
  if (kind === 'double') return after[team] > before[team] ? `${n(team)}: ${before[team]} → ${after[team]}` : `${n(team)} giữ nguyên ${before[team]} điểm`;
  const moved = Math.abs(after[team] - before[team]);
  if (kind === 'steal5') return moved ? `${n(team)} lấy ${moved} điểm của ${n(target)}` : `${n(target)} chưa có điểm để lấy`;
  if (kind === 'give5') return moved ? `${n(team)} tặng ${moved} điểm cho ${n(target)}` : `${n(team)} chưa có điểm để tặng`;
  return `${n(team)} và ${n(target)} đổi điểm cho nhau`;
}
// No name typed: the engine says "Player", the screen says "Bạn nhỏ".
const kidName = (raw: string) => { const s = soloName(raw); return s === 'Player' && String(raw ?? '').trim() !== 'Player' ? 'Bạn nhỏ' : s; };

// ---------- storage: never throws ----------
let mem: string | null = null;
const storeGet = (): string | null => { try { return window.sessionStorage.getItem(STORE_KEY); } catch (e) { return mem; } };
const storeSet = (v: string) => { mem = v; try { window.sessionStorage.setItem(STORE_KEY, v); } catch (e) { /* blocked: the in-memory copy is enough for this page load */ } };
const storeClear = () => { mem = null; try { window.sessionStorage.removeItem(STORE_KEY); } catch (e) { /* blocked */ } };

// ---------- state ----------
let G: any = null; // the running game (saved)
const SU: any = { // setup screen
  stories: [], classes: [], classId: '', sel: '', teamsN: 4, names: TEAMS.map(t => t.name), kid: '', opts: { surprises: true, timer: false },
  listState: 'loading', load: { state: 'idle', step: 0, total: 4 }, token: 0, error: '', ladder: null, ladderKey: '', extra: false, legacy: false, note: '', yst: { state: 'none', key: '', why: 'first' }, ytoken: 0,
  pkOpen: false, pkQ: '', pkLevel: 0, pkMonth: '', // the full-screen story picker: open, search text, chips (kept across re-renders)
};
const T: any = { pack: null, picUrl: '', retell: null, map: null, talk: null, yst: null, units: [], np: 5, timer: 0, clock: 0, lockAt: 0, bump: -1, resume: false, resumeErr: '' };

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const sent = (i: number) => T.pack.sentences[i];
const quiz = () => T.pack.extra.quiz;
const clearT = () => { clearTimeout(T.timer); T.timer = 0; clearTimeout(T.clock); T.clock = 0; };
const stopAll = () => { audio.stop(); clearT(); };
const persist = () => { if (G) storeSet(JSON.stringify(G)); };

win.__state = () => ({
  stage: G ? G.stage : 'setup', round: G ? G.round : 0, scores: G ? [...G.scores] : [], teams: G ? [...G.names] : SU.teamsN === 1 ? [kidName(SU.kid)] : SU.names.slice(0, SU.teamsN),
  turn: G ? G.turn : 0, tilesUsed: G ? [...G.tilesUsed] : [], found: foundNow(), listened: G ? G.listened : 0, ready: SU.load.state === 'ready',
  solo: G ? !!G.solo : SU.teamsN === 1, mood: G && G.solo && G.den ? G.den.m : 'calm',
  lineup: G ? [...G.lineup] : SU.ladder ? ladderIds(SU.ladder) : [], steps: G ? [...(G.steps || [])] : SU.ladder ? ladderSteps(SU.ladder) : [], rid: G && G.lineup ? G.lineup[G.round - 1] || '' : '',
  sub: G && G.stage === 'game' ? roundSub() : null,
});
// A test hook (like __state): the e2e sets window.__lineup to pin the line-up; a real class never has it.
// Where a new round keeps its own small state (module state G.ord / G.bat / G.gh / G.vo / G.li), this gives the e2e a read-only look at it.
function roundSub() {
  const id = G.lineup[G.round - 1];
  const o: any = { order: G.ord, battle: G.bat, ghost: G.gh, voices: G.vo, lie: G.li, recall: G.rc, walk: G.wk, stops: G.sp, truefalse: G.tf, beforeafter: G.ba, disappear: G.di, map: G.mp, missing: G.ms, silent: G.sl, metoo: G.mt, whatif: G.wi, qmaker: G.qm, ending: G.en, seat: G.se }[id as string];
  return o ? JSON.parse(JSON.stringify(o)) : null;
}
// ---------- the line-up: which round is in which slot (G.lineup, 6 round ids) ----------
const rid = (): string => G.lineup[G.round - 1];
// The finished "Bản đồ truyện" stays on screen in the retell round when the map round was played earlier in this lesson.
const mapDone = (): boolean => !!(T.map && G && G.lineup.includes('map') && G.lineup.indexOf('map') < G.round - 1);
// The line under the round name that changes when ONE kid plays an old round (the other rounds' lines are in live-mix.mjs).
const SOLO_ROUND: Record<number, { vi?: string }> = {
  2: { vi: 'Nghe câu, chỉ đúng tranh' },
  3: { vi: 'Con chọn 1 ô rồi trả lời. Sai lần đầu vẫn còn một cơ hội' },
  5: { vi: 'Nghe xong, con nhắc lại thật to' },
};
const RN = (): number => (LEGACY_NO as any)[rid()] || 0; // the old round number (1-6) while an old round is open, else 0
function foundNow() {
  const m = G && G.r4 && G.r4.models && G.r4.models[G.r4.set];
  return m ? m.found : 0;
}

// ---------- html helpers ----------
const teamChip = (i: number, extra = '') => `<span class="team t${i + 1}${extra}"><i>${TEAMS[i].icon}</i>${esc(G.names[i])}<span class="pts">${G.scores[i]}</span></span>`;
// The round's name box ("Vòng N · name" + its Vietnamese help line) and what sits at the right of the top bar.
function roundBox() {
  const id = rid(), d = (ROUND_INFO as any)[id];
  const step = G.steps && G.steps[G.round - 1] ? `${stepName(G.steps[G.round - 1])} · ` : '';
  const mod = MODS[id];
  const help = (mod && mod.head && mod.head()) || (G.solo && (SOLO_ROUND[RN()] || {}).vi) || roundText(id, 'head', { solo: !!G.solo, np: T.np });
  return `<div class="round"><span class="no">${d.icon}</span><div><b>Vòng ${G.round} · ${step}${d.name}</b><small>${help}${id === 'retell' && mapDone() ? ' · nhìn bản đồ truyện để nhớ' : ''}</small></div></div>`;
}
const hdr = (right: string) => `<div class="bar">${roundBox()}<span class="grow"></span>${right}</div>`;
// The score chips. `turn` = the team whose turn it is (-1 = nobody).
function chips(turn: number) {
  if (G.solo) return soloChips('Quái vật');
  return `<div class="teams" id="teams">${G.names.map((_: string, i: number) => teamChip(i, (turn === i ? ' turn' : '') + (T.bump === i ? ' bump' : ''))).join('')}</div>`;
}
function bar(_r?: number) {
  if (G.solo) return hdr(soloChips('Quái vật'));
  const r = RN();
  return hdr(chips(r === 3 || r === 6 ? G.turn : -1));
}
const teamBtn = (i: number, act: string, picked = false) => `<button class="btn tm t${i + 1}${picked ? ' chosen' : ''}" data-act="${act}" data-t="${i}"><i>${TEAMS[i].icon}</i>${esc(G.names[i])} <span class="key">${i + 1}</span></button>`;
const teamBtns = (act: string, skip: number[] = [], picked = -1) => G.names.map((_: string, i: number) => (skip.includes(i) ? '' : teamBtn(i, act, picked === i))).join('');
// The new rounds' team button (as in the approved pictures: name + points, no key hint).
const teamBtn2 = (i: number, act: string, o: { label?: string; disabled?: boolean; chosen?: boolean } = {}) =>
  `<button class="btn tm t${i + 1}${o.chosen ? ' chosen' : ''}" data-act="${act}" data-t="${i}"${o.disabled ? ' disabled' : ''}><i>${TEAMS[i].icon}</i>${esc(G.names[i])}${o.label ? ' ' + o.label : ''}</button>`;
// "Vòng tiếp ▶", or "Kết thúc ▶" on the last slot. `plain` = a quiet button (a way out in the middle of a round).
const nextBtn = (plain = false) => `<button class="btn${plain ? '' : ' sun'}" data-act="next-round">${G.round >= G.lineup.length ? 'Kết thúc' : 'Vòng tiếp'} ▶</button>`;

function picBox(p: number) {
  const np = T.np, w = `calc((100% - 16px)/${np})`;
  const dim = (l: string, wd: string) => `<span class="dim" style="left:${l};width:${wd}"></span>`;
  const left = p > 0 ? dim('8px', `calc(${w}*${p})`) : '';
  const right = p < np - 1 ? dim(`calc(8px + ${w}*${p + 1})`, `calc(${w}*${np - p - 1})`) : '';
  const frame = `<span class="frame" style="left:calc(8px + ${w}*${p} - 4px);width:calc(${w} + 8px)"></span>`;
  return `<div class="picwrap"><div class="pic"><img src="${T.picUrl}" alt="${esc(T.pack.title)}">${left}${right}${frame}</div></div>`;
}
const panelTile = (p: number, label: string | number, cls = '') => {
  const np = T.np;
  return `<div class="tile2 ${cls}" style="--par:${16 / np}/9;background-image:url('${T.picUrl}');background-size:${np * 100}% 100%;background-position:${panelPosition(p, np)}% 50%"><b>${label}</b></div>`;
};
const crop = () => `<img src="${T.picUrl}" alt="" draggable="false">`;
const dots = (cur: number, n: number) => `<div class="prog">${Array.from({ length: n }, (_, i) => `<i class="${i < cur ? 'd' : i === cur ? 'c' : ''}"></i>`).join('')}</div>`;
const chunksHtml = (s: any, cls: string) => {
  const chunks = Array.isArray(s.chunks) && s.chunks.length ? s.chunks : [{ text: s.text, s: s.s, e: s.e }];
  return chunks.map((c: any) => `<span class="ck ${cls}" data-s="${c.s}" data-e="${c.e}">${esc(c.text)}</span>`).join(' ');
};
function lightChunks(t: number) {
  app.querySelectorAll<HTMLElement>('#line .ck').forEach(el => {
    const s = +(el.dataset.s as string), e = +(el.dataset.e as string);
    el.className = 'ck ' + (t === -1 || t >= e ? 'done' : t >= s ? 'on' : 'todo');
  });
}
const speedBtns = () => `<span class="speed"><button class="${G.fast ? '' : 'on'}" data-act="speed" data-v="slow">Chậm</button><button class="${G.fast ? 'on' : ''}" data-act="speed" data-v="fast">Thường</button></span>`;
const timerBar = (sec: number, force = false) => (G.opts.timer || force ? `<div class="tbox" aria-hidden="true"><i style="--dur:${sec}s"></i></div>` : '');

// ---------- solo: one kid against the Monster (side 0 = the kid, side 1 = the Monster) ----------
// Two sides: the kid (side 0) and the Monster (side 1).
const DEN_LINE: Record<string, string> = { wrong: 'Sai rồi, quái vật được điểm', slow: 'Hết giờ, quái vật được điểm', skip: 'Bỏ qua, quái vật được điểm', wrong2: 'Sai 2 lần, quái vật được điểm' };
const CALM = () => ({ m: 'calm', p: 0, w: '' });
function soloChips(label: string, monsterPts = true) {
  const m = (G.den && G.den.m) || 'calm';
  const kid = `<span class="team t1 turn${T.bump === 0 ? ' bump' : ''}"><i>☀</i>${esc(G.names[0])}<span class="pts">${G.scores[0]}</span></span>`;
  const mon = `<span class="team mn${T.bump === 1 ? ' bump' : ''}"><i>${monsterSvg(m, 'face')}</i>${label}${monsterPts ? `<span class="pts">${G.scores[1]}</span>` : ''}</span>`;
  return `<div class="teams solo" id="teams">${kid}${mon}</div>`;
}
// The Monster's corner: a speech bubble when somebody just got points, then the Monster in its mood.
function denHtml() {
  const d = G.den || CALM();
  let say = '';
  if (d.m === 'yum') say = `<div class="say up" role="status">Măm măm! +${d.p}${DEN_LINE[d.w] ? `<small>${DEN_LINE[d.w]}</small>` : ''}</div>`;
  else if (d.m === 'ouch') say = `<div class="say dn" role="status">Ui da!<small>${esc(G.names[0])} +${d.p}</small></div>`;
  return `<div class="den">${say}${monsterSvg(d.m, 'mon ' + d.m)}</div>`;
}
// Pay one result from the table. `den` = show the Monster's reaction (rounds 2, 3 and 6).
function soloStep(round: number, result: string, den: boolean) {
  const b = G.scores;
  G.scores = soloAward(b, round, result);
  settleReaction(round, result, den, b);
}
// The bar bump, the Monster's mood and the sound after a result has been paid (`before` = the scores before it).
function settleReaction(round: number, result: string, den: boolean, b: number[]) {
  const dk = G.scores[0] - b[0], dm = G.scores[1] - b[1];
  if (dk > 0) { T.bump = 0; if (den) G.den = { m: 'ouch', p: dk, w: '' }; audio.ding(round === 5 ? 1 : 3); }
  else if (dm > 0) { T.bump = 1; if (den) G.den = { m: 'yum', p: dm, w: result }; audio.bonk(); }
}

// ============================== SETUP ==============================

const storyMeta = (s: any) => `L${s.level} · Tháng ${MONTH_NO[s.month] || s.month || ''} · bài ${Number(s.num)}`;
function weekKeys(): string[] {
  const k = SU.classes.find((c: any) => c.id === SU.classId);
  const set = new Set<string>();
  ((k && k.students) || []).forEach((st: any) => (((st.homework && st.homework.tasks) || []) as any[]).forEach(t => { if (t && t.type === 'osad_video' && t.story_key) set.add(t.story_key); }));
  return [...set];
}

// ---- the ladder on the setup screen (R2L-LIVE-LADDER) ----
const classKey = () => SU.classId || 'default';
const lastRaw = (): string | null => { try { return window.localStorage.getItem(LAST_KEY); } catch (e) { return null; } };
const newSeed = () => ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) % 900000 + 1;
// The e2e pins the line-up: window.__ladder = [{step,id}..] (a ladder) or window.__lineup = [id..] (today's fixed order, plays as before).
function pinned(): { ladder: any[]; legacy: boolean } | null {
  const l = win.__ladder, p = win.__lineup;
  if (Array.isArray(l) && isPlayableLadder(l.map((e: any) => e && e.id), l.map((e: any) => e && e.step))) return { ladder: l.map((e: any) => ({ step: e.step, id: e.id })), legacy: false };
  if (isPlayable(p)) return { ladder: p.map((id: string) => ({ step: STEP_OF[id] || 'tell', id })), legacy: true };
  return null;
}
// What this story can play: the pure rule is in live-mix.mjs (availIds); the page only counts.
function availNow(): Set<string> {
  const ready = !!T.pack && SU.load.state === 'ready', y = SU.yst;
  const tf = ready ? truefalseItems(T.pack.sentences, T.pack.extra.fix, 1).length : 0;
  return availIds({ np: ready ? T.np : 5, quizCount: ready ? quiz().length : 0, hasRetell: ready && !!T.retell, hasMap: ready && !!T.map, hasTalk: ready && !!T.talk, tfCount: tf, yestQuiz: ready && y.state === 'ok' ? y.quizN : 0 });
}
const lastEntry = () => readLadderLast(lastRaw(), classKey());
// A fresh ladder when the class, the story or what can be played changes. The teacher's own swaps stay while those stay.
function ensureLadder() {
  const avail = availNow(), key = [classKey(), SU.sel, SU.load.state, SU.yst.state, SU.yst.key, [...avail].sort().join()].join('|');
  if (SU.ladder && SU.ladderKey === key) return;
  SU.ladderKey = key;
  const pin = pinned();
  if (pin) { SU.ladder = pin.ladder; SU.legacy = pin.legacy; return; }
  SU.legacy = false;
  const e = lastEntry();
  SU.ladder = chooseLadder({ seed: newSeed(), last: e ? e.lineup : null, extra: SU.extra, avail });
}
function rollLineup() { const e = lastEntry(); SU.note = ''; SU.ladder = chooseLadder({ seed: newSeed(), last: e ? e.lineup : null, extra: SU.extra, avail: availNow() }); }
function saveLast(lineup: any[], story: string) {
  try { window.localStorage.setItem(LAST_KEY, writeLadderLast(lastRaw(), classKey(), lineup, story)); } catch (e) { /* blocked: the next lesson just starts fresh */ }
}
// Yesterday's story, for step 1: the story this class played last time (not today's). Loaded with its pictures only (no audio).
async function loadYestPack(key: string) {
  const d = await fetchJson(`${API}/${encodeURIComponent(key)}`);
  const pack = d.approved;
  if (!pack || !Array.isArray(pack.sentences) || !pack.extra || !Array.isArray(pack.extra.quiz)) throw new Error('bad_pack');
  const r = await fetch(`${API}/${encodeURIComponent(key)}/asset/pic.jpg`, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('asset_pic');
  const url = URL.createObjectURL(await r.blob());
  try { const im = new Image(); im.src = url; await im.decode(); } catch (e) { URL.revokeObjectURL(url); throw e; }
  return { key, title: pack.title, pack, picUrl: url, np: panelCount(pack.sentences), quizN: pack.extra.quiz.length };
}
async function refreshYest() {
  const e = lastEntry(), yk = e ? e.story : '', token = ++SU.ytoken;
  if (!yk || yk === SU.sel) { SU.yst = { state: 'none', key: yk, why: yk ? 'same' : 'first' }; if (!G) render(); return; }
  if (T.yst && T.yst.key === yk) { SU.yst = { state: 'ok', key: yk, quizN: T.yst.quizN }; if (!G) render(); return; }
  SU.yst = { state: 'loading', key: yk };
  if (!G) render();
  try {
    const y = await loadYestPack(yk);
    if (token !== SU.ytoken) { URL.revokeObjectURL(y.picUrl); return; }
    if (T.yst) URL.revokeObjectURL(T.yst.picUrl);
    T.yst = y; SU.yst = { state: 'ok', key: yk, quizN: y.quizN };
  } catch (err) {
    if (token !== SU.ytoken) return;
    SU.yst = { state: 'fail', key: yk };
  }
  if (!G) render();
}
const plural = (n: number) => `${n} bước`;
function lineupHtml() {
  const np = T.pack && SU.load.state === 'ready' ? T.np : 5, l = SU.ladder as any[], y = SU.yst;
  const rows: string[] = [];
  const hasRecall = l[0] && l[0].step === 'recall';
  if (!hasRecall && !SU.legacy) { // (a pinned old line-up, used by tests only, has no step 1 at all)
    const why = y.why === 'same' ? 'Truyện hôm trước giống truyện hôm nay: bỏ qua' : y.state === 'fail' ? 'Không tải được truyện hôm trước: bỏ qua' : 'Lần đầu của lớp: bỏ qua';
    rows.push(`<div class="r ld-r1 ld-skip" data-id="recall"><span class="n">1</span><span class="stp"><b style="font-size:0.9375rem">Nhớ lại</b></span><span class="ic">🔁</span><div><b>${ROUND_INFO.recall.name}</b><small>${why}</small></div><span class="fixedtxt">Bỏ qua</span></div>`);
  }
  l.forEach((e, i) => {
    const d = (ROUND_INFO as any)[e.id], first = e.step === 'recall', speak = e.step === 'tell';
    const lead = first && T.yst ? `<span class="th" aria-hidden="true" style="--img:url('${T.yst.picUrl}')"><em>${d.icon}</em></span>` : `<span class="ic">${d.icon}</span>`;
    const help = first && T.yst ? `<b lang="en">${esc(T.yst.title)}</b>` : roundText(e.id, 'row', { np });
    const no = ladderNo(l, i);
    rows.push(`<div class="r${first ? ' ld-r1' : ''}" data-id="${e.id}"><span class="n"${no === '4b' ? ' style="font-size:0.9375rem"' : ''}>${no}</span><span class="stp"><b style="font-size:0.9375rem">${stepName(e.step)}</b></span>${lead}<div><b><span class="nm">${d.name}</span>${speak ? '<span class="tag">🎤 Nói to</span>' : ''}</b><small>${help}</small></div><span class="ld-min">~${(STEPS as any)[e.step].min} phút</span><button class="swap" data-act="swap" data-i="${i}" aria-label="Đổi bước ${no}">⇄ Đổi</button></div>`);
  });
  return rows.join('');
}
// The total sits on the "3 · Hôm nay chơi" heading line.
function totalHtml() {
  const x = ladderMinutes(SU.ladder), pct = Math.min(100, Math.round((x / LESSON_MINUTES) * 100));
  return `<span class="mk-tot"><b>≈ ${x} phút</b> · lớp ${LESSON_MINUTES} phút<span class="ld-bar" aria-hidden="true"><i style="width:${pct}%"></i></span></span>`;
}

// ---- the full-screen story picker (old stories): search, Level chips, Month chips, at most 12 cards ----
const PICK_MAX = 12;
const fold = (s: any) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();
const storyOrder = (a: any, b: any) => (MONTH_NO[a.month] || 0) - (MONTH_NO[b.month] || 0) || Number(a.num) - Number(b.num);
// The story right after the class's last played one (same level, by month then number); none if it is one of this week's.
function nextStory(): any {
  const e = lastEntry(), last = e && SU.stories.find((s: any) => s.key === e.story);
  if (!last) return null;
  const same = SU.stories.filter((s: any) => s.level === last.level).sort(storyOrder);
  const next = same[same.indexOf(last) + 1];
  return next && !weekKeys().includes(next.key) ? next : null;
}
function storyCard(s: any, chip: string) {
  const sel = s.key === SU.sel, n = T.pack && SU.load.state === 'ready' ? T.pack.sentences.length : 0;
  return `<button class="story${sel ? ' sel' : ''}" data-act="pick-story" data-key="${esc(s.key)}" aria-pressed="${sel}"><img src="${API}/${esc(s.key)}/asset/pic.jpg" alt="" loading="lazy"><div><b lang="en">${esc(s.title)}</b><span>${storyMeta(s)}${sel && n ? ` · ${n} câu` : ''}</span></div>${chip ? `<span class="chip">${chip}</span>` : ''}</button>`;
}
function pickGrid() {
  const week = weekKeys(), next = nextStory(), q = fold(SU.pkQ);
  const hit = (s: any) => (!q || fold(s.title).includes(q)) && (!SU.pkLevel || Number(s.level) === SU.pkLevel) && (!SU.pkMonth || s.month === SU.pkMonth);
  const list = SU.stories.filter((s: any) => !week.includes(s.key) && (!next || s.key !== next.key) && hit(s));
  if (next && hit(next)) list.unshift(next);
  if (!list.length) return '<p class="vi pk-note">Không có truyện nào khớp. Gõ tên khác hoặc bấm “Tất cả”.</p>';
  const more = list.length - PICK_MAX;
  return list.slice(0, PICK_MAX).map((s: any) => storyCard(s, next && s.key === next.key ? 'Bài tiếp theo' : '')).join('') + (more > 0 ? `<p class="vi pk-note">+ ${more} truyện nữa: gõ tên để tìm</p>` : '');
}
function pickerHtml() {
  const months = [...new Set<string>(SU.stories.map((s: any) => s.month).filter((m: any) => MONTH_NO[m]))].sort((a, b) => MONTH_NO[a] - MONTH_NO[b]);
  const chip = (act: string, v: any, on: boolean, label: string) => `<button class="pk-chip${on ? ' on' : ''}" data-act="${act}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  return `<div class="pk-over" role="dialog" aria-modal="true" aria-labelledby="pkTitle">
    <div class="pk-head"><h2 id="pkTitle">Chọn truyện</h2><button class="btn pk-x" data-act="pk-close" aria-label="Đóng">✕</button></div>
    <div class="pk-top"><input id="pkQ" class="pk-q" type="search" value="${esc(SU.pkQ)}" placeholder="Tìm truyện…" aria-label="Tìm truyện" autocomplete="off">${[0, 1, 2, 3].map(n => chip('pk-level', n, SU.pkLevel === n, n ? 'L' + n : 'Tất cả')).join('')}</div>
    <div class="pk-months">${chip('pk-month', '', !SU.pkMonth, 'Mọi tháng')}${months.map(m => chip('pk-month', m, SU.pkMonth === m, 'Th ' + MONTH_NO[m])).join('')}</div>
    <div class="pk-grid" id="pkGrid">${pickGrid()}</div>
  </div>`;
}
function openPicker(open: boolean) {
  SU.pkOpen = open;
  render();
  const to = app.querySelector<HTMLElement>(open ? '#pkQ' : '#pkOpen');
  if (to) to.focus();
  if (open && to) (to as HTMLInputElement).select();
}
function renderSetup() {
  ensureLadder();
  const week = weekKeys();
  const weekStories = SU.stories.filter((s: any) => week.includes(s.key));
  const cls = SU.classes.length
    ? `<label class="sel-class">Lớp: <select id="classSel" aria-label="Chọn lớp">${SU.classes.map((c: any) => `<option value="${esc(c.id)}"${c.id === SU.classId ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
  let left = '';
  if (SU.listState === 'loading') left = '<p class="vi">Đang tải danh sách truyện…</p>';
  else if (SU.listState === 'error') left = `<p class="msg">Không tải được danh sách truyện.</p><button class="btn sun" data-act="retry-list">Thử lại</button>`;
  else if (!SU.stories.length) left = '<p class="msg">Chưa có truyện nào được duyệt. Vào “Game truyện” để duyệt trước.</p><a class="btn" href="/admin/osad-games">Mở Game truyện</a>';
  else {
    const now = SU.stories.find((s: any) => s.key === SU.sel && !week.includes(s.key));
    const cards = weekStories.map((w: any) => storyCard(w, 'Tuần này')).concat(now ? [storyCard(now, 'Đang chọn')] : []);
    // one card looks as before; two or more share the row so the players block below keeps its room
    left = `${weekStories.length ? '' : '<p class="vi">Lớp này chưa có truyện tuần này. Bấm “Chọn truyện khác”.</p>'}<div class="pk-week${cards.length > 1 ? ' two' : ''}">${cards.join('')}</div><button class="btn pk-more" id="pkOpen" data-act="pk-open">📚 Chọn truyện khác</button>`;
  }
  const L = SU.load;
  let ready = '<span class="ready wait">Chọn một truyện để bắt đầu</span>';
  if (L.state === 'loading') ready = `<span class="ready wait">Đang tải tiếng và tranh… ${L.step}/${L.total}<span class="prog-bar"><i style="width:${Math.round((100 * L.step) / L.total)}%"></i></span></span>`;
  else if (L.state === 'ready' && SU.yst.state === 'loading') ready = '<span class="ready wait">Đang tải truyện hôm trước…</span>';
  else if (L.state === 'ready') ready = '<span class="ready" id="ready">✓ Đã tải xong tiếng và tranh<br><span class="vi">Mất mạng giữa giờ vẫn chơi được</span></span>';
  else if (L.state === 'error') ready = `<span class="ready err" role="alert">${esc(SU.error || MSG_LOAD)}</span><button class="btn" data-act="retry-load">Thử lại</button>`;
  const solo = SU.teamsN === 1;
  const teamRows = solo
    ? `<div class="vs"><div class="pl kid"><span class="big">☀</span><label class="name"><input data-kid value="${esc(SU.kid)}" maxlength="12" placeholder="Bạn nhỏ" aria-label="Tên của con"></label><small>Tên của con</small></div><b>VS</b><div class="pl mon">${monsterSvg('calm', 'mon')}<div class="name fix">Quái vật</div><small>Con sai thì quái vật được điểm</small></div></div>`
    : `<div class="teams2x">${Array.from({ length: SU.teamsN }, (_, i) => `<div class="teamrow"><i style="background:var(--t${i + 1})${i === 0 ? ';color:var(--ink)' : ''}">${TEAMS[i].icon}</i><label class="name"><input data-team="${i}" value="${esc(SU.names[i])}" maxlength="12" aria-label="Tên đội ${i + 1}"></label></div>`).join('')}</div>`;
  const picking = SU.pkOpen && SU.listState === 'ok' && SU.stories.length > 0;
  // typing must survive a re-render (a story finishing loading): keep the caret and the scroll positions
  const was = app.querySelector<HTMLInputElement>('#pkQ'), caret = was && document.activeElement === was ? [was.selectionStart, was.selectionEnd] : null;
  const top = app.querySelector('#pkGrid')?.scrollTop || 0;
  app.innerHTML = `<div class="tv">
    <div class="bar"><h1>Lớp học trực tiếp</h1><span class="tip" style="margin-left:6px">Mở trên laptop, chiếu lên TV · học sinh không cần máy</span><span class="grow"></span><a class="btn ghost" href="/admin">← Quay lại</a>${cls}</div>
    <div class="wrap">
      <div class="card panel"><div class="h2">1 · Chọn truyện</div>${left}
        <div class="h2" style="margin-top:6px">${solo ? '2 · Người chơi' : '2 · Chia đội'}</div>
        <div class="count"><span class="vi" style="margin-right:4px">Mấy đội</span>${[1, 2, 3, 4].map(n => `<button class="n${n === SU.teamsN ? ' on' : ''}" data-act="teams-n" data-n="${n}" aria-pressed="${n === SU.teamsN}">${n}</button>`).join('')}</div>
        ${teamRows}
        <p class="vi">Chọn 1 đội: con chơi một mình với Quái vật.</p>
        <div class="opts lm-opts"><button class="opt" data-act="opt" data-o="surprises" role="switch" aria-checked="${SU.opts.surprises}">Ô bất ngờ<span class="sw${SU.opts.surprises ? ' on' : ''}"></span></button><button class="opt" data-act="opt" data-o="timer" role="switch" aria-checked="${SU.opts.timer}">Đồng hồ<span class="sw${SU.opts.timer ? ' on' : ''}"></span></button></div>
      </div>
      <div class="card panel mk-plan"><div class="h2 mk-h">3 · Hôm nay chơi <span class="vi">· ${plural(SU.ladder.length)}</span><span class="grow"></span>${totalHtml()}</div>
        <div class="lu${SU.ladder.length >= 6 ? ' sm' : ''}" id="lineup">${lineupHtml()}</div>
        <div class="shuf"><button class="btn" data-act="reroll">🎲 Xếp lại</button>${SU.extra ? '<button class="btn ld-add on" data-act="extra" aria-pressed="true">✓ Đã thêm vòng Hiểu (~8 phút) · Bỏ</button>' : '<button class="btn ld-add" data-act="extra" aria-pressed="false">＋ Thêm 1 vòng Hiểu (~8 phút)</button>'}${SU.note ? `<span class="vi" role="status">${esc(SU.note)}</span>` : ''}</div>
        <div class="go"><button class="btn sun" id="start" data-act="start"${L.state === 'ready' && SU.yst.state !== 'loading' ? '' : ' disabled'}>Bắt đầu ▶</button>${ready}</div>
      </div>
    </div>${picking ? pickerHtml() : ''}</div>`;
  if (picking) app.querySelectorAll('.tv>.bar, .tv>.wrap').forEach(el => el.setAttribute('inert', ''));
  const grid = app.querySelector('#pkGrid'), box = app.querySelector<HTMLInputElement>('#pkQ');
  if (grid) grid.scrollTop = top;
  if (box && caret) { box.focus(); box.setSelectionRange(caret[0], caret[1]); }
  if (solo) fitKidInput();
}
// A wide name is shrunk until the whole of it shows; it is never cut.
function fitToWidth(el: HTMLElement, minFrac = 0.45) {
  el.style.fontSize = '';
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const base = parseFloat(getComputedStyle(el).fontSize);
  let px = base;
  // written in rem, so the fitted size follows the window by itself (the page is sized in rem)
  while (el.scrollWidth > el.clientWidth + 1 && px > base * minFrac) { px -= 0.5; el.style.fontSize = px / root + 'rem'; }
}
function fitKidInput() {
  const i = app.querySelector<HTMLInputElement>('input[data-kid]');
  if (i) fitToWidth(i);
}
// Solo screens only: refit the shown names (no re-render, focus and typed value untouched).
function refitNames() {
  if (G ? !G.solo : SU.teamsN !== 1) return;
  app.querySelectorAll<HTMLElement>('.duel .step .nm').forEach(el => fitToWidth(el, 0.3));
  fitKidInput();
}
let refitRaf = 0;
window.addEventListener('resize', () => { cancelAnimationFrame(refitRaf); refitRaf = requestAnimationFrame(refitNames); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(refitNames);

async function fetchJson(url: string) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('http_' + r.status);
  return r.json();
}

async function loadList() {
  SU.listState = 'loading';
  render();
  try {
    const [list, classes] = await Promise.all([fetchJson(API), fetchJson('/api/admin/classes').catch(() => null)]);
    SU.stories = (list.stories || []).filter((s: any) => s.status === 'approved');
    SU.classes = classes && classes.ok ? classes.classes || [] : [];
    SU.classId = SU.classes.length ? SU.classes[0].id : '';
    SU.listState = 'ok';
    if (!G) autoPick();
  } catch (e) {
    SU.listState = 'error';
  }
  if (!G) render();
}

function autoPick() {
  const week = weekKeys();
  const first = SU.stories.find((s: any) => week.includes(s.key)) || null;
  if (first && first.key !== SU.sel) loadStory(first.key);
  else render();
}

// Fully load one story: detail JSON, picture (decoded) and both recordings (decoded). Start stays disabled until then.
async function loadStory(key: string) {
  const token = ++SU.token;
  SU.sel = key;
  SU.load = { state: 'loading', step: 0, total: 4 };
  SU.error = '';
  if (!G) render(); else renderLoadingScreen();
  const step = () => { if (token === SU.token) { SU.load.step++; if (!G) updateLoadProgress(); } };
  try {
    const d = await fetchJson(`${API}/${encodeURIComponent(key)}`);
    const pack = d.approved;
    if (!pack || !Array.isArray(pack.sentences) || !pack.extra) throw new Error('bad_pack');
    step();
    const get = async (name: string) => {
      const r = await fetch(`${API}/${encodeURIComponent(key)}/asset/${name}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('asset_' + name);
      const v = name === 'pic.jpg' ? await r.blob() : await r.arrayBuffer();
      step();
      return v;
    };
    const [pic, a100, a85] = await Promise.all([get('pic.jpg'), get('a100.mp3'), get('a85.mp3')]);
    await audio.load({ a100, a85 } as any, pack.slow || 0.85);
    const url = URL.createObjectURL(pic as Blob);
    const im = new Image();
    im.src = url;
    await im.decode();
    step();
    if (token !== SU.token) { URL.revokeObjectURL(url); return; }
    const ex = await loadExtras(key, panelCount(pack.sentences)); // retell.json + voice, map.json and talk.json: optional, a missing file only removes games
    if (token !== SU.token) { URL.revokeObjectURL(url); return; }
    if (T.picUrl) URL.revokeObjectURL(T.picUrl);
    T.pack = pack; T.picUrl = url; T.units = buildUnits(pack.sentences); T.np = panelCount(pack.sentences);
    T.retell = ex.retell; T.map = ex.map; T.talk = ex.talk;
    SU.load = { state: 'ready', step: 4, total: 4 };
  } catch (e) {
    if (token !== SU.token) return;
    SU.load = { state: 'error', step: 0, total: 4 };
    const em = (e as Error).message;
    SU.error = em === 'no_audio' ? 'Trình duyệt này không phát được tiếng. Hãy mở bằng Chrome.' : em === 'bad_pack' ? MSG_PACK : MSG_LOAD;
  }
  if (G) { afterResumeLoad(); if (SU.load.state === 'ready') reloadYestForResume(); } else { render(); if (SU.load.state === 'ready') refreshYest(); }
}
// Optional files of the story. Anything missing or not good is simply left out (never an error on screen).
async function loadExtras(key: string, np: number) {
  const out: { retell: any; map: any; talk: any } = { retell: null, map: null, talk: null };
  const base = `${API}/${encodeURIComponent(key)}/asset/`;
  try {
    const r = await fetch(base + 'retell.json', { credentials: 'same-origin' });
    const parsed = r.ok ? parseRetell(await r.json(), np) : null;
    if (parsed) {
      let blobs: Blob[] | null = [];
      try {
        const got = await Promise.all(parsed.lines.map(async (_: any, i: number) => { const a = await fetch(`${base}r${i + 1}.mp3`, { credentials: 'same-origin' }); if (!a.ok) throw new Error('clip'); return a.blob(); }));
        blobs = got;
      } catch (e) { blobs = null; } // any missing clip: no "Nghe" buttons
      out.retell = { lines: parsed.lines, blobs };
    }
  } catch (e) { out.retell = null; }
  try {
    const r = await fetch(base + 'map.json', { credentials: 'same-origin' });
    out.map = r.ok ? parseMap(await r.json()) : null;
  } catch (e) { out.map = null; }
  try {
    const r = await fetch(base + 'talk.json', { credentials: 'same-origin' });
    out.talk = r.ok ? parseTalk(await r.json()) : null;
  } catch (e) { out.talk = null; }
  return out;
}
// A saved ladder game that is resumed: yesterday's pictures (for the strip of "Nhớ truyện hôm trước") come back too.
async function reloadYestForResume() {
  if (!G || !G.rc || !G.rc.key || (T.yst && T.yst.key === G.rc.key)) return;
  try { T.yst = await loadYestPack(G.rc.key); if (G && T.resume) renderResume(); else if (G) render(); } catch (e) { /* the round still works without the picture strip */ }
}
function updateLoadProgress() {
  const bar = app.querySelector<HTMLElement>('.prog-bar i');
  if (bar) bar.style.width = Math.round((100 * SU.load.step) / SU.load.total) + '%';
}

async function startGame() {
  if (SU.load.state !== 'ready') return;
  try { await audio.unlock(); } catch (e) { /* silent room: the game still runs */ }
  const solo = SU.teamsN === 1;
  const n = solo ? 2 : SU.teamsN;
  G = {
    v: 1, stage: 'game', key: SU.sel, title: T.pack.title, n, names: solo ? [kidName(SU.kid), 'Quái vật'] : SU.names.slice(0, n).map((x: string, i: number) => (x || '').trim() || TEAMS[i].name),
    opts: { ...SU.opts }, seed: (Date.now() % 900000) + 1, lineup: ladderIds(SU.ladder), ...(SU.legacy ? {} : { steps: ladderSteps(SU.ladder) }), round: 0, scores: Array(n).fill(0), turn: 0, fast: false, hide: false, listened: 0,
    tilesUsed: [], tileRes: {}, rec: { quizWrong: {} },
    ...(solo ? { solo: true, den: CALM() } : {}),
  };
  saveLast(SU.ladder, SU.sel); // the class remembers today's line-up and story: tomorrow's lesson starts from them
  enterRound(1);
}

// ============================== ROUNDS ==============================

// The helper object the 5 new rounds get (src/scripts/live-games/*.ts). They never touch the page or storage themselves.
const ctx: any = {
  G: () => G, T, audio, esc, hdr, chips, crop, nextBtn, teamBtn: teamBtn2, stopAll,
  render: () => render(), monster: monsterSvg,
  // pay a team (T.bump marks its chip) / pay one result of the 1-kid table
  pay: (team: number, pts: number) => { G.scores = applyAward(G.scores, team, pts); T.bump = team; audio.ding(pts >= 10 ? 3 : 1); },
  soloPay: (round: string, result: string) => { const b = G.scores; G.scores = liveSoloAward(b, round, result); settleReaction(0, result, true, b); },
  // R2L-LIVE-MAKE: the Monster only listens in the speaking rounds; "Thử lại nhé!" only makes a soft sound, no points either way
  TEAMS, calm: () => { if (G.solo) G.den = CALM(); }, soft: () => audio.ding(0),
  softBtn: (act: string) => `<button class="btn mk-soft" data-act="${act}">🌱 Thử lại nhé!</button>`,
  chipsListening: () => soloChips('Quái vật', false),
  // R2L-LIVE-LADDER helpers: the story pictures as one panel / a strip of squares, the team (or the one kid) pay buttons, the retell voice
  ldPic: (p: number, extra = '', style = '', inner = '') => `<div class="ld-pic${extra}" style="--np:${T.np};--x:${panelPosition(p, T.np)}%;--img:url('${T.picUrl}');${style}">${inner}</div>`,
  strip: (np: number, url: string, lit: number[], mark: number, w = '3.25rem') => `<div class="ld-strip">${Array.from({ length: np }, (_, i) => `<span class="ld-sq${lit.includes(i) ? '' : ' dim'}${i === mark ? ' lit' : ''}" style="--p:${i};--w:${w};--np:${np};--img:${url ? `url('${url}')` : 'none'}"><i>${i + 1}</i></span>`).join('')}</div>`,
  payBtns: (act: string, paid: number[], label = '+10', chosen = -1, off = false) => G.solo
    ? `<button class="btn tm t1" data-act="${act}" data-t="0"${off || (paid || []).includes(0) ? ' disabled' : ''}><i>☀</i>${esc(G.names[0])} ${label}</button>`
    : G.names.map((_: string, i: number) => teamBtn2(i, act, { label, disabled: off || (paid || []).includes(i), chosen: chosen === i })).join(''),
  picBox, chunksHtml, lightChunks, dots, nextRound: () => nextRound(),
  playClip: (i: number, done: (() => void) | null) => { const b = T.retell && T.retell.blobs && T.retell.blobs[i]; if (!b) { if (done) done(); return; } audio.playBlob(b, done || (() => {})); },
};
const MODS: Record<string, any> = {
  order: createOrder(ctx), battle: createBattle(ctx), ghost: createGhost(ctx), voices: createVoices(ctx), lie: createLie(ctx),
  recall: createRecall(ctx), walk: createWalk(ctx), stops: createStops(ctx), truefalse: createTrueFalse(ctx), beforeafter: createBeforeAfter(ctx),
  disappear: createDisappear(ctx), map: createMap(ctx), missing: createMissing(ctx), silent: createSilent(ctx),
  metoo: createMetoo(ctx), whatif: createWhatif(ctx), qmaker: createQmaker(ctx), ending: createEnding(ctx), seat: createSeat(ctx),
};
const MOD_PREFIX: Record<string, string> = { ord: 'order', bat: 'battle', gh: 'ghost', vo: 'voices', li: 'lie', rc: 'recall', wk: 'walk', sp: 'stops', tf: 'truefalse', ba: 'beforeafter', di: 'disappear', mp: 'map', ms: 'missing', sl: 'silent', mt: 'metoo', wi: 'whatif', qm: 'qmaker', en: 'ending', se: 'seat' };

// A round whose optional file (retell.json / map.json / talk.json) is missing: never entered with a crash. On resume it is skipped; if it is ever reached anyway, a short note + Vòng tiếp.
const NEEDS_RETELL = ['disappear', 'beforeafter', 'missing', 'silent'];
const NEEDS_TALK = ['metoo', 'whatif', 'seat'];
const dataMissing = (id: string): boolean => (NEEDS_RETELL.includes(id) && !(T.retell && T.retell.lines)) || (id === 'map' && !(T.map && T.map.boxes)) || (NEEDS_TALK.includes(id) && !T.talk);
function skipMissingFrom(n: number) {
  while (n <= G.lineup.length && dataMissing(G.lineup[n - 1])) n++;
  if (n > G.lineup.length) { G.round = G.lineup.length; G.stage = 'end'; audio.tada(); render(); return; }
  enterRound(n);
}
const noDataHtml = () => `${hdr(chips(-1))}<div class="stage"><div class="ld-card" style="align-items:center;justify-content:center;text-align:center"><div class="ld-q" style="font-size:2.25rem">Thiếu dữ liệu truyện, sang vòng tiếp</div></div></div><div class="ctl"><span class="grow"></span>${nextBtn()}</div>`;

function enterRound(slot: number) {
  stopAll();
  G.round = slot;
  if (G.solo) G.den = CALM(); // the Monster calms down when a new round opens
  const id = rid(), r = RN();
  if (MAKE_IDS.includes(id)) T.lockAt = performance.now();
  if (dataMissing(id)) { render(); return; }
  if (MODS[id]) { MODS[id].enter(); return; }
  if (r === 1) { G.r1 = { si: 0, state: 'pause' }; render(); T.timer = setTimeout(() => r1Play(0), 400); }
  else if (r === 2) {
    G.r2 = { queue: shuffleSeeded(T.units.map((_: any, i: number) => i), mixSeed(G.seed, 'r2queue', 0)), k: 0, awarded: -1, revealed: false, ...(G.solo ? { res: '', pick: -1, timing: false } : {}) };
    render(); T.timer = setTimeout(r2Play, 600);
  } else if (r === 3) { G.r3 = { open: null, phase: '', showAns: false, tried: [], retry: -1, note: '' }; render(); }
  else if (r === 4) { G.r4 = { set: 0, models: [fixModel(T.pack.sentences, T.pack.extra.fix[0]), null], si: 0, started: false, stopped: false, reading: false, finished: false, team: -1, wrong: [], msg: '', ...(G.solo ? { paid: [null, null], readDone: [0, 0] } : {}) }; render(); T.timer = setTimeout(() => r4Read(0), 700); }
  else if (r === 5) { G.r5 = { si: 0, auto: true, phase: 'idle' }; render(); T.timer = setTimeout(() => r5Go(0), 500); }
  else if (r === 6) { G.r6 = { k: 0, done: false }; render(); }
}

function nextRound() {
  stopAll();
  if (G.solo && RN() === 4) r4Close(); // the Monster is paid for the words nobody caught, once per set
  if (G.round >= G.lineup.length) { G.stage = 'end'; audio.tada(); render(); return; }
  enterRound(G.round + 1);
}

function renderRound() {
  const r = RN(), mod = MODS[rid()];
  let html: string;
  if (dataMissing(rid())) html = noDataHtml();
  else if (mod) html = mod.html();
  else {
    html = bar(r);
    if (r === 1) html += r1Html(); else if (r === 2) html += r2Html(); else if (r === 3) html += r3Html();
    else if (r === 4) html += r4Html(); else if (r === 5) html += r5Html(); else html += r6Html();
  }
  app.innerHTML = `<div class="tv">${html}</div>`;
  T.bump = -1;
  if (G.solo && r === 3) fitQuestion();
}
// The longest question with four long answers must fit: shrink the text in two steps before anything is cut.
function fitQuestion() {
  const q = app.querySelector<HTMLElement>('.q');
  if (!q) return;
  for (const c of ['f1', 'f2']) { if (q.scrollHeight <= q.clientHeight + 1) break; q.classList.add(c); }
}

// ---------- round 1: Listen ----------
function r1Html() {
  const si = G.r1.si, s = sent(si), n = T.pack.sentences.length, st = G.r1.state;
  const line = G.hide ? '<span class="todo">· · ·</span><small>Chữ đang ẩn</small>' : chunksHtml(s, st === 'play' ? 'todo' : 'done');
  const pbtn = st === 'play' ? '❚❚ Tạm dừng' : st === 'done' ? '↻ Nghe lại' : '▶ Phát';
  return `<div class="stage">${picBox(s.si)}<div class="card line" id="line">${line}</div>${dots(si, n)}</div>
    <div class="ctl"><button class="btn" data-act="prev" aria-label="Câu trước">⏮ <span class="key">←</span></button><button class="btn sun" data-act="pause">${pbtn} <span class="key">space</span></button><button class="btn" data-act="next" aria-label="Câu sau">⏭ <span class="key">→</span></button>
    ${speedBtns()}<button class="btn" data-act="hide" aria-pressed="${G.hide}">${G.hide ? 'Hiện chữ' : 'Ẩn chữ'}</button><span class="grow"></span><span class="tip">Đã nghe ${G.listened} lần</span>${nextBtn()}</div>`;
}
function r1Play(si: number) {
  stopAll();
  const n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  G.r1.si = si; G.r1.state = 'play';
  render();
  const s = sent(si);
  audio.playSeg(s.s, s.e, G.fast, lightChunks, () => {
    if (si + 1 < n) T.timer = setTimeout(() => r1Play(si + 1), 250);
    else { G.listened++; G.r1.state = 'done'; render(); }
  });
}

// ---------- round 2: Which picture? ----------
const r2Unit = () => T.units[G.r2.queue[G.r2.k]];
const r2Panels = () => shuffleSeeded(Array.from({ length: T.np }, (_, i) => i), mixSeed(G.seed, 'r2panels', G.r2.k));
function r2HtmlSolo() {
  const R = G.r2, u = r2Unit(), panels = r2Panels(), total = R.queue.length, done = !!R.res, last = R.k >= total - 1;
  const tiles = panels.map((p: number, i: number) => {
    const c = done ? (p === u.si ? ' right' : R.res === 'wrong' && p === R.pick ? ' faded' : '') : '';
    return `<button class="pc${c}" data-act="r2-pick" data-p="${p}" style="--p:${p}"${done ? ' disabled' : ''} aria-label="${i + 1}"><img src="${T.picUrl}" alt="" draggable="false"><b>${i + 1}</b></button>`;
  }).join('');
  const mid = done ? `<span class="r2txt">${esc(u.text)}</span>` : `<span class="r2txt ask">Which picture? <span class="vi">(${R.k + 1} / ${total}) · Bức tranh nào?</span></span>`;
  const main = !done ? '<button class="btn" data-act="r2-skip">Bỏ qua</button>' : last ? nextBtn() : '<button class="btn sun" data-act="r2-next">Câu tiếp ▶</button>';
  const exit = done && last ? '' : '<button class="btn ghost" data-act="next-round">Vòng tiếp ▶</button>';
  const clock = G.opts.timer && !done ? `<div class="tbox${R.timing ? '' : ' idle'}" aria-hidden="true"><i style="--dur:10s"></i></div>` : '';
  return `<div class="stage solo2"><div class="lcol"><div class="pics" style="--np:${T.np}">${tiles}</div>${clock}
    <div class="row"><button class="btn" data-act="r2-replay">🔊 Nghe lại</button>${mid}${exit}${main}</div></div>${denHtml()}</div>`;
}
function r2Html() {
  if (G.solo) return r2HtmlSolo();
  const R = G.r2, u = r2Unit(), panels = r2Panels(), total = R.queue.length;
  const tiles = panels.map((p: number, i: number) => panelTile(p, i + 1, R.revealed ? (p === u.si ? 'right' : 'faded') : '')).join('');
  const right = panels.indexOf(u.si) + 1;
  const line = R.revealed ? `<span class="turn-say">✓ Tranh ${right}</span>${esc(u.text)}` : `Which picture? <span class="vi">(${R.k + 1} / ${total}) · Bức tranh nào?</span>`;
  const last = R.k >= total - 1;
  return `<div class="stage"><div class="panels" style="--np:${T.np}">${tiles}</div><div class="card line" id="line" style="font-size:${R.revealed ? 34 / 16 : 44 / 16}rem">${line}</div>${R.revealed || R.awarded >= 0 || !G.opts.timer ? '' : timerBar(10)}${dots(R.k, total)}</div>
    <div class="ctl"><button class="btn" data-act="r2-replay">🔊 Nghe lại</button><button class="btn" data-act="r2-reveal"${R.revealed ? ' disabled' : ''}>👁 Hiện đáp án</button>${teamBtns('team', [], R.awarded)}
    <button class="btn" data-act="r2-next"${last ? ' disabled' : ''}>${R.awarded >= 0 || R.revealed ? 'Câu tiếp' : 'Không đội nào'} ▶</button><span class="grow"></span><span class="tip">Chạm đội trả lời đúng trước: +10</span>${nextBtn()}</div>`;
}
function r2Play() {
  const u = r2Unit();
  if (G.solo && G.opts.timer && !G.r2.res) { // the 10 s start when the sentence has been spoken; "Play again" starts them again
    clearTimeout(T.clock); G.r2.timing = false; render();
    audio.playSeg(u.s, u.e, G.fast, null, r2StartClock);
    return;
  }
  audio.playSeg(u.s, u.e, G.fast, null, null);
}
function r2StartClock() {
  if (!G || G.stage !== 'game' || RN() !== 2 || G.r2.res) return;
  G.r2.timing = true; render();
  clearTimeout(T.clock);
  T.clock = setTimeout(() => { if (G && RN() === 2 && !G.r2.res) { r2Settle('slow', -1); render(); } }, 10000);
}
// One answer per sentence: the first result wins; a double tap, a tap after Skip or after the time ran out gives nothing.
function r2Settle(res: string, pick: number) {
  const R = G.r2;
  if (R.res) return;
  stopAll();
  const before = G.scores, a = soloAnswer2(before, R.res, res); // the rule itself lives in the engine (one answer per sentence)
  if (!a.paid) return;
  R.res = a.res; R.pick = pick; R.timing = false;
  G.scores = a.scores;
  settleReaction(2, res, true, before);
}
function r2Pick(p: number) {
  if (!G.solo || RN() !== 2 || G.r2.res) return;
  r2Settle(p === r2Unit().si ? 'right' : 'wrong', p);
  render();
}
function r2Continue() {
  const R = G.r2;
  if (!G.solo || !R.res) return;
  if (R.k < R.queue.length - 1) { R.k++; R.res = ''; R.pick = -1; R.timing = false; G.den = CALM(); render(); r2Play(); }
  else nextRound();
}

// ---------- round 3: Mystery tiles ----------
const board = () => tileBoard(quiz().length, { surprises: G.opts.surprises, seed: G.seed });
function r3HtmlSolo() {
  const R = G.r3, b = board(), cols = Math.ceil(b.length / 2);
  const tiles = b.map((t: any) => {
    const res = G.tileRes[t.no];
    if (res) {
      if (res.k === 'sp') { const inf = (SURPRISE_INFO as any)[res.sp]; return `<button class="tile sp" disabled>${inf.icon}<br><small>${SP_NAME[res.sp]}</small></button>`; }
      return `<button class="tile ${res.k}" disabled>${res.k === 'ok' ? '✓' : '✗ 👾'}</button>`;
    }
    return `<button class="tile" data-act="tile" data-no="${t.no}"${R.open ? ' tabindex="-1"' : ''}>${t.no}</button>`;
  }).join('');
  const nq = quiz().length;
  const tip = `${b.length} ô: ${nq} câu hỏi${G.opts.surprises ? ' + 4 ô bất ngờ (×2 · lấy 5 · tặng 5 · đổi điểm)' : ''}.`;
  return `<div class="stage solo2"><div class="main"><div class="board${R.open ? ' dimmed' : ''}" style="grid-template-columns:repeat(${cols},1fr)">${tiles}</div>${R.open ? r3OverlaySolo(b[R.open - 1]) : ''}</div>${denHtml()}</div>
    <div class="ctl">${R.open ? '' : `<span class="tip">${tip}</span><span class="grow"></span>${nextBtn()}`}</div>`;
}
function r3OverlaySolo(tile: any) {
  const R = G.r3;
  if (tile.kind === 'sp') {
    const inf = (SOLO_SURPRISE_INFO as any)[tile.sp];
    return `<div class="card q"><div class="sp-big"><span class="ico">${inf.icon}</span><div><b>${SP_NAME[tile.sp]}</b><span>${inf.vi}</span></div></div><p class="note-big">${esc(R.note)}</p><div class="who"><span class="grow"></span><button class="btn sun" data-act="r3-ok">OK ▶</button></div></div>`;
  }
  const q = quiz()[tile.qi], decided = R.phase === 'done';
  const order = answerOrder(q.a, mixSeed(G.seed, 'answers', tile.qi));
  const answers = order.map((a: any, i: number) => {
    const bad = R.wrongPick.includes(i), cls = decided && a.correct ? ' right' : bad ? ' wrong' : '';
    return `<button class="a${cls}" data-act="r3-pick" data-i="${i}"${decided || bad ? ' disabled' : ''}><b>${'ABCD'[i]}</b>${esc(a.text)}</button>`;
  }).join('');
  return `<div class="card q"><div class="qhead"><span class="qno">${tile.no}</span><span class="qtxt">${esc(q.q)}</span></div><div class="ans">${answers}</div>${G.opts.timer && R.phase === 'ask' ? timerBar(30) : ''}
    <div class="who"><button class="btn" data-act="r3-play">🔊 Nghe câu</button>${R.msg ? `<span class="again" role="status">${esc(R.msg)}</span>` : ''}<span class="grow"></span>${decided ? '<button class="btn sun" data-act="r3-back">Về bảng ô ▶</button>' : ''}</div></div>`;
}
function r3Html() {
  if (G.solo) return r3HtmlSolo();
  const R = G.r3, b = board(), cols = Math.ceil(b.length / 2);
  const tiles = b.map((t: any) => {
    const res = G.tileRes[t.no];
    if (res) {
      if (res.k === 'sp') { const inf = (SURPRISE_INFO as any)[res.sp]; return `<button class="tile sp" disabled>${inf.icon}<br><small>${SP_NAME[res.sp]}</small></button>`; }
      return `<button class="tile ${res.k}" disabled>${res.k === 'ok' ? '✓' : '✗'} ${esc(G.names[res.team])}</button>`;
    }
    return `<button class="tile" data-act="tile" data-no="${t.no}"${R.open ? ' tabindex="-1"' : ''}>${t.no}</button>`;
  }).join('');
  const nq = quiz().length;
  const tip = `${b.length} ô: ${nq} câu hỏi${G.opts.surprises ? ' + 4 ô bất ngờ (×2 · lấy 5 · tặng 5 · đổi điểm)' : ''}. Chưa đúng thì đội khác được thử.`;
  return `<div class="stage rel"><div class="board${R.open ? ' dimmed' : ''}" style="grid-template-columns:repeat(${cols},1fr)">${tiles}</div>${R.open ? r3Overlay(b[R.open - 1]) : ''}</div>
    <div class="ctl"><span class="tip">${tip}</span><span class="grow"></span>${nextBtn()}</div>`;
}
function r3Overlay(tile: any) {
  const R = G.r3, turnChip = `<span class="team t${G.turn + 1}"><i>${TEAMS[G.turn].icon}</i>${esc(G.names[G.turn])} · đến lượt</span>`;
  if (tile.kind === 'sp') {
    const inf = (SURPRISE_INFO as any)[tile.sp];
    const body = R.phase === 'sp-target'
      ? `<div class="label">Chọn đội</div><div class="who">${teamBtns('team', [G.turn])}</div>`
      : `<p class="note-big">${esc(R.note)}</p><div class="who"><span class="grow"></span><button class="btn sun" data-act="r3-ok">OK ▶</button></div>`;
    return `<div class="card q"><div class="sp-big"><span class="ico">${inf.icon}</span><div><b>${SP_NAME[tile.sp]}</b><span>${inf.vi}</span></div><span class="grow"></span>${turnChip}</div>${body}</div>`;
  }
  const q = quiz()[tile.qi];
  const order = answerOrder(q.a, mixSeed(G.seed, 'answers', tile.qi));
  const answers = order.map((a: any, i: number) => `<div class="a${R.showAns && a.correct ? ' right' : ''}"><b>${'ABCD'[i]}</b>${esc(a.text)}</div>`).join('');
  const head = `<div class="qhead"><span class="qno">${tile.no}</span><span class="qtxt">${esc(q.q)}</span>${turnChip}</div><div class="ans">${answers}</div>`;
  const common = `<button class="btn" data-act="r3-play">🔊 Nghe câu</button><button class="btn" data-act="r3-show">👁 ${R.showAns ? 'Ẩn đáp án' : 'Hiện đáp án'}</button>`;
  let foot: string;
  if (R.phase === 'retry') {
    const tryTeam = R.retry >= 0;
    foot = `<div class="who">${common}<span class="grow"></span>${tryTeam
      ? `<span class="tip" style="color:var(--ink);text-shadow:none">${esc(G.names[R.retry])} (+5) →</span><button class="btn ok" data-act="r3-right">✓ Đúng +5 <span class="key">R</span></button><button class="btn bad" data-act="r3-wrong">✗ Chưa đúng <span class="key">W</span></button>`
      : `<span class="vi">Đội khác thử nhé (+5):</span>${teamBtns('team', R.tried)}<button class="btn" data-act="r3-nobody">Không đội nào ▶</button>`}</div>`;
  } else {
    foot = `<div class="who">${common}<span class="grow"></span><button class="btn ok" data-act="r3-right">✓ Đúng +10 <span class="key">R</span></button><button class="btn bad" data-act="r3-wrong">✗ Chưa đúng <span class="key">W</span></button></div>`;
  }
  return `<div class="card q">${head}${G.opts.timer && R.phase === 'ask' ? timerBar(30) : ''}${foot}</div>`;
}
function r3Open(no: number) {
  const R = G.r3;
  if (R.open || G.tilesUsed.includes(no)) return;
  const t = board()[no - 1];
  G.r3 = { open: no, phase: 'ask', showAns: false, tried: [G.turn], retry: -1, note: '', ...(G.solo ? { wrongPick: [], msg: '' } : {}) };
  if (G.solo) G.den = CALM(); // a new tile opens: the Monster calms down
  if (t.kind === 'sp') {
    const inf = (SURPRISE_INFO as any)[t.sp];
    if (inf.needsTarget && !G.solo) G.r3.phase = 'sp-target';
    else { applySp(t.sp, G.solo && inf.needsTarget ? 1 : undefined); } // solo: the other side is always the Monster
  }
  render();
}
function applySp(kind: string, target: any) {
  const before = G.scores, after = applySurprise(before, G.turn, kind, target);
  G.scores = after;
  G.r3.note = viNote(before, after, G.turn, kind, target, G.names);
  G.r3.phase = 'sp-done';
  T.bump = G.solo ? soloBumpSide(before, after) : G.turn; // solo: the chip of the side that gained (the Monster when the kid gives points)
  audio.ding(2);
}
function r3Close(res: any) {
  const no = G.r3.open;
  G.tilesUsed.push(no);
  G.tileRes[no] = res;
  G.r3 = { open: null, phase: '', showAns: false, tried: [], retry: -1, note: '' };
  if (!G.solo) G.turn = nextTurn(G.turn, G.n);
  audio.stop();
  render();
}
// Solo: a question is decided on the answer itself, so the tile is marked and paid once, at that moment; "Back" only closes the card.
function r3Pick(i: number) {
  const R = G.r3;
  if (!G.solo || !R.open || R.phase !== 'ask') return;
  const tile = board()[R.open - 1];
  if (tile.kind !== 'q') return;
  const order = answerOrder(quiz()[tile.qi].a, mixSeed(G.seed, 'answers', tile.qi));
  if (!(i >= 0 && i < order.length) || R.wrongPick.includes(i)) return;
  const decide = (k: string) => { R.phase = 'done'; R.msg = ''; G.tilesUsed.push(R.open); G.tileRes[R.open] = { k }; };
  if (order[i].correct) { soloStep(3, R.wrongPick.length ? 'right2' : 'right', true); decide('ok'); }
  else {
    R.wrongPick.push(i);
    if (R.wrongPick.length >= 2) { soloStep(3, 'wrong2', true); G.rec.quizWrong[tile.qi] = (G.rec.quizWrong[tile.qi] || 0) + 1; decide('no'); }
    else { R.msg = 'Còn một cơ hội! +5'; audio.bonk(); }
  }
  render();
}
function r3Back() {
  if (!G.solo || !G.r3.open || G.r3.phase !== 'done') return;
  G.r3 = { open: null, phase: '', showAns: false, tried: [], retry: -1, note: '' };
  audio.stop();
  render();
}
function r3Team(t: number) {
  if (G.solo) return;
  const R = G.r3;
  if (!R.open) return;
  const tile = board()[R.open - 1];
  if (R.phase === 'sp-target' && t !== G.turn) { applySp(tile.sp, t); render(); }
  else if (R.phase === 'retry' && !R.tried.includes(t)) { R.retry = t; render(); }
}
function r3Right() {
  const R = G.r3;
  if (!R.open || G.solo) return;
  if (R.phase === 'ask') { G.scores = applyAward(G.scores, G.turn, 10); T.bump = G.turn; audio.ding(3); r3Close({ k: 'ok', team: G.turn }); }
  else if (R.phase === 'retry' && R.retry >= 0) { G.scores = applyAward(G.scores, R.retry, 5); T.bump = R.retry; audio.ding(1); r3Close({ k: 'ok', team: R.retry }); }
}
function r3Wrong() {
  const R = G.r3;
  if (!R.open || G.solo) return;
  const tile = board()[R.open - 1];
  const bump = () => { const w = G.rec.quizWrong; w[tile.qi] = (w[tile.qi] || 0) + 1; audio.bonk(); };
  if (R.phase === 'ask') { bump(); R.phase = 'retry'; R.retry = -1; if (R.tried.length >= G.n) r3Close({ k: 'no', team: G.turn }); else render(); }
  else if (R.phase === 'retry' && R.retry >= 0) {
    bump(); R.tried.push(R.retry); R.retry = -1;
    if (R.tried.length >= G.n) r3Close({ k: 'no', team: G.turn }); else render();
  }
}
function r3PlaySentence() {
  const R = G.r3;
  if (!R.open) return;
  const tile = board()[R.open - 1];
  if (tile.kind !== 'q') return;
  const ui = unitIndexOf(T.units, quiz()[tile.qi].s);
  const u = T.units[ui >= 0 ? ui : 0];
  audio.playSeg(u.s, u.e, G.fast, null, null);
}

// ---------- round 4: Stop! Fix it ----------
const r4Model = () => G.r4.models[G.r4.set];
function r4Html() {
  const R = G.r4, m = r4Model(), sents = T.pack.sentences;
  const closed = !!(G.solo && R.paid[R.set]); // solo: this set has been paid, nothing more comes from it
  const toks = G.solo ? fixRender(m).map((t: any, j: number) => ({ ...t, o: m.toks[j].w })) : fixRender(m);
  const bySent = sents.map((_: any, si: number) => toks.filter((t: any) => t.si === si));
  const text = bySent.map((ts: any[], si: number) => {
    const cls = !R.started ? 's' : si < R.si ? 's read' : si === R.si ? 's now' : 's';
    const words = ts.map((t: any) => (closed && t.err >= 0 && !t.fixed && t.si < R.readDone[R.set] ? `<span class="fake">${esc(t.w)}</span> <span class="fixed">${esc(t.o)}</span>` : t.fixed ? `<span class="fixed">${esc(t.w)}</span>` : t.err >= 0 && R.stopped && si === R.si ? `<span class="fake">${esc(t.w)}</span>` : esc(t.w))).join(' ');
    return `<span class="${cls}">${words}</span>`;
  }).join(' ');
  const errIdx = R.stopped ? fixErrIn(m, R.si) : -1;
  let box: string;
  if (closed) {
    const p = R.paid[R.set], found = `<div class="found">Chữ sai đã tìm: <b>${m.found}</b> / ${m.errs.length}</div>`;
    box = p.n > 0 ? `<div class="verdict yum" role="status"><b>Măm măm! +${5 * p.n}</b><span>Còn ${p.n} chữ sai chưa bắt được</span></div>${found}`
      : m.found >= m.errs.length ? `<div class="verdict ouch" role="status"><b>Ui da!</b><span>Bắt hết chữ sai rồi!</span></div>${found}`
        : `<div class="verdict" role="status"><span>Bộ này đã xong</span></div>${found}`;
  } else if (!R.stopped) {
    box = `<div class="label">Hô “Stop!” khi thấy chữ sai</div><div class="found">Chữ sai đã tìm: <b>${m.found}</b> / ${m.errs.length}</div>`;
  } else if (errIdx < 0) {
    box = `<div class="msg good" role="status">Câu này không còn chữ sai</div><div class="found">Chữ sai đã tìm: <b>${m.found}</b> / ${m.errs.length}</div>`;
  } else {
    const e = m.errs[errIdx], opts = shuffleSeeded(e.opts, mixSeed(G.seed, 'fixopts' + R.set, errIdx));
    box = `${G.solo ? '' : `<div class="label">Đội nào hô trước?</div><div class="teams2">${teamBtns('team', [], R.team)}</div>
      `}<div class="label">Chữ đúng là…</div><div class="opts4">${opts.map((o: string) => `<button class="o${R.wrong.includes(o) ? ' wrong' : ''}" data-act="r4-opt" data-o="${esc(o)}"${R.wrong.includes(o) ? ' disabled' : ''}>${esc(o)}</button>`).join('')}</div>
      ${R.msg ? `<div class="msg" role="alert">${esc(R.msg)}</div>` : ''}<div class="found">Chữ sai đã tìm: <b>${m.found}</b> / ${m.errs.length}</div>`;
  }
  const sub = R.stopped ? 'đã dừng ở câu này' : 'bấm khi nghe thấy chữ sai';
  const done = m.found >= m.errs.length;
  return `<div class="stage two"><div class="card text" id="fixtext">${text}</div><div class="side"><button class="stop${R.stopped ? '' : ' idle'}" data-act="stop" aria-label="Stop"${closed ? ' disabled' : ''}> STOP!<small>${sub}</small></button><div class="card box">${box}</div></div></div>
    <div class="ctl"><button class="btn" data-act="r4-again">🔊 Nghe lại</button><button class="btn sun" data-act="r4-keep"${R.finished && !R.stopped ? ' disabled' : ''}>▶ Đọc tiếp</button>
    <span class="setsw"><button class="${R.set === 0 ? 'on' : ''}" data-act="r4-set" data-v="0">Bộ 1</button><button class="${R.set === 1 ? 'on' : ''}" data-act="r4-set" data-v="1">Bộ 2 · nghe lần hai</button></span>
    <span class="tip">${done ? 'Tìm đủ rồi! 🎉' : `Giọng đọc truyện đúng, màn hình có ${m.errs.length} chữ sai.`}</span><span class="grow"></span>${nextBtn()}</div>`;
}
function r4Read(si: number) {
  stopAll();
  const R = G.r4, n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  Object.assign(R, { si, started: true, stopped: false, reading: true, finished: false, wrong: [], msg: '', team: -1 });
  render();
  const s = sent(si);
  audio.playSeg(s.s, s.e, G.fast, null, () => {
    if (G.solo) R.readDone[R.set] = Math.max(R.readDone[R.set], si + 1); // this sentence was read to its end
    if (si + 1 < n) T.timer = setTimeout(() => { if (RN() === 4 && G.r4.reading) r4Read(si + 1); }, 350);
    else { R.reading = false; R.finished = true; r4Close(); render(); }
  });
}
// Solo: when the voice has finished a set, or the teacher leaves it, the Monster gets 5 for every wrong word nobody caught in the
// sentences that were read to their end. Once per set: R.paid[set] is the lock, and it is saved with the game.
function r4Close() {
  const R = G.r4;
  if (!G.solo || !R) return;
  const m = R.models[R.set], c = soloCloseSet(G.scores, R.paid, R.set, m, R.readDone[R.set]); // the lock and the sum live in the engine
  if (!c.done) return;
  R.paid = c.paid; G.scores = c.scores;
  if (c.n) { T.bump = 1; G.den = { m: 'yum', p: 5 * c.n, w: '' }; audio.bonk(); }
  else if (m.found >= m.errs.length) G.den = { m: 'ouch', p: 0, w: '' };
}
function r4Stop() {
  const R = G.r4;
  if (!R.started || R.stopped) return;
  if (G.solo && R.paid[R.set]) return;
  stopAll();
  Object.assign(R, { reading: false, stopped: true, wrong: [], msg: '', team: -1 });
  render();
}
function r4Opt(word: string) {
  const R = G.r4, m = r4Model(), ei = fixErrIn(m, R.si);
  if (ei < 0) return;
  if (G.solo && R.paid[R.set]) return;
  if (!G.solo && R.team < 0) { R.msg = 'Chọn đội trước nhé'; render(); return; }
  if (word === m.errs[ei].word) {
    if (G.solo) { G.scores = soloAward(G.scores, 4, 'fixed'); T.bump = 0; } else {
    G.scores = applyAward(G.scores, R.team, 10);
    T.bump = R.team; }
    R.models[R.set] = fixMarkFound(m, ei);
    Object.assign(R, { team: -1, wrong: [], msg: '' });
    if (R.models[R.set].found >= R.models[R.set].errs.length) audio.tada(); else audio.ding(3);
  } else { R.wrong.push(word); R.msg = ''; audio.bonk(); }
  render();
}
function r4SetSwitch(v: number) {
  stopAll();
  r4Close(); // leaving a set pays what was missed in it (once)
  const R = G.r4;
  if (!R.models[v]) R.models[v] = fixModel(T.pack.sentences, T.pack.extra.fix[v]);
  Object.assign(R, { set: v, si: 0, started: false, stopped: false, reading: false, finished: false, team: -1, wrong: [], msg: '' });
  render();
  T.timer = setTimeout(() => r4Read(0), 600);
}

// ---------- round 5: Echo ----------
function r5Html() {
  const R = G.r5, si = R.si, s = sent(si), n = T.pack.sentences.length;
  const gapSec = echoGap((s.e - s.s) / (G.fast ? 1 : T.pack.slow || 0.85));
  let line: string;
  if (R.phase === 'gap') line = `<span class="turn-say">Your turn! <span class="vi">· ${G.solo ? 'Đến lượt con!' : 'Đến lượt các con!'}</span></span>${esc(s.text)}`;
  else if (R.phase === 'play') line = chunksHtml(s, 'todo');
  else line = `${R.phase === 'idle' && si >= n - 1 ? '<span class="turn-say">✓ Hết truyện</span>' : ''}${esc(s.text)}`;
  const pbtn = R.phase === 'play' || R.phase === 'gap' ? '❚❚ Tạm dừng' : '▶ Phát';
  return `<div class="stage">${picBox(s.si)}<div class="card line" id="line">${line}</div>${R.phase === 'gap' ? timerBar(+gapSec.toFixed(2), true) : ''}${dots(si, n)}</div>
    <div class="ctl"><button class="btn" data-act="prev" aria-label="Câu trước">⏮ <span class="key">←</span></button><button class="btn sun" data-act="pause">${pbtn} <span class="key">space</span></button><button class="btn" data-act="next" aria-label="Câu sau">⏭ <span class="key">→</span></button>
    <button class="btn" data-act="r5-auto" aria-pressed="${R.auto}">Tự chuyển: ${R.auto ? 'bật' : 'tắt'}</button>${speedBtns()}${G.solo ? `<button class="btn tm t1" data-act="team" data-t="0"><i>☀</i>${esc(G.names[0])} +5</button>` : teamBtns('team').replace(/<span class="key">/g, '<span class="key">+5 ')}
    <span class="grow"></span>${nextBtn()}</div>`;
}
function r5Go(si: number) {
  stopAll();
  const R = G.r5, n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  R.si = si; R.phase = 'play';
  render();
  const s = sent(si);
  const dur = audio.playSeg(s.s, s.e, G.fast, lightChunks, () => {
    R.phase = 'gap';
    render();
    T.timer = setTimeout(() => {
      if (R.auto && si + 1 < n) r5Go(si + 1); else { R.phase = 'idle'; render(); }
    }, echoGap(dur) * 1000);
  });
}

// ---------- round 6: Retell relay ----------
// The finished map (every box shown), beside the picture (teams) or as a thin strip under it (one kid).
const mapBox = (b: any, cls = '') => `<div class="ld-mb sd${cls}"><div class="h" lang="en">${esc(b.q)}</div><div class="t" lang="en">${esc(b.a)}</div></div>`;
const mapPanel = () => `<div class="ld-mside"><div class="ttl">🗺️ Bản đồ truyện</div>${T.map.boxes.map((b: any) => mapBox(b)).join('')}</div>`;
const mapStrip = () => `<div class="ld-mstrip">${T.map.boxes.map((b: any) => mapBox(b)).join('')}</div>`;
function r6HtmlSolo() {
  const R = G.r6, np = T.np, kid = esc(G.names[0]);
  if (R.done) {
    return `<div class="stage solo2"><div class="lcol"><div class="card line" style="margin:auto;padding:2.5rem 3.75rem"><span class="turn-say">🎉 Kể xong rồi!</span>${kid} kể rất hay!</div></div>${denHtml()}</div><div class="ctl"><span class="grow"></span>${nextBtn()}</div>`;
  }
  return `<div class="stage solo2"><div class="lcol"><div class="panels single" style="--np:${np}">${panelTile(R.k, R.k + 1)}</div>
    <div class="card line" id="line"><span class="turn-say">${kid}, your turn!</span>Tell the story of this picture! <span class="vi">· Nhìn tranh, kể lại nhé!</span></div>${mapDone() ? mapStrip() : ''}${dots(R.k, np)}</div>${denHtml()}</div>
    <div class="ctl"><button class="btn" data-act="r6-hint">🔊 Gợi ý</button><button class="btn ok" data-act="r6-award" data-p="10">✓ ${kid} +10 <span class="key">R</span></button><button class="btn" data-act="r6-award" data-p="5">+5 (có gợi ý)</button><button class="btn" data-act="r6-skip">Bỏ qua ▶</button>
    <span class="grow"></span><span class="tip">Tranh ${R.k + 1}/${np}</span>${nextBtn()}</div>`;
}
function r6Html() {
  if (G.solo) return r6HtmlSolo();
  const R = G.r6, np = T.np;
  if (R.done) {
    return `<div class="stage"><div class="card line" style="margin:auto;padding:40px 60px"><span class="turn-say">🎉 Kể xong rồi!</span>Cả lớp kể rất hay!</div></div><div class="ctl"><span class="grow"></span>${nextBtn()}</div>`;
  }
  const t = G.turn;
  const inner = `<div class="panels single" style="--np:${np}">${panelTile(R.k, R.k + 1)}</div>
    <div class="card line" id="line"><span class="turn-say">${esc(G.names[t])}, your turn!</span>Tell the story of this picture! <span class="vi">· Nhìn tranh, kể lại nhé!</span></div>${dots(R.k, np)}`;
  return `${mapDone() ? `<div class="stage withmap"><div class="ld-mcol">${inner}</div>${mapPanel()}</div>` : `<div class="stage">${inner}</div>`}
    <div class="ctl"><button class="btn" data-act="r6-hint">🔊 Gợi ý</button><button class="btn ok" data-act="r6-award" data-p="10">✓ ${esc(G.names[t])} +10 <span class="key">R</span></button><button class="btn" data-act="r6-award" data-p="5">+5 (có gợi ý)</button><button class="btn" data-act="r6-skip">Bỏ qua ▶</button>
    <span class="grow"></span><span class="tip">Tranh ${R.k + 1}/${np}</span>${nextBtn()}</div>`;
}
function r6Advance() {
  stopAll();
  const R = G.r6;
  R.k++;
  if (!G.solo) G.turn = nextTurn(G.turn, G.n);
  if (R.k >= T.np) R.done = true;
  render();
}
// A double tap would otherwise act twice (the next button appears under the same finger), so taps closer than 0.35 s are one tap.
function tapLocked(): boolean {
  const now = performance.now();
  if (now - T.lockAt < 350) return true;
  T.lockAt = now;
  return false;
}
// The step 7 taps that never advance, change the stage or pay: a second one does no harm.
const FREE_TAPS = ['mt-ex', 'se-hint', 'en-hear', 'mt-again', 'wi-again', 'qm-again', 'en-again', 'se-again'];
// Solo: one result per picture (the tap lock above).
function r6Solo(result: string) {
  if (!G.solo || RN() !== 6 || G.r6.done) return;
  if (tapLocked()) return;
  soloStep(6, result, true);
  r6Advance();
}
function r6Hint() {
  const idx = T.pack.sentences.filter((s: any) => s.si === G.r6.k);
  if (!idx.length) return;
  audio.playSeg(Math.min(...idx.map((s: any) => s.s)), Math.max(...idx.map((s: any) => s.e)), G.fast, null, null);
}

// ---------- end ----------
// Underline the missed word with a whole-word match on the UNESCAPED text, then escape each piece.
function underline(text: string, word: string) {
  const re = new RegExp(`(^|[^A-Za-z'])(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![A-Za-z'])`, 'i');
  const m = re.exec(text);
  if (!m) return esc(text);
  const i = m.index + m[1].length;
  return esc(text.slice(0, i)) + '<u>' + esc(m[2]) + '</u>' + esc(text.slice(i + m[2].length));
}
// The missed list comes from the engine with fixed "Round 3 / Round 4" words; show where that round really was in today's line-up.
const SLOT_OF: Record<string, string> = { '3': 'tiles', '4': 'fix' };
// The engine's notes are English; the screen says them in Vietnamese with the real round number and name.
function slotNote(note: string) {
  return String(note)
    .replace(/Round ([34])\b/, (m: string, n: string) => { const id = SLOT_OF[n], i = G.lineup.indexOf(id); return i < 0 ? `Vòng ${n}` : `Vòng ${i + 1} · ${(ROUND_INFO as any)[id].name}`; })
    .replace('· answer: ', '· đáp án: ')
    .replace(/· not found \(shown as "(.*)"\)$/, '· chưa ai tìm ra (màn hình ghi "$1")')
    .replace(/· missed$/, '· chưa bắt được');
}
// The end screen titles (the engine's are English).
function teamsTitle(rows: any[]) {
  const w = rows.filter(r => r.place === 1).map(r => r.name);
  const list = w.length > 1 ? `${w.slice(0, -1).join(', ')} và ${w[w.length - 1]}` : w[0];
  if (w.length > 1 && w.length === rows.length) return `${list} hoà!`; // everybody is level (the title wraps, so long names fit)
  return `Đội ${list} thắng!`;
}
const soloTitle = (kind: string) => (kind === 'kid' ? G.names[0] + ' thắng Quái vật!' : kind === 'monster' ? 'Quái vật thắng lần này!' : 'Hoà rồi!');
function renderEndSolo() {
  const kid = esc(G.names[0]), res = soloResult(G.scores, G.names[0]), H = soloHeights(G.scores), face = res.kind === 'kid' ? 'ouch' : res.kind === 'monster' ? 'yum' : 'calm';
  const quizList = missedList({ quiz: quiz(), quizWrong: G.rec.quizWrong, fixModels: [], sentences: T.pack.sentences });
  const items: string[] = quizList.map((m: any) => `<div class="miss"><div>${esc(m.text)}<small>${esc(slotNote(m.note))}</small></div></div>`);
  const r4 = G.r4;
  if (r4 && r4.paid) r4.models.forEach((m: any, set: number) => {
    const p = r4.paid[set];
    if (m && p) p.miss.forEach((ei: number) => { const e = m.errs[ei], t = T.pack.sentences[e.s] ? T.pack.sentences[e.s].text : e.word; items.push(`<div class="miss"><div>“${underline(t, e.word)}”<small>${slotNote('Round 4 · missed')}</small></div></div>`); });
  });
  const miss = items.length ? items.join('') : '<div class="miss none"><div>Con trả lời tốt, không có câu nào cần giảng lại 🎉</div></div>';
  const conf = res.kind === 'kid' ? [['8%', '16%', 't1', 20], ['22%', '13%', 't4', -30], ['38%', '17%', 't3', 50], ['50%', '12%', '', -10], ['4%', '28%', '', 70], ['46%', '29%', 't1', 30]].map(([l, t, c, r]) => `<span class="conf ${c}" style="left:${l};top:${t};transform:rotate(${r}deg);${c ? '' : 'background:#fff'}"></span>`).join('') : '';
  const rematch = res.kind === 'kid' ? '' : '<button class="btn sun rematch" data-act="again">⚔ Đấu lại</button>';
  const btns = res.kind === 'kid' ? '<button class="btn ghost" data-act="again">Chơi lại</button><button class="btn ghost" data-act="new-story">Truyện khác</button>' : '<button class="btn ghost" data-act="new-story">Truyện khác</button>';
  app.innerHTML = `<div class="tv">${conf}
    <div class="bar"><div class="round"><span class="no">${res.kind === 'kid' ? '🏆' : '🏁'}</span><div><b>${esc(G.title)} · con đã học xong!</b><small>Hết ${G.lineup.length} vòng</small></div></div><span class="grow"></span>${btns}</div>
    <div class="stage end soloend"><div class="left"><h1>${esc(soloTitle(res.kind))}</h1>${res.line ? `<p class="endline">${res.line}</p>` : ''}
      <div class="duel"><div class="col">${res.kind === 'kid' ? '<span class="crown">👑</span>' : ''}<div class="step t1" style="height:${H.kid / 16}rem"><span class="nm">${kid}</span><span class="pts">${G.scores[0]}</span></div></div>
      <div class="col">${monsterSvg(face, 'mon ' + face + (res.kind === 'kid' ? ' lose' : ''))}<div class="step mn" style="height:${H.mon / 16}rem"><span>Quái vật</span><span class="pts">${G.scores[1]}</span></div></div></div></div>
      <div class="card right-card">${rematch}<div class="label">Giảng lại</div>${miss}
      <div class="give">Điểm không được lưu — Coach Felix tặng 💎 bằng tay nhé.</div></div></div></div>`;
  app.querySelectorAll<HTMLElement>('.duel .step .nm').forEach(el => fitToWidth(el, 0.3));
}
function renderEnd() {
  if (G.solo) { renderEndSolo(); return; }
  const rows = podium(G.scores, G.names);
  const order = rows.length > 1 ? [rows[1], rows[0], ...rows.slice(2)] : rows;
  const H: Record<number, number> = { 1: 250, 2: 190, 3: 150, 4: 115 };
  const pod = order.map(r => `<div class="col">${r.place === 1 ? '<span class="crown">👑</span>' : ''}<div class="step t${r.team + 1}" style="height:${(H[r.place] || 115) / 16}rem"><b>${r.place}</b><span>${esc(r.name)}</span><span class="pts">${r.score}</span></div></div>`).join('');
  const list = missedList({ quiz: quiz(), quizWrong: G.rec.quizWrong, fixModels: G.r4 ? G.r4.models : [], sentences: T.pack.sentences });
  const miss = list.length ? list.map((m: any) => {
    const txt = m.kind === 'fix' ? `“${underline(m.text, m.word)}”` : esc(m.text);
    return `<div class="miss"><b>✗ ${m.n} đội</b><div>${txt}<small>${esc(slotNote(m.note))}</small></div></div>`;
  }).join('') : '<div class="miss none"><div>Cả lớp trả lời tốt, không có câu nào cần giảng lại 🎉</div></div>';
  const conf = [['8%', '12%', 't1', 20], ['22%', '6%', 't4', -30], ['38%', '16%', 't3', 50], ['52%', '5%', '', -10], ['30%', '28%', 't2', 70]].map(([l, t, c, r]) => `<span class="conf ${c}" style="left:${l};top:${t};transform:rotate(${r}deg);${c ? '' : 'background:#fff'}"></span>`).join('');
  app.innerHTML = `<div class="tv">${conf}
    <div class="bar"><div class="round"><span class="no">🏆</span><div><b>${esc(G.title)} · lớp đã học xong!</b><small>Hết giờ chơi · ${G.lineup.length} vòng · đã nghe truyện ${G.listened} lần</small></div></div><span class="grow"></span><button class="btn ghost" data-act="again">Chơi lại</button><button class="btn ghost" data-act="new-story">Truyện khác</button></div>
    <div class="stage end"><div class="left"><h1>${esc(teamsTitle(rows))}</h1><div class="pod">${pod}</div></div>
      <div class="card right-card"><div class="label">Lần sau giảng lại</div>${miss}
      <div class="give">Điểm không được lưu — Coach Felix tặng 💎 bằng tay nhé.</div></div></div></div>`;
}

// ============================== ROUTER ==============================

function render() {
  if (!G) { renderSetup(); return; }
  if (T.resume) { renderResume(); return; }
  if (G.stage === 'end') renderEnd(); else renderRound();
  persist();
}
function renderLoadingScreen() {
  app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b>Đang tải truyện…</b><span class="vi">Tiếng và tranh đang tải, đợi một chút nhé</span><span class="prog-bar" style="width:16rem"><i style="width:${Math.round((100 * SU.load.step) / SU.load.total)}%"></i></span></div></div></div>`;
}
function renderResume() {
  if (SU.load.state === 'error') {
    app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b role="alert">${esc(SU.error || MSG_LOAD)}</b><div class="who"><button class="btn sun" data-act="resume-retry">Thử lại</button><button class="btn" data-act="resume-drop">Bỏ ván này</button></div></div></div></div>`;
  } else if (SU.load.state !== 'ready') renderLoadingScreen();
  else app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b>Tiếp tục ván đang chơi?</b><span class="vi">${esc(G.title)} · vòng ${G.round}${G.stage === 'end' ? ' · đã kết thúc' : ''}</span><div class="who"><button class="btn sun" data-act="resume">Tiếp tục ▶</button><button class="btn" data-act="resume-drop">Chơi ván mới</button></div></div></div></div>`;
}
function afterResumeLoad() { if (T.resume) renderResume(); }

async function resumeGame() {
  try { await audio.unlock(); } catch (e) { /* silent */ }
  T.resume = false;
  if (G.stage === 'game' && dataMissing(rid())) { skipMissingFrom(G.round + 1); return; } // the saved round needs a file that is gone now
  // every round comes back paused: the teacher presses play, nothing starts talking by itself
  if (G.r1) G.r1.state = G.r1.state === 'done' ? 'done' : 'pause';
  if (G.r4) Object.assign(G.r4, { reading: false });
  if (G.r5) G.r5.phase = 'idle';
  if (MODS[rid()] && MODS[rid()].resume) MODS[rid()].resume();
  if (G.solo && G.r2) G.r2.timing = false; // no running clock until the sentence is played again
  render();
}
function dropGame() {
  stopAll();
  G = null; T.resume = false;
  storeClear();
  render();
}

function onTeam(t: number) {
  if (!G || G.stage !== 'game' || t >= G.n) return;
  const r = RN(), id = rid();
  if (id === 'order' || id === 'ghost') { if (!G.solo || t === 0) MODS[id].team(t); return; }
  if (id === 'voices') { MODS.voices.teamKey(t); return; }
  if (NEW_IDS.includes(id)) { if (!G.solo || t === 0) MODS[id].team(t); return; }
  if (!r) return; // battle and lie have no team keys
  if (G.solo) { if (r === 5 && t === 0) { soloStep(5, 'echo', false); render(); } return; } // solo has no team to choose
  if (r === 2) {
    const R = G.r2;
    if (R.awarded < 0) { R.awarded = t; G.scores = applyAward(G.scores, t, 10); T.bump = t; audio.ding(3); render(); }
  } else if (r === 3) r3Team(t);
  else if (r === 4) { const R = G.r4; if (R.stopped && fixErrIn(r4Model(), R.si) >= 0) { R.team = t; R.msg = ''; render(); } }
  else if (r === 5) { G.scores = applyAward(G.scores, t, 5); T.bump = t; audio.ding(1); render(); }
}

function pauseToggle() {
  const r = RN();
  if (!r) { const m = MODS[rid()]; if (m && m.key) m.key(' '); return; }
  if (r === 1) { const R = G.r1; if (R.state === 'play') { stopAll(); R.state = 'pause'; render(); } else r1Play(R.state === 'done' ? 0 : R.si); }
  else if (r === 4) { if (G.r4.stopped) r4Keep(); else r4Stop(); }
  else if (r === 5) { const R = G.r5; if (R.phase === 'play' || R.phase === 'gap') { stopAll(); R.phase = 'paused'; render(); } else r5Go(R.si); }
  else { audio.playing ? audio.stop() : (r === 2 ? r2Play() : null); }
}
function r4Keep() {
  const R = G.r4;
  if (G.solo) R.readDone[R.set] = Math.max(R.readDone[R.set], R.si + 1); // the voice moves past this sentence
  if (R.si + 1 < T.pack.sentences.length) r4Read(R.si + 1);
  else { R.stopped = false; R.finished = true; r4Close(); render(); }
}
function stepSentence(d: number) {
  const r = RN();
  if (r === 1) r1Play(G.r1.si + d);
  else if (r === 5) r5Go(G.r5.si + d);
}

function act(name: string, el: HTMLElement) {
  const d = el.dataset;
  switch (name) {
    // setup
    case 'pk-level': SU.pkLevel = +(d.v as string); render(); break;
    case 'pk-month': SU.pkMonth = d.v || ''; render(); break;
    case 'pk-open': openPicker(true); break;
    case 'pk-close': openPicker(false); break;
    case 'pick-story': { const was = SU.pkOpen; SU.pkOpen = false; if (d.key && d.key !== SU.sel) loadStory(d.key); else if (was) openPicker(false); break; }
    case 'retry-load': loadStory(SU.sel); break;
    case 'retry-list': loadList(); break;
    case 'teams-n': SU.teamsN = clamp(+(d.n as string) || 4, 1, 4); render(); break;
    case 'opt': SU.opts[d.o as string] = !SU.opts[d.o as string]; render(); break;
    case 'start': startGame(); break;
    // resume
    case 'resume': resumeGame(); break;
    case 'resume-retry': loadStory(G.key); break;
    case 'resume-drop': dropGame(); break;
    // end
    case 'again': { const g = G; G = { ...g, stage: 'game', seed: (Date.now() % 900000) + 1, scores: Array(g.n).fill(0), turn: 0, listened: 0, tilesUsed: [], tileRes: {}, rec: { quizWrong: {} }, r4: undefined, ...(g.solo ? { den: CALM() } : {}) }; enterRound(1); break; }
    case 'new-story': dropGame(); break;
    // shared
    case 'next-round': if (MAKE_IDS.includes(rid()) && tapLocked()) break; nextRound(); break;
    case 'team': onTeam(+(d.t as string)); break;
    // setup: the line-up
    case 'swap': { const i = +(d.i as string), n = swapStep(SU.ladder, i, newSeed(), availNow()); SU.note = n[i] && n[i].id === SU.ladder[i].id ? 'Bước này chỉ có một trò thôi nhé.' : ''; SU.ladder = n; render(); break; }
    case 'extra': {
      SU.note = '';
      if (SU.extra) { SU.extra = false; SU.ladder = withoutExtra(SU.ladder); }
      else { const w = withExtra(SU.ladder, newSeed(), availNow()); if (w.length === SU.ladder.length) SU.note = 'Chưa thêm được vòng Hiểu cho truyện này.'; else { SU.extra = true; SU.ladder = w; } }
      render(); break;
    }
    case 'reroll': rollLineup(); render(); break;
    case 'prev': stepSentence(-1); break;
    case 'next': stepSentence(1); break;
    case 'pause': pauseToggle(); break;
    case 'speed': G.fast = d.v === 'fast'; if (RN() === 1 && G.r1.state === 'play') r1Play(G.r1.si); else render(); break;
    case 'hide': G.hide = !G.hide; render(); break;
    // round 2
    case 'r2-replay': r2Play(); break;
    case 'r2-reveal': if (!G.solo) { G.r2.revealed = true; render(); } break;
    case 'r2-next': { if (G.solo) { r2Continue(); break; } const R = G.r2; if (R.k < R.queue.length - 1) { R.k++; R.awarded = -1; R.revealed = false; render(); r2Play(); } break; }
    case 'r2-pick': r2Pick(+(d.p as string)); break;
    case 'r2-skip': if (G.solo && RN() === 2 && !G.r2.res) { r2Settle('skip', -1); render(); } break;
    // round 3
    case 'tile': r3Open(+(d.no as string)); break;
    case 'r3-right': r3Right(); break;
    case 'r3-wrong': r3Wrong(); break;
    case 'r3-nobody': if (!G.solo) r3Close({ k: 'no', team: G.turn }); break;
    case 'r3-ok': if (G.r3.open && G.r3.phase === 'sp-done') r3Close({ k: 'sp', sp: board()[G.r3.open - 1].sp, team: G.turn }); break;
    case 'r3-pick': r3Pick(+(d.i as string)); break;
    case 'r3-back': r3Back(); break;
    case 'r3-show': if (!G.solo) { G.r3.showAns = !G.r3.showAns; render(); } break;
    case 'r3-play': r3PlaySentence(); break;
    // round 4
    case 'stop': r4Stop(); break;
    case 'r4-opt': r4Opt(d.o as string); break;
    case 'r4-keep': r4Keep(); break;
    case 'r4-again': r4Read(G.r4.si); break;
    case 'r4-set': { const v = soloSetTap(G.solo, G.r4.set, +(d.v as string)); if (v >= 0) r4SetSwitch(v); break; }
    // round 5
    case 'r5-auto': G.r5.auto = !G.r5.auto; render(); break;
    // round 6
    case 'r6-hint': r6Hint(); break;
    case 'r6-award': if (G.solo) r6Solo(+(d.p as string) === 5 ? 'hint' : 'right'); else if (!G.r6.done) { G.scores = applyAward(G.scores, G.turn, +(d.p as string)); T.bump = G.turn; audio.ding(3); r6Advance(); } break;
    case 'r6-skip': if (G.solo) r6Solo('skip'); else if (!G.r6.done) r6Advance(); break;
    default: { const m = MODS[MOD_PREFIX[name.split('-')[0]]]; if (m && G && G.stage === 'game' && MODS[rid()] === m) { if (MAKE_IDS.includes(rid()) && !FREE_TAPS.includes(name) && tapLocked()) break; m.act(name, el); } }
  }
}

// pointerdown for speed on a touch screen; a keyboard Enter on a focused button arrives as a click with detail 0
function onPress(e: Event) {
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (e.type === 'click' && (e as MouseEvent).detail !== 0) return;
  e.preventDefault();
  act(el.dataset.act as string, el);
}
app.addEventListener('pointerdown', onPress);
app.addEventListener('click', onPress);
app.addEventListener('input', e => {
  const el = e.target as HTMLInputElement, i = el.dataset.team;
  if (el.id === 'pkQ') { SU.pkQ = el.value; const g = app.querySelector('#pkGrid'); if (g) { g.innerHTML = pickGrid(); g.scrollTop = 0; } }
  else if (i !== undefined) SU.names[+i] = el.value;
  else if (el.dataset.kid !== undefined) { SU.kid = el.value; fitKidInput(); }
});
app.addEventListener('change', e => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'classSel') { SU.classId = t.value; SU.pkQ = ''; SU.pkLevel = 0; SU.pkMonth = ''; SU.ladder = null; autoPick(); refreshYest(); }
});

// Solo keys. Returns true when the key was used here. A focused button turns Enter into its own click, so Enter is left to it.
function soloKey(k: string, onButton: boolean): boolean {
  const r = RN(), key = k.length === 1 ? k.toLowerCase() : k;
  if (r === 2) {
    if (/^[1-9]$/.test(key)) { const panels = r2Panels(); if (+key <= panels.length) r2Pick(panels[+key - 1]); return true; }
    if (key === 'ArrowRight' || (key === 'Enter' && !onButton)) { r2Continue(); return true; }
  } else if (r === 3) {
    const i = 'abcd'.includes(key) && key.length === 1 ? 'abcd'.indexOf(key) : /^[1-4]$/.test(key) ? +key - 1 : -1;
    if (i >= 0) { r3Pick(i); return true; }
    if (key === 'Enter' && !onButton && G.r3.open) { if (G.r3.phase === 'done') r3Back(); else if (G.r3.phase === 'sp-done') act('r3-ok', document.body); return true; }
    if (key === 'r' || key === 'w') return true;
  } else if (r === 6 && key === 'r') { r6Solo('right'); return true; }
  return false;
}

document.addEventListener('keydown', e => {
  if (!G && SU.pkOpen && e.key === 'Escape') { e.preventDefault(); openPicker(false); return; }
  if (!G || G.stage !== 'game' || T.resume || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = ((e.target as HTMLElement) || ({} as any)).tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key;
  if (e.repeat) { if (k === ' ' || k.startsWith('Arrow')) e.preventDefault(); return; } // a held key is one press
  const mod = MODS[rid()];
  if (mod && mod.key && mod.key(k)) { e.preventDefault(); return; }
  if (G.solo && soloKey(k, tag === 'BUTTON')) { e.preventDefault(); return; }
  if (k === ' ') { e.preventDefault(); pauseToggle(); }
  else if (k === 'ArrowLeft') { e.preventDefault(); stepSentence(-1); }
  else if (k === 'ArrowRight') { e.preventDefault(); stepSentence(1); }
  else if (k >= '1' && k <= '4') onTeam(+k - 1);
  else if (k === 'r' || k === 'R') { if (RN() === 3) r3Right(); else if (RN() === 6 && !G.r6.done) { G.scores = applyAward(G.scores, G.turn, 10); T.bump = G.turn; audio.ding(3); r6Advance(); } }
  else if (k === 'w' || k === 'W') { if (RN() === 3) r3Wrong(); }
});
document.addEventListener('keyup', e => { if (e.key === ' ' && G && G.stage === 'game' && (e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); });

// ---------- boot ----------
(function boot() {
  let saved: any = null;
  try { const raw = storeGet(); saved = raw ? JSON.parse(raw) : null; } catch (e) { saved = null; }
  if (saved && saved.v === 1 && (saved.stage === 'game' || saved.stage === 'end') && saved.key && Array.isArray(saved.scores)) {
    G = saved; T.resume = true;
    if (G.steps && isPlayableLadder(G.lineup, G.steps)) { /* a ladder game */ }
    else { if (!isPlayable(G.lineup)) G.lineup = [...LEGACY_LINEUP]; delete G.steps; } // an old saved game (no line-up) goes on in today's fixed order
    loadStory(G.key);
    loadList().catch(() => {});
  } else loadList();
})();
