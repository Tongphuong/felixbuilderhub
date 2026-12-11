// R2L-OSAD-WAKE lane U: "Wake the Story" (?task=&play=wake), the mimic game that replaces station 4 where it is switched on.
// Built to the approved drawings s1..s9 (design of record _ops/outbox/osad-mimic). Rules: src/lib/osad-games/wake.mjs;
// microphone: wake-capture.mjs (window.R2LRecorder UNCHANGED, ONE getUserMedia per visit); sound: audio.mjs (the shared context).
// NOTHING is uploaded before "Nộp bài": the practice takes live in memory only. Never a dead end: every failure says so in
// Vietnamese and leaves a button that moves the child on. window.__state() is the test hook.
import { $, esc, X, L, audio, prepare } from './osad-homework-games';
import {
  buildPictures, playablePanels, vanish, hintText, takeLimitMs, spokeEnough, panelCrop, GREY_CLASS, createWake, sayAgainLine,
  inAppBrowser, IN_APP_NOTICE, ROUND_NAMES, WAKE_DIAMONDS,
} from '../lib/osad-games/wake.mjs';
import { createWakeCapture, micErrorKind } from '../lib/osad-games/wake-capture.mjs';

const win = window as any;
const BACK = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="#17324D" stroke-width="3" fill="none" stroke-linecap="round"></path></svg>';
const MIC = '<svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="#fff"></rect><path d="M6 11a6 6 0 0 0 12 0M12 17v4" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"></path></svg>';
const PLAY = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="#17324D"></path></svg>';
const PAUSE = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" fill="#fff"></rect><rect x="14" y="5" width="4" height="14" fill="#fff"></rect></svg>';
const SPEAKER = '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="#17324D"></path><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a9 9 0 0 1 0 13" stroke="#17324D" stroke-width="2.2" fill="none" stroke-linecap="round"></path></svg>';
const TICK = '<span class="wk-ok"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"></path></svg></span>';
const GEM = '<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z" fill="#3CC8F0" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>';
const WAVE_A = [8, 14, 26, 34, 22, 12, 8, 20, 36, 30, 16, 8, 24, 40, 34, 18, 10, 8, 18, 34, 40, 26, 12, 8, 14, 28, 22, 10];
const WAVE_B = [8, 10, 20, 30, 26, 10, 8, 16, 30, 34, 12, 8, 18, 36, 24, 14, 8, 8, 12, 26, 34, 16, 8, 8, 10, 12, 8, 6];
const REF_H = 844;
const MSG_SILENT = { t: 'Chưa nghe thấy con', p: 'Con lại gần máy và nói to hơn nhé.' };
const MSG_DENIED = { t: 'Micro đang bị chặn', p: 'Micro đang bị chặn. Con nhờ ba mẹ bật micro nhé.' };
const MSG_NOMIC = { t: 'Máy này chưa có micro', p: 'Máy này chưa nghe được giọng con. Con bấm nút bên dưới để đi tiếp nhé.' };
const MSG_NOREC = { t: 'Micro chưa chạy được', p: 'Micro chưa mở được trên máy này. Con bấm nút bên dưới để đi tiếp nhé.' };
const SKIP_LABEL = 'Micro không chạy? Bấm để đi tiếp';

// ---------- the strip of pictures (the drawing's pan() maths, shared with the film screen) ----------

