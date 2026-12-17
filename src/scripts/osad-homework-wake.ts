// R2L-OSAD-WAKE lane U: "Wake the Story" (?task=&play=wake), the mimic game that replaces station 4 where it is switched on.
// Built to the approved drawings s1..s9 (design of record _ops/outbox/osad-mimic). Rules: src/lib/osad-games/wake.mjs;
// microphone: wake-capture.mjs (window.R2LRecorder UNCHANGED, ONE getUserMedia per visit); sound: audio.mjs (the shared context).
// R2L-OSAD-SAY-SCORE (step C1): the child no longer judges the take. Each take is sent to POST /api/read2lead-homework-say, the
// server scores it and drops it (nothing is stored); the screen shows green/yellow words, stars, one tip and one next button.
// That is the ONLY audio request before "Nộp bài"; the take also stays in this page's memory (for "Nghe con") and is dropped
// when the child moves on. Never a dead end: a scorer that is slow (8 s), refusing, broken or offline gives the "Minny chưa nghe
// được" screen with a button that moves on, and that never counts against the child. window.__state() is the test hook.
import { $, esc, X, L, audio, prepare } from './osad-homework-games';
import {
  buildPictures, playablePanels, vanish, hintText, takeLimitMs, spokeEnough, panelCrop, GREY_CLASS, createWake, endCard,
  inAppBrowser, IN_APP_NOTICE, ROUND_NAMES, WAKE_DIAMONDS, askScorer, createGate, resultCard, SAY_TIMEOUT_MS,
} from '../lib/osad-games/wake.mjs';
import { createWakeCapture, micErrorKind } from '../lib/osad-games/wake-capture.mjs';

