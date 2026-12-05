// Kid homework page (R2L-XMAS-OSAD Lane U). Watch the teacher's video, record (or pick) a video, review, hand in.
// Never a dead end: camera denied, no MediaRecorder, a missing story video, a failed upload and an unknown error all
// leave at least one enabled control that moves the child on (file pick / retry / back home). Vietnamese only.
import './r2l-season';
import {
  AUDIO_BITS_PER_SECOND, MAX_RECORD_SECONDS, VIDEO_BITS_PER_SECOND,
  doorLine, extensionFor, fileProblem, formatDuration, pickRecorderMime, submitErrorVi, videoProblem,
} from '../lib/r2l-homework.mjs';
import { homeworkMode, weekdayVi } from '../lib/r2l-xmas-home.mjs';
import { logRows, walletText,logSummary, markedView, weekCardState } from '../lib/r2l-homework-v2-view.mjs';

type State = 'loading' | 'watch' | 'review' | 'uploading' | 'done' | 'week' | 'camera-off' | 'unavailable';

const main = document.getElementById('main') as HTMLElement;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SECTIONS = ['hw-unavailable', 'hw-steps', 'hw-watch', 'hw-record', 'hw-cameraoff', 'hw-parenthelp', 'hw-review', 'hw-done', 'hw-week', 'hw-log'];

let replacing = false;   // true while a child re-records an unmarked submission (POST gets replace=1)
let code = '', studentName = 'con', task: any = null, state: State = 'loading';
let stream: MediaStream | null = null, recorder: MediaRecorder | null = null, chunks: Blob[] = [];
let blob: Blob | null = null, blobName = 'bai-tap.webm', blobSeconds = 0, reviewUrl = '', timer = 0, startedAt = 0, uploading: XMLHttpRequest | null = null;

const say = (id: string, text: string) => { const node = el(id); node.textContent = text; node.hidden = !text; };
const home = () => '/read2lead' + (code ? '?code=' + encodeURIComponent(code) : '');

function show(next: State) {
  state = next;
  main.dataset.state = next; main.setAttribute('aria-busy', String(next === 'loading'));
  const visible: Record<State, string[]> = {
    loading: [],
    watch: ['hw-steps', 'hw-watch', 'hw-record', 'hw-log'],
    week: ['hw-week', 'hw-log'],
    review: ['hw-steps', 'hw-review'],
    uploading: ['hw-steps', 'hw-review'],
    done: ['hw-done'],
    'camera-off': ['hw-cameraoff', 'hw-parenthelp'],
    unavailable: ['hw-unavailable'],
  };
  for (const id of SECTIONS) el(id).hidden = !visible[next].includes(id);
  el('hw-loading').hidden = next !== 'loading';
  // The step strip: 1 Xem / 2 Quay / 3 Nộp. Review = 1 and 2 done, 3 now.
  const mark = (n: number, kind: 'done' | 'now' | 'next') => {
    const li = document.querySelector<HTMLElement>(`.hw__step[data-step="${n}"]`)!;
    li.dataset.state = kind;
    const node = li.querySelector<HTMLElement>('.hw__stepnode')!;
    node.innerHTML = kind === 'done' ? '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path d="M5 12l5 5 9-10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"></path></svg>' : String(n);
  };
  if (next === 'review' || next === 'uploading') { mark(1, 'done'); mark(2, 'done'); mark(3, 'now'); } else { mark(1, 'now'); mark(2, 'next'); mark(3, 'next'); }
  const back = el<HTMLAnchorElement>('hw-back');
  el('hw-back-text').textContent = next === 'review' ? 'Quay lại' : 'Trang nhà';
  back.href = home();
  window.scrollTo(0, 0);
}

function stopCamera() {
  try { stream?.getTracks().forEach(track => track.stop()); } catch { /* already stopped */ }
  stream = null;
  const live = el<HTMLVideoElement>('hw-live'); live.srcObject = null; live.hidden = true; el('hw-camera-empty').hidden = false;
}
function stopTimer() { if (timer) { window.clearInterval(timer); timer = 0; } el('hw-rec-badge').hidden = true; }
function releaseReview() { if (reviewUrl) { try { URL.revokeObjectURL(reviewUrl); } catch { /* ignore */ } reviewUrl = ''; } blob = null; chunks = []; }