export type PicSize = { w: number; h: number };
export function loadPicSize(url: string): Promise<PicSize> {
  return new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth || 1600, h: im.naturalHeight || 900 }); im.onerror = () => res({ w: 1600, h: 900 }); im.src = url; });
}
// states: 'asleep' | 'part1' | 'part2' | 'part3' | 'awake' per panel. even = five equal panels; else the `cur` panel is wide.
export function stripHtml(o: { url: string; np: number; size: PicSize; width: number; h: number; states: string[]; cur?: number; even?: boolean; ticks?: boolean }) {
  const gap = 4, n = o.np, big = Math.min(208, Math.round(o.h * 0.66));
  const cur = o.cur === undefined ? -1 : o.cur;
  const wide = o.even || cur < 0 ? (o.width - (n - 1) * gap) / n : (o.width - (n - 1) * gap - Math.min(big, o.width * 0.58)) / Math.max(1, n - 1);
  return `<div class="wk-strip" role="img" aria-label="Các bức tranh của truyện">${o.states.map((st, p) => {
    const w = !o.even && p === cur ? Math.min(big, o.width * 0.58) : wide;
    const c = panelCrop({ p, np: n, w, h: o.h, bw: 3, fy: p === cur ? -0.06 : 0, imgW: o.size.w, imgH: o.size.h });
    const inner = st === 'asleep' ? '<span class="wk-zz" aria-hidden="true">z z</span>' : st === 'awake' && p !== cur && o.ticks ? TICK : '';
    return `<div class="wk-pn ${GREY_CLASS[st as keyof typeof GREY_CLASS] ?? ''}" data-p="${p}" style="width:${c.width}px;height:${c.height}px;background-image:url('${o.url}');background-size:${c.size};background-position:${c.pos}">${inner}</div>`;
  }).join('')}</div>`;
}
export const viewScale = () => Math.max(0.45, Math.min(1, window.innerHeight / REF_H));

// ---------- state ----------

let W: any = null, wired = false, capture: any = null, size: PicSize = { w: 1600, h: 900 }, ringTimer = 0, tickTimer = 0, watchTimer = 0;
const root = () => $('wk');
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const pathUrl = () => X.pageUrl({ task: X.taskId });

export async function startWake(ctx: any) {
  ctx.restart = () => begin();
  await prepare(ctx, () => { void begin(); });
}

async function begin() {
  audio.stop(); stopTimers();
  const wk = X.story.wake || {};
  size = await loadPicSize(X.assetUrl(X.taskId, 'pic.jpg'));
  const pics = buildPictures(L.sents);
  const m = createWake(pics, { awake: wk.awake || [], voiced: wk.voiced || [] });
  W = {
    pics, np: pics.length, m, screen: 'start', playing: null as null | 'book' | 'me', take: null, takeInfo: null, blob: null, msg: MSG_SILENT, micIssue: null,
    pending: [] as any[], saving: false, awarded: 0, paidBefore: Number(wk.paid) || 0, t0: Date.now(), gen: 0, flush: null, ringEnd: 0, ringLen: 0, last: null,
  };
  if (!capture) {
    capture = createWakeCapture({ win: window, scriptSrc: root().dataset.recorderSrc || '' });
    capture.watch();
  }
  $('hp-game').hidden = true; root().hidden = false;
  wire(); publish();
  if (m.view().finished) show('all'); else show('start');
}

function wire() {
  if (wired) return; wired = true;
  root().addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (b && !(b as HTMLButtonElement).disabled) void act(b.dataset.act || '', b);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { audio.stop(); if (W) { W.playing = null; if (W.screen === 'compare' && !root().hidden) render(); } return; }
    // back on the page while the book was talking (round 1): the callback is gone, so that step starts again
    if (W && !root().hidden && W.screen === 'listen' && !W.take && !W.starting) {
      void audio.unlock().catch(() => {}).then(() => { if (!document.hidden && W && W.screen === 'listen' && !W.take && !W.starting) step(); });
    }
  });
  window.addEventListener('resize', () => { if (W && !root().hidden && W.screen !== 'rec') render(); });
}

// ---------- screens ----------

