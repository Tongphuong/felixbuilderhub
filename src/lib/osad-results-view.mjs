// R2L-GAME-RESULTS (screens): the "Kết quả game" story box shared by the marking screen and the homework board dialog,
// plus the small loader that keeps a slow / failed / late answer from ever touching marking.
// Pure: no DOM, no global fetch. Every string that is data (kid names, story titles, question text) goes through esc().
// The answer shape is spec 2.1 / 2.2 of SPEC_R2L_GAME_RESULTS.md; every field is read defensively (an odd answer never throws).
import { GAME_INFO } from './osad-games/solo.mjs';

export const LOW_LISTENS = 5;   // same red threshold as the board's 🎧 column
export const T = {
  heading: '🎮 Kết quả game',
  loading: 'Đang xem kết quả game…',
  failed: 'Chưa đọc được kết quả game.',
  retry: 'Thử lại',
  notPlayed: 'Chưa chơi',
  locked: 'Chưa mở',
  noneWrong: 'Chưa sai câu nào.',
  noGame: 'Truyện này chưa có game.',
  boardLoading: 'Đang tải…',
  boardFailed: 'Chưa đọc được kết quả của bạn này.',
  videoTodo: 'Chưa nộp',
  videoWaiting: 'Chờ chấm',
};

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const int = (n) => { const v = Math.trunc(Number(n)); return Number.isFinite(v) && v > 0 ? v : 0; };
const stars3 = (n) => Math.max(0, Math.min(3, int(n)));
const obj = (o) => (o && typeof o === 'object' ? o : {});

