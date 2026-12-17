// R2L-OSAD-HOMEWORK-PATH lane UA: the SOLO games of Homework mode (?task=&play=<game>). A port of Phuong's story_games.html:
// Picture Detective (pic, order), Boss Battle (boss, boss_hard), Fix the Story from memory (fix_mem), Word Rain, Story Train,
// Ghost Words. Rules (stars, hearts, timers) are in src/lib/osad-games/solo.mjs; sound in audio.mjs. Station 4 is in
// osad-homework-say.ts and shares the loader, the audio and the win popup from here.
// Robust by design: the pack, the picture and both recordings are fully loaded before a game starts; a failed load says so
// in Vietnamese with "Thử lại"; every storage access is in try/catch; window.MUTE silences everything; window.__state() is
// the test hook. The game result is posted ONCE, at the end (POST /api/read2lead-homework-play); a reload mid-game starts over.
import {
  buildUnits, panelCount, panelPosition, mixSeed, rngFrom, fixModel, fixRender, fixMarkFound,
} from '../lib/osad-games/engine.mjs';
import { createAudio } from '../lib/osad-games/audio.mjs';
import * as S from '../lib/osad-games/solo.mjs';
import { pathAfterPlay, pathNextOpen } from '../lib/osad-games/self-path.mjs';

const win = window as any;
export const audio = createAudio({ win: window });
export const $ = (id: string) => document.getElementById(id) as HTMLElement;
export const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const MSG_LOAD = 'Chưa tải được truyện. Con thử lại nhé.';
const MSG_NOT_READY_SELF = 'Truyện này chưa có trò chơi. Con về truyện và nghe tiếp nhé!';
const MSG_LIMIT_SELF = 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!';
const MSG_NOT_READY = 'Game chưa sẵn sàng. Thầy Felix đang chuẩn bị trò chơi cho truyện này. Con nghe truyện và quay video trước nhé!';
const EAR = '<svg viewBox="0 0 24 24" width="28" height="28" style="vertical-align:-7px;margin-right:6px" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2" stroke="#17324D" stroke-width="2.2" fill="none"></path><rect x="3" y="13" width="5" height="8" rx="2" fill="#FF7A3D"></rect><rect x="16" y="13" width="5" height="8" rx="2" fill="#FF7A3D"></rect></svg>';
const HEART = (on: boolean) => `<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M12 21s-8-5.3-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.7-8 11-8 11z" fill="${on ? '#ff4d6d' : '#ffffff'}" stroke="#17324D" stroke-width="1.4"></path></svg>`;
const STAR = (on: boolean, px: number) => `<svg viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="${on ? '#FFC83D' : '#fff'}" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`;
const REPLAY_ICON = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9z" fill="#17324D"></path><path d="M16 8a5 5 0 0 1 0 8" stroke="#17324D" stroke-width="2.4" fill="none" stroke-linecap="round"></path></svg>';

export let X: any = null;     // the page context (code, story, task id, urls, postPlay)
export let L: any = null;     // the loaded story: pack, picture, units, np
let G: any = null;            // the running game
let seedN = 0, timerH = 0, globals = false, extraState: (() => any) | null = null;
const sleepMs = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- loading (everything before the first tap) ----------

async function fetchOk(url: string) {
  const r = await fetch(url);
  if (!r.ok) { const e: any = new Error('http_' + r.status); e.status = r.status; try { e.body = await r.json(); } catch { /* not json */ } throw e; }
  return r;
}
export async function loadStory(ctx: any, step: () => void) {
  let pack: any;
  // Library self-reading (?story=) sets ctx.packUrl; homework (?task=) builds the same URL it always did.
  const packUrl = ctx.packUrl ? ctx.packUrl() : '/api/read2lead-homework-pack?code=' + encodeURIComponent(ctx.code) + '&task=' + encodeURIComponent(ctx.taskId);
  try { pack = await (await fetchOk(packUrl)).json(); }
  catch (e: any) { if (e.status === 404 || e.body?.error === 'game_not_ready') throw Object.assign(new Error('not_ready'), { kind: 'not_ready' }); throw e; }
  if (!pack || !Array.isArray(pack.sentences) || !pack.sentences.length || !pack.extra) throw Object.assign(new Error('not_ready'), { kind: 'not_ready' });
  step();
  const get = async (name: string) => { const r = await fetchOk(ctx.assetUrl(ctx.taskId, name)); const v = name === 'pic.jpg' ? await r.blob() : await r.arrayBuffer(); step(); return v; };
  const [pic, a100, a85] = await Promise.all([get('pic.jpg'), get('a100.mp3'), get('a85.mp3')]);
  await audio.load({ a100, a85 } as any, Number(pack.slow) > 0 ? Number(pack.slow) : 0.85);
  const picUrl = URL.createObjectURL(pic as Blob);
  const im = new Image(); im.src = picUrl; await im.decode();
  step();
  return { pack, picUrl, sents: pack.sentences, units: buildUnits(pack.sentences), np: panelCount(pack.sentences), quiz: pack.extra.quiz || [], fix: pack.extra.fix || [] };
}

export async function prepare(ctx: any, run: (loaded: any) => void) {
  X = ctx; setup();
  for (const id of ['hp-gmain', 'hp-gsay']) $(id).hidden = true;
  $('hp-game').hidden = false;
  const attempt = async () => {
    $('hp-gload').hidden = false; $('hp-gretry').hidden = true; $('hp-gback').hidden = true; $('hp-gload-bar').hidden = false;
    $('hp-gload-text').textContent = 'Đang tải truyện…'; let n = 0; $('hp-gload-fill').style.width = '0';
    (win.__state = () => ({ view: 'game', game: ctx.game, stage: 'loading', ready: false })) && 0;
    try { L = await loadStory(ctx, () => { n++; $('hp-gload-fill').style.width = Math.round((n / 4) * 100) + '%'; }); }
    catch (e: any) {
      $('hp-gload-bar').hidden = true;
      $('hp-gback').hidden = false; ($('hp-gback') as HTMLAnchorElement).href = ctx.pageUrl({ task: ctx.taskId });
      if (ctx.selfRead) $('hp-gback').textContent = 'Về truyện';
      if (e && e.kind === 'not_ready') { $('hp-gload-text').textContent = ctx.selfRead ? MSG_NOT_READY_SELF : MSG_NOT_READY; win.__state = () => ({ view: 'game', game: ctx.game, stage: 'not_ready', ready: false }); }
      else { $('hp-gload-text').textContent = MSG_LOAD; $('hp-gretry').hidden = false; win.__state = () => ({ view: 'game', game: ctx.game, stage: 'load_error', ready: false }); }
      return;
    }
    $('hp-gload').hidden = true;
    run(L);
  };
  $('hp-gretry').onclick = () => void attempt();
  await attempt();
}

