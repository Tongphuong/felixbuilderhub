// Child page /bai-noi/ (SPK-HW spec 5). One static page, all client-side. The token lives in the URL fragment, is saved
// in localStorage and sent only as the X-Speaking-Token header to our own API. No third-party anything.
// Server text is only ever placed with textContent (see ./speaking/dom.ts): never innerHTML.
import { h, icon, mount } from './speaking/dom';
import { canRecord, startCapture, type Capture, type CaptureError } from './speaking/capture';
import { openViewer } from './speaking/viewer';
import { COPY, VI, copyFor } from '../lib/speaking/copy.mjs';
import { MAX_TRIES, bestTry, checkRows, clock, dayVi, extFor, fileProblem, highlight, isInAppBrowser, latestTry, loopScreen, newlyMet, resultHeadline, spokenLength, tokenFromHash, tryByN, uploadType, whenVi } from '../lib/speaking/format.mjs';

const TOKEN_KEY = 'spk_token_v1';
const app = document.getElementById('app') as HTMLElement;

type Mode = 'boot' | 'view' | 'record' | 'review' | 'checking' | 'net' | 'problem' | 'fatal';
type Screen = 'home' | 'task' | 'lessons' | 'recs' | 'words' | 'replay';
let token = '';
let S: any = null;              // the last good /state answer
let kind: 'talk' | 'ielts' = 'talk';
let C: any = copyFor('talk');
let mode: Mode = 'boot';
let screen: Screen = 'home';
let fatal: { title: string; text: string; retry?: boolean } | null = null;
let notice: { code: 'marked'; text: string } | null = null;
let problem: { code: CaptureError | 'type' | 'big'; text: string } | null = null;
let attempt = 0;               // bumped whenever a recording attempt ends or is abandoned, so late answers can be ignored
let waitingPerm = false;       // the browser permission prompt is still open
let loadedAt = 0;
let focusNext = true;
let sentNote = '';
// recording / review
let cap: Capture | null = null;
let rec: { blob: Blob; seconds: number; url: string; name: string; sound?: Blob; file?: boolean } | null = null;
let upload: { xhr: XMLHttpRequest; pct: number } | null = null;
let status = '';                // live-region text on review
let levels: number[] = new Array(22).fill(0);
let recWeekId = '';
let retrying = false;
// the redo loop (SPK-LOOP spec 4-5): what is still waiting for the machine, and where "Gửi lại" picks up
let pend: { weekId: string; n: number; sound?: Blob; lost?: boolean } | null = null;   // lost: a reload took the sound copy
let net: { step: 'submit' | 'check' | 'wrong'; text: string; before: number } | null = null;
let checkRun = 0, slowTimer = 0;
let sheet = false;             // "Máy nghe sai à?"
let checkedNow = false;        // this visit's check or file send ended the week (wording of the end screen)
let sentFile = false;
const SLOW_MS = 25000;
const AGAIN_MS = 3000;
const BUSY_TRIES = 5;
const TAKEOVER_MS = 180000;          // the server's claim on a try goes stale after this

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
  if (mode !== 'view' || sheet) return false;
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
function lnk(label: string, onclick: () => void, extra: Record<string, any> = {}) {
  return h('button', { type: 'button', class: 'link', onclick, ...extra }, label);
}
function go(to: Screen) { screen = to; mode = 'view'; sheet = false; problem = null; focusNext = true; render(); }
function goHome() { notice = null; sentNote = ''; go('home'); }

function player(url: string, media: string, label: string, big = false) {
  const note = h('p', { class: 'perr', role: 'alert', hidden: true }, VI.cantPlay);
  const onerror = () => { note.hidden = false; };
  if (media === 'audio') return h('div', { class: 'player' }, h('audio', { class: 'aud', controls: true, preload: 'metadata', src: url, 'aria-label': label, onerror }), note);
  const video = h('video', { class: 'vp', playsinline: true, preload: 'metadata', src: url, 'aria-label': label, onerror }) as HTMLVideoElement;
  const play = h('button', { type: 'button', class: 'play', 'aria-label': 'Xem lại', onclick: () => { video.controls = true; void video.play()?.catch?.(() => {}); } }, icon('play'));
  video.addEventListener('play', () => { play.hidden = true; video.controls = true; });
  return h('div', { class: 'player' }, h('div', { class: 'cam' + (big ? ' cam--big' : '') }, video, play), note);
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
  return h('section', { class: 'note note--warn', 'aria-labelledby': 'inapp-t' },
    h('p', { class: 'lab', id: 'inapp-t' }, VI.inAppTitle), h('p', {}, VI.inAppText),
    h('div', { class: 'row-b' },
      btn(VI.copyLink, 'btn--sm', async () => { const ok = await copyText(location.href); msg.textContent = ok ? VI.copied : location.href; }), msg));
}

/* ---------- the pieces of the approved pictures ---------- */
/** One line per thing to achieve. state: 'none' (empty circle), or the judged rows with a tick or an amber cross. */
function ckList(rubric: any[], cls = '') {
  return h('div', { class: 'cks ' + cls }, checkRows(rubric, null).map((r: any) => h('div', { class: 'ck' }, h('i', { 'aria-hidden': 'true' }), h('p', {}, r.label))));
}
function resList(rubric: any[], t: any) {
  return h('ul', { class: 'reslist' }, checkRows(rubric, t).map((r: any) => h('li', { class: 'res' },
    h('span', { class: 'dot ' + (r.met ? 'ok' : 'no'), 'aria-hidden': 'true' }, icon(r.met ? 'ok' : 'no')),
    h('p', {}, h('span', { class: 'sr-only' }, r.met ? 'Đạt: ' : 'Chưa đạt: '), r.label))));
}
function meter(rubric: any[], t: any) {
  const met = checkRows(rubric, t).filter((r: any) => r.met).length;
  return h('div', { class: 'meter', 'aria-hidden': 'true' }, rubric.map((_: any, i: number) => h('b', { class: i < met ? '' : 'off' })));
}
function fixCard(fix: any) {
  if (!fix?.en) return null;
  const at = String(fix.en).indexOf(': ');
  return h('section', { class: 'fixbox' }, h('p', { class: 'lab' }, 'Sửa một chỗ thôi'),
    h('p', { class: 'big' }, at > 0 ? [fix.en.slice(0, at + 2), h('em', {}, fix.en.slice(at + 2))] : fix.en),
    h('p', { class: 'hint' }, fix.vi),
    fix.unclear ? h('p', { class: 'hint' }, 'Máy chưa nghe rõ. Con nói to và gần máy hơn nhé.') : null);
}
function transcriptBox(t: any, label = 'Máy nghe được') {
  const text = String(t?.transcript || '').trim();
  return h('section', { class: 'tr' }, h('p', { class: 'lab' }, label),
    h('p', { lang: text ? 'en' : 'vi' }, text ? highlight(text, t.checks).map((p: any) => p.mark ? h('mark', {}, p.text) : p.text) : 'Máy chưa nghe được chữ nào.'));
}

