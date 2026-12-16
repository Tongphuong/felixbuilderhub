// R2L-HW-ALERT: the Telegram message the teacher gets for every homework video.
// Only account-unified-gateway.mjs (Pages) imports this file: it calls the network, so no transactional
// route may reach it. The kid's access code and the R2 video key (it contains the code) never enter a message.

const TIMEOUT_MS = 5000;
const NAME_FALLBACK = 'Một bạn';
const MAX = { name: 60, className: 60, title: 120 };

/** Control characters and line breaks -> space, trimmed, cut to `max` characters without splitting a surrogate pair. */
function clean(value, max) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim();
  return Array.from(text).slice(0, max).join('').trim();
}

const MAX_TEXT = 4096; // Telegram's limit for one message
const isCount = (n) => Number.isInteger(n) && n >= 0;

/** One game row of the message: stars when there are some, else "đã chơi, chưa có sao" (played) or "chưa chơi". */
function stationLine(station) {
  const title = clean(station?.title, MAX.title);
  if (!title || !isCount(station?.best) || !isCount(station?.plays)) throw new Error('bad station');
  if (station.best >= 1) return `${title} ${'⭐'.repeat(Math.min(3, station.best))}`;
  return `${title}: ${station.plays >= 1 ? 'đã chơi, chưa có sao' : 'chưa chơi'}`;
}

/** The "🎮 ..." lines of the games (R2L-GAME-RESULTS 2.4) as { text, entities } with offsets from the start of `text`,
 * or null when there is nothing to say. Throws on a malformed `games` (the caller then sends the message without it). */
function gamesBlock(games, withOthers) {
  const lead = '🎮 ';
  let text = '';
  const entities = [];
  const addTitleLine = (title, rest) => {
    const name = clean(title, MAX.title);
    if (!name) throw new Error('bad title');
    if (text) text += '\n';
    entities.push({ type: 'bold', offset: text.length + lead.length, length: name.length });
    text += `${lead}${name}${rest}`;
  };
  if (games.story !== null && games.story !== undefined) {
    if (!Array.isArray(games.story.stations)) throw new Error('bad stations');
    addTitleLine(games.story.title, '');
    for (const station of games.story.stations) text += `\n${stationLine(station)}`;
  }
  if (withOthers) {
    // Missing / non-list `others` is []; one malformed "other" is skipped and never costs a valid story block.
    for (const other of Array.isArray(games.others) ? games.others : []) {
      if (!isCount(other?.passed) || !isCount(other?.total) || !clean(other?.title, MAX.title)) continue;
      addTitleLine(other.title, `: qua ${other.passed}/${other.total} game${other.video_sent === true ? '' : ', chưa nộp video'}`);
    }
  }
  return text ? { text, entities } : null;
}

/** The sendMessage body (pure). No parse_mode: the name is made bold with an entity measured in UTF-16 units. */
export function buildHomeworkAlert({ alert, chatId, origin }) {
  const name = clean(alert?.student_name, MAX.name) || NAME_FALLBACK;
  const className = clean(alert?.class_name, MAX.className);
  const title = clean(alert?.title, MAX.title);
  const lead = '🎬 ';
  const first = `${lead}${name}${className ? ` (${className})` : ''} ${alert?.replaced === true ? 'vừa nộp lại video' : 'vừa nộp video'}`;
  const waiting = Number.isInteger(alert?.waiting) && alert.waiting >= 0 ? alert.waiting : null;
  const second = `“${title}”${waiting === null ? '' : ` · Đang chờ chấm: ${waiting} video`}`;
  const link = `${String(origin ?? '').replace(/\/+$/, '')}/admin/classes?class=${encodeURIComponent(alert?.class_id ?? '')}&mark=1&sub=${encodeURIComponent(alert?.sub_id ?? '')}`;
  let text = `${first}\n${second}`;
  const entities = [{ type: 'bold', offset: lead.length, length: name.length }]; // String length = UTF-16 units, as Telegram counts
  // The games part never costs the message: anything malformed or too long -> the message as before (others go first when too long).
  if (alert?.games && typeof alert.games === 'object') {
    for (const withOthers of [true, false]) {
      let block = null;
      try { block = gamesBlock(alert.games, withOthers); } catch { break; }
      if (!block) continue;
      const base = text.length + 1;
      if (base + block.text.length >= MAX_TEXT) continue;
      text = `${text}\n${block.text}`;
      for (const entity of block.entities) entities.push({ ...entity, offset: base + entity.offset });
      break;
    }
  }
  return {
    chat_id: chatId,
    text,
    entities,
    reply_markup: { inline_keyboard: [[{ text: '👉 Mở để chấm', url: link }]] },
  };
}

/** The short message for when the details could not be looked up: the video IS saved, so the teacher still hears.
 * No names, no class; the button opens the waiting list. */
