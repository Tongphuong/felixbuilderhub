// Kid homework page (R2L-XMAS-OSAD Lane U). Watch the teacher's video, record (or pick) a video, review, hand in.
// Never a dead end: camera denied, no MediaRecorder, a missing story video, a failed upload and an unknown error all
// leave at least one enabled control that moves the child on (file pick / retry / back home). Vietnamese only.
import './r2l-season';
import {
  AUDIO_BITS_PER_SECOND, MAX_RECORD_SECONDS, VIDEO_BITS_PER_SECOND,
  doorLine, extensionFor, fileProblem, formatDuration, homeworkUploadUrl, pickRecorderMime, uploadContentType, submitErrorVi, videoProblem,
} from '../lib/r2l-homework.mjs';
import { homeworkMode, weekdayVi } from '../lib/r2l-xmas-home.mjs';
import { logRows, walletText,logSummary, markedView, weekCardState } from '../lib/r2l-homework-v2-view.mjs';
import {
  GAME_INFO, STATION_IDS, BONUS_IDS, dmy, weekRangeText, listenPct, listenText, miniDots, doneCount, starSummary, stationRow, videoRow, bonusRow, isGameId, playBody,
} from '../lib/osad-games/solo.mjs';
import { pathIsOpen } from '../lib/osad-games/self-path.mjs';

// Homework mode (R2L-OSAD-HOMEWORK-PATH lane UA). One page, views by query:
//   (none) week list + "Các tuần trước" | ?task= story path | ?task=&play=<game> a game | ?task=&film=1 R1's film/submit flow.
type State = 'loading' | 'watch' | 'review' | 'uploading' | 'done' | 'week' | 'camera-off' | 'unavailable' | 'list' | 'path' | 'game';

const main = document.getElementById('main') as HTMLElement;
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SECTIONS = ['hw-unavailable', 'hw-steps', 'hw-watch', 'hw-record', 'hw-cameraoff', 'hw-parenthelp', 'hw-review', 'hw-done', 'hw-week', 'hw-log',
  'hp-sub', 'hp-listen', 'hp-owed', 'hp-stories', 'hp-foot', 'hp-hero', 'hp-line', 'hp-stations', 'hp-pathnote', 'hp-bonus', 'hp-game', 'wk'];
const win = window as any;
let view: 'list' | 'path' | 'game' | 'film' = 'list', taskId = '', filmMode = false, week: any = null, focus: any = null;
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const pageUrl = (extra: Record<string, string> = {}) => {
  const q = new URLSearchParams(); if (code) q.set('code', code);
  for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v);
  const text = q.toString(); return '/read2lead/homework' + (text ? '?' + text : '');
};
const assetUrl = (task: string, name: string) => '/api/read2lead-homework-asset?code=' + encodeURIComponent(code) + '&task=' + encodeURIComponent(task) + '&name=' + name;

let replacing = false;   // true while a child re-records an unmarked submission (POST gets replace=1)
let code = '', studentName = 'con', task: any = null, state: State = 'loading';
let stream: MediaStream | null = null, recorder: MediaRecorder | null = null, chunks: Blob[] = [];
let blob: Blob | null = null, blobName = 'bai-tap.webm', blobSeconds = 0, reviewUrl = '', timer = 0, startedAt = 0, uploading: XMLHttpRequest | null = null;

const say = (id: string, text: string) => { const node = el(id); node.textContent = text; node.hidden = !text; };
const home = () => '/read2lead' + (code ? '?code=' + encodeURIComponent(code) : '');