/* ---------- shell ---------- */
interface Shell { title?: string; back?: () => void; right?: string; wide?: 'hub' | 'rc'; }
/** The top bar, the scrolling screen and its bottom buttons. Phones: the title and back arrow sit in the top bar.
 *  Laptops: the top bar always shows the brand, and the back arrow moves into the page (.crumb). */
function shell(o: Shell, body: Node[], foot: Node[] | null = null, extra: Node | null = null) {
  const name = S?.student?.name || '';
  const left = o.back ? h('button', { type: 'button', class: 'brand back m', onclick: o.back }, icon('back'), h('span', {}, o.title || '')) : h('b', { class: 'brand m' }, o.title || C.brand);
  const header = h('header', { class: 'top' }, left, h('b', { class: 'brand d' }, C.brand),
    h('span', { class: 'who m' }, o.right ?? (o.back && kind === 'ielts' ? name + ' · ' + C.brand : name)), h('span', { class: 'who d' }, name));
  const crumb = o.back && o.wide !== 'rc' ? h('button', { type: 'button', class: 'crumb', onclick: o.back }, icon('back'), h('span', {}, o.title || '')) : null;
  const main = h('main', { class: 'in' + (o.wide ? ' in--' + o.wide : ''), id: 'main', tabindex: '-1' }, crumb, ...body,
    foot?.length ? h('div', { class: 'foot' }, ...foot) : null);
  paint(main, extra ? [header, main, extra] : [header, main]);
}

/** A fast double tap must not land its second tap on the button that appears in the same spot (Stop after Record, Send after Stop,
 *  Cancel after Send). Presses on those buttons are ignored for the first 700 ms after the screen changed. Not `disabled`: focus
 *  stays and Enter key-repeat is covered too. */
const TAP_GUARD_MS = 700;
let shownAt = 0, shownKey = '';
const tooSoon = () => performance.now() - shownAt < TAP_GUARD_MS;
const afterGuard = (fn: () => void) => () => { if (tooSoon()) return; fn(); };

function paint(main: HTMLElement, nodes: Node[]) {
  const key = mode + ':' + screen + (upload ? ':up' : '');
  if (key !== shownKey) { shownKey = key; shownAt = performance.now(); }
  mount(app, h('div', { class: 'ph' }, ...nodes));
  if (focusNext) { focusNext = false; try { (document.querySelector<HTMLElement>('.sheet button') || main).focus({ preventScroll: true }); } catch { /* ignore */ } window.scrollTo(0, 0); }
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
  if (mode === 'checking') return renderChecking();
  if (mode === 'net') return renderNet();
  if (mode === 'problem') return renderProblem();
  if (screen === 'lessons') return renderLessons();
  if (screen === 'recs') return renderRecs();
  if (screen === 'words') return renderWords();
  if (screen === 'replay') return renderReplay();
  if (screen === 'task') return renderTask();
  return renderHome();
}
function paintPlain(...kids: Node[]) {
  mount(app, h('div', { class: 'ph' }, h('header', { class: 'top' }, h('b', { class: 'brand' }, COPY.talk.brand)),
    h('main', { class: 'in', id: 'main', 'aria-live': 'polite' }, ...kids)));
}

function currentWeek() { return S.weeks.find((w: any) => w.id === S.current) || null; }
function weekById(id: string) { return S.weeks.find((w: any) => w.id === id) || null; }
const rubricOf = (wk: any): any[] => wk?.task?.rubric || [];
const isLoopWeek = (wk: any) => rubricOf(wk).length > 0;
const mediaName = (task: any) => task?.media === 'audio' ? 'Ghi âm' : 'Quay video';

/* ---------- 1. home ---------- */
function weekCard(wk: any) {
  if (!wk?.task) return h('section', { class: 'week' }, h('p', { class: 'big' }, C.noTask), btn(C.toLessons, '', () => go('lessons')));
  const task = wk.task, r = wk.record, loop = r?.loop, tries = loop?.tries?.length || 0;
  const ended = !!loop && loop.state !== 'open';
  const due = dayVi(task.due);
  const kick = r?.mark ? 'Coach Felix đã chấm bài của con' : ended ? 'Bài tuần này · đã xong' : r && !loop && !isLoopWeek(wk) ? 'Bài tuần này · đã gửi' : 'Bài tuần này' + (due ? ' · nộp trước ' + due : '');
  const sub = loop && !ended ? 'Con đã gửi ' + tries + ' / ' + MAX_TRIES + ' lượt'
    : isLoopWeek(wk) ? mediaName(task) + ' · ' + rubricOf(wk).length + ' điều cần đạt · tối đa ' + MAX_TRIES + ' lượt'
    : mediaName(task) + ' · tối đa ' + spokenLength(task.max_s);
  const label = r?.mark ? 'Xem nhận xét' : ended || (r && !loop && !isLoopWeek(wk)) ? 'Xem bài' : loop ? 'Làm tiếp' : 'Làm bài';
  return h('section', { class: 'week' }, h('p', { class: 'kick' }, kick), h('h1', {}, task.question), h('p', { class: 'sub' }, sub),
    btn(label, '', () => go('task'), { 'data-act': 'open-week' }));
}
function renderHome() {
  const wk = currentWeek();
  const rowBtn = (label: string, to: Screen) => h('button', { type: 'button', class: 'row', onclick: () => go(to) }, h('b', {}, label), icon('go'));
  const later = (name: string, what: string) => h('div', { class: 'later' }, h('div', {}, h('b', {}, name), h('span', {}, what)), h('i', {}, 'Sắp có'));
  const left = h('div', {}, h('p', { class: 'hi' }, 'Chào ' + (S.student?.name || '') + '.'),
    isInAppBrowser(navigator.userAgent) ? inAppNotice() : null,
    weekCard(wk),
    S.last_fix?.text ? h('section', { class: 'note lastfix' }, h('p', { class: 'lab' }, C.lastFix), h('p', {}, S.last_fix.text)) : null);
  const rightCol = h('div', {}, h('p', { class: 'lab d' }, 'Của con'), rowBtn(C.tabs.lessons, 'lessons'), rowBtn(C.tabs.recs, 'recs'),
    h('p', { class: 'lab d sp' }, 'Sẽ có sau'),
    h('div', { class: 'laters' }, later('Luyện nói', 'Thêm câu hỏi để tập nói'), later('Tiến bộ của con', 'So lượt đầu và lượt cuối'), later('Thư viện', 'Truyện để đọc')));
  shell({ wide: 'hub' }, [left, rightCol]);
}