export function buildFallbackAlert({ chatId, origin }) {
  return {
    chat_id: chatId,
    text: '🎬 Có video bài tập mới\nChưa đọc được tên và lớp.',
    reply_markup: { inline_keyboard: [[{ text: '👉 Mở danh sách chờ chấm', url: `${String(origin ?? '').replace(/\/+$/, '')}/admin/osad-inbox` }]] },
  };
}

/** One try. Resolves { ok } or { status } (a number, 'network' or 'timeout'). Never rejects. */
async function attempt(fetchImpl, url, body, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timedOut = new Promise((resolve) => { timer = setTimeout(() => { controller.abort(); resolve({ status: 'timeout' }); }, timeoutMs); });
  const sent = (async () => {
    try {
      const response = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal });
      try { response.body?.cancel?.().catch?.(() => {}); } catch { /* nothing to drain */ }
      return response.ok ? { ok: true } : { status: response.status };
    } catch {
      return { status: 'network' };
    }
  })();
  try { return await Promise.race([sent, timedOut]); } finally { clearTimeout(timer); }
}

const LOOKUP_TRIES = 3; // the first call + 2 retries on account_changed_retry
const LOOKUP_TIMEOUT_MS = 5000;

/** Asks the account (phase `alert`) for the teacher's details. Resolves the alert object, or null for ANY failure
 * (throw, bad receipt, 4xx/5xx, bad body, 5 s cap). Never rejects. */
async function lookupAlert(callAccount, { code, id, replaced }, timeoutMs) {
  const work = (async () => {
    // The games part reads more rows. The account layer answers 503 after ANY storage read error, so after a failure
    // (not a 409) we ask ONCE more with `basic: true`, which skips every games read: the teacher still gets the full message.
    let basic = false;
    for (let tryNumber = 0; tryNumber < LOOKUP_TRIES; tryNumber++) {
      const response = await callAccount('alert', basic ? { code, id, basic: true } : { code, id });
      if (!response) return null;
      let data = null;
      try { data = await response.json(); } catch { data = null; }
      if (response.status === 409 && data?.error === 'account_changed_retry') continue;
      if (response.status === 200 && data?.ok === true && data.alert && typeof data.alert === 'object') return { ...data.alert, replaced: replaced === true };
      if (response.status !== 200 && !basic) { basic = true; tryNumber--; continue; }
      return null;
    }
    return null;
  })().catch(() => null);
  let timer;
  const capped = new Promise((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  try { return await Promise.race([work, capped]); } finally { clearTimeout(timer); }
}

/** After a saved video: look up the details, then send ONE message: the full one, or the short one when the
 * lookup failed. Resolves true/false, never rejects. Nothing is looked up when the Telegram keys are missing.
 * `callAccount(phase, body)` is the gateway's own account call (receipt checks included). */
export async function lookupAndSendHomeworkAlert({ env, callAccount, saved, origin, fetchImpl, log = console.error, timeoutMs = TIMEOUT_MS, lookupTimeoutMs = LOOKUP_TIMEOUT_MS }) {
  try {
    if (!env?.TELEGRAM_BOT_TOKEN || !env?.TELEGRAM_CHAT_ID) return await sendHomeworkAlert({ env, origin, fetchImpl, log, timeoutMs });
    const alert = await lookupAlert(callAccount, saved ?? {}, lookupTimeoutMs);
    return await sendHomeworkAlert({ env, alert, origin, fetchImpl, log, timeoutMs });
  } catch {
    return false;
  }
}

/** Sends the alert (or the short message when `alert` is missing). Resolves true/false and NEVER rejects. A failure logs 'homework-alert' and a status only:
 * no token, name, code or URL. Missing keys -> false without a call. One more try on network/timeout, 429, 5xx. */
export async function sendHomeworkAlert({ env, alert, origin, fetchImpl, log = console.error, timeoutMs = TIMEOUT_MS }) {
  let status = 'error';
  try {
    const token = env?.TELEGRAM_BOT_TOKEN, chatId = env?.TELEGRAM_CHAT_ID;
    if (!token || !chatId) { try { log('homework-alert', 'keys_missing'); } catch { /* logging must not matter */ } return false; }
    const body = JSON.stringify(alert ? buildHomeworkAlert({ alert, chatId, origin }) : buildFallbackAlert({ chatId, origin }));
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    for (let tryNumber = 0; tryNumber < 2; tryNumber++) {
      const result = await attempt(fetchImpl, url, body, timeoutMs);
      if (result.ok) return true;
      status = result.status;
      const retryable = typeof status !== 'number' || status === 429 || status >= 500;
      if (!retryable) break;
    }
  } catch { /* fall through to the failure log */ }
  try { log('homework-alert', status); } catch { /* logging must not matter */ }
  return false;
}