function setup() {
  if (globals) return; globals = true;
  document.addEventListener('visibilitychange', () => { if (document.hidden) audio.stop(); });
  window.addEventListener('pagehide', () => { audio.stop(); stopTimer(); if (G) cancelAnimationFrame(G.raf); });
  setInterval(() => {
    if (!G || !G.deadline) return;
    const left = G.deadline - performance.now(), bar = document.getElementById('hp-tbar');
    if (bar) bar.style.width = Math.max(0, (100 * left) / G.tlen) + '%';
    if (left <= 0) { const f = G.onTimeout; G.deadline = 0; if (f) f(); }
  }, 100);
  $('hp-board').addEventListener('pointerdown', onBoardDown);
  $('hp-board').addEventListener('click', onBoardClick);
  $('hp-ctl').addEventListener('click', onCtlClick);
  document.addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('#hp-picker,.hp-fw')) closePicker(); });
  $('hp-wagain').addEventListener('click', () => { $('hp-win').hidden = true; winSeq++; if (X.restart) X.restart(); });
  $('hp-wretry').addEventListener('click', () => { if (X.resend) void X.resend(); });
}

// ---------- shared helpers ----------

const alive = (g: any) => G === g && !$('hp-game').hidden;
const startTimer = (ms: number, fn: () => void) => { G.tlen = ms; G.deadline = performance.now() + ms; G.onTimeout = fn; $('hp-tbox').hidden = false; $('hp-tbar').style.width = '100%'; };
function stopTimer() { if (G) G.deadline = 0; const b = document.getElementById('hp-tbox'); if (b) b.hidden = true; }
export function flash(html: string, ms: number) { const b = $('hp-banner'); b.innerHTML = html; b.classList.add('on'); clearTimeout((flash as any).t); (flash as any).t = setTimeout(() => b.classList.remove('on'), ms); }
function shake(el: Element | null) { if (!el) return; el.classList.remove('nope'); void (el as HTMLElement).offsetWidth; el.classList.add('nope'); }
function pop(x: number, y: number, txt: string) { const p = document.createElement('div'); p.className = 'hp-pop'; p.textContent = txt; p.style.left = x + 'px'; p.style.top = y + 'px'; document.body.appendChild(p); setTimeout(() => p.remove(), 900); }
const goodTap = () => { G.combo++; audio.ding(Math.min(G.combo, 8)); };
const badTap = () => { G.wrong++; G.combo = 0; audio.bonk(); };
function setHearts(n: number) { G.hearts = n; const box = $('hp-hearts'); box.hidden = false; box.setAttribute('aria-label', `Còn ${n} trái tim`); box.innerHTML = Array.from({ length: S.HEARTS }, (_, k) => HEART(k < n)).join(''); }
function loseHeart(): boolean { badTap(); setHearts(Math.max(0, G.hearts - 1)); if (G.hearts <= 0) { const g = G; setTimeout(() => { if (alive(g)) { audio.stop(); finish(0); } }, 900); return true; } return false; }
const setAsk = (t: string) => { $('hp-ask').textContent = t; };
const setFb = (t: string, bad = false) => { const f = document.getElementById('hp-fb'); if (f) { f.textContent = t; if (bad) f.setAttribute('data-bad', ''); else f.removeAttribute('data-bad'); } };
const ALL0 = () => L.sents[0].s, ALL1 = () => L.sents[L.sents.length - 1].e;
const unitOfSentence = (si: number) => { const s = L.sents[si]; return L.units.find((u: any) => s.s >= u.s && s.s < u.e) || s; };
const replayBtn = (label: string, show = true) => `<button id="hp-replay" class="hp-btn" type="button"${show ? '' : ' hidden'}>${REPLAY_ICON}<span>${label}</span></button><span id="hp-fb" class="hp-fb" role="status"></span>`;
function panelHtml(p: number, label: string, cls = '') {
  const np = L.np;
  return `<button class="hp-panel ${cls}" data-p="${p}" type="button" aria-label="Tranh ${esc(label || p + 1)}" style="background-image:url('${L.picUrl}');background-size:${np * 100}% auto;background-position:${panelPosition(p, np)}% 40%">${label ? `<b>${esc(label)}</b>` : ''}</button>`;
}
const panelsBox = (inner: string) => `<div class="hp-panels" style="--np:${L.np}">${inner}</div>`;
const dotsHtml = (n: number, res: string[], cur: number) => `<div class="hp-dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => `<i class="${res[i] || (i === cur ? 'd' : '')}"></i>`).join('')}</div>`;

// ---------- test hook ----------

function publishState() {
  win.__state = () => G ? ({
    view: 'game', game: X.game, stage: G.stage, ready: true, np: L.np, hearts: G.hearts ?? null, k: G.k ?? 0, wrong: G.wrong, lock: !!G.lock, done: !!G.done,
    stars: G.stars ?? null, queue: G.queue ? G.queue.length : (G.qs ? G.qs.length : 0), answer: curAnswer(), need: G.game === 'rain' ? G.need : G.need ?? null,
    needText: G.game === 'rain' && G.si < L.sents.length && G.L ? L.sents[G.si].chunks[Math.min(G.need, L.sents[G.si].chunks.length - 1)].text : null,
    rstate: G.state ?? null, t: G.t ?? 0, errK: G.model ? G.model.errs.filter((e: any) => !e.found).map((e: any) => e.k) : null, ghosts: G.ghosts ? [...G.ghosts].filter((q: any) => !G.got.has(q) && !G.miss.has(q)).map((q: any) => ({ k: q, a: G.words[q].a, b: G.words[q].b })) : null,
    si: G.si ?? null, round: G.round ?? null, found: G.fixed ?? null, errs: G.errs ? G.errs.length : null, seed: G.seed, wrongIds: [...(G.wrongIds || [])],
    ...(extraState ? extraState() : {}),
  }) : ({ view: 'game', game: X.game, stage: 'intro', ready: true, np: L.np });
}
function curAnswer(): any {
  if (!G) return null;
  if (G.game === 'pic' && G.queue && G.queue[G.k] != null) return L.units[G.queue[G.k]].si;
  if (G.game === 'order') return G.order;
  if (G.qs && G.qs[G.k]) return G.qs[G.k].opts.findIndex((o: any) => o.correct);
  if (G.game === 'train' && G.yard) return G.yard.findIndex((i: number) => S.norm(L.sents[i].text) === S.norm(L.sents[G.need].text));
  return null;
}
export function setExtraState(fn: (() => any) | null) { extraState = fn; }