/* ---------- 2. this week's task (also: a week without a rubric, before and after sending) ---------- */
function renderTask() {
  const wk = currentWeek();
  if (!wk?.task) return renderHome();
  const task = wk.task, r = wk.record;
  if (r?.loop) return renderLoop(wk);
  const loopWeek = isLoopWeek(wk);
  const body: Node[] = [h('h1', {}, task.question),
    h('p', { class: 'sub' }, loopWeek ? (task.media === 'audio' ? 'Thu âm' : 'Quay video') + ' trả lời bằng tiếng Anh. Con có tối đa ' + MAX_TRIES + ' lượt.' : C.due(task))];
  if (task.hint) body.push(h('p', { class: 'hint' }, task.hint));
  if (sentNote && r) body.push(h('p', { class: 'ok', role: 'status' }, sentNote));
  if (!r && isInAppBrowser(navigator.userAgent)) body.push(inAppNotice());
  if (notice) body.push(h('section', { class: 'note note--warn', role: 'alert' }, h('p', {}, notice.text)));
  const lessons = (wk.lessons || []);
  if (!r && lessons.length) body.push(h('p', { class: 'lab sl' }, 'Slide bài học'), h('div', { class: 'slides' }, lessons.map((l: any) => {
    const ready = l.ready && l.pages?.length;
    return h('button', { type: 'button', class: 'slide', disabled: !ready || null,
      onclick: (e: Event) => ready && openViewer({ title: l.title, pages: l.pages, copy: C, opener: e.currentTarget as HTMLElement }) },
      h('b', {}, l.title), h('span', {}, ready ? C.slidesCount(l.pages.length) : C.notReady));
  })));
  if (!r && loopWeek) body.push(h('section', { class: 'panel' }, h('p', { class: 'lab' }, rubricOf(wk).length + ' điều cần đạt'), ckList(rubricOf(wk))));
  if (!r && !loopWeek) { const st = steps(task); if (st) body.push(st); }
  if (r) { body.push(sentBlock(wk)); if (r.mark) body.push(...markBlock(r.mark)); }
  const can = canRecord(task.media);
  const pick = task.media === 'audio' ? C.pickAudio : C.pickFile;
  const pickLink = lnk(pick, () => pickFor(task), { 'data-act': 'pick' });
  let foot: Node[] | null = null;
  if (!r) {
    foot = can ? [btn(task.media === 'audio' ? C.recordAudio : C.record, '', () => void beginRecord(wk), { 'data-act': 'record' }), pickLink]
      : [h('p', { class: 'small' }, VI.noMicApi), btn(pick, '', () => pickFor(task), { 'data-act': 'pick' }), lnk('Về trang chính', goHome)];
  } else if (!r.mark && !r.locked) {
    foot = can ? [btn(C.again, 'btn--o', () => { sentNote = ''; notice = null; void beginRecord(wk); }, { 'data-act': 'again' }), pickLink]
      : [h('p', { class: 'small' }, VI.noMicApi), btn(pick, 'btn--o', () => pickFor(task), { 'data-act': 'pick' })];
  }
  shell({ title: C.tabs.week, back: goHome }, body, foot);
}

function sentBlock(wk: any) {
  const r = wk.record;
  const when = whenVi(r.sent_at);
  return h('section', { class: 'sent', 'aria-label': C.sent },
    h('p', { class: 'chip' }, '✓ ' + C.sent, when ? ' · ' + when : '', r.duration_s ? ' · ' + clock(r.duration_s) : ''),
    r.media_url ? player(r.media_url, wk.task?.media === 'audio' ? 'audio' : 'video', C.sent) : null);
}

function markBlock(m: any): Node[] {
  const out: Node[] = [h('h2', { class: 'sec' }, C.marked)];
  if (m.good) out.push(h('section', { class: 'note note--good' }, h('p', { class: 'lab' }, C.good), h('p', {}, m.good)));
  if (m.fix) out.push(h('section', { class: 'note note--next' }, h('p', { class: 'lab' }, C.fix), h('p', {}, m.fix)));
  const facts: Node[] = [];
  if (m.level && C.level[m.level]) facts.push(h('p', { class: 'fact' }, C.levelLabel + ': ', h('b', {}, C.level[m.level])));
  if (Number.isInteger(m.correct10) && kind === 'ielts') facts.push(h('p', { class: 'fact' }, h('b', {}, C.correct(m.correct10))));
  if (m.weakest && C.weakest[m.weakest]) facts.push(h('p', { class: 'fact' }, C.weakestLabel + ': ', h('b', {}, C.weakest[m.weakest])));
  if (m.band) facts.push(h('p', { class: 'fact' }, C.band + ': ', h('b', {}, String(m.band))));
  if (facts.length) out.push(h('div', { class: 'facts' }, ...facts));
  return out;
}