function setRecordButton(recording: boolean) {
  el('hw-rec-label').textContent = recording ? 'Dừng quay' : 'Bắt đầu quay';
  el('hw-rec-icon').innerHTML = recording
    ? '<rect x="5" y="5" width="14" height="14" rx="3" fill="#D7263D" stroke="#17324D" stroke-width="2.4"></rect>'
    : '<circle cx="12" cy="12" r="9" fill="#D7263D" stroke="#17324D" stroke-width="2.4"></circle>';
  el('hw-rec').dataset.recording = String(recording);
  el('hw-rec-hint').hidden = recording;
}

function toReview(video: Blob, name: string, seconds: number) {
  blob = video; blobName = name; blobSeconds = seconds;
  if (reviewUrl) URL.revokeObjectURL(reviewUrl);
  reviewUrl = URL.createObjectURL(video);
  const player = el<HTMLVideoElement>('hw-review-video'); player.src = reviewUrl; player.load();
  el('hw-review-label').textContent = 'Video của ' + studentName + (seconds ? ' · ' + formatDuration(seconds) : '');
  say('hw-submit-status', ''); el('hw-upload').hidden = true;
  el<HTMLButtonElement>('hw-submit').disabled = false; el<HTMLButtonElement>('hw-retake').disabled = false;
  el('hw-submit-label').textContent = 'Nộp bài';
  show('review');
  // A picked file: read the real length once the browser knows it.
  if (!seconds) player.onloadedmetadata = () => { if (Number.isFinite(player.duration)) { blobSeconds = player.duration; el('hw-review-label').textContent = 'Video của ' + studentName + ' · ' + formatDuration(player.duration); } };
}

function cameraOff(reason = '') {
  stopTimer(); stopCamera(); setRecordButton(false);
  say('hw-off-status', reason);
  show('camera-off');
}

async function startRecording() {
  say('hw-rec-status', '');
  const Recorder = (window as any).MediaRecorder as typeof MediaRecorder | undefined;
  if (!navigator.mediaDevices?.getUserMedia || !Recorder) { cameraOff(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 854 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } },
      audio: true,
    });
  } catch { cameraOff(); return; }
  const live = el<HTMLVideoElement>('hw-live');
  live.srcObject = stream; live.hidden = false; el('hw-camera-empty').hidden = true;
  void live.play().catch(() => { /* preview only */ });
  el<HTMLVideoElement>('hw-story-video').pause();
  const mime = pickRecorderMime(Recorder);
  try {
    recorder = new Recorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: VIDEO_BITS_PER_SECOND, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
  } catch { cameraOff(); return; }
  chunks = [];
  recorder.ondataavailable = event => { if (event.data && event.data.size) chunks.push(event.data); };
  recorder.onerror = () => { stopTimer(); stopCamera(); setRecordButton(false); say('hw-rec-status', 'Quay chưa được. Con thử lại, hoặc chọn video có sẵn nhé.'); };
  recorder.onstop = () => {
    const seconds = Math.round((Date.now() - startedAt) / 1000), type = recorder?.mimeType || mime || 'video/webm';
    stopTimer(); stopCamera(); setRecordButton(false);
    const video = new Blob(chunks, { type });
    if (!video.size) { say('hw-rec-status', 'Video đang trống. Con quay lại, hoặc chọn video có sẵn nhé.'); return; }
    const problem = fileProblem(video);
    if (problem) { say('hw-rec-status', problem); return; }
    toReview(video, 'bai-tap.' + extensionFor(type), seconds);
  };
  startedAt = Date.now();
  recorder.start(1000);
  setRecordButton(true);
  el('hw-rec-badge').hidden = false; el('hw-rec-time').textContent = '0:00';
  timer = window.setInterval(() => {
    const seconds = (Date.now() - startedAt) / 1000;
    el('hw-rec-time').textContent = formatDuration(seconds);
    if (seconds >= MAX_RECORD_SECONDS) stopRecording();
  }, 500);
}
function stopRecording() { try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { stopTimer(); stopCamera(); setRecordButton(false); } }

