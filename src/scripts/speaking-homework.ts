// Child page /bai-noi/ (SPK-HW spec 5). One static page, all client-side. The token lives in the URL fragment, is saved
// in localStorage and sent only as the X-Speaking-Token header to our own API. No third-party anything.
// Server text is only ever placed with textContent (see ./speaking/dom.ts): never innerHTML.
import { h, mount } from './speaking/dom';
import { canRecord, startCapture, type Capture, type CaptureError } from './speaking/capture';
import { openViewer } from './speaking/viewer';
import { COPY, VI, copyFor } from '../lib/speaking/copy.mjs';
import { clock, fileProblem, isInAppBrowser, tokenFromHash, uploadType, whenEn, whenVi, extFor } from '../lib/speaking/format.mjs';

const TOKEN_KEY = 'spk_token_v1';
const app = document.getElementById('app') as HTMLElement;
const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

type Mode = 'boot' | 'view' | 'record' | 'review' | 'fatal';
type Tab = 'week' | 'lessons' | 'recs';
let token = '';
let S: any = null;              // the last good /state answer
let kind: 'talk' | 'ielts' = 'talk';
let C: any = copyFor('talk');
let mode: Mode = 'boot';
let tab: Tab = 'week';
let fatal: { title: string; text: string; retry?: boolean } | null = null;
let notice: { code: CaptureError | 'type' | 'big' | 'marked'; text: string } | null = null;
let attempt = 0;               // bumped whenever a recording attempt ends or is abandoned, so late answers can be ignored
let waitingPerm = false;       // the browser permission prompt is still open
let loadedAt = 0;
let focusNext = true;
let sentNote = '';
// recording / review
let cap: Capture | null = null;
let rec: { blob: Blob; seconds: number; url: string; name: string } | null = null;
let upload: { xhr: XMLHttpRequest; pct: number } | null = null;
let status = '';                // live-region text on review
let levels: number[] = new Array(28).fill(0);
let recWeekId = '';
let retrying = false;

const picker = h('input', { type: 'file', class: 'sr-only', tabindex: '-1', 'aria-hidden': 'true' }) as HTMLInputElement;
document.body.appendChild(picker);

/* ---------- api ---------- */
async function api(path: string, init: RequestInit = {}): Promise<{ status: number; body: any }> {
  try {
    const res = await fetch(path, { ...init, cache: 'no-store', headers: { ...(init.headers as any), 'X-Speaking-Token': token } });
    let body: any = null;
    try { body = await res.json(); } catch { body = null; }
    return { status: res.status, body };
  } catch { return { status: 0, body: null }; }
}

/** A quiet reload may redraw only the plain week screen: not while recording or reviewing, not while sound is playing, not behind the slide viewer. */
function canQuietRender() {
  if (mode !== 'view') return false;
  if (document.documentElement.classList.contains('vw-open')) return false;
  return ![...document.querySelectorAll<HTMLMediaElement>('audio, video')].some(m => !m.paused && !m.ended);
}
function pickFor(task: any) {
  picker.accept = task?.media === 'audio' ? 'audio/*,video/mp4,.m4a,.mp3,.wav' : 'video/*';
  picker.click();
}

function setFatal(title: string, text: string, retry = false) { fatal = { title, text, retry }; mode = 'fatal'; render(); }

async function loadState(silent = false) {
  const { status: st, body } = await api('/api/speaking/state');
  if (st === 200 && body?.ok) {
    S = body; loadedAt = Date.now();
    kind = body.class?.kind === 'ielts' ? 'ielts' : 'talk'; C = copyFor(kind);
    document.title = C.brand + ' · ' + (body.student?.name || '');
    if (mode === 'boot' || mode === 'fatal') { mode = 'view'; render(); return; }
    if (!silent || canQuietRender()) render();   // a quiet reload never rebuilds a screen the child is using
    return;
  }
  if (silent && S) return;
  if (st === 401) { try { localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } setFatal('', VI.linkInvalid); }
  else if (st === 403) setFatal('', VI.linkPaused);
  else if (st === 503) setFatal('', VI.storage, true);
  else setFatal('', body?.message && st ? String(body.message) : VI.offline, true);
}