/* ---------- 6-9 and B: where a redo loop stands ---------- */
function renderLoop(wk: any) {
  const at = loopScreen(wk.record.loop);
  if (at === 'done') return renderDone(wk);
  if (at === 'help') return renderHelp(wk);
  if (at === 'stopped') return renderStopped(wk);
  if (at === 'pending') return renderPending(wk);
  if (latestTry(wk.record.loop).status === 'check_failed') return renderUnheard(wk);
  return renderResult(wk);
}
/** The machine could not hear the latest try, but the week is still open: record again. */
function renderUnheard(wk: any) {
  const loop = wk.record.loop, t = latestTry(loop), task = wk.task;
  const again = canRecord(task.media) ? btn(t.n >= MAX_TRIES - 1 ? 'Thử lại · lượt cuối' : 'Thử lại', '', afterGuard(() => void beginRecord(wk)), { 'data-act': 'again' })
    : btn(task.media === 'audio' ? C.pickAudio : C.pickFile, '', () => pickFor(task), { 'data-act': 'pick' });
  badgePage('send', 'Máy chưa nghe được lượt này.', 'Con quay lại nhé.',
    [again, ...(loop.tries.some((x: any) => x.status === 'checked') ? [wordsLink()] : []), lnk('Về trang chính', goHome)]);
}
function renderResult(wk: any) {
  const loop = wk.record.loop, rubric = rubricOf(wk), t = latestTry(loop), prev = tryByN(loop, t.n - 1);
  const task = wk.task, can = canRecord(task.media);
  const back = h('button', { type: 'button', class: 'crumb', onclick: goHome }, icon('back'), h('span', {}, 'Lượt ' + t.n + ' / ' + MAX_TRIES + ' · ' + clock(t.duration_s)));
  const head = h('div', { class: 'rc-head' }, back, h('h1', {}, resultHeadline(rubric, prev, t)), meter(rubric, t),
    t.status === 'checked' ? resList(rubric, t) : null, fixCard(t.fix));
  const url = t.media_url || wk.record.media_url;
  const media = h('div', { class: 'rc-media' }, h('p', { class: 'q' }, task.question), url ? player(url, task.media, 'Bài lượt ' + t.n, true) : null);
  const again = can ? btn(t.n >= MAX_TRIES - 1 ? 'Thử lại · lượt cuối' : 'Thử lại', '', afterGuard(() => void beginRecord(wk)), { 'data-act': 'again' })
    : h('p', { class: 'small' }, VI.noMicApi);
  const foot = h('div', { class: 'rc-foot foot' }, again,
    can ? null : btn(task.media === 'audio' ? C.pickAudio : C.pickFile, '', () => pickFor(task), { 'data-act': 'pick' }),
    lnk('Máy nghe sai? Gửi cho Coach Felix', () => { sheet = true; focusNext = true; render(); }, { 'data-act': 'wrong' }));
  const close = () => { sheet = false; focusNext = true; render(); };
  const dialog = sheet ? h('div', { class: 'dim', onclick: (e: Event) => { if (e.target === e.currentTarget) close(); }, onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sheet-t' },
      h('h2', { id: 'sheet-t' }, 'Máy nghe sai à?'),
      h('p', { class: 'sub' }, 'Coach Felix sẽ tự nghe lượt này. Bài tuần này sẽ dừng ở đây, con không cần quay thêm.'),
      btn('Gửi cho Coach Felix', '', () => void heardWrong(wk.id), { 'data-act': 'confirm-wrong' }),
      btn('Không, con thử lại', 'btn--o', () => { sheet = false; void beginRecord(wk); }, { 'data-act': 'no-retry' }))) : null;
  shell({ title: 'Lượt ' + t.n + ' / ' + MAX_TRIES, back: goHome, right: clock(t.duration_s), wide: 'rc' }, [head, media, transcriptBox(t), foot], null, dialog);
}
/** A try that reached us but was never judged (the page was closed or the network fell in between). */
function renderPending(wk: any) {
  const t = latestTry(wk.record.loop);
  const held = pend?.weekId === wk.id && pend?.n === t.n ? pend : null;
  // A video check with no sound copy must always say reason=reload, or the week would close.
  const run = () => { pend = { weekId: wk.id, n: t.n, sound: held?.sound, lost: wk.task.media === 'video' && !held?.sound }; recWeekId = wk.id; void runCheck(); };
  // A video whose sound copy went with a reload can never be heard: tell the server at once, so the child can record again.
  if (wk.task.media === 'video' && !held) { queueMicrotask(() => { if (mode === 'view' && screen === 'task') run(); }); return; }
  badgePage('send', 'Bài của con đã gửi lên.', 'Máy chưa nghe xong bài này. Con bấm nút dưới để máy nghe nhé.',
    [btn('Cho máy nghe', '', run, { 'data-act': 'check' }), lnk('Về trang chính', goHome)]);
}
function badgePage(ic: string, head: string, text: string, foot: Node[], more: Node[] = [], tone = 'soft') {
  shell({}, [h('div', { class: 'badge badge--' + tone, 'aria-hidden': 'true' }, icon(ic)), h('h1', { class: 'mid' }, head), h('p', { class: 'sub mid' }, text), ...more], foot);
}
const wordsLink = () => lnk('Xem lại lời con nói', () => go('words'), { 'data-act': 'words' });
function renderDone(wk: any) {
  const loop = wk.record.loop, rubric = rubricOf(wk), best = bestTry(loop), first = tryByN(loop, loop.first || 1);
  const more: Node[] = [meter(rubric, best), resList(rubric, best)];
  const gained = first && best && first.n !== best.n && first.checks ? newlyMet(rubric, first, best) : [];
  if (gained.length) more.push(h('section', { class: 'note' }, h('p', { class: 'lab' }, 'So với lượt 1'), h('p', {}, 'Con đã làm thêm được: ' + gained.join('; ') + '.')));
  if (wk.record.mark) more.push(...markBlock(wk.record.mark));
  badgePage('ok', 'Xong bài tuần này!', 'Con đã đạt cả ' + rubric.length + ' điều. Bài đã tới Coach Felix.', [btn('Về trang chính', '', goHome), wordsLink()], more, 'done');
}
function renderHelp(wk: any) {
  const loop = wk.record.loop, rubric = rubricOf(wk), best = bestTry(loop);
  const judged = best?.status === 'checked';
  const met = judged ? checkRows(rubric, best).filter((r: any) => r.met) : [];
  const more: Node[] = judged ? [h('p', { class: 'lab sl' }, met.length ? 'Lượt tốt nhất: được ' + met.length + ' trên ' + rubric.length : 'Coach Felix sẽ giúp con phần còn lại.'), meter(rubric, best), resList(rubric, best)] : [];
  if (met.length) more.push(h('section', { class: 'note' }, h('p', {}, 'Tuần này con đã làm được: ' + met.map((r: any) => r.label).join('; ') + '.')));
  if (wk.record.mark) more.push(...markBlock(wk.record.mark));
  // Coach Felix may mark before the three tries are used (that ends the week too): never claim three then.
  const all = loop.tries.length >= MAX_TRIES;
  const head = all ? 'Con đã cố gắng đủ ' + MAX_TRIES + ' lượt.' : 'Bài tuần này đã xong.';
  const text = !all ? 'Coach Felix đã nhận bài của con.'
    : 'Lượt tốt nhất đã tới Coach Felix.' + (judged && !met.length ? '' : ' Thầy sẽ nghe và chỉ con phần còn lại.');   // nothing met: the line below says it
  badgePage('send', head, text, [btn('Về trang chính', '', goHome), ...(judged ? [wordsLink()] : [])], more);
}
/** B: the week is over without a machine result ("Máy nghe sai", the machine failed, or a chosen video). */
function renderStopped(wk: any) {
  const state = wk?.record?.loop?.state;
  const text = state === 'heard_wrong' ? 'Coach Felix sẽ tự nghe bài này. Con không cần quay thêm.'
    : sentFile ? 'Thầy sẽ tự xem video này. Máy không kiểm tra video có sẵn.'
    : (checkedNow ? 'Hôm nay máy' : 'Máy') + ' chưa nghe được bài. Không phải lỗi của con. Thầy sẽ tự nghe.';
  const more = wk?.record?.mark ? markBlock(wk.record.mark) : [];
  const foot = [btn('Về trang chính', '', goHome)];
  if (wk?.record?.media_url) foot.push(lnk(wk.task?.media === 'audio' ? 'Nghe lại bài' : 'Xem lại video', () => { recWeekId = wk.id; go('replay'); }, { 'data-act': 'replay' }));
  badgePage('send', 'Bài của con đã tới Coach Felix.', text, foot, more);
}
function renderReplay() {
  const wk = weekById(recWeekId);
  if (!wk?.record?.media_url) return renderHome();
  shell({ title: C.tabs.week, back: () => go('task') }, [player(wk.record.media_url, wk.task?.media === 'audio' ? 'audio' : 'video', wk.title)],
    [btn('Về trang chính', '', goHome)]);
}
function renderWords() {
  const wk = currentWeek();
  const tries = (wk?.record?.loop?.tries || []).filter((t: any) => t.status === 'checked');
  shell({ title: C.tabs.week, back: () => go('task') }, [h('h1', {}, 'Lời con đã nói'),
    ...tries.map((t: any) => transcriptBox(t, 'Lượt ' + t.n + ' · ' + clock(t.duration_s)))], [btn('Về trang chính', '', goHome)]);
}