/** One star, drawn like the approved picture (gold with ink outline when on, white when off). */
const starSvg = (on) => `<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.2l-6 3.3 1.3-6.7-5-4.6 6.8-.8z" fill="${on ? '#FFC83D' : '#fff'}" stroke="${on ? '#17324D' : '#9AA8B6'}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
export const starsLabel = (n) => `${stars3(n)} trên 3 sao`;
export const starsHtml = (n) => `<span class="gr-stars" role="img" aria-label="${starsLabel(n)}">${[0, 1, 2].map((i) => starSvg(i < stars3(n))).join('')}</span>`;

/** A plain model of one story (so tests need no browser): every list is an array, every number a number. */
export function storyModel(raw) {
  const s = obj(raw);
  const list = (a) => (Array.isArray(a) ? a.filter((x) => x && typeof x === 'object') : []);
  const stations = list(s.stations).map((x) => ({ id: String(x.id ?? ''), title: String(x.title ?? ''), best: stars3(x.best), plays: int(x.plays), state: String(x.state ?? '') }));
  const bonus = list(s.bonus).map((x) => ({ id: String(x.id ?? ''), title: String(x.title ?? ''), best: stars3(x.best), plays: int(x.plays) }));
  const missed = list(s.missed).map((x) => ({ text: String(x.text ?? ''), answer: String(x.answer ?? '') })).filter((x) => x.text);
  const v = obj(s.video);
  const status = v.status === 'marked' || v.status === 'submitted' ? v.status : 'todo';
  const d = Number(obj(v.mark).diamonds);
  const played = stations.some((x) => x.plays > 0) || bonus.some((x) => x.plays > 0);
  return {
    title: String(s.title ?? ''), gameReady: s.game_ready !== false, stations, bonus, missed, listens: int(s.listens), played,
    video: { status, diamonds: Number.isFinite(d) ? d : null },
  };
}

const iconOf = (st) => (st.id === 'say' && /wake/i.test(st.title) ? '🌅' : (GAME_INFO[st.id] && GAME_INFO[st.id].icon) || '🎮');
const titleOf = (x) => x.title || (GAME_INFO[x.id] && GAME_INFO[x.id].title) || x.id;

function rowHtml(st) {
  const body = st.plays > 0 ? `${starsHtml(st.best)}<span class="gr-p">${st.plays} lần</span>`
    : st.state === 'locked' ? `<span class="gr-lock">${T.locked}</span>` : `<span class="gr-no">${T.notPlayed}</span>`;
  return `<li class="gr-row"><span class="gr-ic" aria-hidden="true">${iconOf(st)}</span><span class="gr-n" lang="en">${esc(titleOf(st))}</span>${body}</li>`;
}
function bonusHtml(bonus) {
  const done = bonus.filter((b) => b.plays > 0);
  if (!done.length) return '';
  const one = (b) => `<span lang="en">${esc(titleOf(b))}</span>${b.best > 0 ? ` <span role="img" aria-label="${starsLabel(b.best)}">${'⭐'.repeat(b.best)}</span>` : ''}`;
  return `<p class="gr-extra">Chơi thêm: ${done.map(one).join(' · ')}</p>`;
}
function missedHtml(m, open) {
  if (!m.played) return '';
  if (!m.missed.length) return `<p class="gr-none">${T.noneWrong}</p>`;
  return `<details class="gr-miss"${open ? ' open' : ''}><summary>Câu con từng sai (${m.missed.length})</summary>${m.missed.map((q) => `<div class="gr-q"><b lang="en">${esc(q.text)}</b>${q.answer ? `<span>Đáp án: <i lang="en">${esc(q.answer)}</i></span>` : ''}</div>`).join('')}</details>`;
}
const earHtml = (n) => `<span class="gr-ear${n < LOW_LISTENS ? ' low' : ''}">🎧 nghe ${n} lần</span>`;
const videoPill = (v) => v.status === 'marked' ? `<span class="gr-pill">${v.diamonds !== null ? '+' + esc(v.diamonds) + '💎' : 'Đã chấm'}</span>`
  : v.status === 'submitted' ? `<span class="gr-wait">${T.videoWaiting}</span>` : `<span class="gr-no">${T.videoTodo}</span>`;

/**
 * The story box. opts: { heading: 'marking' | 'story' (default 'marking'), open: wrong-question list starts open, video: add the video row }.
 * 'marking' shows "🎮 Kết quả game" as the heading; 'story' shows the story title (board dialog, one box per story).
 */
export function storyBoxHtml(raw, opts = {}) {
  const m = storyModel(raw);
  const head = opts.heading === 'story'
    ? `<div class="gr-h"><h3 class="gr-t" lang="en">${esc(m.title)}</h3>${earHtml(m.listens)}</div>`
    : `<div class="gr-h"><h3 class="gr-t">${T.heading}</h3>${earHtml(m.listens)}</div>`;
  const empty = !m.gameReady && !m.played;
  const inner = empty ? `<p class="gr-none gr-info">${T.noGame}</p>`
    : `<ul class="gr-list">${m.stations.map(rowHtml).join('')}</ul>${bonusHtml(m.bonus)}${missedHtml(m, !!opts.open)}`;
  const video = opts.video ? `<div class="kv-v"><span>🎬 Video</span>${videoPill(m.video)}</div>` : '';
  return `<section class="gr">${head}${inner}${video}</section>`;
}

/** Marking-screen states: loading line, or the failure line with its retry button. */
export const loadingBoxHtml = () => `<section class="gr"><div class="gr-h"><h3 class="gr-t">${T.heading}</h3></div><p class="gr-state" role="status">${T.loading}</p></section>`;
export const failedBoxHtml = () => `<section class="gr"><div class="gr-h"><h3 class="gr-t">${T.heading}</h3></div><p class="gr-state" role="status">${T.failed}</p><button type="button" class="gr-retry" data-gr-retry>${T.retry}</button></section>`;

/** The cache/loader key of one marking result: kid AND story (a Level 1 kid hands in two stories a week). */
export const resultsKey = (code, taskId) => `${code}|${taskId}`;

/** What one answer from osad-results means: { status: 'ok', story | stories, name } or { status: 'error' }. Never throws. */
export function classifyAnswer(httpOk, body) {
  try {
    const b = obj(body);
    if (!httpOk || b.ok !== true || b.unreadable === true || !Array.isArray(b.stories) || !b.stories.length) return { status: 'error' };
    const stories = b.stories.filter((s) => s && typeof s === 'object' && Array.isArray(s.stations));
    if (!stories.length) return { status: 'error' };
    return { status: 'ok', stories, name: typeof b.student_name === 'string' ? b.student_name : '', weekStart: typeof b.week_start === 'string' ? b.week_start : '', dueDate: typeof b.due_date === 'string' ? b.due_date : '' };
  } catch { return { status: 'error' }; }
}

/**
 * One results box that can never hurt marking. show(key, url) asks for the answer of ONE kid+task; a late answer for any
 * other key is dropped (kept in the cache under its own key, shown never). Only good answers are cached; a failure or a
 * hang shows the failure line and "Thử lại" (retry = show again). onState(key, state) is only ever called for the wanted key.
 */
export function createResultsLoader({ fetch: doFetch, onState, timeoutMs = 20000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const cache = new Map();
  let want = null, seq = 0, shown = null;   // shown = { key, status } of what the screen currently has
  const emit = (key, state) => { shown = { key, status: state.status }; try { onState(key, state); } catch { /* the screen's own problem, never the caller's */ } };
  function show(key, url, { force = false } = {}) {
    want = key;
    if (!force && cache.has(key)) { if (!(shown && shown.key === key && shown.status === 'ok')) emit(key, cache.get(key)); return; }
    if (!force && shown && shown.key === key && (shown.status === 'loading' || shown.status === 'error')) return;   // same kid: a request is out, or the failure line + Thử lại is showing; only a tap on Thử lại asks again
    const mine = ++seq;
    emit(key, { status: 'loading' });
    let timer = null, settled = false;
    const done = (state) => {
      if (settled) return; settled = true; if (timer) clearTimer(timer);
      if (state.status === 'ok') cache.set(key, state);
      if (want !== key || mine !== seq) return;   // a late answer for another kid (or an older ask) is dropped
      emit(key, state);
    };
    timer = setTimer(() => done({ status: 'error' }), timeoutMs);
    (async () => {
      try {
        const r = await doFetch(url);
        const body = await r.json().catch(() => null);
        done(classifyAnswer(!!r.ok, body));
      } catch { done({ status: 'error' }); }
    })();
  }
  const clear = () => { want = null; shown = null; seq++; };
  return { show, clear, cached: (k) => cache.get(k) || null, wanted: () => want };
}