/* ---------- small pieces ---------- */
function btn(label: string, cls: string, onclick: () => void, extra: Record<string, any> = {}) {
  return h('button', { type: 'button', class: 'btn ' + cls, onclick, ...extra }, label);
}
function dot(square = false) { return h('span', { class: 'dot' + (square ? ' dot--sq' : ''), 'aria-hidden': 'true' }); }

function player(url: string, media: string, label: string) {
  const note = h('p', { class: 'perr', role: 'alert', hidden: true }, VI.cantPlay);
  const onerror = () => { note.hidden = false; };
  const el = media === 'audio'
    ? h('audio', { class: 'aud', controls: true, preload: 'metadata', src: url, 'aria-label': label, onerror })
    : h('video', { class: 'vp', controls: true, playsinline: true, preload: 'metadata', src: url, 'aria-label': label, onerror });
  return h('div', { class: 'player' }, el, note);
}

function steps(task: any, withLabel = true) {
  if (!task?.steps?.length) return null;
  return h('ol', { class: 'steps', 'aria-label': C.steps }, task.steps.map((s: any, i: number) =>
    h('li', {}, h('i', { 'aria-hidden': 'true' }, String(i + 1)),
      h('span', {}, withLabel ? h('span', { class: 'lab' }, s.label) : null, h('em', {}, s.starter)))));
}