/* ---------- 5 and C: waiting for the machine, or for the network ---------- */
function renderChecking() {
  const wk = weekById(recWeekId), n = pend?.n || 1, count = rubricOf(wk).length;
  const step = (cls: string, mark: Node | null, text: string) => h('li', { class: cls }, h('span', { class: 'mk', 'aria-hidden': 'true' }, mark), text);
  shell({ title: 'Lượt ' + n + ' / ' + MAX_TRIES }, [h('div', { class: 'wait', role: 'status' }, h('div', { class: 'spin', 'aria-hidden': 'true' }),
    h('h1', {}, 'Máy đang nghe bài của con'), h('p', { class: 'sub' }, 'Khoảng 15 giây thôi.'),
    h('ul', { class: 'jobs' }, step('done', icon('ok') as Node, 'Đã nhận bài'), step('now', h('em', {}), 'Đang chép lại lời con nói'), step('', h('em', { class: 'o' }), 'Xem ' + count + ' điều cần đạt')))],
    [lnk('Chờ lâu quá? Gửi cho Coach Felix', tooSlow, { id: 'slow', 'data-act': 'slow', hidden: true })]);
  const slow = document.getElementById('slow'); if (slow && slowDue) slow.hidden = false;
}
function renderNet() {
  const wk = weekById(recWeekId), audio = wk?.task?.media === 'audio';
  const thing = audio ? 'Bài ghi' : 'Video';
  const text = net!.step === 'submit' ? thing + ' vẫn còn trên máy của con, chưa gửi đi. Có mạng lại thì con bấm Gửi lại nhé. Đừng đóng trang này.'
    : 'Bài của con đã lên rồi, chỉ còn chờ máy nghe. Có mạng lại thì con bấm Gửi lại nhé. Đừng đóng trang này.';
  const foot: Node[] = [btn('Gửi lại', '', afterGuard(() => void resume()), { 'data-act': 'resend' })];
  if (net!.step === 'submit' && rec) foot.push(lnk(audio ? 'Nghe lại bài' : 'Xem lại video', () => { mode = 'review'; focusNext = true; render(); }, { 'data-act': 'replay' }));
  else foot.push(lnk('Về trang chính', goHome));
  badgePage('off', net!.text || 'Mạng đang mất.', text, foot, [], 'warn');
}

/* ---------- E: the camera, the microphone or the file did not work ---------- */
function toProblem(code: NonNullable<typeof problem>['code'], text: string) { problem = { code, text }; mode = 'problem'; screen = 'task'; focusNext = true; render(); }
function renderProblem() {
  const wk = currentWeek(); if (!wk?.task) return renderHome();
  const task = wk.task, audio = task.media === 'audio', p = problem!;
  const device = audio ? 'micro' : 'camera và micro';
  const head = p.code === 'denied' ? 'Máy chưa cho dùng ' + device + '.' : p.code === 'nodevice' ? 'Máy không thấy ' + device + '.' : p.code === 'type' || p.code === 'big' ? 'File này chưa gửi được.' : p.code === 'api' ? 'Máy này chưa quay trực tiếp được.' : 'Chưa ghi được.';
  const pick = audio ? C.pickAudio : C.pickFile;
  const again = btn(VI.retry, '', () => void beginRecord(wk), { 'data-act': 'retry' });
  const choose = (cls: string) => btn(pick, cls, () => pickFor(task), { 'data-act': 'pick-help' });
  const fileFirst = p.code === 'type' || p.code === 'big' || p.code === 'api' || !canRecord(task.media);
  const foot: Node[] = fileFirst ? [choose(''), ...(p.code !== 'api' && canRecord(task.media) ? [btn(audio ? C.recordAudio : C.record, 'btn--o', () => void beginRecord(wk), { 'data-act': 'retry' })] : [])]
    : [again, choose('btn--o')];
  foot.push(lnk('Về trang chính', goHome));
  shell({}, [h('div', { class: 'badge badge--warn', 'aria-hidden': 'true' }, icon(audio ? 'mic' : 'cam')), h('h1', { class: 'mid' }, head), h('p', { class: 'sub mid', role: 'alert' }, p.text),
    isInAppBrowser(navigator.userAgent) ? inAppNotice() : h('span', {})], foot);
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
  shell({ title: C.tabs.lessons, back: goHome }, body);
}

function renderRecs() {
  const body: Node[] = [h('h1', {}, C.recsTitle)];
  const rows = S.weeks.filter((w: any) => w.record);
  if (!rows.length) body.push(h('p', { class: 'sub', role: 'status' }, C.noRecs));
  for (const w of rows) {
    const r = w.record;
    const note = r.mark ? [r.mark.good, r.mark.fix].filter(Boolean) : [];
    body.push(h('section', { class: 'recrow' },
      h('h2', { class: 'sec' }, w.title),
      h('p', { class: 'sub' }, whenVi(r.sent_at) + (r.duration_s ? ' · ' + clock(r.duration_s) : '')),
      r.media_url ? player(r.media_url, w.task?.media === 'audio' ? 'audio' : 'video', w.title) : null,
      h('div', { class: 'note' }, h('p', { class: 'lab' }, C.note),
        note.length ? note.map((t: string) => h('p', {}, t)) : h('p', { class: 'mut' }, C.notMarked))));
  }
  shell({ title: C.tabs.recs, back: goHome }, body);
}