function show(next: State) {
  if (next !== 'watch') retellIdle();
  state = next;
  main.dataset.state = next; main.setAttribute('aria-busy', String(next === 'loading'));
  const visible: Record<State, string[]> = {
    loading: [],
    list: ['hp-sub', 'hp-listen', 'hp-owed', 'hp-stories', 'hp-foot', 'hw-log'],
    path: ['hp-hero', 'hp-line', 'hp-stations', 'hp-pathnote', 'hp-bonus'],
    game: ['hp-game'],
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
  if (next === 'path') { el('hw-back-text').textContent = 'Bài về nhà'; back.href = pageUrl(); }
  else if (filmMode && taskId) { el('hw-back-text').textContent = next === 'review' ? 'Quay lại' : 'Đường truyện'; back.href = pageUrl({ task: taskId }); }
  else { el('hw-back-text').textContent = next === 'review' ? 'Quay lại' : 'Trang nhà'; back.href = home(); }
  el('hw-h1').textContent = next === 'list' ? 'Bài về nhà' : 'Bài tập về nhà';
  el('hw-h1').classList.toggle('hp-h1', next === 'list');
  main.dataset.view = view;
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
  el('hw-rec-label').textContent = recording ? (main.dataset.filmWake === '1' ? 'Xong' : 'Dừng quay') : 'Bắt đầu quay';
  el('hw-rec-icon').innerHTML = recording
    ? '<rect x="5" y="5" width="14" height="14" rx="3" fill="#D7263D" stroke="#17324D" stroke-width="2.4"></rect>'
    : '<circle cx="12" cy="12" r="9" fill="#D7263D" stroke="#17324D" stroke-width="2.4"></circle>';
  el('hw-rec').dataset.recording = String(recording);
  el('hw-rec-hint').hidden = recording;
  el('wk-recrow').dataset.rec = recording ? '1' : '0';
  if (recording) filmIdx = 0;
  if (rt) { rt.mode = recording ? 'rec' : 'idle'; if (!recording) filmIdx = 0; }
  if (filmMod) paintFilm();
}

function toReview(video: Blob, name: string, seconds: number) {
  retellIdle();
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
  // 'off' is transient: between "Bắt đầu quay" and the camera's answer nothing of the example shows; recording or a refusal (setRecordButton) sets the mode again.
  retellStop(); if (rt) { rt.mode = 'off'; paintFilm(); }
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
  retellIdle();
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
  const xhr = new XMLHttpRequest(); uploading = xhr;
  xhr.open('POST', homeworkUploadUrl({ code, taskId: task.task_id, replace: replacing }));
  xhr.setRequestHeader('Content-Type', uploadContentType(blob, blobName));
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
  xhr.send(blob);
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

function unavailable(title: string, text: string, retry = false, back = '') {
  el('hw-unavailable-title').textContent = title; el('hw-unavailable-text').textContent = text;
  el('hw-unavailable-retry').hidden = !retry;
  const homeLink = el<HTMLAnchorElement>('hw-unavailable-home');
  homeLink.href = back || home(); homeLink.textContent = back ? (selfStory ? 'Về truyện' : 'Về đường truyện') : 'Về trang nhà';
  show('unavailable');
}

// ---- Homework mode: the data (progress for the name + wallet, then the week) and the router ----
const taskFromFocus = (f: any) => ({
  task_id: f.task_id, story_key: f.story_key, title: f.title, mode: f.mode, due_date: f.due_date, assigned_at: f.week_start,
  status: f.video?.status || 'todo', sub_id: f.video?.sub_id, mark: f.video?.mark || null, submitted_at: f.video?.submitted_at,
});
const setWallet = (value: unknown) => { const balance = walletText(value); el('hw-wallet').hidden = !balance; el('hw-wallet-text').textContent = balance; };
const goneText = 'Thầy Felix chưa giao bài này cho con. Con về trang nhà nhé.';

// ---- Library self-reading (?story=<id>&play=<game>): the same three games, no homework on screen. ----
// Everything that differs from homework lives in the ctx below, so the game code has one path.
let selfStory = '', selfCarryCode = false;
const SELF_ID = /^c[1-3]-b(0[1-9]|1[0-2])-s(0[1-9]|[12]\d|3[01])$/;
const SELF_GAMES = ['pic', 'boss', 'fix_mem', 'wake'];
const SELF_SAY_URL = '/api/read2lead-self-say'; // = SELF_SAY_URL in lib/osad-games/wake.mjs (a test keeps them equal)
function selfUrl(extra: Record<string, string> = {}) {
  const q = new URLSearchParams(); q.set('story', selfStory);
  if (extra.play) q.set('play', extra.play);
  if (selfCarryCode && code) q.set('code', code);
  return (extra.play ? '/read2lead/homework?' : '/read2lead/library?') + q.toString();
}
async function selfPostPlay(body: any): Promise<any> {
  try {
    let payload: any;
    if (body && body.event === 'wake') {
      // one woken picture (spec 9.3); the optional counters ride along only when the game sent them
      payload = { code, story_id: selfStory, event: 'wake', panel: body.panel, voiced: body.voiced === true };
      for (const k of ['secs', 'said', 'low', 'off']) if (body[k] !== undefined) payload[k] = body[k];
    } else {
      payload = { code, story_id: selfStory, game: body.game, stars: body.stars };
      if (Array.isArray(body.wrong) && body.wrong.length) payload.wrong = body.wrong;
    }
    const r = await fetch('/api/read2lead-self-play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: true });
    const j = await r.json().catch(() => null);
    return r.ok && j && j.ok !== false ? j : null;
  } catch { return null; }
}
async function startSelf(story: string, playId: string) {
  document.title = 'Chơi với truyện | Read2Lead';
  const bad = (vi: string) => Object.assign(Error('self'), { vi, title: 'Chưa mở được trò chơi', retry: false, back: selfUrl() });
  if (!SELF_ID.test(story)) { selfStory = ''; throw Object.assign(Error('self'), { vi: 'Con về trang nhà và chọn truyện trong thư viện nhé.', title: 'Chưa mở được trò chơi', retry: false }); }
  if (!SELF_GAMES.includes(playId)) throw bad('Trò chơi này chưa có. Con về truyện nhé.');
  // The wallet is a nicety here: a failed progress call never blocks a game.
  try {
    const r = await fetch('/api/read2lead-progress?code=' + encodeURIComponent(code)); const d = await r.json();
    if (r.ok && d && d.ok !== false) setWallet(d.read2lead_state?.diamonds ?? d.progress?.diamonds);
  } catch { /* wallet stays hidden */ }
  // The story's own state: the unlock rule (screens only) and the half-done retell. If it cannot be loaded the game simply opens (never a dead end).
  const info = await selfState();
  let mine: any = info && info.mine && typeof info.mine === 'object' && info.mine[story] && typeof info.mine[story] === 'object' ? info.mine[story] : {};
  // A listen whose 10💎 claim failed in this tab: the library remembered it for this tab, so the next station stays open. Local state only; the server is never told.
  let heardHere = false;
  const who = String(code || '').trim().toUpperCase();   // the note holds the code of the child who heard it; same normalisation as the library
  try { heardHere = !!who && sessionStorage.getItem('r2l_vl:' + story) === who; } catch { /* optional */ }
  if (heardHere) mine = { ...mine, listened: true };
  if (info && Array.isArray(info.ready) && info.ready.includes(story) && !pathIsOpen(mine, playId === 'wake' ? 'wake' : playId)) { location.replace(selfUrl()); return; }
  view = 'game'; main.dataset.game = playId; show('game');
  const q = '?code=' + encodeURIComponent(code) + '&story=' + encodeURIComponent(story);
  const wk = mine.wake && typeof mine.wake === 'object' ? mine.wake : null;
  const ctx = {
    code, story: { open: false, title: '', ...(wk ? { wake: { awake: Array.isArray(wk.awake) ? wk.awake : [], voiced: Array.isArray(wk.voiced) ? wk.voiced : [], paid: 0 } } : {}) },
    taskId: story, game: playId, selfRead: true, setWallet, home, week: null,
    selfMine: mine, day: info && info.day && typeof info.day === 'object' ? { paid: Number(info.day.paid) || 0, cap: Number(info.day.cap) || 200 } : null,
    sayUrl: SELF_SAY_URL,
    pageUrl: (extra: Record<string, string> = {}) => selfUrl(extra),
    assetUrl: (_id: string, name: string) => '/api/read2lead-self-asset' + q + '&name=' + name,
    packUrl: () => '/api/read2lead-self-pack' + q,
    postPlay: selfPostPlay,
  };
  if (playId === 'wake') { void noticeIfInApp(); const w = await import('./osad-homework-wake'); await w.startWake(ctx); return; }
  const m = await import('./osad-homework-games'); await m.startGame(ctx);
}
async function selfState(): Promise<any> {
  try {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 6000);
    let r: Response; try { r = await fetch('/api/read2lead-self-stories?code=' + encodeURIComponent(code), { signal: ctl.signal }); } finally { clearTimeout(timer); }
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.ok === true && Array.isArray(j.ready) ? j : null;
  } catch { return null; }
}

async function load() {
  show('loading');
  try {
    const params = new URLSearchParams(location.search);
    code = params.get('code') || '';
    taskId = params.get('task') || ''; filmMode = params.get('film') === '1' && !!taskId;
    const playId = params.get('play') || '';
    if (params.has('t')) {
      const response = await fetch('/api/r2l-link?token=' + encodeURIComponent(params.get('t') || ''));
      const identity = await response.json();
      if (!response.ok || !identity.access_code) throw Object.assign(Error('link'), { vi: 'Link này chưa mở được. Ba mẹ nhắn Coach Felix nhé.' });
      code = identity.access_code;
    } else if (!code) { try { code = sessionStorage.getItem('r2l_access_code') || ''; } catch { /* optional */ } }
    selfStory = !taskId ? params.get('story') || '' : '';
    if (!code) throw Object.assign(Error('code'), { vi: selfStory ? 'Con mở link riêng của con ở trang nhà để chơi nhé.' : 'Con mở link riêng của con ở trang nhà để làm bài tập nhé.' });
    if (selfStory) { selfCarryCode = params.has('code') || params.has('t'); await startSelf(selfStory, playId); return; }
    const response = await fetch('/api/read2lead-progress?code=' + encodeURIComponent(code));
    const data = await response.json();
    if (!response.ok || data.ok === false) throw Object.assign(Error('progress'), { vi: 'Chưa mở được bài tập. Con thử lại nhé.', retry: true });
    studentName = data.progress?.student_name || data.student_name || 'con';
    setWallet(data.read2lead_state?.diamonds ?? data.progress?.diamonds);
    // The week (and, with ?task=, that one story + whether its pack is ready).
    let wr: Response, body: any = null;
    try { wr = await fetch('/api/read2lead-homework-week?code=' + encodeURIComponent(code) + (taskId ? '&task=' + encodeURIComponent(taskId) : '')); } catch { throw Object.assign(Error('net'), { vi: 'Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.', retry: true }); }
    try { body = await wr.json(); } catch { body = null; }
    if (wr.status === 403 && body?.error === 'task_not_assigned') throw Object.assign(Error('gone'), { vi: goneText, title: 'Bài này chưa được giao', retry: false });
    if (!wr.ok || !body || body.ok === false) throw Object.assign(Error('week'), { vi: 'Chưa mở được bài về nhà. Con thử lại nhé.', retry: true });
    week = body; focus = taskId ? body.focus || null : null;
    if (taskId && !focus) throw Object.assign(Error('gone'), { vi: goneText, title: 'Bài này chưa được giao', retry: false });
    el<HTMLAnchorElement>('hw-done-home').href = home(); el<HTMLAnchorElement>('hw-done-more').href = '/read2lead/library?code=' + encodeURIComponent(code);
    el('hw-door').hidden = true;
    if (taskId) { el<HTMLAnchorElement>('hw-done-path').href = pageUrl({ task: taskId }); el<HTMLAnchorElement>('hw-week-path').href = pageUrl({ task: taskId }); }
    if (filmMode) { view = 'film'; await startFilm(params.get('from') === 'wake'); return; }
    if (taskId && playId === 'wake' && wakeOn()) {
      view = 'game'; main.dataset.game = 'wake'; show('game');
      void noticeIfInApp();
      await startGameView('wake');
      return;
    }
    if (taskId && playId) {
      if (!isGameId(playId)) throw Object.assign(Error('game'), { vi: 'Trò chơi này chưa có. Con về đường truyện nhé.', title: 'Chưa mở được trò chơi', retry: false, back: pageUrl({ task: taskId }) });
      view = 'game'; main.dataset.game = playId; show('game');
      await startGameView(playId);
      return;
    }
    if (taskId) { view = 'path'; renderPath(); show('path'); return; }
    view = 'list'; renderList(); show('list'); void loadLog();
  } catch (error: any) {
    unavailable(error?.title || (selfStory ? 'Chưa mở được trò chơi' : 'Chưa mở được bài tập'), error?.vi || (error instanceof TypeError ? 'Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.' : 'Con thử lại nhé.'), error?.retry !== false, error?.back);
  }
}

// R1's film/submit flow for ONE task (owed and past tasks too).
// Wake the Story (R2L-OSAD-WAKE): on only when the server says so for this story. Anything else is today's behaviour.
const wakeOn = () => focus?.wake?.enabled === true;
async function noticeIfInApp() { try { const m = await import('./osad-homework-wake'); m.showInAppNotice(el('wk-notice')); } catch { /* notice is optional */ } }
async function startFilm(fromWake = false) {
  task = taskFromFocus(focus);
  el('hw-title').textContent = task.title || ''; el('hw-mode-tag').textContent = homeworkMode(task.mode).tag;
  el('hw-tip').innerHTML = task.mode === 'dub'
    ? 'Xem hết video. Sau đó con <b>tắt tiếng video và nói theo câu chuyện bằng tiếng Anh</b>.'
    : 'Xem hết video. Sau đó con <b>kể lại câu chuyện bằng tiếng Anh</b>, theo cách của con.';
  const cardState = weekCardState(task);
  if (cardState === 'submitted' || cardState === 'marked') { paintWeek(); show('week'); void loadLog(); return; }
  if (await prepareWatch()) {
    void loadLog();
    if (wakeOn() && focus?.pack?.ready === true) void setupFilmStrip(fromWake);
    else if (fromWake) el('hw-record').scrollIntoView({ block: 'start' });
    void noticeIfInApp();
  }
}

// ---- Wake the Story: the picture strip on the film screen (drawing s8). No words of the story anywhere in the record card. ----
let filmIdx = 0, filmNp = 5, filmSize = { w: 1600, h: 900 }, filmMod: any = null;
// R2L-RETELL-LADDER: the example retell ("Nghe kể mẫu") and the starter + key words while filming. `rt` stays null unless retell.json is good: then nothing here runs.
type RtMode = 'idle' | 'playing' | 'done' | 'rec' | 'off';
let rt: { lines: { say: string; keys: string[] }[]; mode: RtMode; mod: any } | null = null;
let rtTok = 0, rtAudio: HTMLAudioElement | null = null, rtTimer = 0, rtWake: (() => void) | null = null;
const RT_H: Record<string, number> = { idle: 190, playing: 250, rec: 280 };
function paintFilm() {
  const host = document.getElementById('wk-film'); if (!host || !filmMod) return;
  const recording = el('hw-rec').dataset.recording === 'true';
  const width = Math.max(200, host.clientWidth || 340);
  const scale = filmMod.viewScale();
  if (!rt) {
    host.innerHTML = filmMod.stripHtml({ url: assetUrl(taskId, 'pic.jpg'), np: filmNp, size: filmSize, width, h: Math.round((recording ? 300 : 240) * scale), states: Array.from({ length: filmNp }, () => 'awake'), cur: filmIdx, ticks: true });
  } else {
    // Ticks only on the pictures already filmed past; before filming the strip is even (no big picture) unless the example is playing.
    const big = rt.mode === 'rec' || rt.mode === 'playing';
    host.innerHTML = filmMod.stripHtml({ url: assetUrl(taskId, 'pic.jpg'), np: filmNp, size: filmSize, width, h: Math.round(RT_H[rt.mode === 'rec' || rt.mode === 'playing' ? rt.mode : 'idle'] * scale), states: Array.from({ length: filmNp }, (_, p) => (rt!.mode === 'rec' && p < filmIdx ? 'awake' : 'plain')), cur: big ? filmIdx : -1, ticks: true });
    paintRetell();
  }
  el('wk-next').hidden = !recording || filmIdx >= filmNp - 1;
}
const rtEl = (tag: string, cls: string, text = '', en = false) => { const n = document.createElement(tag); n.className = cls; if (text) n.textContent = text; if (en) n.lang = 'en'; return n; };
function paintRetell() {
  const h = document.getElementById('rt-host'); if (!h || !rt) return;
  h.replaceChildren(); h.dataset.mode = rt.mode;
  const line = rt.lines[filmIdx];
  if (rt.mode === 'idle') {
    const b = rtEl('button', 'rt-btn rt-listen'); b.type = 'button'; b.id = 'rt-listen'; b.append(rtEl('span', '', '🔊')); b.append(' Nghe kể mẫu');
    b.addEventListener('click', () => void retellPlay());
    h.append(b, rtEl('p', 'rt-hint', 'Nghe kể mẫu trước, rồi tới lượt con nhé!'));
  } else if (rt.mode === 'done') {
    const b = rtEl('button', 'rt-btn rt-again'); b.type = 'button'; b.id = 'rt-again'; b.append(rtEl('span', '', '🔁')); b.append(' Nghe lại');
    b.addEventListener('click', () => void retellPlay());
    h.append(b);
  } else if (rt.mode === 'playing' && line) {
    const sent = rtEl('div', 'rt-sent', '', true); sent.id = 'rt-sent'; sent.setAttribute('role', 'status');
    for (const seg of rt.mod.keyRanges(line.say, line.keys)) { if (seg.key) { const k = document.createElement('b'); k.textContent = seg.t; sent.append(k); } else sent.append(document.createTextNode(seg.t)); }
    const dots = rtEl('div', 'rt-dots'); dots.setAttribute('aria-label', `${filmIdx + 1}/${filmNp}`);
    for (let i = 0; i < filmNp; i++) dots.append(rtEl('i', i === filmIdx ? 'on' : i < filmIdx ? 'done' : ''));
    dots.append(rtEl('span', '', `${filmIdx + 1}/${filmNp}`));
    const b = rtEl('button', 'rt-btn rt-pause'); b.type = 'button'; b.id = 'rt-pause'; b.append(rtEl('span', '', '⏸')); b.append(' Dừng');
    b.addEventListener('click', () => { retellStop(); if (rt) { rt.mode = 'idle'; filmIdx = 0; paintFilm(); } });
    h.append(sent, dots, b);
  } else if (rt.mode === 'rec' && line) {
    const row = rtEl('div', 'rt-help'); row.id = 'rt-help';
    row.append(rtEl('span', 'rt-starter', rt.mod.starterChip(filmIdx, filmNp), true));
    const seen = new Set<string>();
    for (const k of line.keys) { const low = k.toLowerCase(); if (seen.has(low)) continue; seen.add(low); row.append(rtEl('span', 'rt-kw', k, true)); }
    h.append(row);
  }
}
// The page is hidden/left, or the child picks a ready-made video: the voice must stop (never narrates over another screen).
function retellIdle() {
  try { retellStop(); if (rt && rt.mode === 'playing') { rt.mode = 'idle'; filmIdx = 0; paintFilm(); } } catch { /* before the film screen exists */ }
}
(window as any).__rtState = () => ({ mode: rt ? rt.mode : null, paused: !rtAudio || rtAudio.paused });
function retellStop() {
  rtTok++;
  if (rtTimer) { window.clearTimeout(rtTimer); rtTimer = 0; }
  if (rtAudio) { try { rtAudio.pause(); } catch { /* ignore */ } rtAudio.onended = rtAudio.onerror = null; }
  const w = rtWake; rtWake = null; if (w) w();
}
const rtSleep = (ms: number) => new Promise<void>(res => { rtWake = res; rtTimer = window.setTimeout(() => { rtTimer = 0; rtWake = null; res(); }, ms); });
// One line: play its clip; a clip that is missing or fails shows the sentence for 4 s instead. Never longer than 25 s.
function rtClip(i: number): Promise<void> {
  return new Promise<void>(res => {
    let done = false;
    const end = () => { if (done) return; done = true; rtWake = null; if (rtTimer) { window.clearTimeout(rtTimer); rtTimer = 0; } res(); };
    const fail = () => { if (done) return; if (rtTimer) window.clearTimeout(rtTimer); rtTimer = window.setTimeout(end, 4000); };
    rtWake = end;
    try {
      const a = rtAudio || (rtAudio = new Audio());
      a.onended = end; a.onerror = fail;
      a.src = assetUrl(taskId, rt!.mod.audioName(i));
      const p = a.play(); if (p && typeof p.catch === 'function') p.catch(fail);
      rtTimer = window.setTimeout(end, 25000);
    } catch { fail(); }
  });
}
async function retellPlay() {
  if (!rt) return;
  retellStop(); const tok = rtTok;
  for (let i = 0; i < filmNp; i++) {
    if (tok !== rtTok || !rt) return;
    rt.mode = 'playing'; filmIdx = i; paintFilm();
    await rtClip(i); if (tok !== rtTok) return;
    if (i < filmNp - 1) { await rtSleep(600); if (tok !== rtTok) return; }
  }
  if (tok !== rtTok || !rt) return;
  rt.mode = 'done'; filmIdx = 0; paintFilm();
}
async function loadRetell() {
  try {
    const mod = await import('../lib/osad-games/retell.mjs');
    const res = await fetch(assetUrl(taskId, 'retell.json'));
    if (!res.ok) return;
    const parsed = mod.parseRetell(await res.json(), filmNp);
    if (!parsed || !document.getElementById('wk-film')) return;
    const host = document.createElement('div'); host.id = 'rt-host'; host.className = 'rt-host';
    document.getElementById('wk-film')!.after(host);
    // The filming screen is a focused one (drawings R4-R6): title + timer on top. The timer text follows the badge.
    const bar = rtEl('div', 'rt-bar'); const ttl = rtEl('span', 'rt-title', task?.title || '', true); const tm = rtEl('span', 'rt-time', '0:00'); bar.append(ttl, tm);
    document.getElementById('wk-film')!.before(bar);
    const badge = document.getElementById('hw-rec-time'); if (badge) new MutationObserver(() => { tm.textContent = badge.textContent || ''; }).observe(badge, { childList: true, characterData: true, subtree: true });
    rt = { lines: parsed.lines, mode: el('hw-rec').dataset.recording === 'true' ? 'rec' : 'idle', mod };
    main.dataset.retell = '1'; paintFilm();
  } catch { /* no retell: the film screen stays as it is */ }
}
async function setupFilmStrip(fromWake: boolean) {
  try {
    filmMod = await import('./osad-homework-wake');
    filmNp = Math.max(1, Math.min(12, Number(focus.wake.np) || 5));
    filmSize = await filmMod.loadPicSize(assetUrl(taskId, 'pic.jpg'));
    if (!document.getElementById('wk-film')) { const h = document.createElement('div'); h.id = 'wk-film'; h.className = 'wk-film'; el('hw-record').querySelector('.hw__camera')!.before(h); }
    main.dataset.filmWake = '1'; filmIdx = 0; paintFilm();
    window.addEventListener('resize', paintFilm);
    el('wk-next').addEventListener('click', () => { if (filmIdx < filmNp - 1) filmIdx++; paintFilm(); });
    if (fromWake) el('hw-record').scrollIntoView({ block: 'start' });
    void loadRetell();
  } catch { /* the plain camera screen still works */ }
}

// ---- the week list (picture hp-kid-week) ----
const coverStyle = (px: number) => `width:${px}px;height:${px}px;background-size:500% auto;background-position:0% 28%`;
const coverHtml = (taskKey: string, px: number) => `<div class="hp-cover" data-cover="${esc(taskKey)}" style="${coverStyle(px)}" aria-hidden="true"></div>`;
function paintCovers(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('[data-cover]').forEach(node => {
    const url = assetUrl(node.dataset.cover || '', 'pic.jpg'), img = new Image();
    img.onload = () => { node.style.backgroundImage = `url("${url}")`; };
    img.onerror = () => { node.setAttribute('data-fallback', ''); };
    img.src = url;
  });
}
const starsSvg = (n: number, px = 16) => `<span class="hp-stars" role="img" aria-label="${n} sao">${[1, 2, 3].map(k => `<svg width="${px}" height="${px}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="${n >= k ? '#FFC83D' : '#fff'}" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`).join('')}</span>`;
const gemSvg = (px = 16) => `<svg class="dia" width="${px}" height="${px}" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z" fill="#3CC8F0" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`;
const CHECK = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"></path></svg>';
const miniHtml = (story: any) => miniDots(story).map((d: any) => d.id === 'video' ? `<span class="${d.kind}" aria-hidden="true">${d.kind === 'okvid' ? CHECK : '🎬'}</span>` : `<span class="${d.kind}" aria-hidden="true">${d.kind === 'ok' ? CHECK : d.n}</span>`).join('');

function setListens(l: any) {
  const pct = listenPct(l);
  el('hp-listen-n').textContent = listenText(l); el('hp-listen-fill').style.width = pct + '%'; el('hp-listen-bar').setAttribute('aria-valuenow', String(pct));
}
function renderList() {
  el('hp-sub').textContent = weekRangeText(week.week_start, week.due_date);
  const stories: any[] = week.stories || [], owed: any[] = week.owed || [];
  setListens(week.listens);
  el('hp-listen').hidden = !stories.length;
  el('hp-owed').innerHTML = owed.map(o => `<article class="hp-card hp-card--owe" data-owed="${esc(o.task_id)}">
    <div class="hp-owe__top"><span class="hp-pill hp-pill--red">Bài nợ</span><span class="hp-lbl">từ tuần ${esc(dmy(o.week_start))}</span></div>
    <div class="hp-owe__main">${coverHtml(o.task_id, 72)}<div style="flex:1;min-width:0"><span class="hp-d" lang="en">${esc(o.title)}</span><p>Con chưa quay video kể lại.</p></div></div>
    <a class="hp-btn" href="${esc(pageUrl({ task: o.task_id, film: '1' }))}">🎬 Quay video</a></article>`).join('');
  el('hp-stories').innerHTML = stories.map(st => {
    const started = doneCount(st) > 0 || starSummary(st).length > 0, all = doneCount(st) >= 5;
    const sum = starSummary(st).slice(0, 4).map((x: any) => `Trạm ${x.n} ${starsSvg(x.best, 16)}`).join(' · ');
    return `<article class="hp-card hp-story" data-task="${esc(st.task_id)}">
      <div class="hp-story__main">${coverHtml(st.task_id, 84)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:6px"><span class="hp-d hp-story__title" lang="en">${esc(st.title)}</span><div class="hp-story__tags"><span class="hp-pill">${esc(homeworkMode(st.mode).tag)}</span></div></div></div>
      <div class="hp-story__prog"><div class="hp-mini">${miniHtml(st)}</div><b>${doneCount(st)}/5 trạm</b></div>
      <p class="hp-story__sum">${sum || 'Chưa bắt đầu'}</p>
      <a class="hp-btn hp-btn--sun" href="${esc(pageUrl({ task: st.task_id }))}">${all ? 'Xem lại →' : started ? 'Làm tiếp →' : 'Bắt đầu →'}</a></article>`;
  }).join('');
  const none = !stories.length && !owed.length;
  el('hp-owed').hidden = !owed.length; el('hp-stories').hidden = !stories.length; el('hp-foot').hidden = none;
  el('hp-empty').hidden = !none;
  el<HTMLAnchorElement>('hp-empty-lib').href = '/read2lead/library?code=' + encodeURIComponent(code);
  paintCovers(el('hp-owed')); paintCovers(el('hp-stories'));
}

// ---- the story path (picture hp-kid-path) ----
let speed: 'slow' | 'fast' = 'slow', heard: HTMLAudioElement | null = null, listening = false, storyListens = 0;
const playUrl = (game: string) => pageUrl({ task: taskId, play: game });
// Row 4 when Wake the Story is on: never locked; "Chơi" / "n/np tranh" + "Chơi tiếp" / stars + a tick when done.
function wakeRow(f: any, ready: boolean) {
  const w = f.wake, np = Math.max(1, Number(w.np) || 5), n = Array.isArray(w.awake) ? w.awake.length : 0, done = w.done === true;
  const sub = 'Đánh thức truyện bằng giọng của con · đủ tranh +10💎';
  const best = Math.max(0, Math.min(3, Number(f.stations?.say?.best) || 0));
  const inner = (go: string) => `<span class="hp-st__dot" aria-hidden="true">🌅</span><div style="min-width:0"><div class="hp-st__t">4 · <span lang="en">Wake the Story</span></div><div class="hp-st__s">${esc(ready ? sub : 'Game chưa sẵn sàng')}</div></div><div class="hp-st__go">${go}</div>`;
  if (!ready) return `<div class="hp-st off" data-station="wake" data-state="off">${inner('')}</div>`;
  const go = done ? `<div>${starsSvg(best || 1, 18)}${Number(w.paid) > 0 ? `<div class="hp-gem">+${Number(w.paid)}${gemSvg(16)} ✓</div>` : '<div class="hp-gem">✓</div>'}</div>`
    : `${n > 0 ? `<div class="hp-gem">${n}/${np} tranh</div>` : ''}<span class="hp-btn hp-btn--sun">${n > 0 ? 'Chơi tiếp' : 'Chơi'}</span>`;
  return `<a class="hp-st ${done ? 'done' : 'now'}" data-station="wake" data-state="${done ? 'passed' : n > 0 ? 'tried' : 'open'}" href="${esc(playUrl('wake'))}">${inner(go)}</a>`;
}
function renderPath() {
  const f = focus, pack = f.pack || { ready: false, audio: false }, ready = pack.ready === true;
  el<HTMLImageElement>('hp-hero-pic').src = assetUrl(f.task_id, 'pic.jpg');
  el<HTMLImageElement>('hp-hero-pic').onerror = () => { el('hp-hero-pic').style.visibility = 'hidden'; };
  el('hp-hero-t').textContent = f.title || '';
  const note = el('hp-listen-note');
  storyListens = Math.max(0, Number(f.listens) || 0);
  const weekly = week?.listens;
  note.textContent = typeof f.listens === 'number' ? `Con đã nghe truyện này ${storyListens} lần` : weekly ? `Cả tuần con đã nghe ${listenText(weekly)} lần` : '';
  el('hp-line-n').textContent = doneCount(f) + '/5 trạm';
  const rows = STATION_IDS.map(id => {
    if (id === 'say' && f.wake?.enabled === true) return wakeRow(f, ready);
    const r: any = stationRow(f, id, ready), info = (GAME_INFO as any)[id];
    const locked = r.kind === 'lock', off = r.kind === 'off';
    const sub = off ? r.note : locked ? `${info.short} · ${r.note}` : info.short;
    let go = '';
    if (r.go === 'stars') go = `<div>${starsSvg(r.best, 18)}${r.paid ? `<div class="hp-gem">+${r.paid}${gemSvg(16)} ✓</div>` : '<div class="hp-gem">✓</div>'}</div>`;
    else if (r.go === 'play') go = `${r.plays > 0 ? `<div>${starsSvg(r.best, 16)}</div>` : ''}<span class="hp-btn hp-btn--sun">Chơi</span>`;
    else if (r.go === 'lock') go = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2" fill="#8A9AAB"></rect><path d="M8 11V8a4 4 0 0 1 8 0v3" stroke="#8A9AAB" stroke-width="2.6" fill="none"></path></svg>';
    const inner = `<span class="hp-st__dot" aria-hidden="true">${info.icon}</span><div style="min-width:0"><div class="hp-st__t">${r.n} · <span lang="en">${esc(info.title)}</span></div><div class="hp-st__s">${esc(sub)}</div></div><div class="hp-st__go">${go}</div>`;
    return locked || off ? `<div class="hp-st ${r.kind}" data-station="${id}" data-state="${locked ? 'locked' : 'off'}">${inner}</div>` : `<a class="hp-st ${r.kind}" data-station="${id}" data-state="${esc(r.state)}" href="${esc(playUrl(id))}">${inner}</a>`;
  });
  const v: any = videoRow(f);
  const vsub = v.status === 'marked' ? `Thầy Felix đã chấm · +${v.gems} kim cương` : v.status === 'submitted' ? 'Đã nộp · thầy Felix sẽ xem và tặng 💎' : 'Luôn mở · thầy Felix xem và tặng 💎';
  rows.push(`<a class="hp-st vid" data-station="video" href="${esc(pageUrl({ task: taskId, film: '1' }))}"><span class="hp-st__dot" aria-hidden="true">🎬</span><div style="min-width:0"><div class="hp-st__t">5 · Quay video kể lại</div><div class="hp-st__s">${esc(vsub)}</div></div><div class="hp-st__go"><span class="hp-btn">${esc(v.label)}</span></div></a>`);
  el('hp-stations').innerHTML = rows.join('');
  el('hp-wait').hidden = ready;
  el('hp-line').after(el('hp-wait'));
  el('hp-bonus-grid').innerHTML = BONUS_IDS.map(id => {
    const info = (GAME_INFO as any)[id], b: any = bonusRow(f, id);
    const inner = `<span aria-hidden="true">${info.icon}</span><div style="flex:1;min-width:0"><b lang="en">${esc(info.title)}</b>${ready ? starsSvg(b.best, 14) : '<small>Game chưa sẵn sàng</small>'}</div>`;
    return ready ? `<a class="hp-bn" data-bonus="${id}" href="${esc(playUrl(id))}">${inner}</a>` : `<div class="hp-bn" data-bonus="${id}" aria-disabled="true">${inner}</div>`;
  }).join('');
  setSpeed(speed);
}
function setSpeed(v: 'slow' | 'fast') {
  speed = v;
  el('hp-speed').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
}
async function postPlay(body: any): Promise<any> {
  try {
    const r = await fetch('/api/read2lead-homework-play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true });
    const j = await r.json().catch(() => null);
    return r.ok && j && j.ok !== false ? j : null;
  } catch { return null; }
}
async function countListen() {
  const r = await postPlay({ code, task_id: taskId, event: 'listen' });
  if (r && r.counted !== false) {
    storyListens += 1;
    if (week?.listens) { week.listens.count = (Number(week.listens.count) || 0) + 1; }
    if (typeof focus?.listens === 'number') el('hp-listen-note').textContent = `Con đã nghe truyện này ${storyListens} lần`;
    else if (week?.listens) el('hp-listen-note').textContent = `Cả tuần con đã nghe ${listenText(week.listens)} lần`;
  } else if (!r) el('hp-listen-note').textContent = 'Chưa lưu được lần nghe này. Con nghe lại sau nhé.';
}
function stopListening() {
  try { heard?.pause(); } catch { /* gone */ }
  heard = null; listening = false;
  const v = el<HTMLVideoElement>('hp-vplay'); try { v.pause(); } catch { /* none */ }
  el('hp-listen-label').textContent = 'Nghe truyện';
}
function toggleListen() {
  if (listening) { stopListening(); return; }
  const pack = focus?.pack || {};
  listening = true; el('hp-listen-label').textContent = 'Dừng';
  const note = el('hp-listen-note');
  const failed = () => { if (!listening) return; stopListening(); note.textContent = 'Chưa nghe được truyện. Con thử lại nhé.'; };
  if (pack.audio) {
    const a = new Audio(assetUrl(focus.task_id, speed === 'slow' ? 'a85.mp3' : 'a100.mp3'));
    a.muted = !!win.MUTE; heard = a;
    a.addEventListener('ended', () => { if (heard !== a) return; stopListening(); void countListen(); });
    a.addEventListener('error', failed);
    void a.play().catch(failed);
  } else {
    const v = el<HTMLVideoElement>('hp-vplay'); v.hidden = false; v.muted = !!win.MUTE;
    const url = '/api/read2lead-osad-video?code=' + encodeURIComponent(code) + '&story=' + encodeURIComponent(focus.story_key);
    if (!v.getAttribute('src')) { v.src = url; v.addEventListener('ended', () => { if (!listening) return; stopListening(); void countListen(); }); v.addEventListener('error', failed); }
    void v.play().catch(failed);
  }
}

// ---- games: the two modules load only when a game is opened ----
async function startGameView(game: string) {
  const ctx = { code, story: focus, taskId, game, pageUrl, assetUrl, setWallet, postPlay, home, week };
  if (game === 'wake') { const m = await import('./osad-homework-wake'); await m.startWake(ctx); }
  else if (game === 'say') { const m = await import('./osad-homework-say'); await m.startSay(ctx); }
  else { const m = await import('./osad-homework-games'); await m.startGame(ctx); }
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
  const current = new Set<string>(((week && week.stories) || []).map((st: any) => String(st.task_id)));
  const rows = logRows(data.weeks, task?.task_id).filter((row: any) => !(view === 'list' && current.has(String(row.taskId))));
  const sum = logSummary(data.weeks, data.totals);
  el('hw-log-count').textContent = rows.length ? rows.length + ' tuần' : '';
  el('hw-log-summary').hidden = !rows.length;
  el('hw-sum-sent').textContent = sum.submitted + '/' + sum.weeks; el('hw-sum-dia').textContent = String(sum.diamonds);
  el('hw-log-empty').hidden = rows.length > 0;
  el('hw-log-rows').replaceChildren(...rows.map((row: any) => {
    const link = view === 'list' && row.taskId;
    const item = document.createElement(link ? 'a' : 'div'); item.className = 'hw__row'; item.dataset.status = row.status;
    if (link) { (item as HTMLAnchorElement).href = pageUrl({ task: String(row.taskId) }); item.style.color = 'inherit'; item.style.textDecoration = 'none'; }
    const wk = document.createElement('div'); wk.className = 'hw__wk'; wk.append('Tuần'); const b = document.createElement('b'); b.textContent = row.date; wk.append(b);
    const body = document.createElement('div'); body.className = 'hw__rowbody';
    const head = document.createElement('div'); head.className = 'hw__rowhead';
    const title = document.createElement('span'); title.className = 'hw__rowtitle'; title.lang = 'en'; title.textContent = row.title; head.append(title);
    if (row.diamonds !== null) { const gems = document.createElement('span'); gems.className = 'hw__gems'; gems.innerHTML = GEM; gems.append(String(row.diamonds)); head.append(gems); }
    const pill = document.createElement('span'); pill.className = 'hw__pill' + (row.status === 'missed' ? ' hw__pill--red' : ''); pill.textContent = row.status === 'missed' ? 'Bài nợ · chưa nộp' : row.pill;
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
el('hp-listen-btn').addEventListener('click', toggleListen);
el('hp-speed').addEventListener('click', event => { const b = (event.target as HTMLElement).closest('button'); if (b?.dataset.v) { const was = listening; if (was) stopListening(); setSpeed(b.dataset.v as 'slow' | 'fast'); } });
win.__state = () => ({ view, task: taskId, state, listening, speed, listens: week?.listens || null, stories: (week?.stories || []).length, owed: (week?.owed || []).length });
el('hw-own-play').addEventListener('click', () => { if (el('hw-own').hidden || el('hw-own-video').getAttribute('src') === null) showOwnVideo(); void el<HTMLVideoElement>('hw-own-video').play().catch(() => { /* controls are on */ }); });
// Re-record: only while unmarked. The next submit carries replace=1; a 409 already_marked flips the page to the marked state.
el('hw-rerecord').addEventListener('click', async () => { replacing = true; releaseReview(); say('hw-rec-status', ''); if (!(await prepareWatch())) { replacing = false; } });
document.addEventListener('visibilitychange', () => { if (document.hidden) retellIdle(); });
window.addEventListener('pagehide', () => { retellIdle(); stopTimer(); stopCamera(); uploading?.abort(); stopListening(); });
void load();