function states(opts: { cur?: number; round?: number } = {}): string[] {
  const aw = new Set(W.m.view().awake);
  return W.pics.map((p: any) => {
    if (p.free || aw.has(p.panel)) return 'awake';
    if (p.panel === opts.cur) return opts.round === 3 ? 'part3' : opts.round === 2 ? 'part2' : 'part1';
    return 'asleep';
  });
}
function strip(h: number, o: { cur?: number; round?: number; even?: boolean; ticks?: boolean } = {}) {
  const width = Math.max(200, Math.min(root().clientWidth || 390, 520) - 32);
  return stripHtml({ url: X.assetUrl(X.taskId, 'pic.jpg'), np: W.np, size, width, h: Math.round(h * viewScale()), states: states(o), cur: o.cur, even: o.even, ticks: o.ticks });
}
const bar = (label: string, right: string) => `<div class="wk-bar"><a class="wk-back" href="${esc(pathUrl())}">${BACK}${label}</a>${right}</div>`;
const pill = (t: string) => `<span class="wk-pill">${t}</span>`;
const roundsHtml = (r: number) => `<div class="wk-rounds">${ROUND_NAMES.map((n, i) => {
  const k = i + 1, done = k < r, now = k === r, name = done && k === 2 ? 'Biến mất' : n;
  return `<span class="wk-rd${now ? ' now' : ''}${done ? ' done' : ''}">${done ? '✓' : k} ${name}</span>`;
}).join('')}</div>`;
const holeHtml = (text: string) => vanish(text).map((k: any) => k.hidden
  ? `${esc(k.lead)}<span class="wk-hole" style="min-width:${Math.max(48, k.w.length * 14 + 16)}px" aria-label="chỗ trống">${esc(k.first)}</span>${esc(k.trail)}`
  : esc(k.t)).join(' ');
const cant = () => W.micIssue === 'denied' ? MSG_DENIED : W.micIssue === 'no_mic' ? MSG_NOMIC : W.micIssue === 'no_recorder' ? MSG_NOREC : W.msg;
const bookMs = () => Math.round(W.m.bookSeconds() * 1000);

function ring(len: number, recording: boolean) {
  return `<svg class="wk-ring" viewBox="0 0 132 132" aria-hidden="true"><circle cx="66" cy="66" r="60" fill="none" stroke="#fff" stroke-width="9"></circle>${recording ? `<circle id="wk-ringfill" cx="66" cy="66" r="60" fill="none" stroke="#B3122E" stroke-width="9" stroke-linecap="round" stroke-dasharray="377 377" transform="rotate(-90 66 66)"></circle>` : ''}</svg>`;
}
function micBlock(opts: { recording?: boolean; label: string; act: string }) {
  const rec = !!opts.recording;
  return `<div class="wk-microw"><button class="wk-micr" type="button" data-act="${opts.act}" aria-label="${rec ? 'Đang nghe con nói. Bấm để dừng.' : esc(opts.label)}">${ring(0, rec)}<span class="wk-mic${rec ? ' rec' : ''}">${MIC}</span></button><span class="wk-mlab" role="status">${esc(opts.label)}</span></div>`;
}