// ---------- entry ----------

export async function startGame(ctx: any) {
  ctx.restart = () => { if (L) begin(ctx.game, G ? G.i : 0, true); };
  await prepare(ctx, () => { publishState(); showIntro(); });
}

function header() {
  const info: any = (S.GAME_INFO as any)[X.game];
  $('hp-gmain').hidden = false; $('hp-gsay').hidden = true;
  $('hp-gtitle').textContent = info.title; setAsk(info.vi);
  // Self-reading counts the listening as station 1, so its three games are stations 2 to 4 (spec 9.4).
  $('hp-step').textContent = info.station ? `Trạm ${info.station + (X.selfRead ? 1 : 0)} · ${info.title}` : 'Trò chơi thêm';
  $('hp-mid').textContent = ''; $('hp-hearts').hidden = true; $('hp-ctl').innerHTML = ''; $('hp-tbox').hidden = true;
  ($('hp-exit') as HTMLAnchorElement).href = X.pageUrl({ task: X.taskId });
}
function showIntro() {
  header(); G = null; publishState();
  const info: any = (S.GAME_INFO as any)[X.game];
  let buttons = '<button class="hp-btn hp-btn--sun hp-btn--xl" type="button" data-start="0">Bắt đầu →</button>';
  if (X.game === 'rain') buttons = `<div class="hp-lv">${S.RAIN_LEVELS.map((lv, i) => `<button class="hp-btn ${i === 0 ? 'hp-btn--sun' : ''}" type="button" data-start="${i}">Mức ${esc(lv.name)}<small>${esc(lv.vi)}</small></button>`).join('')}</div>`;
  if (X.game === 'train') buttons = `<div class="hp-lv">${S.TRAIN_MODES.map((m, i) => `<button class="hp-btn ${i === 0 ? 'hp-btn--sun' : ''}" type="button" data-start="${i}">${esc(m.name)}<small>${esc(m.vi)}</small></button>`).join('')}</div>`;
  $('hp-board').innerHTML = `<div class="hp-intro"><img class="hp-pic" src="${L.picUrl}" alt=""><p>${esc(info.vi)}</p>${buttons}</div>`;
}
async function begin(game: string, i: number, again = false) {
  try { await audio.unlock(); } catch { /* a silent room: the game still runs */ }
  audio.stop(); stopTimer(); if (G) cancelAnimationFrame(G.raf);
  header();
  G = { game, i, stage: 'play', seed: S.playSeed(Date.now(), ++seedN), wrong: 0, combo: 0, hearts: null, lock: true, done: false, wrongIds: [], raf: 0 };
  $('hp-win').hidden = true;
  publishState();
  ({ pic: () => startDet(0), order: () => startDet(1), boss: () => startBoss(0), boss_hard: () => startBoss(1), fix_mem: startFix, rain: () => startRain(i), train: () => startTrain(i), ghost: startGhost } as any)[game]();
}
function onBoardClick(e: Event) {
  const b = (e.target as HTMLElement).closest('[data-start]') as HTMLElement | null;
  if (b && (!G || G.stage === 'end')) void begin(X.game, +(b.dataset.start || 0));
}
function onCtlClick(e: Event) {
  const b = (e.target as HTMLElement).closest('#hp-replay');
  if (b && G && G.replay) void audio.unlock().then(() => { if (G && G.replay) G.replay(); });
}
function onBoardDown(e: Event) {
  const t = e.target as HTMLElement;
  if (!G || G.stage !== 'play') return;
  if (G.game === 'pic' || G.game === 'order') return detTap(e, t.closest('.hp-panel') as HTMLElement | null);
  if (G.game === 'boss' || G.game === 'boss_hard') return bossTap(e, t.closest('.hp-opt') as HTMLElement | null);
  if (G.game === 'fix_mem') return fixTap(e, t.closest('.hp-fw') as HTMLElement | null);
  if (G.game === 'train') return trainTapEv(e, t.closest('.hp-wagon') as HTMLElement | null);
  if (G.game === 'ghost') return ghostTap(e, t.closest('.gh') as HTMLElement | null);
}

// ---------- finish + the win popup (picture hp-kid-win) ----------