function pick(file: File | undefined, statusId: string) {
  if (!file) return;
  const problem = fileProblem(file);
  if (problem) { say(statusId, problem); return; }
  say(statusId, '');
  toReview(file, file.name || 'bai-tap.mp4', 0);
}

function upload() {
  if (!blob || uploading) return;
  say('hw-submit-status', '');
  el<HTMLButtonElement>('hw-submit').disabled = true; el<HTMLButtonElement>('hw-retake').disabled = true;
  el('hw-upload').hidden = false; setPct(0);
  el('hw-upload-title').textContent = 'Đang gửi bài…';
  state = 'uploading'; main.dataset.state = 'uploading';
  const form = new FormData();
  form.append('code', code); form.append('task_id', String(task.task_id));
  form.append('video', blob, blobName);
  if (replacing) form.append('replace', '1');
  const xhr = new XMLHttpRequest(); uploading = xhr;
  xhr.open('POST', '/api/read2lead-homework-submit');
  xhr.upload.onprogress = event => { if (event.lengthComputable) setPct(Math.min(99, Math.round((event.loaded / event.total) * 100))); };
  const failed = (status: number, body: any) => {
    uploading = null; state = 'review'; main.dataset.state = 'review';
    el('hw-upload').hidden = true;
    say('hw-submit-status', submitErrorVi(status, body));
    // Retry keeps the video: "Gửi lại". "Quay lại từ đầu" stays enabled too.
    el('hw-submit-label').textContent = 'Gửi lại';
    el<HTMLButtonElement>('hw-submit').disabled = false; el<HTMLButtonElement>('hw-retake').disabled = false;
  };
  xhr.onerror = () => failed(0, null);
  xhr.ontimeout = () => failed(0, null);
  xhr.onabort = () => failed(0, null);
  xhr.onload = () => {
    let body: any = null;
    try { body = JSON.parse(xhr.responseText); } catch { body = null; }
    if ((xhr.status === 200 || xhr.status === 201) && body && body.ok !== false) { uploading = null; setPct(100); finish(body); return; }
    if (xhr.status === 409 && body?.error === 'already_marked') { uploading = null; lockedByMark(body); return; }
    failed(xhr.status, body);
  };
  xhr.send(form);
}
function setPct(value: number) {
  el('hw-upload-pct').textContent = value + '%'; el('hw-upload-fill').style.width = value + '%'; el('hw-upload-bar').setAttribute('aria-valuenow', String(value));
}

function finish(body: any) {
  releaseReview(); stopCamera();
  replacing = false;
  const door = Number.isInteger(body.door_opened) ? body.door_opened : null;
  el('hw-door').hidden = !(door && body.christmas);
  if (door && body.christmas) { el('hw-door-title').textContent = 'Mở cửa ' + door + '!'; el('hw-door-line').textContent = doorLine(body.christmas); }
  el<HTMLAnchorElement>('hw-done-home').href = home();
  el<HTMLAnchorElement>('hw-done-more').href = '/read2lead/library' + (code ? '?code=' + encodeURIComponent(code) : '');
  show('done'); el('hw-done-title').focus({ preventScroll: true });
}

// The child's own submitted video (GET /api/read2lead-homework-video, Range). Shown only for an already submitted task.
function showOwnVideo() {
  const url = '/api/read2lead-homework-video?code=' + encodeURIComponent(code) + '&task=' + encodeURIComponent(String(task.task_id));
  const video = el<HTMLVideoElement>('hw-own-video');
  say('hw-own-error', ''); el('hw-own').hidden = false;
  video.onerror = async () => {
    let text = 'Chưa mở được video của con. Con về trang nhà nhé.';
    try {
      const probe = await fetch(url, { headers: { Range: 'bytes=0-0' } });
      if (!probe.ok) { const body = await probe.json().catch(() => null); text = submitErrorVi(probe.status, body); }
    } catch { text = 'Mạng đang chậm. Con thử lại sau, hoặc về trang nhà nhé.'; }
    el('hw-own').querySelector('.hw__video')!.setAttribute('hidden', ''); say('hw-own-error', text);
  };
  video.src = url;
}