function render() {
  if (!W) return;
  const v = W.m.view(), tag = v.total ? pill(`Tranh ${v.number}/${v.total}`) : '';
  const set = (html: string, cls = '') => { root().innerHTML = `<div class="wk-screen ${cls}" data-screen="${W.screen}">${html}</div>`; publish(); };
  const s = W.screen, u = v.unit;
  if (s === 'start') {
    const aw = v.awake.filter((p: number) => playablePanels(W.pics).includes(p)).length, started = aw > 0;
    set(`${bar('Đường truyện', pill('Khoảng 6 phút'))}
      <h1 class="wk-d wk-h1" lang="en">Wake the Story</h1>
      <p class="wk-p0 wk-lead">${started ? `Còn ${v.total - aw} bức tranh đang ngủ. Con đánh thức tiếp <b>bằng giọng của con</b> nhé!` : `${W.np} bức tranh đang ngủ. Con đánh thức từng tranh <b>bằng giọng của con</b> nhé!`}</p>
      ${strip(220, { even: true })}
      <p class="wk-d wk-story" lang="en">${esc(X.story.title || '')}</p>
      <div class="wk-card wk-legend">
        <div class="wk-lg"><span class="n">1</span><div><b class="wk-d">Nói theo</b><br><span class="wk-lbl">Nghe sách, rồi nói lại y hệt</span></div></div>
        <div class="wk-lg"><span class="n">2</span><div><b class="wk-d">Chữ biến mất</b><br><span class="wk-lbl">Thiếu chữ, con vẫn nói đủ câu</span></div></div>
        <div class="wk-lg"><span class="n">3</span><div><b class="wk-d">Nhìn tranh kể</b><br><span class="wk-lbl">Hết chữ rồi, chỉ còn tranh thôi</span></div></div>
      </div><div class="wk-grow"></div>
      <button class="wk-btn wk-btn--sun wk-btn--xl" type="button" data-act="go">${started ? 'Chơi tiếp' : 'Bắt đầu'}</button>`);
    return;
  }
  if (s === 'start' || !u && v.round !== 3 && s !== 'awake' && s !== 'all') return;
  const head = bar('Ra ngoài', tag);
  if (s === 'rec' || s === 'listen' || s === 'ready' || s === 'cant' || s === 'compare') {
    const r = v.round, text = u ? u.text : v.units.map((x: any) => x.text).join(' ');
    const stripH = s === 'compare' ? 228 : r === 3 ? 430 : 300;
    const top = `${head}${strip(stripH, { cur: v.panel, round: r })}${roundsHtml(r)}`;
    if (s === 'listen' || s === 'rec') {
      const rec = s === 'rec';
      set(`${top}<div class="wk-sen" lang="en">${esc(text)}</div><p class="wk-ask">${rec ? 'Đến lượt con! Nói giống sách nhé.' : 'Nghe sách nhé…'}</p><div class="wk-grow"></div>${micBlock({ recording: rec, label: rec ? 'Đang nghe con nói…' : 'Nghe sách…', act: 'stoptake' })}`);
      return;
    }
    if (s === 'ready') {
      if (r === 2) {
        set(`${top}<div class="wk-sen" lang="en">${holeHtml(text)}</div><p class="wk-ask">Ơ, mất chữ rồi! Con nói cả câu nhé.</p><div class="wk-grow"></div>
          <div class="wk-ctl"><div class="wk-side"><button class="wk-icb" type="button" data-act="listenbook" aria-label="Nghe sách">${SPEAKER}</button><span class="wk-mlab sm">Nghe sách</span></div>
          <div class="wk-microw"><button class="wk-mic" type="button" data-act="mic" aria-label="Bấm để nói">${MIC}</button><span class="wk-mlab">Bấm để nói</span></div><div class="wk-side"></div></div>`);
      } else {
        const hint = W.hint ? `<div class="wk-hint" role="status" lang="en">${esc(hintText(v.units))}</div>` : '';
        set(`${top}<p class="wk-ask wk-ask--lg">Hết chữ rồi! Tranh này kể gì nhỉ?</p>${hint}<div class="wk-grow"></div>
          <div class="wk-ctl"><div class="wk-side"><button class="wk-icb" type="button" data-act="hint" aria-label="Gợi ý"><span aria-hidden="true" style="font-size:30px">💡</span></button><span class="wk-mlab sm">Gợi ý</span></div>
          <div class="wk-microw"><button class="wk-mic" type="button" data-act="mic" aria-label="Bấm để kể">${MIC}</button><span class="wk-mlab">Bấm để kể</span></div><div class="wk-side"></div></div>`);
      }
      return;
    }
    if (s === 'compare') {
      const wv = (a: number[], me: boolean) => `<div class="wk-wave${me ? ' me' : ''}" aria-hidden="true">${a.map((h, i) => `<i style="height:${h}px${me && i > 15 ? ';opacity:.35' : ''}"></i>`).join('')}</div>`;
      const pb = W.playing === 'book', pm = W.playing === 'me';
      set(`${top}<div class="wk-sen wk-sen--sm" lang="en">${esc(text)}</div><p class="wk-ask wk-ask--md">Con nghe thử nhé: giống chưa?</p>
        <div class="wk-whos"><div class="wk-who"><button class="wk-pl${pb ? ' me' : ''}" type="button" data-act="pbook" aria-label="${pb ? 'Dừng nghe sách' : 'Nghe sách'}">${pb ? PAUSE : PLAY}</button><b class="wk-d">Sách</b>${wv(WAVE_A, false)}</div>
        <div class="wk-who wk-who--me"><button class="wk-pl me" type="button" data-act="pme" aria-label="${pm ? 'Dừng nghe giọng con' : 'Nghe giọng con'}">${pm ? PAUSE : PLAY}</button><b class="wk-d">Con</b>${wv(WAVE_B, true)}</div></div>
        <div class="wk-grow"></div><div class="wk-row2"><button class="wk-btn" style="flex:1;font-size:23px" type="button" data-act="again">Nói lại</button><button class="wk-btn wk-btn--sun" style="flex:1.25;font-size:23px" type="button" data-act="same">Giống rồi →</button></div>`);
      return;
    }
    if (s === 'cant') {
      const m = cant(), sentence = r === 3 ? '' : `<div class="wk-sen${r === 2 ? '' : ''}" lang="en">${r === 2 ? holeHtml(text) : esc(text)}</div>`;
      set(`${top}${sentence}<div class="wk-card wk-cant" role="alert"><span aria-hidden="true" style="font-size:34px">🙉</span><div><b class="wk-d">${esc(m.t)}</b><p class="wk-p0">${esc(m.p)}</p></div></div><div class="wk-grow"></div>
        <button class="wk-btn wk-btn--sun wk-btn--w" type="button" data-act="retry">Nói lại</button>
        ${v.skipVisible ? `<button class="wk-btn wk-btn--sm wk-btn--w wk-btn--dash" type="button" data-act="skip">${SKIP_LABEL}</button>` : ''}`);
      return;
    }
  }
  if (s === 'awake') {
    const p = W.justAwake, nextP = v.finished ? -1 : v.panel;
    const c = panelCrop({ p, np: W.np, w: Math.round(206 * Math.min(1, root().clientWidth / 390 || 1)), h: Math.round(440 * viewScale()), bw: 4, imgW: size.w, imgH: size.h });
    set(`${reduced() ? '' : confetti(6)}<div style="height:${Math.round(34 * viewScale())}px"></div>
      <div class="wk-center"><div class="wk-pn wk-pn--big" role="img" aria-label="Tranh ${p + 1} đã thức dậy" style="width:${c.width}px;height:${c.height}px;background-image:url('${X.assetUrl(X.taskId, 'pic.jpg')}');background-size:${c.size};background-position:${c.pos}"></div></div>
      <h1 class="wk-d wk-h1 wk-c" lang="en" style="margin-top:26px;font-size:40px">Wide awake!</h1>
      <p class="wk-p0 wk-c" style="font-size:19px;margin-top:2px">Tranh ${p + 1} đã thức dậy nhờ giọng của con!</p>
      <div style="margin-top:16px">${strip(104, { even: true, ticks: true })}</div><div class="wk-grow"></div>
      <button class="wk-btn wk-btn--sun wk-btn--w" type="button" data-act="${nextP < 0 ? 'toall' : 'nextpic'}">${nextP < 0 ? 'Xem cả truyện →' : `Đánh thức tranh ${nextP + 1} →`}</button>`, 'wk-sky');
    return;
  }
  if (s === 'all') {
    const gem = W.awarded > 0 ? `<div class="wk-gem" role="status">${GEM}<span class="wk-d">+${W.awarded} kim cương!</span></div>` : '';
    const again = sayAgainLine(W.pics, v.awake, v.voiced), unv = W.m.unvoiced();
    const save = W.pending.length ? `<div class="wk-save" role="status"><span>${W.saving ? 'Đang lưu…' : 'Chưa lưu được. Con bấm “Lưu lại” nhé.'}</span>${W.saving ? '' : '<button class="wk-btn wk-btn--sm" type="button" data-act="save">Lưu lại</button>'}</div>` : '';
    set(`${reduced() ? '' : confetti(3, [[7, 4], [51, 2], [86, 6]])}<div style="height:${Math.round(70 * viewScale())}px"></div>
      <h1 class="wk-d wk-h1 wk-c" lang="en" style="font-size:38px;margin:0 0 14px">The story is awake!</h1>${strip(250, { even: true, ticks: true })}${gem}
      <div class="wk-card wk-done"><p class="wk-d" style="margin:0;font-size:25px">Con thuộc truyện rồi đó!</p><p class="wk-p0" style="margin-top:6px;font-size:17px">Con đã nói mỗi câu 3 lần. Giờ con kể cả truyện cho thầy Felix nghe nhé. Vẫn có tranh giúp con!</p>${again ? `<p class="wk-p0 wk-again" role="status">${esc(again)}</p><button class="wk-btn wk-btn--sm wk-btn--w" type="button" data-act="redo" data-p="${unv[0]}">Nói lại tranh ${unv[0] + 1}</button>` : ''}</div>${save}
      <div class="wk-grow"></div><a class="wk-btn wk-btn--sun wk-btn--xl wk-btn--w" href="${esc(X.pageUrl({ task: X.taskId, film: '1', from: 'wake' }))}" data-act="film">🎬 Quay video</a>
      <a class="wk-btn wk-btn--sm wk-btn--w" style="margin-top:14px;min-height:52px" href="${esc(pathUrl())}">Để lát nữa</a>`, 'wk-sky');
    return;
  }
}
// spots = [left%, top%] pairs; s7 keeps all of them above the title so nothing sits on text
const confetti = (n: number, spots?: number[][]) => ['#FFC83D', '#FF7A3D', '#237A41', '#FF4D6D', '#3CC8F0', '#FF4D6D'].slice(0, n).map((c, i) => {
  const [l, t] = spots ? spots[i] : [[8, 84, 13, 85, 76, 7][i], [10, 14, 38, 42, 7, 25][i]];
  return `<span class="wk-conf" aria-hidden="true" style="left:${l}%;top:${t}%;background:${c}"></span>`;
}).join('');