function confetti() {
  const cols = ['#FFC83D', '#3CC8F0', '#FF7A3D', '#2BB24C', '#FF4D6D'];
  $('hp-conf').innerHTML = Array.from({ length: 14 }, (_, i) => `<i style="left:${(i * 37 + 11) % 96}%;top:-${(i * 13) % 40}px;background:${cols[i % 5]};animation-delay:${(i % 7) * 0.35}s"></i>`).join('');
}
export function finish(stars: number, hearts: number | null = G && typeof G.hearts === 'number' ? G.hearts : null) {
  if (!G || G.done) return;
  G.done = true; G.stage = 'end'; G.stars = S.clampStars(stars);
  audio.stop(); stopTimer(); cancelAnimationFrame(G.raf); closePicker();
  publishState();
  const body = S.playBody({ code: X.code, taskId: X.taskId, game: X.game, stars: G.stars, wrong: G.wrongIds, tap: G.tap });
  showWin(G.stars, hearts, body);
  audio.tada();
}
// One number per pop-up: a late reply from an older send must never write into a newer win.
let winSeq = 0;
export function showWin(stars: number, hearts: number | null, body: any) {
  const mine = ++winSeq;
  const info: any = (S.GAME_INFO as any)[X.game];
  $('hp-wpic').setAttribute('src', L.picUrl);
  $('hp-wtitle').textContent = S.endTitle(stars);
  $('hp-wstars').innerHTML = [1, 2, 3].map(k => STAR(stars >= k, 52)).join('');
  $('hp-wstars').setAttribute('role', 'img'); $('hp-wstars').setAttribute('aria-label', `${stars} sao`);
  $('hp-wline').innerHTML = `<span lang="en">${esc(info.title)}</span>${hearts !== null ? ` · còn ${Array.from({ length: S.HEARTS }, (_, k) => HEART(k < hearts)).join('')}` : ''}`;
  $('hp-wgem').hidden = true; $('hp-whint').hidden = true; $('hp-wretry').hidden = true;
  $('hp-wsave').textContent = 'Đang lưu điểm…';
  const next = X.selfRead ? null : stars > 0 ? (S.NEXT_STATION as any)[X.game] : null;
  const a = $('hp-wnext') as HTMLAnchorElement;
  // Library self-reading (spec 9.4): the yellow button goes to the next station when the one rule (self-path.mjs) says it is open after
  // this play; otherwise the yellow button is "Chơi lại". "Về truyện" always stays. Drawn at once from what the page knows, then again from the reply.
  let selfNext: string | null = null;
  const selfLayout = (id: string | null) => {
    selfNext = id; a.hidden = !id; a.textContent = 'Trạm tiếp →'; if (id) a.href = X.pageUrl({ task: X.taskId, play: id });
    a.classList.toggle('hp-btn--sun', !!id); $('hp-wagain').classList.toggle('hp-btn--sun', !id);
  };
  const selfOpenNext = (played: any) => stars > 0 ? pathNextOpen(pathAfterPlay(X.selfMine, X.game, stars, played), X.game) : null;
  if (X.selfRead) {
    selfLayout(null);   // the next station is offered only once the server has the play (a tap before that would bounce back to the story)
    const back = $('hp-wback') as HTMLAnchorElement; back.hidden = false; back.href = X.pageUrl({ task: X.taskId });
    $('hp-wretry').textContent = 'Thử lại';
  } else {
    a.textContent = next ? 'Trạm tiếp →' : 'Đường truyện'; a.href = next ? X.pageUrl({ task: X.taskId, play: next }) : X.pageUrl({ task: X.taskId });
  }
  $('hp-wagain').textContent = 'Chơi lại';
  // Self-reading, sending failed: "Thử lại" is the yellow main button on top and the way out is plain, so the child keeps the result.
  const failLayout = (fail: boolean) => {
    if (!X.selfRead) return;
    const retry = $('hp-wretry'), btns = document.querySelector('.hp-win__btns') as HTMLElement;
    // "Chơi lại" would throw away the stars the message says are safe, so it waits until the result is saved.
    $('hp-wagain').hidden = fail;
    if (fail) { $('hp-wnext').hidden = true; btns.before(retry); retry.className = 'hp-btn hp-btn--sun hp-btn--xl'; retry.style.marginTop = '12px'; retry.style.marginBottom = '4px'; $('hp-wnext').classList.remove('hp-btn--sun'); $('hp-wagain').classList.remove('hp-btn--sun'); }
    else { $('hp-wback').after(retry); retry.className = 'hp-btn hp-btn--dash'; retry.style.marginTop = '12px'; retry.style.marginBottom = ''; selfLayout(selfNext); }
  };
  failLayout(false);
  confetti();
  $('hp-win').hidden = false; $('hp-wtitle').focus({ preventScroll: true });
  const send = async () => {
    $('hp-wsave').textContent = 'Đang lưu điểm…'; $('hp-wretry').hidden = true; if (X.selfRead) a.hidden = true;   // no next station while the save is in flight
    // Self-reading: "Chơi lại" waits until the reply arrives, so the result is never dropped in flight.
    if (X.selfRead) $('hp-wagain').hidden = true;
    const resp = await X.postPlay(body);
    // The wallet is the child's, whichever pop-up asked: a late reply still updates it. A stale reply never touches the pop-up.
    if (resp && typeof resp.diamonds === 'number') X.setWallet(resp.diamonds);
    // Self-reading: the saved play joins what the page knows (so a second play or the next station reads the right state), whichever pop-up asked.
    let nx: string | null = null;
    if (X.selfRead && resp) { nx = selfOpenNext(resp.game); X.selfMine = pathAfterPlay(X.selfMine, X.game, stars, resp.game); if (resp.day && typeof resp.day === 'object') X.day = resp.day; }
    if (mine !== winSeq) return;
    if (X.selfRead && resp) selfNext = nx;
    const v = S.winView({ game: X.game, stars, hearts, resp, weekOpen: X.story.open !== false });
    if (!resp) { $('hp-wsave').textContent = X.selfRead ? 'Chưa gửi được kết quả. Sao của con vẫn ở đây. Con bấm “Thử lại” nhé.' : 'Chưa lưu được điểm. Con bấm “Lưu lại” nhé.'; $('hp-wretry').hidden = false; failLayout(true); return; }
    failLayout(false);
    $('hp-wsave').textContent = 'Đã lưu điểm.';
    $('hp-wgem').hidden = !v.gemBox;
    if (v.gemBox) { $('hp-wgem-n').textContent = '+' + v.awarded; $('hp-wgem-t').textContent = `Con nhận ${v.awarded} kim cương!`; }
    $('hp-whint').hidden = !(v.hint && v.gemBox) && !v.hint; $('hp-whint').textContent = v.hint ? v.hint + (v.hint.includes('+5') ? ' kim cương' : '') : '';
    if (X.selfRead && resp.daily_limit_reached) { $('hp-whint').hidden = false; $('hp-whint').textContent = MSG_LIMIT_SELF; }
    win.__lastPlay = { body, resp };
  };
  X.resend = send;
  void send();
}

// ---------- Picture Detective ----------

