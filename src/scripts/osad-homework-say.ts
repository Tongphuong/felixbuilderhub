// R2L-OSAD-HOMEWORK-PATH lane UA: station 4, "Say it like the book" (?task=&play=say), picture hp-kid-say.
// Per sentence: the book voice (playSeg), then the child's voice is heard ON THE DEVICE by the browser's speech recognition
// (createLighter, UNCHANGED) and scored with scoreTranscript (UNCHANGED). At most 3 tries a sentence. NOTHING is uploaded.
// Never a dead end: "Micro không chạy? Bấm để đi tiếp" is visible whenever recognition is unsupported, denied or erroring,
// and after any try; it skips the sentence (score 0, tap += 1). Stars: average >= 80 -> 3, >= 50 -> 2, else 1.
import { createLighter, speechSupport } from '../lib/shadowing-speech.mjs';
import { scoreTranscript, lightShownWords, properWordsOf, tokenize } from '../lib/shadowing-score.mjs';
import * as S from '../lib/osad-games/solo.mjs';
import { $, esc, X, L, audio, prepare, flash, showWin, setExtraState } from './osad-homework-games';

const win = window as any;
const STAR = (on: boolean, px: number) => `<svg viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true"><path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21.1l1.5-7L2 9.3l7-.8z" fill="${on ? '#FFC83D' : '#fff'}" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`;
const NO_MIC = 'Máy này chưa nghe được giọng nói. Con bấm “Micro không chạy? Bấm để đi tiếp” nhé.';
const MIC_FAIL = 'Micro chưa nghe thấy con. Con thử lại, hoặc bấm “Micro không chạy? Bấm để đi tiếp”.';

let R: any = null;       // the run: sentence index, per-sentence state, scores, tap
let lighter: any = null;
let wired = false;
let timers: { idle: number; cap: number } = { idle: 0, cap: 0 };

export async function startSay(ctx: any) {
  ctx.restart = () => beginSay();
  await prepare(ctx, () => { beginSay(); });
}

function sentenceState() { return { tries: 0, best: 0, skipped: false, heard: false, last: null as any, empty: false, transcript: '' }; }
function beginSay() {
  audio.stop(); clearTimers(); try { lighter?.stop(); } catch { /* idle */ }
  lighter = createLighter(window);
  R = { i: 0, n: L.sents.length, s: sentenceState(), scores: [] as number[], tap: 0, listening: false, fast: false, support: speechSupport(window) !== 'none', denied: false, stage: 'play', stars: null };
  $('hp-win').hidden = true;
  $('hp-gmain').hidden = true; $('hp-gsay').hidden = false; $('hp-gload').hidden = true; $('hp-game').hidden = false;
  ($('hp-say-back') as HTMLAnchorElement).href = X.pageUrl({ task: X.taskId });
  wire();
  checkPermission();
  show();
  win.__state = () => ({
    view: 'game', game: 'say', stage: R.stage, ready: true, np: L.np, i: R.i, n: R.n, tries: R.s.tries, best: R.s.best, skipped: R.s.skipped, scores: [...R.scores],
    tap: R.tap, listening: R.listening, supported: R.support, denied: R.denied, skipVisible: !$('hp-say-skip').hidden, nextEnabled: !($('hp-say-next') as HTMLButtonElement).disabled,
    stars: R.stars, done: R.stage === 'end', text: L.sents[Math.min(R.i, R.n - 1)].text,
  });
  setExtraState(null);
}
async function checkPermission() {
  try {
    const q = (navigator as any).permissions && (navigator as any).permissions.query ? await (navigator as any).permissions.query({ name: 'microphone' }) : null;
    if (q && q.state === 'denied') { R.denied = true; paintControls(); }
  } catch { /* unknown: leave it to the first try */ }
}
function clearTimers() { clearTimeout(timers.idle); clearTimeout(timers.cap); timers = { idle: 0, cap: 0 }; }

function wire() {
  if (wired) return; wired = true;
  $('hp-say-model').addEventListener('click', () => void playModel());
  $('hp-say-mic').addEventListener('click', () => void micPress());
  $('hp-say-next').addEventListener('click', () => advance(false));
  $('hp-say-skip').addEventListener('click', () => advance(true));
  $('hp-say-speed').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button') as HTMLElement | null; if (!b) return;
    R.fast = b.dataset.v === 'fast';
    $('hp-say-speed').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === b.dataset.v)));
  });
}

// ---------- one sentence ----------