function show(screen: string) { W.screen = screen; W.lock = false; render(); window.scrollTo(0, 0); }
function stopTimers() { clearInterval(ringTimer); ringTimer = 0; clearTimeout(tickTimer); tickTimer = 0; clearTimeout(watchTimer); watchTimer = 0; }

// ---------- the flow ----------

const ONCE = new Set(['go', 'again', 'same', 'skip', 'nextpic', 'toall', 'redo', 'retry']);
async function act(name: string, b: HTMLElement) {
  // one tap = one step: a second fast tap on the same screen is ignored (the lock opens when the next screen shows)
  if (ONCE.has(name)) { if (W.lock) return; W.lock = true; }
  // the microphone permission is asked INSIDE this tap (iOS), at the same time as the audio is unlocked
  const mic = name === 'go' ? openMic() : null;
  try { await audio.unlock(); } catch { /* a silent room */ }
  if (name === 'go') { W.t0 = Date.now(); await mic; return step(); }
  if (name === 'stoptake') {
    if (W.take) void W.take.stop('tap');
    else if (W.screen === 'listen' && !W.starting && !document.hidden) { stopPlay(); stopTimers(); void startTake(); }
    return;
  }
  if (name === 'mic') return startTake();
  if (name === 'listenbook') return void playBook(() => {});
  if (name === 'hint') { W.hint = !W.hint; return render(); }
  if (name === 'pbook') { if (W.playing === 'book') { stopPlay(); return render(); } return void compareBook(false); }
  if (name === 'pme') { if (W.playing === 'me') { stopPlay(); return render(); } return void playMe(); }
  if (name === 'again') { stopPlay(); const r = W.m.view().round; return r === 1 ? step() : startTake(); }
  if (name === 'same') { stopPlay(); return passed(W.m.pass()); }
  if (name === 'retry') { if (W.micIssue === 'denied' || W.micIssue === 'no_mic' || W.micIssue === 'no_recorder') { W.micIssue = null; await openMic(); } return startTake(); }
  if (name === 'skip') { stopPlay(); return passed(W.micIssue ? skipPicture() : W.m.skip()); }
  if (name === 'nextpic') return step();
  if (name === 'toall') return show('all');
  if (name === 'save') return void flush();
  if (name === 'redo') { const p = Number(b.dataset.p); if (W.m.redo(p)) { W.t0 = Date.now(); return step(); } W.lock = false; }
}