function startDet(mode: number) {
  setHearts(S.HEARTS); G.panels = S.panelOrder(L.np, G.seed, 0); G.res = [];
  $('hp-ctl').innerHTML = replayBtn(mode === 0 ? 'Nghe lại câu' : 'Nghe lại truyện');
  if (mode === 0) { G.queue = S.detQueue(L.units, G.seed); G.k = 0; G.replay = () => { if (!G.lock) detPlay(); }; detRound(); }
  else { G.order = 0; G.k = 0; G.lock = true; drawPanels(); setAsk('Nghe cả truyện. Rồi chạm các bức tranh theo đúng thứ tự!'); G.replay = detWhole; detWhole(); }
}
function drawPanels() {
  const mode0 = G.game === 'pic';
  $('hp-board').innerHTML = panelsBox(G.panels.map((p: number, pos: number) => panelHtml(p, mode0 ? String(pos + 1) : '')).join('')) + (mode0 ? dotsHtml(G.queue.length, G.res, G.k) : '');
}
function detPlay() {
  const u = L.units[G.queue[G.k]], g = G; G.lock = true; stopTimer();
  audio.playSeg(u.s, u.e, false, null, () => { if (!alive(g)) return; G.lock = false; startTimer(S.DET_TIMER_MS, () => detWrong(null)); });
}
function detRound() {
  if (G.k >= G.queue.length) { finish(S.heartStars(G.hearts)); return; }
  G.lock = true; G.panels = S.panelOrder(L.np, G.seed, G.k); drawPanels(); setFb('');
  $('hp-step').textContent = `Trạm ${X.selfRead ? 2 : 1} · Câu ${G.k + 1}/${G.queue.length}`;
  const g = G; flash(EAR + 'Nghe nhé!', 700); setTimeout(() => { if (alive(g)) detPlay(); }, 600);
}
function detWrong(el: HTMLElement | null) {
  stopTimer(); const u = L.units[G.queue[G.k]]; if (el) { shake(el); el.classList.add('bad'); }
  document.querySelector(`.hp-panel[data-p="${u.si}"]`)?.classList.add('ok');
  G.lock = true; G.res[G.k] = 'x'; setFb('Chưa đúng. Mình thử câu sau nhé!', true);
  if (!loseHeart()) { const g = G; setTimeout(() => { if (alive(g)) { G.k++; detRound(); } }, 1600); }
}
function detWhole() {
  const g = G; G.lock = true; audio.playSeg(ALL0(), ALL1(), false, null, () => { if (alive(g)) { G.lock = false; setAsk(`Chạm bức tranh số ${G.order + 1}: chuyện gì ${G.order ? 'xảy ra tiếp' : 'xảy ra đầu tiên'}?`); } });
}
function detTap(e: Event, el: HTMLElement | null) {
  if (!el || G.lock) return; e.preventDefault();
  const p = +(el.dataset.p || 0);
  if (G.game === 'pic') {
    const u = L.units[G.queue[G.k]];
    if (p === u.si) { stopTimer(); G.lock = true; el.classList.add('ok'); el.insertAdjacentHTML('beforeend', '<em aria-hidden="true">✓</em>'); goodTap(); G.res[G.k] = 'c'; setFb('Đúng rồi!'); const g = G; setTimeout(() => { if (alive(g)) { G.k++; detRound(); } }, 800); }
    else detWrong(el);
  } else {
    if (el.classList.contains('ok')) return;
    if (p === G.order) {
      el.classList.add('ok'); el.insertAdjacentHTML('beforeend', `<b>${p + 1}</b>`); goodTap(); G.order++; setFb('Đúng rồi!');
      if (G.order >= L.np) { const g = G; audio.tada(); G.lock = true; setTimeout(() => { if (alive(g)) finish(S.heartStars(G.hearts)); }, 900); }
      else setAsk(`Chạm bức tranh số ${G.order + 1}: chuyện gì xảy ra tiếp?`);
    } else { shake(el); el.classList.add('bad'); setTimeout(() => el.classList.remove('bad'), 500); setFb('Chưa đúng. Con nghe lại nhé!', true); loseHeart(); }
  }
}

// ---------- Boss Battle ----------

function startBoss(mode: number) {
  G.qs = S.bossQuestions(L.quiz, G.seed, 0); G.k = 0; G.hp = G.qs.length; G.maxHp = G.qs.length; G.round = 0; G.lock = true; G.hard = mode === 1;
  setHearts(S.HEARTS);
  $('hp-ctl').innerHTML = replayBtn('Nghe lại câu', mode === 0);
  G.replay = mode === 0 ? () => { if (G.qs[G.k] && !G.lock) bossHint(); } : null;
  $('hp-board').innerHTML = `<div class="hp-boss"><div class="hp-bossbox"><span id="hp-boss" class="hp-bossmon" aria-hidden="true">👾</span></div><div class="hp-hp" aria-hidden="true"><i id="hp-hpbar"></i><span id="hp-hptxt"></span></div><p id="hp-q" class="hp-q" lang="en"></p><div id="hp-opts" class="hp-opts"></div></div>`;
  drawBossHp();
  $('hp-q').textContent = ''; setAsk(mode === 0 ? 'Trước hết, nghe cả truyện nhé!' : 'Chế độ khó: không nghe truyện, 10 giây một câu!');
  const g = G;
  if (mode === 0) audio.playSeg(ALL0(), ALL1(), false, null, () => { if (alive(g)) bossAsk(); });
  else setTimeout(() => { if (alive(g)) bossAsk(); }, 1800);
}
function drawBossHp() { $('hp-hpbar').style.width = (100 * G.hp / G.maxHp) + '%'; $('hp-hptxt').textContent = `${G.hp} / ${G.maxHp}`; $('hp-mid').textContent = `Câu ${Math.min(G.k + 1, G.qs.length)}`; }
function bossAsk() {
  const q = G.qs[G.k]; G.lock = false; $('hp-boss').className = 'hp-bossmon';
  setAsk('Chọn câu trả lời đúng.'); $('hp-q').textContent = q.q; drawBossHp();
  $('hp-opts').innerHTML = q.opts.map((o: any, k: number) => `<button class="hp-opt" type="button" data-k="${k}" lang="en">${esc(o.text)}</button>`).join('');
  startTimer(S.BOSS_TIMER_MS[G.hard ? 'boss_hard' : 'boss'], () => bossWrong(null));
}
function bossHint() { const u = unitOfSentence(G.qs[G.k].s); audio.playSeg(u.s, u.e, false, null, null); }
function bossWrong(btn: HTMLElement | null) {
  stopTimer(); G.lock = true; const q = G.qs[G.k]; q.left = true; q.everWrong = true;
  if (btn) { shake(btn); btn.classList.add('bad'); }
  document.querySelector(`#hp-opts .hp-opt[data-k="${q.opts.findIndex((o: any) => o.correct)}"]`)?.classList.add('ok');
  if (!G.wrongIds.includes(S.quizItemId(q.qi))) G.wrongIds.push(S.quizItemId(q.qi));
  $('hp-boss').className = 'hp-bossmon zap';
  if (loseHeart()) return;
  const g = G, u = unitOfSentence(q.s);
  audio.playSeg(u.s, u.e, false, null, () => setTimeout(() => { if (alive(g)) { G.k++; bossNext(); } }, 500));
}
function bossNext() {
  if (G.hp <= 0) { $('hp-boss').className = 'hp-bossmon dead'; audio.tada(); const g = G; setTimeout(() => { if (alive(g)) finish(S.heartStars(G.hearts)); }, 1200); return; }
  if (G.k >= G.qs.length) { G.round++; G.qs = S.bossRecycle(G.qs, G.seed, G.round); }
  if (G.k >= G.qs.length) { finish(S.heartStars(G.hearts)); return; }
  bossAsk();
}
function bossTap(e: Event, b: HTMLElement | null) {
  if (!b || G.lock) return; e.preventDefault();
  const q = G.qs[G.k], opt = q.opts[+(b.dataset.k || 0)];
  if (opt.correct) {
    stopTimer(); G.lock = true; b.classList.add('ok'); goodTap(); G.hp--; drawBossHp(); $('hp-boss').className = 'hp-bossmon hit';
    const g = G; setTimeout(() => { if (alive(g)) { G.k++; bossNext(); } }, 900);
  } else bossWrong(b);
}