function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
  return Promise.resolve(legacyCopy(text));
}
function legacyCopy(text: string) {
  const ta = h('textarea', { class: 'sr-only', 'aria-hidden': 'true' }) as HTMLTextAreaElement; ta.value = text;
  document.body.appendChild(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove(); return ok;
}

function inAppNotice() {
  const msg = h('span', { role: 'status', 'aria-live': 'polite' }, '');
  return h('section', { class: 'fix fix--warn', 'aria-labelledby': 'inapp-t' },
    h('small', { id: 'inapp-t' }, VI.inAppTitle), h('p', {}, VI.inAppText),
    h('div', { class: 'row' },
      btn(VI.copyLink, 'btn--sm', async () => { const ok = await copyText(location.href); msg.textContent = ok ? VI.copied : location.href; }), msg));
}

/* ---------- shell ---------- */
function shell(header: Node[], body: Node[], dock: Node[] | null, tabs: boolean) {
  const look = kind === 'ielts' ? 'sla' : 'sun';
  const main = h('main', { class: 'in', id: 'main', tabindex: '-1' }, ...body);
  const nodes: Node[] = [
    h('header', { class: 'hd' }, h('b', {}, C.brand), h('span', { class: 'who' }, S?.student?.name || '')), main,
  ];
  if (dock) nodes.push(h('div', { class: 'dock' }, ...dock));
  if (tabs) {
    const mk = (id: Tab) => h('button', { type: 'button', class: 'tab', 'aria-current': tab === id ? 'page' : null,
      onclick: () => { tab = id; focusNext = true; render(); } }, C.tabs[id]);
    nodes.push(h('nav', { class: 'tabs', 'aria-label': C.brand }, mk('week'), mk('lessons'), mk('recs')));
  }
  return { look, main, nodes };
}

/** A fast double tap must not land its second tap on the button that appears in the same spot (Stop after Record, Send after Stop,
 *  Cancel after Send). Presses on those buttons are ignored for the first 700 ms after the screen changed. Not `disabled`: focus
 *  stays and Enter key-repeat is covered too. */
const TAP_GUARD_MS = 700;
let shownAt = 0, shownKey = '';
const tooSoon = () => performance.now() - shownAt < TAP_GUARD_MS;
const afterGuard = (fn: () => void) => () => { if (tooSoon()) return; fn(); };

function paint(look: string, main: HTMLElement, nodes: Node[]) {
  const key = mode + (upload ? ':up' : '');
  if (key !== shownKey) { shownKey = key; shownAt = performance.now(); }
  const ph = h('div', { class: 'ph ' + look }, ...nodes);
  document.body.className = 'bg-' + look;
  mount(app, ph);
  if (focusNext) { focusNext = false; try { main.focus({ preventScroll: true }); } catch { /* ignore */ } window.scrollTo(0, 0); }
}

/* ---------- views ---------- */
function render() {
  if (mode === 'boot') { return paintPlain(h('p', { class: 'sub', role: 'status' }, COPY.talk.loading)); }
  if (mode === 'fatal' && fatal) {
    const kids: Node[] = [h('h1', { class: 'big' }, fatal.title || fatal.text)];
    if (fatal.title) kids.push(h('p', { class: 'sub' }, fatal.text));
    if (fatal.retry) kids.push(btn(VI.retry, '', () => { mode = 'boot'; render(); void loadState(); }));
    return paintPlain(...kids);
  }
  if (!S) return;
  if (mode === 'record') return renderRecord();
  if (mode === 'review') return renderReview();
  if (tab === 'lessons') return renderLessons();
  if (tab === 'recs') return renderRecs();
  return renderWeek();
}
function paintPlain(...kids: Node[]) {
  document.body.className = 'bg-sun';
  mount(app, h('div', { class: 'ph sun' }, h('header', { class: 'hd' }, h('b', {}, COPY.talk.brand)),
    h('main', { class: 'in', id: 'main', 'aria-live': 'polite' }, ...kids)));
}

function currentWeek() { return S.weeks.find((w: any) => w.id === S.current) || null; }

function renderWeek() {
  const wk = currentWeek();
  const body: Node[] = [];
  let dock: Node[] | null = null;
  if (S.last_fix?.text) body.push(h('section', { class: 'fix' }, h('small', {}, C.lastFix), h('p', {}, S.last_fix.text)));
  if (!wk || !wk.task) {
    body.push(h('p', { class: 'big' }, C.noTask), btn(C.toLessons, '', () => { tab = 'lessons'; focusNext = true; render(); }));
    const s = shell([], body, null, true); return paint(s.look, s.main, s.nodes);
  }
  const task = wk.task, r = wk.record;
  body.push(h('h1', {}, task.question));
  if (task.hint) body.push(h('p', { class: 'hint' }, task.hint));
  body.push(h('p', { class: 'sub' }, C.due(task)));
  if (sentNote && r) body.push(h('p', { class: 'ok', role: 'status' }, sentNote));
  if (notice) body.push(noticeCard(task));            // always drawn: also after something was already sent
  const can = canRecord(task.media);
  const hideLink = !!notice && notice.code !== 'marked';   // the notice card has its own file button
  const pickLink = h('button', { type: 'button', class: 'link', onclick: () => pickFor(task), 'data-act': 'pick' }, C.pickFile);
  if (!r) {
    if (isInAppBrowser(navigator.userAgent)) body.push(inAppNotice());
    const st = steps(task); if (st) body.push(st);
    const recBtn = can ? btn(task.media === 'audio' ? C.recordAudio : C.record, '', () => void beginRecord(wk), { 'data-act': 'record' }) : btn(VI.pickFile, '', () => pickFor(task), { 'data-act': 'pick' });
    if (can) recBtn.prepend(dot());
    dock = [recBtn, h('small', {}, can ? C.recordNote : VI.noMicApi), can && !hideLink ? pickLink : null].filter(Boolean) as Node[];
  } else {
    body.push(sentBlock(wk));
    if (r.mark) body.push(...markBlock(r.mark));
    if (!r.mark && !r.locked) {
      const again = can ? btn(C.again, 'btn--o', () => { sentNote = ''; notice = null; void beginRecord(wk); }, { 'data-act': 'again' })
        : btn(VI.pickFile, 'btn--o', () => pickFor(task), { 'data-act': 'pick' });
      dock = [again, h('small', {}, can ? C.sentNote : VI.noMicApi), can && !hideLink ? pickLink : null].filter(Boolean) as Node[];
    }
  }
  const s = shell([], body, dock, true); paint(s.look, s.main, s.nodes);
}

function sentBlock(wk: any) {
  const r = wk.record;
  const when = kind === 'ielts' ? whenEn(r.sent_at) : whenVi(r.sent_at);
  return h('section', { class: 'sent', 'aria-label': C.sent },
    h('p', { class: 'chip' }, '✓ ' + C.sent, when ? ' · ' + when : '', r.duration_s ? ' · ' + clock(r.duration_s) : ''),
    r.media_url ? player(r.media_url, wk.task?.media === 'audio' ? 'audio' : 'video', C.sent) : null);
}

function markBlock(m: any): Node[] {
  const out: Node[] = [h('h2', { class: 'sec' }, C.marked)];
  if (m.good) out.push(h('section', { class: 'fix fix--good' }, h('small', {}, C.good), h('p', {}, m.good)));
  if (m.fix) out.push(h('section', { class: 'fix' }, h('small', {}, C.fix), h('p', {}, m.fix)));
  const facts: Node[] = [];
  if (m.level && C.level[m.level]) facts.push(h('p', { class: 'fact' }, C.levelLabel + ': ', h('b', {}, C.level[m.level])));
  if (Number.isInteger(m.correct10) && kind === 'ielts') facts.push(h('p', { class: 'fact' }, h('b', {}, C.correct(m.correct10))));
  if (m.weakest && C.weakest[m.weakest]) facts.push(h('p', { class: 'fact' }, C.weakestLabel + ': ', h('b', {}, C.weakest[m.weakest])));
  if (m.band) facts.push(h('p', { class: 'fact' }, C.band + ': ', h('b', {}, String(m.band))));
  if (facts.length) out.push(h('div', { class: 'facts' }, ...facts));
  return out;
}

function noticeCard(task: any) {
  const n = notice!;
  const title = n.code === 'denied' || n.code === 'nodevice' ? VI.permTitle : '';
  return h('section', { class: 'fix fix--warn', role: 'alert' },
    title ? h('small', {}, title) : null, h('p', {}, n.text),
    n.code === 'marked' ? null : h('div', { class: 'row' }, btn(VI.pickFile, 'btn--sm btn--o', () => pickFor(task), { 'data-act': 'pick-help' })));
}

/* ---------- lessons / recordings ---------- */
function renderLessons() {
  const body: Node[] = [h('h1', {}, C.lessonsTitle)];
  let any = false;
  for (const w of S.weeks) {
    const ls = (w.lessons || []);
    if (!ls.length) continue;
    any = true;
    body.push(h('h2', { class: 'sec' }, w.title));
    const list = h('ul', { class: 'cards' });
    for (const l of ls) {
      const ready = l.ready && l.pages?.length;
      const card = h('button', { type: 'button', class: 'card', disabled: !ready || null, 'data-lesson': '1',
        onclick: (e: Event) => ready && openViewer({ title: l.title, pages: l.pages, copy: C, opener: e.currentTarget as HTMLElement }) },
        h('span', { class: 'cover' }, ready ? h('img', { src: l.pages[0], alt: '', loading: 'lazy', draggable: 'false' }) : h('span', { class: 'cover__none' }, '…')),
        h('span', { class: 'card__t' }, h('b', {}, l.title), h('small', {}, ready ? C.slidesCount(l.pages.length) : C.notReady)));
      list.appendChild(h('li', {}, card));
    }
    body.push(list);
  }
  if (!any) body.push(h('p', { class: 'sub', role: 'status' }, C.noLessons));
  const s = shell([], body, null, true); paint(s.look, s.main, s.nodes);
}

function renderRecs() {
  const body: Node[] = [h('h1', {}, C.recsTitle)];
  const rows = S.weeks.filter((w: any) => w.record);
  if (!rows.length) body.push(h('p', { class: 'sub', role: 'status' }, C.noRecs));
  for (const w of rows) {
    const r = w.record;
    const when = kind === 'ielts' ? whenEn(r.sent_at) : whenVi(r.sent_at);
    const note = r.mark ? [r.mark.good, r.mark.fix].filter(Boolean) : [];
    body.push(h('section', { class: 'recrow' },
      h('h2', { class: 'sec' }, w.title),
      h('p', { class: 'sub' }, when + (r.duration_s ? ' · ' + clock(r.duration_s) : '')),
      r.media_url ? player(r.media_url, w.task?.media === 'audio' ? 'audio' : 'video', w.title) : null,
      h('div', { class: 'fix' }, h('small', {}, C.note),
        note.length ? note.map((t: string) => h('p', {}, t)) : h('p', { class: 'mut' }, C.notMarked))));
  }
  const s = shell([], body, null, true); paint(s.look, s.main, s.nodes);
}

/* ---------- record ---------- */
async function beginRecord(wk: any) {
  notice = null; recWeekId = wk.id;
  const task = wk.task;
  if (!canRecord(task.media)) { notice = { code: 'api', text: VI.noMicApi }; render(); return; }
  levels = new Array(28).fill(0);
  const mine = ++attempt; waitingPerm = true;
  mode = 'record'; focusNext = true;
  renderRecord(true);
  const preview = document.getElementById('preview') as HTMLVideoElement | null;
  const clockEl = () => document.getElementById('clock');
  const barEl = () => document.getElementById('bar') as HTMLElement | null;
  const live = document.getElementById('live');
  const got = await startCapture({
    media: task.media, maxSeconds: task.max_s, preview, cancelled: () => mine !== attempt,
    onTick: (s: number) => {
      const c = clockEl(); if (c) c.textContent = clock(s);
      const b = barEl(); if (b) b.style.width = Math.min(100, (s / task.max_s) * 100) + '%';
      const bw = document.getElementById('barwrap'); if (bw) bw.setAttribute('aria-valuenow', String(Math.round(s)));
    },
    onLevel: (l: number) => {
      levels.push(l); levels.shift();
      document.querySelectorAll<HTMLElement>('#wave u').forEach((u, i) => { u.style.height = Math.max(6, Math.min(76, 6 + levels[i] * 1.6)) + 'px'; });
    },
    onDone: (blob, seconds) => {
      if (mine !== attempt) return;
      cap = null; attempt++;
      const type = blob.type;
      const prob = fileProblem(task.media, type, blob.size);
      if (prob) { backToWeek(prob === 'big' ? { code: 'big', text: VI.tooBig } : { code: 'type', text: VI.wrongType }); return; }
      toReview(blob, seconds, 'bai-noi.' + extFor(type));
    },
    onError: (code: CaptureError) => {
      if (mine !== attempt) return;
      cap = null; waitingPerm = false; attempt++;
      const text = code === 'denied' ? VI.permHelp : code === 'nodevice' ? VI.noDevice : code === 'silent' ? VI.silent : code === 'empty' ? VI.empty : code === 'api' ? VI.noMicApi : VI.recErr;
      backToWeek({ code, text });
    },
  });
  if (mine !== attempt) { got?.cancel(); return; }   // the child left while the prompt was open
  cap = got;
  if (cap) setWaiting(false);
  if (cap && live) live.textContent = kind === 'ielts' ? 'Recording started' : 'Đang ghi';
}
/** Stop is pressed: stop for real, or (permission prompt still open) walk away: late answers are ignored and the tracks are closed at once. */
function stopOrLeave() {
  if (cap) { cap.stop(); return; }
  attempt++; waitingPerm = false; notice = null; mode = 'view'; tab = 'week'; focusNext = true; render();
}
function setWaiting(on: boolean) {
  waitingPerm = on;
  const w = document.getElementById('wait'); if (w) w.hidden = !on;
  const tag = document.getElementById('rectag'); if (tag) tag.hidden = on;
  const b = document.querySelector<HTMLElement>('[data-act=stop]'); if (b) b.lastChild!.textContent = on ? VI.permBack : C.stop;
}
function backToWeek(n: typeof notice) { notice = n; mode = 'view'; tab = 'week'; focusNext = true; render(); }

function renderRecord(first = false) {
  const wk = S.weeks.find((w: any) => w.id === recWeekId); const task = wk.task;
  const body: Node[] = [];
  if (task.media === 'video') {
    body.push(h('div', { class: 'vid vid--live' }, h('video', { id: 'preview', class: 'mirror', muted: true, playsinline: true, autoplay: true, 'aria-label': C.prep }),
      h('span', { class: 'tm', id: 'rectag', 'aria-hidden': 'true', hidden: waitingPerm }, '● REC')));
  }
  body.push(h('p', { class: 'sub center', id: 'wait', role: 'status', hidden: !waitingPerm }, VI.permWait));
  body.push(h('div', { class: 'clock', id: 'clock', 'aria-hidden': 'true' }, '0:00'));
  if (S.last_seconds) body.push(h('p', { class: 'sub center' }, C.lastTime(clock(S.last_seconds))));
  if (task.media === 'audio') body.push(h('div', { class: 'wave', id: 'wave', 'aria-hidden': 'true' }, ...levels.map(() => h('u', {}))));
  body.push(h('div', { class: 'bar', id: 'barwrap', role: 'progressbar', 'aria-label': C.brand, 'aria-valuemin': '0', 'aria-valuemax': String(task.max_s), 'aria-valuenow': '0' }, h('i', { id: 'bar' })));
  body.push(h('p', { class: 'sr-only', id: 'live', role: 'status', 'aria-live': 'polite' }, ''));
  const st = steps(task, false); if (st) body.push(st);
  const dock = [btn(waitingPerm ? VI.permBack : C.stop, '', afterGuard(stopOrLeave), { 'data-act': 'stop' }), h('small', {}, C.stopNote(clock(task.max_s)))];
  (dock[0] as HTMLElement).prepend(dot(true));
  const s = shell([], body, dock, false); paint(s.look, s.main, s.nodes);
  if (first) { const b = document.querySelector<HTMLElement>('[data-act=stop]'); b?.focus(); }
}

/* ---------- review + upload ---------- */
function toReview(blob: Blob, seconds: number, name: string) {
  if (rec) URL.revokeObjectURL(rec.url);
  rec = { blob, seconds, url: URL.createObjectURL(blob), name };
  status = ''; upload = null; mode = 'review'; focusNext = true; render();
}
function discard() {
  if (rec) { URL.revokeObjectURL(rec.url); rec = null; }
  upload = null; status = '';
}

function renderReview() {
  const wk = S.weeks.find((w: any) => w.id === recWeekId); const task = wk.task;
  const sending = !!upload;
  const prompt = S.last_fix?.text ? S.last_fix.text : '';
  const body: Node[] = [];
  const media = task.media === 'audio' ? 'audio' : (rec!.blob.type.startsWith('audio') ? 'audio' : 'video');
  body.push(h('div', { class: media === 'audio' ? 'player' : 'vid vid--rev' },
    media === 'audio' ? h('audio', { class: 'aud', controls: true, src: rec!.url, 'aria-label': C.review })
      : h('video', { class: 'vp', controls: true, playsinline: true, src: rec!.url, 'aria-label': C.review })));
  if (rec!.seconds) body.push(h('p', { class: 'sub' }, clock(rec!.seconds)));
  body.push(h('section', { class: 'fix' }, h('small', {}, C.review), prompt ? h('p', {}, prompt) : null));
  if (sending) {
    body.push(h('div', { class: 'up' }, h('p', { role: 'status', 'aria-live': 'polite', id: 'uptext' }, C.sending + ' ' + upload!.pct + '%'),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(upload!.pct), id: 'upbar' }, h('i', { style: 'width:' + upload!.pct + '%', id: 'upfill' }))));
  }
  body.push(h('p', { class: 'say', role: 'status', 'aria-live': 'polite', id: 'say' }, status));
  const dock = [
    btn(sending ? C.cancel : retrying ? C.resend : C.send, sending ? 'btn--o' : '', sending ? afterGuard(cancelUpload) : afterGuard(() => void sendNow()), { 'data-act': sending ? 'cancel' : 'send' }),
    sending ? null : btn(media === 'audio' ? C.retakeAudio : C.retake, 'btn--o', () => { discard(); retrying = false; mode = 'view'; tab = 'week'; const w = currentWeek(); if (w) void beginRecord(w); else render(); }, { 'data-act': 'retake' }),
    h('small', {}, media === 'audio' ? C.reviewNoteAudio : C.reviewNote),
  ].filter(Boolean) as Node[];
  const s = shell([], body, dock, false); paint(s.look, s.main, s.nodes);
}
function sayNow(text: string) { status = text; const el = document.getElementById('say'); if (el) el.textContent = text; }
function setPct(p: number) {
  if (upload) upload.pct = p;
  const t = document.getElementById('uptext'), f = document.getElementById('upfill') as HTMLElement | null, b = document.getElementById('upbar');
  if (t) t.textContent = C.sending + ' ' + p + '%'; if (f) f.style.width = p + '%'; if (b) b.setAttribute('aria-valuenow', String(p));
}
function cancelUpload() { if (upload) { upload.xhr.abort(); } }