// The one permission prompt of the visit happens here, inside the tap on "Bắt đầu". A refusal is not the end: s9 with a skip.
async function openMic() {
  if (W.micIssue === 'granted' || capture.warm) return;
  try { await capture.open(); W.micIssue = null; } catch (e) { W.micIssue = micErrorKind(e); if (W.micIssue === 'failed') W.micIssue = 'no_mic'; }
}
function skipPicture() { let ev: any; do { ev = W.m.skip(); } while (ev.type !== 'awake'); return ev; }

function playBook(done: () => void) {
  const v = W.m.view(), us = v.round === 3 ? v.units : [v.unit], gen = ++W.gen;
  let k = 0;
  const next = () => {
    if (gen !== W.gen || k >= us.length) { if (gen === W.gen) done(); return; }
    const u = us[k++];
    audio.playSeg(u.s, u.e, W.slow === false, null, next);
  };
  next();
}
function stopPlay() { W.gen++; audio.stop(); W.playing = null; }

// A step starts. Round 1: the book says it (slowly), a "ting", then the microphone opens by itself. Rounds 2 and 3: the child taps.
function step() {
  stopTimers(); stopPlay(); W.hint = false; W.slow = true;
  const v = W.m.view();
  if (v.finished) return show('all');
  if (v.round === 1) {
    if (W.micIssue) { W.msg = MSG_SILENT; W.m.forceSkip(true); return show('cant'); }
    show('listen');
    W.playing = 'book';
    const onEnd = () => { clearTimeout(watchTimer); watchTimer = 0; W.playing = null; if (document.hidden) return; audio.ding(0); void startTake(); };
    const g = W.gen + 1;
    // watchdog: if the audio never ends (interrupted context), move on after the expected seconds + 2
    watchTimer = window.setTimeout(() => {
      watchTimer = 0;
      if (!W || W.screen !== 'listen' || W.gen !== g || document.hidden) return;
      stopPlay(); onEnd();
    }, (W.m.bookSeconds() / 0.85 + 2) * 1000);
    return playBook(onEnd);
  }
  show('ready');
}