// ---------- Fix the Story (from memory) ----------

function startFix() {
  const set = L.fix[1] || [];
  G.model = fixModel(L.sents, set); G.ids = S.fixItemIds(L.sents, set, 1); G.fixed = 0; G.pickN = 0; G.lock = false; G.pick = null;
  setHearts(S.HEARTS);
  $('hp-ctl').innerHTML = '';
  G.errs = G.model.errs;
  renderFix();
  setAsk(`${G.errs.length} từ bị sai! Không có tiếng, con nhớ lại truyện nhé. Chạm vào từ sai.`);
  $('hp-mid').textContent = `Đã sửa 0/${G.errs.length}`;
  if (!G.errs.length) { const g = G; setTimeout(() => { if (alive(g)) finish(S.heartStars(G.hearts)); }, 300); }
}
function renderFix() {
  const toks = fixRender(G.model); let si = -1, html = '';
  toks.forEach((t: any, k: number) => { if (t.si !== si && si >= 0) html += ' '; si = t.si; html += `<span class="hp-fw${t.fixed ? ' fixed' : ''}" data-k="${k}" role="button" tabindex="0" lang="en">${esc(t.w)}</span> `; });
  $('hp-board').innerHTML = `<div id="hp-fixtext" class="hp-fixtext">${html}</div><div id="hp-picker" class="hp-picker" hidden></div>`;
}
function closePicker() { const p = document.getElementById('hp-picker'); if (p) p.hidden = true; if (G) G.pick = null; }
function fixTap(e: Event, el: HTMLElement | null) {
  const picker = (e.target as HTMLElement).closest('#hp-picker .hp-opt') as HTMLElement | null;
  if (picker && G.pick != null) return fixPick(e, picker);
  if (!el || G.lock) return; e.preventDefault();
  const k = +(el.dataset.k || 0), t = G.model.toks[k], r = el.getBoundingClientRect(); closePicker();
  if (el.classList.contains('fixed')) return;
  if (t.err === undefined) { shake(el); pop(r.left, r.top, 'Từ này đúng rồi!'); loseHeart(); return; }
  const err = G.model.errs[t.err]; if (err.found) return;
  G.pick = k; const p = $('hp-picker');
  p.innerHTML = '<b>Từ nào đúng?</b>' + S.fixPickerOptions(err, G.seed, G.pickN++).map((o: string) => `<button class="hp-opt" type="button" data-o="${esc(o)}" lang="en">${esc(o)}</button>`).join('');
  p.hidden = false; const w = p.offsetWidth, h = p.offsetHeight;
  p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  p.style.top = (r.bottom + h + 10 < innerHeight ? r.bottom + 8 : Math.max(8, r.top - h - 8)) + 'px';
}
function fixPick(e: Event, b: HTMLElement) {
  e.preventDefault();
  const k = G.pick, t = G.model.toks[k], err = G.model.errs[t.err];
  if (b.dataset.o === err.word) {
    G.model = fixMarkFound(G.model, t.err); G.errs = G.model.errs; G.fixed = G.model.found; closePicker(); renderFix(); goodTap();
    $('hp-mid').textContent = `Đã sửa ${G.fixed}/${G.errs.length}`;
    if (G.fixed >= G.errs.length) { G.lock = true; const g = G; audio.tada(); setTimeout(() => { if (alive(g)) finish(S.heartStars(G.hearts)); }, 900); }
  } else {
    shake(b); (b as HTMLButtonElement).disabled = true; const id = G.ids[t.err]; if (id && !G.wrongIds.includes(id)) G.wrongIds.push(id);
    if (loseHeart()) G.model.errs.forEach((x: any, i: number) => { if (!x.found && G.ids[i] && !G.wrongIds.includes(G.ids[i])) G.wrongIds.push(G.ids[i]); });
  }
}

// ---------- Word Rain ----------