/* ---------- record ---------- */
async function beginRecord(wk: any) {
  notice = null; problem = null; sheet = false; recWeekId = wk.id; screen = 'task';
  const task = wk.task;
  if (!canRecord(task.media)) { toProblem('api', VI.noMicApi); return; }
  levels = new Array(22).fill(0);
  const mine = ++attempt; waitingPerm = true;
  mode = 'record'; focusNext = true;
  renderRecord(true);
  const preview = document.getElementById('preview') as HTMLVideoElement | null;
  const clockEl = () => document.getElementById('clock');
  const barEl = () => document.getElementById('bar') as HTMLElement | null;
  const live = document.getElementById('live');
  const got = await startCapture({
    media: task.media, maxSeconds: task.max_s, preview, soundCopy: !!task.rubric?.length, cancelled: () => mine !== attempt,
    onTick: (s: number) => {
      const c = clockEl(); if (c) c.textContent = clock(s);
      const b = barEl(); if (b) b.style.width = Math.min(100, (s / task.max_s) * 100) + '%';
      const bw = document.getElementById('barwrap'); if (bw) bw.setAttribute('aria-valuenow', String(Math.round(s)));
    },
    onLevel: (l: number) => {
      levels.push(l); levels.shift();
      document.querySelectorAll<HTMLElement>('#wave u').forEach((u, i) => { u.style.height = Math.max(8, Math.min(64, 8 + levels[i] * 1.6)) + 'px'; });
    },
    onDone: (blob, seconds, sound) => {
      if (mine !== attempt) return;
      cap = null; attempt++;
      const type = blob.type;
      const prob = fileProblem(task.media, type, blob.size);
      if (prob) { toProblem(prob === 'big' ? 'big' : 'type', prob === 'big' ? VI.tooBig : VI.wrongType); return; }
      toReview(blob, seconds, 'bai-noi.' + extFor(type), { sound });
    },
    onError: (code: CaptureError) => {
      if (mine !== attempt) return;
      cap = null; waitingPerm = false; attempt++;
      const text = code === 'denied' ? VI.permHelp : code === 'nodevice' ? VI.noDevice : code === 'silent' ? VI.silent : code === 'empty' ? VI.empty : code === 'api' ? VI.noMicApi : VI.recErr;
      toProblem(code, text);
    },
  });
  if (mine !== attempt) { got?.cancel(); return; }   // the child left while the prompt was open
  cap = got;
  if (cap) setWaiting(false);
  if (cap && live) live.textContent = 'Đang ghi';
}
/** Stop is pressed: stop for real, or (permission prompt still open) walk away: late answers are ignored and the tracks are closed at once. */
function stopOrLeave() {
  if (cap) { cap.stop(); return; }
  leaveRecord(false);
}
function leaveRecord(ask: boolean) {
  if (ask && cap && !confirm(C.leaveAsk)) return;
  attempt++; cap?.cancel(); cap = null; waitingPerm = false; go('task');
}
function setWaiting(on: boolean) {
  waitingPerm = on;
  const w = document.getElementById('wait'); if (w) w.hidden = !on;
  const tag = document.getElementById('rectag'); if (tag) tag.hidden = on;
  const t = document.getElementById('stoptext'); if (t) t.textContent = on ? VI.permBack : C.stop;
}

function renderRecord(first = false) {
  const wk = weekById(recWeekId); const task = wk.task;
  const rubric = rubricOf(wk), tries = wk.record?.loop?.tries?.length || 0, n = tries + 1;
  const body: Node[] = [];
  if (task.media === 'video') {
    body.push(h('div', { class: 'cam' }, h('video', { id: 'preview', class: 'mirror', muted: true, playsinline: true, autoplay: true, 'aria-label': C.prep }),
      h('span', { class: 'tm', id: 'rectag', 'aria-hidden': 'true', hidden: waitingPerm }, '● Đang quay')));
  }
  body.push(h('p', { class: 'sub center', id: 'wait', role: 'status', hidden: !waitingPerm }, VI.permWait));
  body.push(h('div', { class: 'clock' + (task.media === 'audio' ? ' clock--big' : ''), id: 'clock', 'aria-hidden': 'true' }, '0:00'));
  if (S.last_seconds && !rubric.length) body.push(h('p', { class: 'sub center' }, C.lastTime(clock(S.last_seconds))));
  if (task.media === 'audio') body.push(h('div', { class: 'wave', id: 'wave', 'aria-hidden': 'true' }, ...levels.map(() => h('u', {}))));
  body.push(h('div', { class: 'bar', id: 'barwrap', role: 'progressbar', 'aria-label': C.brand, 'aria-valuemin': '0', 'aria-valuemax': String(task.max_s), 'aria-valuenow': '0' }, h('i', { id: 'bar' })));
  body.push(h('p', { class: 'sr-only', id: 'live', role: 'status', 'aria-live': 'polite' }, ''));
  const fix = fixCard(latestTry(wk.record?.loop)?.fix); if (fix) body.push(fix);
  if (rubric.length) body.push(ckList(rubric, 'mini'));
  else { const st = steps(task, false); if (st) body.push(st); }
  const stop = h('button', { type: 'button', class: 'btn btn--stop', 'data-act': 'stop', onclick: afterGuard(stopOrLeave) },
    h('u', { 'aria-hidden': 'true' }), h('span', { id: 'stoptext' }, waitingPerm ? VI.permBack : C.stop));
  const foot = [stop, h('p', { class: 'small' }, task.media === 'audio' && rubric.length ? 'Chỉ ghi âm, không quay hình' : C.stopNote(clock(task.max_s)))];
  shell({ title: rubric.length ? 'Lượt ' + n + ' / ' + MAX_TRIES : C.tabs.week, back: () => leaveRecord(true) }, body, foot);
  if (first) { const b = document.querySelector<HTMLElement>('[data-act=stop]'); b?.focus(); }
}

/* ---------- review + upload ---------- */
function toReview(blob: Blob, seconds: number, name: string, extra: { sound?: Blob; file?: boolean } = {}) {
  if (rec) URL.revokeObjectURL(rec.url);
  rec = { blob, seconds, url: URL.createObjectURL(blob), name, ...extra };
  status = ''; upload = null; retrying = false; problem = null; mode = 'review'; focusNext = true; render();
}
function discard() {
  if (rec) { URL.revokeObjectURL(rec.url); rec = null; }
  upload = null; status = ''; if (net?.step === 'submit') net = null;
}