async function startTake() {
  if (W.starting || W.take) return; // a second tap while the first is still opening the microphone
  W.starting = true;
  try { await startTake1(); } finally { W.starting = false; }
}
async function startTake1() {
  stopPlay();
  const v = W.m.view(), r = v.round;
  if (W.micIssue) { W.m.forceSkip(true); return show('cant'); }
  const limit = takeLimitMs(W.m.bookSeconds(), r);
  let handle: any;
  try { handle = await capture.start({ limitMs: limit }); }
  catch (e) {
    const k = micErrorKind(e); if (k === 'busy') return; // never a lasting problem
    W.micIssue = k === 'failed' ? 'no_mic' : k; W.m.forceSkip(true);
    return show('cant');
  }
  W.take = handle; show('rec'); W.ringEnd = performance.now() + limit; W.ringLen = limit;
  ringTimer = window.setInterval(() => {
    const f = document.getElementById('wk-ringfill'), left = Math.max(0, W.ringEnd - performance.now());
    if (f) f.setAttribute('stroke-dasharray', `${Math.round(377 * left / W.ringLen)} 377`);
  }, 100);
  W.starting = false; // the take runs: a tap now means "stop"
  const res = await handle.done;
  clearInterval(ringTimer); ringTimer = 0; W.take = null;
  if (!W.m || W.screen !== 'rec') return;
  W.takeInfo = res;
  const ok = res.blob && spokeEnough({ voicedMs: res.voicedMs, bookMs: bookMs(), available: res.available, bytes: res.blob ? res.blob.size : 0, round: r });
  if (!ok) { W.m.fail(); W.msg = MSG_SILENT; W.blob = null; return show('cant'); }
  W.blob = res.blob; show('compare');
  void compareBook(true);
}