function startRain(lv: number) {
  const level = S.RAIN_LEVELS[lv];
  Object.assign(G, { L: level, si: 0, need: 0, drops: [], spawnT: 0, state: 'listen', waveDone: true, wave: 0, last: performance.now(), xrng: rngFrom(mixSeed(G.seed, 'rain-x', lv)) });
  $('hp-ctl').innerHTML = replayBtn('Nghe lại câu');
  $('hp-board').innerHTML = `<div id="hp-field" class="hp-field" aria-label="Các cụm chữ đang rơi"></div><div id="hp-shelf" class="hp-shelf"></div>${dotsHtml(L.sents.length, [], 0).replace('class="hp-dots"', 'id="hp-rdots" class="hp-dots"')}`;
  G.replay = () => { if (G.state !== 'done') rainListen(G.state === 'listen' ? () => { G.state = 'rain'; drawShelf(); } : null); };
  setAsk(`Mức ${level.name}: nghe câu, rồi chạm các cụm chữ theo đúng thứ tự.`);
  requestAnimationFrame(beginSentence);
  G.raf = requestAnimationFrame(rainLoop);
}
const SENT = () => L.sents[G.si];
function drawShelf() {
  const shelf = $('hp-shelf'); shelf.classList.remove('done');
  shelf.innerHTML = SENT().chunks.map((c: any, i: number) => { const got = i < G.need, cls = got ? 'got' : (i === G.need && G.state === 'rain' ? 'next' : ''); return `<span class="hp-slot ${cls} ${!got && !G.L.show ? 'blank' : ''}" data-i="${i}" lang="en">${esc(c.text)}</span>`; }).join('');
  [...$('hp-rdots').children].forEach((d, i) => { d.className = i < G.si ? 'c' : i === G.si ? 'd' : ''; });
}
function lightWords(t: number) { const s = SENT(); document.querySelectorAll('#hp-shelf .hp-slot').forEach((el, i) => { const c = s.chunks[i]; if (c) el.classList.toggle('on', t >= c.s && t < c.e); }); }
function rainListen(then: (() => void) | null) { const s = SENT(), g = G; audio.playSeg(s.s, s.e, G.L.fast, lightWords, then ? () => { if (alive(g)) then(); } : undefined); }
function beginSentence() {
  if (!G || G.game !== 'rain' || G.done) return;
  clearDrops(); G.need = 0; G.state = 'listen'; G.wave = 0; drawShelf(); flash(EAR + 'Nghe nhé!', 900);
  const g = G; setTimeout(() => { if (alive(g)) rainListen(() => { G.state = 'rain'; G.spawnT = 0; G.waveDone = true; drawShelf(); }); }, 500);
}
function clearDrops() { G.drops.forEach((d: any) => d.el.remove()); G.drops = []; }
function kill(d: any) { d.live = false; d.el.classList.add('fade'); setTimeout(() => d.el.remove(), 320); }
function spawn(text: string, ci: number, lane: number, delay: number) {
  const field = $('hp-field'), el = document.createElement('div'); el.className = 'hp-drop'; el.textContent = text; el.lang = 'en'; el.setAttribute('role', 'button'); field.appendChild(el);
  const W = field.clientWidth, n = S.rainLanes(W), lw = W / n; el.style.maxWidth = (lw - 14) + 'px';
  const w = el.offsetWidth, h = el.offsetHeight, x = Math.max(6, Math.min(W - w - 6, lane * lw + (lw - w) / 2 + (G.xrng() - 0.5) * Math.max(0, lw - w - 12)));
  const d = { el, text, ci, x, y: -h - 20 - delay, v: (field.clientHeight + h) / G.L.fall, live: true };
  el.style.transform = `translate(${x}px,${d.y}px)`;
  el.addEventListener('pointerdown', ev => { ev.preventDefault(); rainTap(d); });
  G.drops.push(d);
}
function rainWaveNow() {
  const lanes = S.rainLanes($('hp-field').clientWidth);
  S.rainWave({ sentences: L.sents, si: G.si, need: G.need, level: G.L, lanes, rng: S.rainRng(G.seed, G.si, G.wave++) }).forEach((w: any) => spawn(w.text, w.ci, w.lane, w.delay));
  G.waveDone = false;
}
function streamSpawn() {
  const field = $('hp-field'), n = S.rainLanes(field.clientWidth), live = G.drops.filter((d: any) => d.live);
  const usedLanes = new Set<number>(live.filter((d: any) => d.y < 80).map((d: any) => Math.floor((d.x + 20) / (field.clientWidth / n))));
  const pick = S.rainStream({ sentences: L.sents, si: G.si, need: G.need, level: G.L, lanes: n, onScreen: new Set(live.map((d: any) => d.text)), usedLanes, rng: S.rainRng(G.seed, G.si, G.wave++) });
  if (pick) spawn(pick.text, pick.ci, pick.lane, 0);
}
function rainTap(d: any) {
  if (!d.live || G.state !== 'rain') return;
  const r = d.el.getBoundingClientRect(), kind = S.rainTapKind({ dropText: d.text, dropCi: d.ci, need: G.need, sentence: SENT() });
  if (kind === 'right') { catchIt(d); return; }
  if (kind === 'early') { shake(d.el); d.y -= 60; pop(r.left, r.top, 'Chưa tới lượt!'); return; }
  d.live = false; d.el.classList.add('bad'); setTimeout(() => d.el.remove(), 400); badTap();
}
function catchIt(d: any) {
  d.live = false; goodTap();
  const slot = document.querySelector(`#hp-shelf .hp-slot[data-i="${G.need}"]`)?.getBoundingClientRect(), f = $('hp-field').getBoundingClientRect();
  d.el.classList.add('ok'); if (slot) d.el.style.transform = `translate(${slot.left - f.left}px,${slot.top - f.top}px) scale(.6)`; d.el.style.opacity = '0';
  setTimeout(() => d.el.remove(), 420);
  G.need++;
  if (G.L.stream) G.drops.filter((x: any) => x.live && S.norm(x.text) === S.norm(d.text)).forEach(kill);
  else { G.drops.filter((x: any) => x.live).forEach(kill); G.waveDone = true; }
  drawShelf();
  if (G.need >= SENT().chunks.length) sentenceDone();
}
function sentenceDone() {
  G.state = 'done'; $('hp-shelf').classList.add('done'); G.drops.filter((x: any) => x.live).forEach(kill); audio.tada();
  const g = G; setTimeout(() => { if (alive(g)) rainListen(() => setTimeout(() => { if (!alive(g)) return; G.si++; if (G.si >= L.sents.length) finish(S.rainStars(G.wrong)); else beginSentence(); }, 500)); }, 700);
}
function rainMissed() {
  G.drops.filter((x: any) => x.live).forEach(kill); G.waveDone = true; G.state = 'listen'; G.combo = 0; flash('Ồ! Nghe lại nhé', 1100);
  const g = G; setTimeout(() => { if (alive(g)) rainListen(() => { G.state = 'rain'; drawShelf(); }); }, 900);
}
function rainLoop(now: number) {
  const g = G; if (!g || g.game !== 'rain' || g.done) return;
  const dt = Math.min(0.05, (now - g.last) / 1000); g.last = now;
  if (!$('hp-game').hidden && document.getElementById('hp-field')) {
    if (g.state === 'rain') {
      if (!g.L.stream && g.waveDone) rainWaveNow();
      if (g.L.stream) { g.spawnT -= dt; if (g.spawnT <= 0) { streamSpawn(); g.spawnT = g.L.fall / (S.rainLanes($('hp-field').clientWidth) + 0.5); } }
    }
    const H = $('hp-field').clientHeight;
    for (const d of g.drops) {
      if (!d.live) continue;
      if (g.state === 'rain') d.y += d.v * dt;
      d.el.style.transform = `translate(${d.x}px,${d.y}px)`;
      if (d.y > H - 30) { kill(d); if (!g.L.stream && d.ci === g.need) { rainMissed(); break; } }
    }
    g.drops = g.drops.filter((d: any) => d.el.isConnected);
  }
  g.raf = requestAnimationFrame(rainLoop);
}

// ---------- Story Train ----------