function renderReview() {
  const wk = weekById(recWeekId); const task = wk.task;
  const sending = !!upload, rubric = rubricOf(wk);
  const media = task.media === 'audio' || rec!.blob.type.startsWith('audio') ? 'audio' : 'video';
  const thing = media === 'audio' ? 'Bài ghi' : 'Video';
  const toCoach = rec!.file && rubric.length;            // D: a chosen file is not checked by the machine
  const n = (wk.record?.loop?.tries?.length || 0) + 1;
  const body: Node[] = [];
  body.push(h('h1', {}, toCoach ? thing + ' con chọn' : rubric.length ? 'Con nghe lại nhé.' : C.review));
  body.push(player(rec!.url, media, C.review));
  const length = rec!.seconds ? spokenLength(rec!.seconds) : '';
  const facts = [rec!.file ? rec!.name : '', length].filter(Boolean).join(' · ');
  if (facts) body.push(h('p', { class: 'sub facts1' }, facts));
  if (toCoach) body.push(h('section', { class: 'note' }, h('p', {}, thing + ' có sẵn sẽ gửi thẳng cho Coach Felix. Máy không kiểm tra ' + rubric.length + ' điều cho ' + thing.toLowerCase() + ' này.')));
  else if (rubric.length) body.push(h('p', { class: 'sub' }, 'Gửi rồi thì máy mới tính là một lượt.'));
  else if (S.last_fix?.text) body.push(h('section', { class: 'note' }, h('p', { class: 'lab' }, C.lastFix), h('p', {}, S.last_fix.text)));
  if (sending) {
    body.push(h('div', { class: 'up' }, h('p', { role: 'status', 'aria-live': 'polite', id: 'uptext' }, C.sending + ' ' + upload!.pct + '%'),
      h('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(upload!.pct), id: 'upbar' }, h('i', { style: 'width:' + upload!.pct + '%', id: 'upfill' }))));
  }
  body.push(h('p', { class: 'say', role: 'status', 'aria-live': 'polite', id: 'say' }, status));
  const send = retrying ? C.resend : rubric.length && !toCoach ? 'Gửi để máy nghe' : C.send;
  const redo = () => { discard(); retrying = false; void beginRecord(wk); };
  const foot = [
    btn(sending ? C.cancel : send, sending ? 'btn--o' : '', sending ? afterGuard(cancelUpload) : afterGuard(() => void (net?.step === 'submit' ? resume() : sendNow())), { 'data-act': sending ? 'cancel' : 'send' }),
    sending || !canRecord(task.media) ? null : btn(toCoach ? (media === 'audio' ? 'Ghi ở đây để máy kiểm tra' : 'Quay ở đây để máy kiểm tra') : rubric.length ? 'Quay lại từ đầu' : media === 'audio' ? C.retakeAudio : C.retake, 'btn--o', redo, { 'data-act': 'retake' }),
    h('p', { class: 'small' }, media === 'audio' ? C.reviewNoteAudio : C.reviewNote),
  ].filter(Boolean) as Node[];
  const leave = () => { if (upload || !confirm(C.leaveAsk)) return; discard(); go('task'); };
  shell({ title: rubric.length && !toCoach ? 'Lượt ' + n + ' / ' + MAX_TRIES : C.tabs.week, back: leave }, body, foot);
}
function sayNow(text: string) { status = text; const el = document.getElementById('say'); if (el) el.textContent = text; }
function setPct(p: number) {
  if (upload) upload.pct = p;
  const t = document.getElementById('uptext'), f = document.getElementById('upfill') as HTMLElement | null, b = document.getElementById('upbar');
  if (t) t.textContent = C.sending + ' ' + p + '%'; if (f) f.style.width = p + '%'; if (b) b.setAttribute('aria-valuenow', String(p));
}
function cancelUpload() { if (upload) { upload.xhr.abort(); } }
const triesOf = (wk: any): number => wk?.record?.loop?.tries?.length || 0;

async function sendNow() {
  if (!rec || upload) return;
  const wk = weekById(recWeekId); const task = wk.task;
  const loopWeek = isLoopWeek(wk), before = triesOf(wk), fromFile = !!rec.file;
  const type = uploadType(rec.blob.type, rec.name);
  const prob = fileProblem(task.media, type, rec.blob.size);
  if (prob) { sayNow(prob === 'big' ? VI.tooBig : prob === 'empty' ? VI.empty : (task.media === 'audio' ? VI.wrongTypeAudio : VI.wrongType)); retrying = false; return; }
  const xhr = new XMLHttpRequest();
  upload = { xhr, pct: 0 }; sayNow(''); focusNext = false; render();
  const d = Math.max(0, Math.round(rec.seconds));
  xhr.open('POST', '/api/speaking/submit?week=' + encodeURIComponent(wk.id) + '&d=' + d + '&src=' + (fromFile ? 'file' : 'rec'));
  xhr.setRequestHeader('X-Speaking-Token', token);
  xhr.setRequestHeader('Content-Type', type);
  xhr.upload.onprogress = e => { if (e.lengthComputable) setPct(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
  const fail = (text: string) => { upload = null; retrying = true; focusNext = false; status = text; render(); };
  // A loop week counts tries: after a lost or broken answer, "Gửi lại" must first ask whether the server already has this one.
  const lost = (text: string) => { upload = null; retrying = true; net = { step: 'submit', text, before }; mode = 'net'; focusNext = true; render(); };
  xhr.onerror = xhr.ontimeout = () => loopWeek ? lost('') : fail(VI.uploadLost);
  xhr.onabort = () => { if (loopWeek) net = { step: 'submit', text: '', before }; upload = null; retrying = false; status = 'Đã dừng gửi. Bài của con vẫn còn đây.'; focusNext = false; render(); };
  xhr.onload = () => {
    let body: any = null; try { body = JSON.parse(xhr.responseText); } catch { body = null; }
    if (xhr.status === 200 && body?.ok) { return sent(wk.id, body.record, fromFile); }
    if (xhr.status === 409 && body?.error === 'already_marked') {
      discard(); upload = null; retrying = false; sentNote = ''; notice = { code: 'marked', text: body.message || VI.already };
      mode = 'view'; screen = 'task'; focusNext = true; void loadState(); return;
    }
    if (xhr.status === 409 && (body?.error === 'week_done' || body?.error === 'tries_used')) {
      discard(); upload = null; retrying = false; go('task'); void loadState(); return;
    }
    const why = body?.message ? String(body.message) : VI.uploadFail;
    if (loopWeek && xhr.status >= 500) return lost(why);
    fail(why);
  };
  xhr.send(rec.blob);
}

/** The server has the try. A week without a loop is finished; a loop week now asks the machine to listen. */
function sent(weekId: string, record: any, fromFile: boolean) {
  const w = weekById(weekId); if (w && record) w.record = record;
  upload = null; retrying = false; notice = null; net = null;
  S.last_seconds = rec?.seconds || S.last_seconds;
  const loop = record?.loop;
  if (loop && loop.state === 'open') {
    pend = { weekId, n: latestTry(loop).n, sound: rec?.sound };
    void runCheck(); return;
  }
  if (loop) { sentFile = fromFile; checkedNow = true; }
  discard(); pend = null; sentNote = loop ? '' : VI.sentOk;
  go('task');
  void loadState(true);     // fresh server view (record, marks, last fix)
}

/* ---------- check, "Máy nghe sai", and trying again after a lost network ---------- */
let slowDue = false;
function stopWaiting() { clearTimeout(slowTimer); slowTimer = 0; slowDue = false; checkRun++; }
async function runCheck() {
  if (!pend) return;
  const p = pend; recWeekId = p.weekId; screen = 'task'; sheet = false;
  stopWaiting(); const mine = checkRun;
  slowTimer = window.setTimeout(() => { slowDue = true; const b = document.getElementById('slow'); if (b) b.hidden = false; }, SLOW_MS);
  mode = 'checking'; focusNext = true; render();
  const same = () => mine === checkRun;
  const wait = () => new Promise(r => setTimeout(r, AGAIN_MS));
  const waiting = (record: any) => record?.loop?.state === 'open' && record.loop.tries.find((t: any) => t.n === p.n)?.status === 'pending';
  const keep = (record: any) => { const w = weekById(p.weekId); if (w) w.record = record; };
  const url = '/api/speaking/check?week=' + encodeURIComponent(p.weekId) + '&try=' + p.n + (p.lost ? '&reason=reload' : '');
  let st = 0, body: any = null, ok = false;
  for (let busy = 0; ; busy += 1) {
    ({ status: st, body } = await api(url, p.sound ? { method: 'POST', body: p.sound, headers: { 'Content-Type': p.sound.type } } : { method: 'POST' }));
    ok = st === 200 && body?.ok && body.record;
    if (ok) keep(body.record);
    // 'busy_retry': the server asks for the same call again, sound and all.
    if (body?.error !== 'busy_retry' || busy >= BUSY_TRIES || !same()) break;
    await wait();
    if (!same()) return;
  }
  // Still 'pending' in an open week: another request is listening to this try. Watch the state, without sending the sound again.
  let record = ok ? body.record : null;
  const since = Date.now();
  let took = false;
  while (waiting(record) && same()) {
    await wait();
    if (!same()) return;
    // The listener may have died. With the sound still in memory, take its claim over, once.
    if (p.sound && !took && Date.now() - since >= TAKEOVER_MS) {
      took = true;
      const again = await api(url, { method: 'POST', body: p.sound, headers: { 'Content-Type': p.sound.type } });
      if (again.status === 200 && again.body?.ok && again.body.record && same()) { record = again.body.record; keep(record); }
      continue;
    }
    const r = await api('/api/speaking/state');
    const fresh = r.status === 200 && r.body?.ok ? r.body.weeks?.find((w: any) => w.id === p.weekId)?.record : null;
    if (fresh && same()) { record = fresh; keep(fresh); }
  }
  if (!same()) { if (ok && pend === p) pend = null; return; }   // the child stopped waiting: keep the news, leave the screen alone
  stopWaiting();
  if (ok) { pend = null; discard(); checkedNow = true; go('task'); void loadState(true); return; }
  // The sound copy itself was refused (too big, wrong type): only then drop it, so the try still reaches Coach Felix.
  // Any other failure keeps it, because a video check without a body ends the week unjudged.
  if ((st === 413 || st === 415) && p.sound) { p.sound = undefined; return void runCheck(); }
  if ((st === 409 && body?.error !== 'busy_retry') || st === 404) { pend = null; discard(); go('task'); void loadState(); return; }
  // Never show the server's own words here (they ask for a reload, which would lose the sound copy).
  net = { step: 'check', before: 0, text: st === 0 ? '' : 'Máy chưa trả lời.' };
  mode = 'net'; focusNext = true; render();
}
/** "Chờ lâu quá?": the week ends and Coach Felix is told, even before any try was checked. */
function tooSlow() {
  stopWaiting();
  void heardWrong(recWeekId);
}
let sendingWrong = false;
async function heardWrong(weekId: string) {
  if (sendingWrong) return;
  recWeekId = weekId; sheet = false; sendingWrong = true;
  const { status: st, body } = await api('/api/speaking/heard-wrong?week=' + encodeURIComponent(weekId), { method: 'POST' });
  sendingWrong = false;
  if (st === 200 && body?.ok) {
    const w = weekById(weekId); if (w && body.record) w.record = body.record;
    pend = null; discard(); go('task'); void loadState(true); return;
  }
  if (st === 0 || st >= 500 || body?.error === 'busy_retry') { net = { step: 'wrong', before: 0, text: st === 0 ? '' : 'Máy chưa trả lời.' }; mode = 'net'; focusNext = true; render(); return; }
  go('task'); void loadState();
}
let resuming = false;
async function resume() {
  if (resuming || !net) return;
  const at = net;
  if (at.step === 'check') return void runCheck();
  if (at.step === 'wrong') return void heardWrong(recWeekId);
  // The upload's answer may have been lost after the server stored it: ask first, so one recording never costs two tries.
  resuming = true;
  const { status: st, body } = await api('/api/speaking/state');
  resuming = false;
  if (net !== at) return;
  if (st !== 200 || !body?.ok) { focusNext = true; render(); return; }   // still no answer: say so again, never risk a second copy
  const record = body.weeks?.find((w: any) => w.id === recWeekId)?.record;
  if (record?.loop && record.loop.tries.length > at.before) return sent(recWeekId, record, !!rec?.file);
  net = null;
  mode = 'review'; focusNext = true; render(); void sendNow();
}

/* ---------- file picker (always available) ---------- */
picker.addEventListener('change', () => {
  const file = picker.files?.[0]; picker.value = '';
  if (!file || !S) return;
  const wk = currentWeek(); if (!wk?.task) return;
  recWeekId = wk.id; screen = 'task'; sheet = false;
  const type = uploadType(file.type, file.name);
  const prob = fileProblem(wk.task.media, type, file.size);
  if (prob) { toProblem(prob === 'big' ? 'big' : 'type', prob === 'big' ? VI.tooBig : prob === 'empty' ? VI.empty : (wk.task.media === 'audio' ? VI.wrongTypeAudio : VI.wrongType)); return; }
  const blob = file.type ? file : new Blob([file], { type });
  toReview(blob, 0, file.name || 'bai-noi', { file: true });
  // Read the real length once the browser knows it.
  const probe = document.createElement(wk.task.media === 'audio' ? 'audio' : 'video');
  probe.preload = 'metadata';
  probe.onloadedmetadata = () => { if (rec && Number.isFinite(probe.duration)) { rec.seconds = Math.round(probe.duration); if (mode === 'review' && !upload) { focusNext = false; render(); } } };
  probe.src = rec!.url;
});

/* ---------- leaving with an unsent recording ---------- */
window.addEventListener('beforeunload', e => { if (rec || mode === 'record' || (pend && (mode === 'checking' || mode === 'net'))) { e.preventDefault(); e.returnValue = C.leaveAsk; } });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && mode === 'view' && !sheet && !document.documentElement.classList.contains('vw-open') && Date.now() - loadedAt > 60000) void loadState(true);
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