function unavailable(title: string, text: string, retry = false) {
  el('hw-unavailable-title').textContent = title; el('hw-unavailable-text').textContent = text;
  el('hw-unavailable-retry').hidden = !retry;
  el<HTMLAnchorElement>('hw-unavailable-home').href = home();
  show('unavailable');
}

async function load() {
  show('loading');
  try {
    const params = new URLSearchParams(location.search);
    code = params.get('code') || '';
    if (params.has('t')) {
      const response = await fetch('/api/r2l-link?token=' + encodeURIComponent(params.get('t') || ''));
      const identity = await response.json();
      if (!response.ok || !identity.access_code) throw Object.assign(Error('link'), { vi: 'Link này chưa mở được. Ba mẹ nhắn Coach Felix nhé.' });
      code = identity.access_code;
    } else if (!code) { try { code = sessionStorage.getItem('r2l_access_code') || ''; } catch { /* optional */ } }
    if (!code) throw Object.assign(Error('code'), { vi: 'Con mở link riêng của con ở trang nhà để làm bài tập nhé.' });
    const response = await fetch('/api/read2lead-progress?code=' + encodeURIComponent(code));
    const data = await response.json();
    if (!response.ok || data.ok === false) throw Object.assign(Error('progress'), { vi: 'Chưa mở được bài tập. Con thử lại nhé.', retry: true });
    studentName = data.progress?.student_name || data.student_name || 'con';
    // Diamond balance chip (week state only, by CSS). A missing value hides the chip: no "0", no empty space.
    const balance = walletText(data.read2lead_state?.diamonds ?? data.progress?.diamonds);
    el('hw-wallet').hidden = !balance; el('hw-wallet-text').textContent = balance;
    task = data.progress?.homework_today ?? data.homework_today ?? null;
    if (!task) { unavailable('Hôm nay chưa có bài tập', 'Con về trang nhà, nghe một truyện One Story a Day nhé.'); return; }
    el('hw-title').textContent = task.title || ''; el('hw-mode-tag').textContent = homeworkMode(task.mode).tag;
    el('hw-tip').innerHTML = task.mode === 'dub'
      ? 'Xem hết video. Sau đó con <b>tắt tiếng video và nói theo câu chuyện bằng tiếng Anh</b>.'
      : 'Xem hết video. Sau đó con <b>kể lại câu chuyện bằng tiếng Anh</b>, theo cách của con.';
    el<HTMLAnchorElement>('hw-done-home').href = home(); el<HTMLAnchorElement>('hw-done-more').href = '/read2lead/library?code=' + encodeURIComponent(code);
    el('hw-door').hidden = true;
    const cardState = weekCardState(task);
    if (cardState === 'submitted' || cardState === 'marked') { paintWeek(); show('week'); void loadLog(); return; }
    if (await prepareWatch()) void loadLog();
  } catch (error: any) {
    unavailable('Chưa mở được bài tập', error?.vi || (error instanceof TypeError ? 'Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.' : 'Con thử lại nhé.'), error?.retry !== false);
  }
}

// The story video must exist for THIS assigned story; ask for one byte first so a 403/404 reads in Vietnamese.
async function prepareWatch(): Promise<boolean> {
  try {
    const url = '/api/read2lead-osad-video?code=' + encodeURIComponent(code) + '&story=' + encodeURIComponent(task.story_key);
    let probe: Response | null = null;
    try { probe = await fetch(url, { headers: { Range: 'bytes=0-0' } }); } catch { probe = null; }
    if (!probe) { unavailable('Chưa mở được video', 'Mạng đang chậm. Con thử lại nhé.', true); return false; }
    let body: any = null; if (!probe.ok) { try { body = await probe.json(); } catch { body = null; } }
    const problem = videoProblem(probe.status, body);
    if (problem) { unavailable(problem.kind === 'missing' ? 'Chưa có video cho bài này' : problem.kind === 'not-assigned' ? 'Bài này chưa được giao' : 'Chưa mở được video', problem.kind === 'missing' ? 'Con báo thầy Felix giúp nhé. Bây giờ con về trang nhà.' : problem.message, problem.kind === 'error'); return false; }
    const story = el<HTMLVideoElement>('hw-story-video'); story.src = url;
    show('watch');
    return true;
  } catch {
    unavailable('Chưa mở được bài tập', 'Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.', true);
    return false;
  }
}