const COLS = ['#ff7a59', '#1f8fff', '#22b85f', '#8b5cf6', '#f59e0b', '#ec4899'];
function startTrain(mode: number) {
  Object.assign(G, { need: 0, tries: 0, yard: S.trainYard(L.sents, G.seed), busy: false, k: 0 });
  $('hp-ctl').innerHTML = replayBtn('Nghe lại câu'); G.replay = trainHint;
  drawTrain();
  if (mode === 0) { const g = G; flash(EAR + 'Nghe rồi tìm nhé!', 900); setTimeout(() => { if (alive(g)) trainHint(); }, 700); }
  else flash('Câu nào đứng đầu?', 1600);
}
function drawTrain() {
  $('hp-mid').textContent = `${G.need} / ${L.sents.length}`;
  $('hp-board').innerHTML = `<div id="hp-train" class="hp-train" aria-label="Đoàn tàu">${L.sents.slice(0, G.need).map((s: any, i: number) => `<span class="hp-car" style="background:${COLS[i % COLS.length]}" lang="en">${esc(s.text)}</span>`).join('')}<span class="hp-engine" aria-hidden="true">🚂</span></div>${G.i === 1 ? `<img class="hp-hint" src="${L.picUrl}" alt="">` : ''}<div id="hp-yard" class="hp-yard">${G.yard.map((i: number) => `<button class="hp-wagon" type="button" data-i="${i}" lang="en">${esc(L.sents[i].text)}</button>`).join('')}</div>`;
}
function trainHint() { if (G.need >= L.sents.length) return; const s = L.sents[G.need]; audio.playSeg(s.s, s.e, false, null, null); }
function trainTapEv(e: Event, b: HTMLElement | null) {
  if (!b || G.busy) return; e.preventDefault();
  const i = +(b.dataset.i || 0), r = S.trainTap(L.sents, G.yard, G.need, i);
  if (r.ok) {
    goodTap(); G.yard = r.yard; G.need++; G.tries = 0; drawTrain();
    const g = G, s = L.sents[G.need - 1];
    if (G.i === 1) { G.busy = true; audio.playSeg(s.s, s.e, false, null, () => { if (!alive(g)) return; G.busy = false; if (G.need >= L.sents.length) trainDone(); }); }
    else if (G.need >= L.sents.length) trainDone();
    else setTimeout(() => { if (alive(g)) trainHint(); }, 600);
  } else {
    shake(b); b.classList.add('bad'); setTimeout(() => b.classList.remove('bad'), 500); badTap(); G.tries++;
    if (G.i === 1 && G.tries >= 2) { flash(EAR + 'Nghe gợi ý nhé', 900); G.tries = 0; trainHint(); }
  }
}
function trainDone() {
  audio.toot(); G.busy = true; const g = G;
  setTimeout(() => { if (alive(g)) document.getElementById('hp-train')?.classList.add('go'); }, 400);
  setTimeout(() => { if (alive(g)) finish(S.trainStars(G.wrong)); }, 2600);
}

// ---------- Ghost Words ----------

function startGhost() {
  const words = S.ghostWords(L.sents);
  Object.assign(G, { words, order: S.ghostOrder(words, G.seed), round: 0, caught: 0, total: 0, playing: false, got: new Set(), miss: new Set(), t: 0, k: 0 });
  $('hp-ctl').innerHTML = ''; ghostRound();
}
function ghostRound() {
  G.ghosts = S.ghostSet(G.order, G.round); G.got = new Set(); G.miss = new Set(); G.playing = false;
  $('hp-mid').textContent = `Vòng ${G.round + 1}/${S.GHOST_ROUNDS.length}`;
  let html = '', si = -1;
  G.words.forEach((x: any, k: number) => {
    if (x.si !== si && si >= 0) html += ' '; si = x.si;
    const m = x.w.match(/^([^A-Za-z']*)([A-Za-z'-]+)(.*)$/) || ['', x.w, '', ''];
    html += G.ghosts.has(k) ? `${esc(m[1])}<span class="gh" data-k="${k}" role="button" tabindex="0">${esc(m[2])}</span>${esc(m[3])} ` : `<span class="w" data-k="${k}">${esc(x.w)}</span> `;
  });
  $('hp-board').innerHTML = `<div id="hp-story" class="hp-story" lang="en">${html}</div><button id="hp-ghostplay" class="hp-btn hp-btn--sun hp-btn--xl" type="button" style="margin-top:14px">${G.round === 0 ? 'Nghe và chạm từng con ma khi con nghe thấy!' : `Vòng ${G.round + 1}: nhiều ma hơn! Sẵn sàng?`}</button>`;
  setAsk('Chạm chữ ma đúng lúc con nghe thấy chữ đó.');
  $('hp-ghostplay').addEventListener('click', ghostGo);
}
async function ghostGo() {
  await audio.unlock(); if (!G || G.game !== 'ghost' || G.playing) return;
  $('hp-ghostplay').hidden = true; G.playing = true; G.t = 0;
  const g = G; let cur: number | null = null;
  audio.playSeg(ALL0(), ALL1(), false, (t: number) => {
    if (!alive(g)) return; G.t = t;
    const k = G.words.findIndex((x: any) => t >= x.a && t < x.b);
    if (cur !== k) {
      $('hp-story').querySelector('.w.cur')?.classList.remove('cur');
      const el = document.querySelector(`#hp-story .w[data-k="${k}"]`); if (el) el.classList.add('cur');
      const any = document.querySelector(`#hp-story [data-k="${k}"]`) as HTMLElement | null;
      if (any) { const box = $('hp-story'), r = any.offsetTop - box.offsetTop; if (r > box.scrollTop + box.clientHeight - 60 || r < box.scrollTop) box.scrollTo({ top: r - 60, behavior: 'smooth' }); }
      cur = k;
    }
    for (const q of G.ghosts) if (!G.got.has(q) && !G.miss.has(q) && S.ghostMissed(t, G.words[q])) { G.miss.add(q); document.querySelector(`.gh[data-k="${q}"]`)?.classList.add('miss'); }
  }, () => { if (alive(g)) ghostEnd(); });
}
function ghostTap(e: Event, el: HTMLElement | null) {
  if (!el) return; e.preventDefault();
  const k = +(el.dataset.k || 0), x = G.words[k], r = el.getBoundingClientRect();
  if (G.got.has(k) || G.miss.has(k)) return;
  if (!G.playing) { shake(el); flash('Bấm nghe trước nhé!', 900); return; }
  if (S.ghostCanTap(G.t, x)) { G.got.add(k); el.classList.add('got'); goodTap(); }
  else { shake(el); pop(r.left, r.top, 'Chưa tới!'); G.combo = 0; }
}
function ghostEnd() {
  G.playing = false; $('hp-story').querySelector('.w.cur')?.classList.remove('cur');
  for (const q of G.ghosts) if (!G.got.has(q)) { G.miss.add(q); document.querySelector(`.gh[data-k="${q}"]`)?.classList.add('miss'); }
  G.caught += G.got.size; G.total += G.ghosts.size; G.wrong += G.ghosts.size - G.got.size;
  flash(`Bắt được ${G.got.size}/${G.ghosts.size} con ma!`, 1800); audio.tada();
  const g = G; setTimeout(() => { if (!alive(g)) return; G.round++; if (G.round < S.GHOST_ROUNDS.length) ghostRound(); else finish(S.ghostStars(G.caught, G.total)); }, 2400);
}