const win = window as any;
const BACK = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="#17324D" stroke-width="3" fill="none" stroke-linecap="round"></path></svg>';
const MIC = '<svg width="44" height="44" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" fill="#fff"></rect><path d="M6 11a6 6 0 0 0 12 0M12 17v4" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"></path></svg>';
const PLAY = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="#17324D"></path></svg>';
const PLAY_W = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="#fff"></path></svg>';
const PAUSE_D = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" fill="#17324D"></rect><rect x="14" y="5" width="4" height="14" fill="#17324D"></rect></svg>';
const PAUSE ='<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" fill="#fff"></rect><rect x="14" y="5" width="4" height="14" fill="#fff"></rect></svg>';
const SPEAKER = '<svg width="28" height="28" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="#17324D"></path><path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a9 9 0 0 1 0 13" stroke="#17324D" stroke-width="2.2" fill="none" stroke-linecap="round"></path></svg>';
const TICK = '<span class="wk-ok"><svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"></path></svg></span>';
const GEM = '<svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z" fill="#3CC8F0" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>';
const STARSVG = (on: boolean) => `<svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="${on ? '#FFC83D' : '#fff'}" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`;
const WORD_SR: Record<string, string> = { ok: 'rõ', near: 'gần đúng', none: 'chưa nghe rõ' };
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
export function stripHtml(o: { url: string; np: number; size: PicSize; width: number; h: number; states: string[]; cur?: number; even?: boolean; ticks?: boolean; minBig?: number }) {
  const gap = 4, n = o.np, big = Math.min(208, Math.max(o.minBig || 0, Math.round(o.h * 0.66)));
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
const gate = createGate(); // a new screen (or leaving the game) makes every request in flight stale
// 💎 can still be had: the week is open and nothing was paid for the game yet
// Library self-reading (spec 9.4): 💎 is promised only while the day is not full; homework keeps today's rule.
const canEarn = () => X.selfRead ? !dayFull() : X.story.open !== false && (W.paidBefore + W.awarded) === 0;
const dayFull = () => !!(X.day && Number.isFinite(Number(X.day.paid)) && Number(X.day.paid) >= (Number(X.day.cap) || 200)) || !!(W && W.limit);
const LIMIT_SENTENCE = 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!';
const storyTitle = () => X.story.title || (L && L.pack && typeof L.pack.title === 'string' ? L.pack.title : '');
const root = () => $('wk');
const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const pathUrl = () => X.pageUrl({ task: X.taskId });

export async function startWake(ctx: any) {
  ctx.restart = () => begin();
  await prepare(ctx, () => { void begin(); });
}

async function begin() {
  audio.stop(); stopTimers(); gate.bump();
  const wk = X.story.wake || {};
  size = await loadPicSize(X.assetUrl(X.taskId, 'pic.jpg'));
  const pics = buildPictures(L.sents);
  const m = createWake(pics, { awake: wk.awake || [], voiced: wk.voiced || [] });
  W = {
    pics, np: pics.length, m, screen: 'start', playing: null as null | 'book' | 'me', take: null, takeInfo: null, blob: null, msg: MSG_SILENT, micIssue: null,
    pending: [] as any[], saving: false, limit: false, awarded: 0, paidBefore: Number(wk.paid) || 0, t0: Date.now(), gen: 0, flush: null, ringEnd: 0, ringLen: 0, last: null,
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
    if (document.hidden) { audio.stop(); if (W) { W.playing = null; if (W.screen === 'result' && !root().hidden) render(); } return; }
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
function strip(h: number, o: { cur?: number; round?: number; even?: boolean; ticks?: boolean; minBig?: number } = {}) {
  const width = Math.max(200, Math.min(root().clientWidth || 390, 520) - 32);
  const raw = Math.round(h * viewScale()) - (X.selfRead ? (W.fit || 0) : 0);
  if (X.selfRead) W.floored = raw <= SELF_STRIP_MIN;   // homework keeps its strip heights exactly
  return stripHtml({ url: X.assetUrl(X.taskId, 'pic.jpg'), np: W.np, size, width, h: X.selfRead ? Math.max(SELF_STRIP_MIN, raw) : raw, states: states(o), cur: o.cur, even: o.even, ticks: o.ticks, minBig: o.minBig });
}
const bar = (label: string, right: string) => `<div class="wk-bar"><a class="wk-back" href="${esc(pathUrl())}">${BACK}${label}</a>${right}</div>`;
const pill = (t: string) => `<span class="wk-pill">${t}</span>`;
const roundsHtml = (r: number) => `<div class="wk-rounds">${ROUND_NAMES.map((n, i) => {
  const k = i + 1, done = k < r, now = k === r;
  return `<span class="wk-rd${now ? ' now' : ''}${done ? ' done' : ''}">${done ? '✓' : k} ${n}</span>`;
}).join('')}</div>`;
const holeHtml = (text: string) => vanish(text).map((k: any) => k.hidden
  ? `${esc(k.lead)}<span class="wk-hole" style="min-width:${Math.max(48, k.w.length * 14 + 16)}px" aria-label="chỗ trống">${esc(k.first)}</span>${esc(k.trail)}`
  : esc(k.t)).join(' ');
// Spec 9.8: while the child speaks, round 2 keeps the holes and round 3 shows no story text (the ready screen already did). Self-reading only for now;
// homework keeps today's recording screen until Phương says yes: to make homework follow, change this one function to `() => true`.
const hideWordsWhileRec = () => !!X.selfRead;
const cant = () => W.micIssue === 'denied' ? MSG_DENIED : W.micIssue === 'no_mic' ? MSG_NOMIC : W.micIssue === 'no_recorder' ? MSG_NOREC : W.msg;
const bookMs = () => Math.round(W.m.bookSeconds() * 1000);

function ring(len: number, recording: boolean) {
  return `<svg class="wk-ring" viewBox="0 0 132 132" aria-hidden="true"><circle cx="66" cy="66" r="60" fill="none" stroke="#fff" stroke-width="9"></circle>${recording ? `<circle id="wk-ringfill" cx="66" cy="66" r="60" fill="none" stroke="#B3122E" stroke-width="9" stroke-linecap="round" stroke-dasharray="377 377" transform="rotate(-90 66 66)"></circle>` : ''}</svg>`;
}
function micBlock(opts: { recording?: boolean; label: string; act: string }) {
  const rec = !!opts.recording;
  return `<div class="wk-microw"><button class="wk-micr" type="button" data-act="${opts.act}" aria-label="${rec ? 'Đang nghe con nói. Bấm để dừng.' : esc(opts.label)}">${ring(0, rec)}<span class="wk-mic${rec ? ' rec' : ''}">${MIC}</span></button><span class="wk-mlab" role="status">${esc(opts.label)}</span></div>`;
}

// Self-reading, the screens with the microphone: when the page is taller than the phone, first the picture strip gives the difference back (never under SELF_STRIP_MIN),
// then the sentence gets smaller (never under SELF_SEN_MIN, with tighter padding), so the ring is never cut off. Homework is untouched.
const SELF_STRIP_MIN = 80, SELF_SEN_MAX = 31, SELF_SEN_MIN = 18;
function render() {
  if (!W) return;
  if (!X.selfRead || !['listen', 'rec', 'ready'].includes(W.screen)) { W.fit = 0; W.fz = 0; return renderOnce(); }
  const key = `${W.screen}:${W.m.view().round}:${W.hint ? 1 : 0}:${window.innerWidth}x${window.innerHeight}`;
  if (W.fitKey !== key) { W.fitKey = key; W.fit = 0; W.fz = 0; }
  renderOnce();
  for (let i = 0; i < 16; i++) {
    const sc = root().firstElementChild as HTMLElement | null, over = sc ? Math.ceil(sc.getBoundingClientRect().height - window.innerHeight) : 0;
    if (over <= 0) break;
    if (!W.floored) W.fit = (W.fit || 0) + over;
    else if ((W.fz || SELF_SEN_MAX) > SELF_SEN_MIN) W.fz = Math.max(SELF_SEN_MIN, (W.fz || SELF_SEN_MAX) - 2);
    else break;   // nothing left to give
    renderOnce();
  }
}
function renderOnce() {
  if (!W) return;
  const v = W.m.view(), tag = v.total ? pill(`Tranh ${v.number}/${v.total}`) : '';
  const set = (html: string, cls = '') => { root().innerHTML = `<div class="wk-screen ${cls}${X.selfRead && W.fz ? ' wk-fitsen' : ''}" data-screen="${W.screen}"${X.selfRead && W.fz ? ` style="--wk-sen-fz:${W.fz}px"` : ''}>${html}</div>`; publish(); };
  const s = W.screen, u = v.unit;
  if (s === 'start') {
    const aw = v.awake.filter((p: number) => playablePanels(W.pics).includes(p)).length, started = aw > 0;
    set(`${bar(X.selfRead ? 'Về truyện' : 'Đường truyện', pill('Khoảng 6 phút'))}
      <h1 class="wk-d wk-h1" lang="en">Wake the Story</h1>
      <p class="wk-p0 wk-lead">${started ? `Còn ${v.total - aw} bức tranh đang ngủ. Con đánh thức tiếp <b>bằng giọng của con</b> nhé!` : `${W.np} bức tranh đang ngủ. Con đánh thức từng tranh <b>bằng giọng của con</b> nhé!`}</p>
      ${strip(220, { even: true })}
      <p class="wk-d wk-story" lang="en">${esc(storyTitle())}</p>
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
  if (s === 'rec' || s === 'listen' || s === 'ready' || s === 'cant' || s === 'think' || s === 'result') {
    const r = v.round, text = u ? u.text : v.units.map((x: any) => x.text).join(' ');
    const stripH = s === 'think' ? 300 : s === 'result' ? (r === 3 || W.last.kind === 'off' ? 250 : 196) : r === 3 ? 430 : 300;
    const top = `${head}${strip(stripH, { cur: v.panel, round: r, minBig: 150, ticks: s === 'think' || s === 'result' })}${roundsHtml(r)}`;
    if (s === 'listen' || s === 'rec') {
      const rec = s === 'rec';
      if (rec && r >= 2 && hideWordsWhileRec()) {
        const hint = r === 3 && W.hint ? `<div class="wk-hint" role="status" lang="en">${esc(hintText(v.units))}</div>` : '';   // only if the child opened it before tapping
        set(`${top}${r === 2 ? `<div class="wk-sen" lang="en">${holeHtml(text)}</div>` : ''}<p class="wk-ask">${r === 2 ? 'Con nói cả câu nhé, cả chữ bị mất nữa!' : 'Con nhìn tranh và kể nhé!'}</p>${hint}<div class="wk-grow"></div>${micBlock({ recording: true, label: 'Đang nghe con nói…', act: 'stoptake' })}`);
        return;
      }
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
    if (s === 'think') {
      // k1: the sentence stays as the child said it, Minny listens (the scorer has 8 s)
      set(`${top}${r === 3 ? '' : `<div class="wk-sen" lang="en">${r === 2 ? holeHtml(text) : esc(text)}</div>`}<div class="wk-grow"></div>
        <div class="wk-lis" role="status"><span class="wk-dots" aria-hidden="true"><i></i><i></i><i></i></span><b class="wk-d">Minny đang nghe…</b><span>Con chờ một chút nhé.</span></div><div class="wk-grow"></div>`);
      return;
    }
    if (s === 'result') {
      const L2 = W.last, c = L2.card, a = L2.answer, bk = W.playing === 'book', me = W.playing === 'me';
      let main = '';
      if (r < 3) {
        const sen = a ? a.words.map((w: any) => `<span class="wk-w ${w.s}">${esc(w.t)}<span class="wk-sr" lang="vi"> (${WORD_SR[w.s]})</span></span>`).join(' ') : esc(text);
        main = `<div class="wk-sen" lang="en">${sen}</div>${a ? '<p class="wk-leg">Xanh = con nói rõ · Vàng = gần đúng</p>' : ''}`;
      } else if (a) {
        main = `<p class="wk-ask">Con đã kể được</p><div class="wk-keys" lang="en">${a.keys.map((k: any) => `<span class="${k.on ? 'on' : ''}">${k.on ? '✓ ' : ''}${esc(k.t)}<span class="wk-sr" lang="vi"> (${k.on ? 'đã nói' : 'chưa nói'})</span></span>`).join('')}</div>`;
      }
      const tip = c.weak ? esc(c.line).replace(esc(`“${c.weak}”`), `<em lang="en">${esc(`“${c.weak}”`)}</em>`) : esc(c.line);
      const icon = c.kind === 'off' ? '<span class="wk-off" aria-hidden="true">📶</span>' : `<span class="wk-stars" role="img" aria-label="${c.stars} sao trên 3">${[1, 2, 3].map(i => STARSVG(i <= c.stars)).join('')}</span>`;
      const hear = `<div class="wk-hear"><button class="wk-hb" type="button" data-act="pbook" aria-label="${bk ? 'Dừng nghe sách' : 'Nghe sách'}"><i>${bk ? PAUSE_D : PLAY}</i>${bk ? 'Dừng' : 'Nghe sách'}</button>${W.blob ? `<button class="wk-hb" type="button" data-act="pme" aria-label="${me ? 'Dừng nghe giọng con' : 'Nghe giọng con'}"><i class="me">${me ? PAUSE : PLAY_W}</i>${me ? 'Dừng' : 'Nghe con'}</button>` : ''}</div>`;
      const tries = c.kind === 'low' && !c.earned ? `<div class="wk-tr"><span>Lần thử</span><div class="wk-tries" role="img" aria-label="${Math.min(3, c.lows)} lần thử trên 3">${[1, 2, 3].map(i => `<span${i <= c.lows ? '' : ' class="o"'}></span>`).join('')}</div></div>` : '';
      const bt = c.buttons.map((b: any, i: number) => `<button class="wk-btn${b.primary ? ' wk-btn--sun' : ''}${b.full ? ' wk-btn--w' : ''}" style="${b.full ? '' : `flex:${b.primary ? 1.25 : 1};`}font-size:23px" type="button" data-act="${b.act}">${esc(b.label)}</button>`).join('');
      set(`${top}${main}<div class="wk-res wk-res--${c.tone}${r === 3 ? ' wk-res--r3' : ''}" role="status">${icon}<div><b class="wk-d">${esc(c.title)}</b><span>${tip}</span></div></div>${hear}${tries}<div class="wk-grow"></div>${c.buttons.length > 1 ? `<div class="wk-row2">${bt}</div>` : bt}`);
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
  if (s === 'all' && X.selfRead) return renderAllSelf(set, v);
  if (s === 'all') {
    const gem = W.awarded > 0 ? `<div class="wk-gem" role="status">${GEM}<span class="wk-d">+${W.awarded} kim cương!</span></div>` : '';
    const end = endCard(W.pics, v.awake, v.voiced, canEarn());
    const save = W.pending.length ? `<div class="wk-save" role="status"><span>${W.saving ? 'Đang lưu…' : 'Chưa lưu được. Con bấm “Lưu lại” nhé.'}</span>${W.saving ? '' : '<button class="wk-btn wk-btn--sm" type="button" data-act="save">Lưu lại</button>'}</div>` : '';
    const film = esc(X.pageUrl({ task: X.taskId, film: '1', from: 'wake' }));
    const bold = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    // k6: some pictures were passed with "Đi tiếp" / without a voice: the sand card sends the child back, the film is no longer the first choice
    const card = end
      ? `<div class="wk-card wk-end"><b class="wk-d">${esc(end.title)}</b><p class="wk-p0">${bold(end.line)}</p><button class="wk-btn wk-btn--sun wk-btn--w" style="font-size:23px" type="button" data-act="redo" data-p="${end.button.p}">${esc(end.button.label)}</button></div>`
      : `<div class="wk-card wk-done"><p class="wk-d" style="margin:0;font-size:25px">Con thuộc truyện rồi đó!</p><p class="wk-p0" style="margin-top:6px;font-size:17px">Con đã nói mỗi câu 3 lần. Giờ con kể cả truyện cho thầy Felix nghe nhé. Vẫn có tranh giúp con!</p></div>`;
    set(`${reduced() || end ? '' : confetti(3, [[7, 4], [51, 2], [86, 6]])}<div style="height:${Math.round((end ? 44 : 70) * viewScale())}px"></div>
      <h1 class="wk-d wk-h1 wk-c" lang="en" style="font-size:${end ? 36 : 38}px;margin:0 0 ${end ? 12 : 14}px">The story is awake!</h1>${strip(end ? 210 : 250, { even: true, ticks: true })}${gem}
      ${card}${save}
      <div class="wk-grow"></div><a class="wk-btn ${end ? '' : 'wk-btn--sun wk-btn--xl '}wk-btn--w" href="${film}" data-act="film">🎬 Quay video</a>
      <a class="wk-btn wk-btn--sm wk-btn--w" style="margin-top:14px;min-height:52px" href="${esc(pathUrl())}">Để lát nữa</a>`, 'wk-sky');
    return;
  }
}
// Library self-reading end screen (spec 9.4): no film, no teacher. All voiced: the story is told in the child's own voice; some pictures
// without a voice: today's "Nói lại tranh n" card; the limit sentence replaces any promise of 💎. Always a way back: "Về truyện".
function renderAllSelf(set: (html: string, cls?: string) => void, v: any) {
  const gem = W.awarded > 0 ? `<div class="wk-gem" role="status">${GEM}<span class="wk-d">+${W.awarded} kim cương!</span></div>` : '';
  const end = endCard(W.pics, v.awake, v.voiced, canEarn());
  const save = W.pending.length ? `<div class="wk-save" role="status"><span>${W.saving ? 'Đang lưu…' : 'Chưa lưu được. Con bấm “Lưu lại” nhé.'}</span>${W.saving ? '' : '<button class="wk-btn wk-btn--sm" type="button" data-act="save" style="min-height:48px">Lưu lại</button>'}</div>` : '';
  const bold = (t: string) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const limit = dayFull() ? `<p class="wk-p0 wk-c" style="margin:10px 4px 0;font-size:17px" role="status">${esc(LIMIT_SENTENCE)}</p>` : '';
  const card = end
    ? `<div class="wk-card wk-end"><b class="wk-d">${esc(end.title)}</b><p class="wk-p0">${bold(end.line)}</p><button class="wk-btn wk-btn--sun wk-btn--w" style="font-size:23px" type="button" data-act="redo" data-p="${end.button.p}">${esc(end.button.label)}</button></div>`
    : `<div class="wk-card wk-done"><p class="wk-d" style="margin:0;font-size:25px">Con đã kể lại cả truyện bằng giọng của con!</p></div>`;
  const again = !end && !W.pending.length ? `<button class="wk-btn wk-btn--sm wk-btn--w" style="margin-top:14px;min-height:52px" type="button" data-act="newrun">Kể lại lần nữa</button>` : '';
  set(`${reduced() || end ? '' : confetti(3, [[7, 4], [51, 2], [86, 6]])}<div style="height:${Math.round((end ? 44 : 70) * viewScale())}px"></div>
    <h1 class="wk-d wk-h1 wk-c" lang="en" style="font-size:${end ? 36 : 38}px;margin:0 0 ${end ? 12 : 14}px">The story is awake!</h1>${strip(end ? 210 : 250, { even: true, ticks: true })}${gem}${limit}
    ${card}${save}
    <div class="wk-grow"></div><a class="wk-btn ${end ? '' : 'wk-btn--sun wk-btn--xl '}wk-btn--w" style="min-height:56px" href="${esc(pathUrl())}" data-act="back">Về truyện</a>${again}`, 'wk-sky');
}
// spots = [left%, top%] pairs; s7 keeps all of them above the title so nothing sits on text
const confetti = (n: number, spots?: number[][]) => ['#FFC83D', '#FF7A3D', '#237A41', '#FF4D6D', '#3CC8F0', '#FF4D6D'].slice(0, n).map((c, i) => {
  const [l, t] = spots ? spots[i] : [[8, 84, 13, 85, 76, 7][i], [10, 14, 38, 42, 7, 25][i]];
  return `<span class="wk-conf" aria-hidden="true" style="left:${l}%;top:${t}%;background:${c}"></span>`;
}).join('');

// every new screen drops the requests of the old one; the take is kept only while its result is on screen (for "Nghe con")
function show(screen: string) { gate.bump(); if (screen !== 'result' && screen !== 'think') W.blob = null; W.screen = screen; W.lock = false; render(); window.scrollTo(0, 0); }
function stopTimers() { clearInterval(ringTimer); ringTimer = 0; clearTimeout(tickTimer); tickTimer = 0; clearTimeout(watchTimer); watchTimer = 0; }

// ---------- the flow ----------

const ONCE = new Set(['go', 'again', 'next', 'goon', 'skip', 'nextpic', 'toall', 'redo', 'retry', 'newrun']);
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
  if (name === 'pbook') { if (W.screen !== 'result') return; if (W.playing === 'book') { stopPlay(); return render(); } return void hearBook(); }
  if (name === 'pme') { if (W.screen !== 'result') return; if (W.playing === 'me') { stopPlay(); return render(); } return void playMe(); }
  if (name === 'again') {
    if (W.screen !== 'result') { W.lock = false; return; }
    stopPlay(); const r = W.m.view().round, low = W.last && W.last.kind === 'low';
    if (r === 1) return step();                                  // the book speaks, then the mic opens
    if (low) { W.hint = r === 3; return show('ready'); }         // after a low: the ready screen (round 3 with the hint open)
    return startTake();                                          // after a pass or "not scored": straight to the mic
  }
  if (name === 'next') {
    if (W.screen !== 'result' || !W.last) { W.lock = false; return; }
    stopPlay(); return passed(W.m.pass({ scored: W.last.kind !== 'off' }));
  }
  if (name === 'goon') {
    if (W.screen !== 'result') { W.lock = false; return; }
    stopPlay(); const ev = W.m.goOn(); if (!ev) { W.lock = false; return; }
    return passed(ev);
  }
  if (name === 'retry') { if (W.micIssue === 'denied' || W.micIssue === 'no_mic' || W.micIssue === 'no_recorder') { W.micIssue = null; await openMic(); } return startTake(); }
  if (name === 'skip') { stopPlay(); return passed(W.micIssue ? skipPicture() : W.m.skip()); }
  if (name === 'nextpic') return step();
  if (name === 'toall') return show('all');
  // Self-reading only: a completed run was saved (the server already emptied its lists), so "Kể lại lần nữa" starts a fresh run here.
  if (name === 'newrun') { if (W.pending.length) { W.lock = false; return; } W.m = createWake(W.pics, { awake: [], voiced: [] }); W.awarded = 0; W.limit = false; W.runDone = false; W.t0 = Date.now(); return show('start'); }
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
  void score(res.blob, r);
}

// The server scores the take (and drops it). The wait is k1; the answer is k2-k5 or, when we got none, k7.
// Offline: k7 at once. A slow, refusing, broken or hanging scorer: k7 after at most SAY_TIMEOUT_MS. A late answer is dropped.
async function score(blob: Blob, round: number) {
  const v = W.m.view();
  if (navigator.onLine === false) { W.blob = blob; return showResult(null, round); }
  const form = new FormData();
  form.append('code', X.code); form.append(X.selfRead ? 'story_id' : 'task_id', X.taskId); form.append('panel', String(v.panel)); form.append('round', String(round));
  form.append('unit', String(round === 3 ? 0 : v.ui)); form.append('audio', blob, 'take.wav');
  show('think'); W.blob = blob;
  const t = gate.next();
  const a = await askScorer({ fetchFn: win.fetch.bind(win), form, round, timeoutMs: SAY_TIMEOUT_MS, online: true, ...(X.sayUrl ? { url: X.sayUrl } : {}) });
  if (!gate.ok(t) || W.screen !== 'think') return; // the child left, or another screen is showing: this answer is not wanted
  showResult(a, round);
}
function showResult(a: any, round: number) {
  const v = W.m.view();
  const earned = !!v.earned; // 4.2b: a pass or "not scored" earlier on this step keeps it earned, a later low is only a hint
  const lows = a && !a.pass && !earned ? W.m.low().lows : earned ? 0 : v.lows;
  const card = resultCard(a, { round, lows, canEarn: canEarn(), earned });
  if (card.kind === 'pass') W.m.earn('said'); else if (card.kind === 'off') W.m.earn('off');
  W.last = { kind: card.kind, answer: a, card };
  show('result');
  if (card.kind === 'pass' && !document.hidden) audio.ding(0); // a pass dings, a low is silent, nothing sounds while the page is hidden
}

// Result screen: "Nghe sách" (this step's book audio) and "Nghe con" (the child's own take). Each toggles to stop; nothing starts by itself.
function hearBook() {
  stopPlay(); W.playing = 'book'; render();
  // playBook() starts a new generation and only calls back while it is still the current one
  playBook(() => { W.playing = null; if (W.screen === 'result') render(); });
}
async function playMe() {
  if (!W.blob) return;
  stopPlay(); const gen = W.gen; W.playing = 'me'; render();
  await audio.playBlob(W.blob, () => { if (gen === W.gen) { W.playing = null; if (W.screen === 'result') render(); } });
}

function passed(ev: any) {
  stopPlay(); W.blob = null; W.m.forceSkip(!!W.micIssue);
  if (ev.type === 'awake') return woke(ev);
  return step();
}
function woke(ev: any) {
  const secs = Math.max(1, Math.min(1800, Math.round((Date.now() - W.t0) / 1000))); W.t0 = Date.now();
  W.pending.push({ panel: ev.panel, voiced: !!ev.voiced, secs, said: ev.said | 0, low: ev.low | 0, off: ev.off | 0 });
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
    // said / low / off ride along only when there is something to say (a picture woken by the microphone skip sends none)
    const tries = e.said + e.low + e.off > 0 ? { said: e.said, low: e.low, off: e.off } : {};
    const resp = await X.postPlay({ code: X.code, task_id: X.taskId, event: 'wake', panel: e.panel, voiced: e.voiced, secs: e.secs, ...tries });
    if (!resp) break;
    W.pending.shift();
    if (resp.diamonds_awarded > 0) W.awarded += Number(resp.diamonds_awarded) || 0;
    if (typeof resp.diamonds === 'number') X.setWallet(resp.diamonds);
    if (X.selfRead) { if (resp.day && typeof resp.day === 'object') X.day = resp.day; if (resp.daily_limit_reached) W.limit = true; if (resp.wake && resp.wake.run_done) W.runDone = true; }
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
      awarded: W ? W.awarded : 0, runDone: W ? !!W.runDone : false, limit: W ? dayFull() : false, micIssue: W ? W.micIssue : null, playing: W ? W.playing : null, micWarm: capture ? capture.warm : false, diamondsPay: WAKE_DIAMONDS,
      lows: v?.lows, goOnVisible: !!v?.goOnVisible, stats: v?.stats, result: W && W.last ? W.last.kind : null, canEarn: W ? canEarn() : null };
  };
  win.__wakeLeave = leaveWake; // test hook: "the child left / closed the game" while a request is in flight
}
export function leaveWake() { gate.bump(); try { capture && capture.releaseAll(); } catch { /* off */ } }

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
