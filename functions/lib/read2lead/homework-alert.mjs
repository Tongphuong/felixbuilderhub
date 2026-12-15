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
  return {
    chat_id: chatId,
    text: `${first}\n${second}`,
    entities: [{ type: 'bold', offset: lead.length, length: name.length }], // String length = UTF-16 units, as Telegram counts
    reply_markup: { inline_keyboard: [[{ text: '👉 Mở để chấm', url: link }]] },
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

/** Sends the alert. Resolves true/false and NEVER rejects. A failure logs 'homework-alert' and a status only:
 * no token, name, code or URL. Missing keys -> false without a call. One more try on network/timeout, 429, 5xx. */
export async function sendHomeworkAlert({ env, alert, origin, fetchImpl, log = console.error, timeoutMs = TIMEOUT_MS }) {
  let status = 'error';
  try {
    const token = env?.TELEGRAM_BOT_TOKEN, chatId = env?.TELEGRAM_CHAT_ID;
    if (!token || !chatId) { try { log('homework-alert', 'keys_missing'); } catch { /* logging must not matter */ } return false; }
    const body = JSON.stringify(buildHomeworkAlert({ alert, chatId, origin }));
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