// compare: the book, then (once) the child. All through the shared, already-unlocked audio context.
async function compareBook(thenMe: boolean) {
  stopPlay(); W.playing = 'book'; render();
  // playBook() starts a new generation and only calls back while it is still the current one
  playBook(() => { W.playing = null; if (thenMe) void playMe(); else render(); });
}
async function playMe() {
  if (!W.blob) return;
  stopPlay(); const gen = W.gen; W.playing = 'me'; render();
  await audio.playBlob(W.blob, () => { if (gen === W.gen) { W.playing = null; if (W.screen === 'compare') render(); } });
}

function passed(ev: any) {
  stopPlay(); W.blob = null; W.m.forceSkip(!!W.micIssue);
  if (ev.type === 'awake') return woke(ev);
  return step();
}
function woke(ev: any) {
  const secs = Math.max(1, Math.min(1800, Math.round((Date.now() - W.t0) / 1000))); W.t0 = Date.now();
  W.pending.push({ panel: ev.panel, voiced: !!ev.voiced, secs });
  W.justAwake = ev.panel; audio.tada();
  void flush();
  show('awake');
}
// Saves wait in memory; a failed one is sent again with the next, and s7 shows "Lưu lại" until all are saved.
async function flush() {
  if (W.saving) return; W.saving = true;
  if (W.screen === 'all') render();
  while (W.pending.length) {
    const e = W.pending[0];
    const resp = await X.postPlay({ code: X.code, task_id: X.taskId, event: 'wake', panel: e.panel, voiced: e.voiced, secs: e.secs });
    if (!resp) break;
    W.pending.shift();
    if (resp.diamonds_awarded > 0) W.awarded += Number(resp.diamonds_awarded) || 0;
    if (typeof resp.diamonds === 'number') X.setWallet(resp.diamonds);
    win.__lastPlay = { resp };
  }
  W.saving = false;
  if (W.screen === 'all') render(); else publish();
}

function publish() {
  win.__state = () => {
    const v = W ? W.m.view() : null;
    return { view: 'game', game: 'wake', ready: !!W, stage: W ? W.screen : 'loading', screen: W ? W.screen : 'loading', np: W ? W.np : 0, round: v?.round, panel: v?.panel, ui: v?.ui,
      awake: v?.awake, voiced: v?.voiced, fails: v?.fails, skipVisible: !!v?.skipVisible, pending: W ? W.pending.length : 0, saving: W ? W.saving : false,
      awarded: W ? W.awarded : 0, micIssue: W ? W.micIssue : null, playing: W ? W.playing : null, micWarm: capture ? capture.warm : false, diamondsPay: WAKE_DIAMONDS };
  };
}
export function leaveWake() { try { capture && capture.releaseAll(); } catch { /* off */ } }

// ---------- in-app browser notice (also used by the film screen) ----------
export function showInAppNotice(host: HTMLElement) {
  if (!inAppBrowser(navigator.userAgent) || host.querySelector('.wk-notice')) return;
  const n = document.createElement('div'); n.className = 'wk-notice'; n.setAttribute('role', 'note');
  n.innerHTML = `<p>${esc(IN_APP_NOTICE)}</p><div class="wk-notice__row"><button type="button" class="wk-btn wk-btn--sm" data-n="copy">Chép link</button><button type="button" class="wk-btn wk-btn--sm" data-n="close">Đóng</button><span class="wk-notice__ok" role="status"></span></div>`;
  n.addEventListener('click', async e => {
    const k = (e.target as HTMLElement).closest('[data-n]') as HTMLElement | null; if (!k) return;
    if (k.dataset.n === 'close') return n.remove();
    let ok = false;
    try { await navigator.clipboard.writeText(location.href); ok = true; } catch {
      try { const t = document.createElement('textarea'); t.value = location.href; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch { ok = false; }
    }
    (n.querySelector('.wk-notice__ok') as HTMLElement).textContent = ok ? 'Đã chép link!' : 'Chưa chép được. Ba mẹ giữ vào địa chỉ trang để chép nhé.';
  });
  host.prepend(n);
}