// ---- Homework v2: the week card (waiting / marked) and the weekly log ----
const GEM = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"><path d="M6 3h12l4 6-10 12L2 9z" fill="#3CC8F0" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>';
function paintWeek() {
  const marked = weekCardState(task) === 'marked';
  el('hw-week').dataset.week = marked ? 'marked' : 'submitted';
  el('hw-week-title').textContent = task.title || '';
  el('hw-week-mode').textContent = homeworkMode(task.mode).tag;
  const dueDay = weekdayVi(task.due_date); el('hw-week-due').textContent = dueDay ? 'Hạn: ' + dueDay : ''; el('hw-week-due').hidden = !dueDay;
  const pill = el('hw-week-pill'); pill.textContent = marked ? '✓ Thầy đã chấm' : 'Thầy Felix giao'; pill.className = 'hw__pill ' + (marked ? '' : 'hw__pill--red');
  el('hw-waiting').hidden = marked; el('hw-week-steps').hidden = marked;
  el('hw-result').hidden = !marked; el('hw-rerecord').hidden = marked;
  el('hw-week-hint').textContent = marked ? 'Bài đã chấm. Tuần sau thầy sẽ giao bài mới.' : 'Con quay lại được đến khi thầy chấm bài.';
  if (marked) {
    const view = markedView(task);
    el('hw-result-gems').textContent = '+' + view.diamonds;
    el('hw-result-note-text').textContent = view.note; el('hw-result-note').hidden = !view.note;
  }
}
// 409 already_marked while re-recording: show the server's Vietnamese message and switch to the locked, marked state.
function lockedByMark(body: any) {
  replacing = false; releaseReview();
  const text = typeof body?.message === 'string' && /[ăâêôơưđ]/i.test(body.message) ? body.message : 'Thầy Felix đã chấm bài này rồi, con không nộp lại được nữa nhé.';
  task = { ...task, status: 'marked', mark: task.mark || { diamonds: 0, note: '' } };
  paintWeek(); show('week'); say('hw-own-error', text);
  el('hw-own').hidden = false; el('hw-own').querySelector('.hw__video')!.setAttribute('hidden', '');
  void loadLog();
}
async function loadLog() {
  const box = el('hw-log-error'); box.hidden = true;
  let data: any = null;
  try {
    const response = await fetch('/api/read2lead-homework-log?code=' + encodeURIComponent(code));
    data = await response.json();
    if (!response.ok || !data || data.ok === false || !Array.isArray(data.weeks)) data = null;
  } catch { data = null; }
  if (!data) { el('hw-log-summary').hidden = true; el('hw-log-rows').replaceChildren(); el('hw-log-empty').hidden = true; el('hw-log-count').textContent = ''; box.hidden = false; return; }
  const rows = logRows(data.weeks, task?.task_id);
  const sum = logSummary(data.weeks, data.totals);
  el('hw-log-count').textContent = rows.length ? rows.length + ' tuần' : '';
  el('hw-log-summary').hidden = !rows.length;
  el('hw-sum-sent').textContent = sum.submitted + '/' + sum.weeks; el('hw-sum-dia').textContent = String(sum.diamonds);
  el('hw-log-empty').hidden = rows.length > 0;
  el('hw-log-rows').replaceChildren(...rows.map((row: any) => {
    const item = document.createElement('div'); item.className = 'hw__row'; item.dataset.status = row.status;
    const wk = document.createElement('div'); wk.className = 'hw__wk'; wk.append('Tuần'); const b = document.createElement('b'); b.textContent = row.date; wk.append(b);
    const body = document.createElement('div'); body.className = 'hw__rowbody';
    const head = document.createElement('div'); head.className = 'hw__rowhead';
    const title = document.createElement('span'); title.className = 'hw__rowtitle'; title.lang = 'en'; title.textContent = row.title; head.append(title);
    if (row.diamonds !== null) { const gems = document.createElement('span'); gems.className = 'hw__gems'; gems.innerHTML = GEM; gems.append(String(row.diamonds)); head.append(gems); }
    const pill = document.createElement('span'); pill.className = 'hw__pill' + (row.status === 'missed' ? ' hw__pill--sand' : ''); pill.textContent = row.pill;
    body.append(head, pill);
    if (row.note) { const note = document.createElement('div'); note.className = 'hw__note2'; const who = document.createElement('b'); who.textContent = 'Thầy Felix:'; note.append(who, ' ' + row.note); body.append(note); }
    item.append(wk, body); return item;
  }));
}