async function sendNow() {
  if (!rec || upload) return;
  const wk = S.weeks.find((w: any) => w.id === recWeekId); const task = wk.task;
  const type = uploadType(rec.blob.type, rec.name);
  const prob = fileProblem(task.media, type, rec.blob.size);
  if (prob) { sayNow(prob === 'big' ? VI.tooBig : prob === 'empty' ? VI.empty : (task.media === 'audio' ? VI.wrongTypeAudio : VI.wrongType)); retrying = false; return; }
  const xhr = new XMLHttpRequest();
  upload = { xhr, pct: 0 }; sayNow(''); focusNext = false; render();
  const d = Math.max(0, Math.round(rec.seconds));
  xhr.open('POST', '/api/speaking/submit?week=' + encodeURIComponent(wk.id) + '&d=' + d);
  xhr.setRequestHeader('X-Speaking-Token', token);
  xhr.setRequestHeader('Content-Type', type);
  xhr.upload.onprogress = e => { if (e.lengthComputable) setPct(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
  const fail = (text: string) => { upload = null; retrying = true; focusNext = false; status = text; render(); };
  xhr.onerror = xhr.ontimeout = () => fail(VI.uploadLost);
  xhr.onabort = () => { upload = null; retrying = false; status = kind === 'ielts' ? 'Sending stopped. Your recording is still here.' : 'Đã dừng gửi. Bài của con vẫn còn đây.'; focusNext = false; render(); };
  xhr.onload = () => {
    let body: any = null; try { body = JSON.parse(xhr.responseText); } catch { body = null; }
    if (xhr.status === 200 && body?.ok) { return done(wk.id, body.record); }
    if (xhr.status === 409 && body?.error === 'already_marked') {
      discard(); upload = null; retrying = false; sentNote = ''; notice = { code: 'marked', text: body.message || VI.already };
      mode = 'view'; tab = 'week'; focusNext = true; void loadState(); return;
    }
    fail(body?.message ? String(body.message) : VI.uploadFail);
  };
  xhr.send(rec.blob);
}

function done(weekId: string, record: any) {
  const w = S.weeks.find((x: any) => x.id === weekId); if (w && record) w.record = record;
  S.last_seconds = rec?.seconds || S.last_seconds;
  discard(); retrying = false; notice = null; sentNote = VI.sentOk;
  mode = 'view'; tab = 'week'; focusNext = true; render();
  void loadState(true);     // fresh server view (record, marks, last fix)
}

/* ---------- file picker (always available) ---------- */
picker.addEventListener('change', () => {
  const file = picker.files?.[0]; picker.value = '';
  if (!file || !S) return;
  const wk = currentWeek(); if (!wk?.task) return;
  recWeekId = wk.id;
  const type = uploadType(file.type, file.name);
  const prob = fileProblem(wk.task.media, type, file.size);
  if (prob) { backToWeek({ code: prob === 'big' ? 'big' : 'type', text: prob === 'big' ? VI.tooBig : prob === 'empty' ? VI.empty : (wk.task.media === 'audio' ? VI.wrongTypeAudio : VI.wrongType) }); return; }
  const blob = file.type ? file : new Blob([file], { type });
  toReview(blob, 0, file.name || 'bai-noi');
  // Read the real length once the browser knows it.
  const probe = document.createElement(wk.task.media === 'audio' ? 'audio' : 'video');
  probe.preload = 'metadata';
  probe.onloadedmetadata = () => { if (rec && Number.isFinite(probe.duration)) { rec.seconds = Math.round(probe.duration); if (mode === 'review' && !upload) { focusNext = false; render(); } } };
  probe.src = rec!.url;
});

/* ---------- leaving with an unsent recording ---------- */
window.addEventListener('beforeunload', e => { if (rec || mode === 'record') { e.preventDefault(); e.returnValue = C.leaveAsk; } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && mode === 'view' && !document.documentElement.classList.contains('vw-open') && Date.now() - loadedAt > 60000) void loadState(true);
});

/* ---------- start ---------- */
(function boot() {
  const fromHash = location.hash ? tokenFromHash(location.hash) : '';
  if (location.hash && location.hash.length > 1 && !fromHash) { render(); return setFatal('', VI.linkInvalid); }
  let stored = ''; try { stored = localStorage.getItem(TOKEN_KEY) || ''; } catch { stored = ''; }
  token = fromHash || tokenFromHash(stored);
  if (!token) return setFatal('', VI.noToken);
  if (fromHash) { try { localStorage.setItem(TOKEN_KEY, token); } catch { /* private mode: the hash still works */ } }
  render();
  void loadState();
})();