const sent = () => L.sents[R.i];
let namesFor: any = null, namesSet: Set<string> = new Set();
// The story's names (capital in the middle of a sentence), for a fairer match of spelled-by-ear names. Rebuilt when the story changes.
function storyNames() { if (namesFor !== L.sents) { namesFor = L.sents; namesSet = properWordsOf(L.sents); } return namesSet; }
function show() {
  const s = R.s, text = sent().text;
  $('hp-say-step').textContent = `Trạm 4 · Câu ${R.i + 1}/${R.n}`;
  paintWords(text, s.transcript);
  paintFeedback();
  paintControls();
  $('hp-say-tries').innerHTML = Array.from({ length: S.SAY_TRIES }, (_, k) => `<i class="${k < s.tries ? 'u' : ''}"></i>`).join(' ');
  $('hp-say-tries').style.display = 'inline-flex'; $('hp-say-tries').style.gap = '6px';
  const last = R.i === R.n - 1;
  $('hp-say-next').textContent = last ? 'Xong rồi →' : 'Câu tiếp →';
}
function paintWords(text: string, transcript: string) {
  const status = transcript ? lightShownWords(text, transcript, { names: storyNames() }) : tokenize(text).map((raw: string) => ({ raw, status: 'pending' }));
  $('hp-say-words').innerHTML = status.map((w: any) => `<span class="hp-w ${w.status === 'exact' ? 'exact' : w.status === 'close' ? 'close' : ''}">${esc(w.raw)}</span>`).join('');
}
function paintFeedback() {
  const s = R.s, box = $('hp-say-fb');
  if (!s.tries) { box.hidden = true; return; }
  const f: any = s.last;
  box.hidden = false; box.setAttribute('data-tone', f.tone);
  $('hp-say-fbhead').textContent = f.head; $('hp-say-fbhint').textContent = f.hint;
  $('hp-say-fbstars').innerHTML = [1, 2, 3].map(k => STAR(f.stars >= k, 30)).join('');
}
function paintControls() {
  const s = R.s;
  const unsupported = !R.support, trouble = unsupported || R.denied || (s.tries > 0 && s.empty);
  const skip = trouble || s.tries > 0;
  $('hp-say-skip').hidden = !skip;
  ($('hp-say-next') as HTMLButtonElement).disabled = !S.sayCanAdvance(s);
  const mic = $('hp-say-mic') as HTMLButtonElement;
  mic.disabled = s.tries >= S.SAY_TRIES && !R.listening; mic.dataset.on = R.listening ? '1' : '0';
  mic.setAttribute('aria-label', R.listening ? 'Đang nghe con nói. Bấm để dừng.' : 'Bấm để nói');
  const msg = $('hp-say-micmsg');
  const text = unsupported ? NO_MIC : R.denied ? 'Micro đang bị chặn. Con nhờ ba mẹ bật micro, hoặc bấm “Micro không chạy? Bấm để đi tiếp”.' : (s.tries > 0 && s.empty) ? MIC_FAIL : '';
  msg.textContent = text; msg.hidden = !text;
}

async function playModel(then?: () => void) {
  try { await audio.unlock(); } catch { /* silent room */ }
  const s = sent(), g = R; R.s.heard = true;
  audio.playSeg(s.s, s.e, R.fast, null, () => { if (R === g && then) then(); });
}
async function micPress() {
  if (R.stage !== 'play') return;
  try { await audio.unlock(); } catch { /* silent room */ }
  if (R.listening) { try { lighter.stop(); } catch { /* done */ } return; }
  if (!R.support) { paintControls(); flash('Máy này chưa nghe được giọng nói', 1600); return; }
  if (R.s.tries >= S.SAY_TRIES) return;
  if (!R.s.heard) { await playModel(() => listen()); return; }
  listen();
}
function listen() {
  const g = R, s = R.s; R.listening = true; s.transcript = ''; paintControls(); paintWords(sent().text, '');
  const stop = () => { try { lighter.stop(); } catch { /* done */ } };
  clearTimers();
  timers.cap = window.setTimeout(stop, 8000);   // never listens forever
  try {
    lighter.start({
      lang: 'en-US',
      onInterim: (t: string) => { if (R !== g) return; s.transcript = String(t || ''); paintWords(sent().text, s.transcript); clearTimeout(timers.idle); timers.idle = window.setTimeout(stop, 1400); },
      onEnd: () => { if (R === g && g.listening) endTry(); },
    });
  } catch { endTry(); }
}
function endTry() {
  clearTimers();
  const s = R.s; R.listening = false;
  const text = sent().text, spoken = String(s.transcript || '').trim();
  s.tries += 1; s.empty = !spoken;
  if (s.empty) s.last = S.sayFeedback(null, true);
  else { const r = scoreTranscript(text, spoken, { names: storyNames() }); s.best = Math.max(s.best, r.score_percent); s.last = S.sayFeedback(r); }
  paintWords(text, spoken); paintFeedback(); paintControls();
  $('hp-say-tries').innerHTML = Array.from({ length: S.SAY_TRIES }, (_, k) => `<i class="${k < s.tries ? 'u' : ''}"></i>`).join(' ');
}

function advance(skip: boolean) {
  if (R.stage !== 'play') return;
  audio.stop(); clearTimers(); try { lighter.stop(); } catch { /* idle */ }
  const s = R.s;
  if (skip) { s.skipped = true; R.tap += 1; }
  else if (!S.sayCanAdvance(s)) return;
  R.scores.push(S.sayScoreOf(s)); R.listening = false;
  R.i += 1;
  if (R.i >= R.n) { finishSay(); return; }
  R.s = sentenceState(); show();
  void playModel();   // the child has already tapped, so the book voice for the next sentence can start by itself
}
function finishSay() {
  R.stage = 'end'; R.stars = S.sayStars(R.scores);
  const body = S.playBody({ code: X.code, taskId: X.taskId, game: 'say', stars: R.stars, tap: R.tap });
  showWin(R.stars, null, body);
  audio.tada();
}