// ---- wiring ----
const story = el<HTMLVideoElement>('hw-story-video');
el('hw-play').addEventListener('click', () => { void story.play().catch(() => { story.controls = true; }); });
story.addEventListener('play', () => { story.controls = true; el('hw-play').hidden = true; });
story.addEventListener('pause', () => { if (!story.ended) el('hw-play').hidden = false; });
story.addEventListener('ended', () => { el('hw-play').hidden = false; el('hw-story-progress').style.width = '100%'; });
story.addEventListener('timeupdate', () => { if (story.duration) el('hw-story-progress').style.width = Math.round((story.currentTime / story.duration) * 100) + '%'; });
story.addEventListener('error', () => { unavailable('Chưa mở được video', 'Con thử lại nhé, hoặc về trang nhà.', true); });
el('hw-rec').addEventListener('click', () => { if (recorder && recorder.state === 'recording') stopRecording(); else void startRecording(); });
el('hw-file').addEventListener('change', event => { const input = event.target as HTMLInputElement; pick(input.files?.[0], 'hw-rec-status'); input.value = ''; });
el('hw-file-off').addEventListener('change', event => { const input = event.target as HTMLInputElement; pick(input.files?.[0], 'hw-off-status'); input.value = ''; });
for (const [label, input] of [['hw-pick', 'hw-file'], ['hw-pick-off', 'hw-file-off']]) {
  el(label).addEventListener('keydown', event => { if ((event as KeyboardEvent).key === 'Enter' || (event as KeyboardEvent).key === ' ') { event.preventDefault(); el(input).click(); } });
}
el('hw-retry-camera').addEventListener('click', () => { say('hw-off-status', ''); show('watch'); void startRecording(); });
el('hw-review-play').addEventListener('click', () => { const player = el<HTMLVideoElement>('hw-review-video'); void player.play().catch(() => { player.controls = true; }); });
const reviewVideo = el<HTMLVideoElement>('hw-review-video');
reviewVideo.addEventListener('play', () => { reviewVideo.controls = true; el('hw-review-play').hidden = true; });
reviewVideo.addEventListener('pause', () => { el('hw-review-play').hidden = false; });
reviewVideo.addEventListener('ended', () => { el('hw-review-play').hidden = false; });
el('hw-submit').addEventListener('click', upload);
const retake = () => { reviewVideo.pause(); releaseReview(); say('hw-rec-status', ''); show('watch'); };
el('hw-retake').addEventListener('click', retake);
el('hw-back').addEventListener('click', event => { if (state === 'review') { event.preventDefault(); retake(); } });
el('hw-unavailable-retry').addEventListener('click', () => void load());
el('hw-log-retry').addEventListener('click', () => void loadLog());
el('hw-own-play').addEventListener('click', () => { if (el('hw-own').hidden || el('hw-own-video').getAttribute('src') === null) showOwnVideo(); void el<HTMLVideoElement>('hw-own-video').play().catch(() => { /* controls are on */ }); });
// Re-record: only while unmarked. The next submit carries replace=1; a 409 already_marked flips the page to the marked state.
el('hw-rerecord').addEventListener('click', async () => { replacing = true; releaseReview(); say('hw-rec-status', ''); if (!(await prepareWatch())) { replacing = false; } });
window.addEventListener('pagehide', () => { stopTimer(); stopCamera(); uploading?.abort(); });
void load();
