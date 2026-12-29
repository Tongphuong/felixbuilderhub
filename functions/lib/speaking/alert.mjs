// SPK-HW 4.7: the Telegram message for a new speaking recording. Same retry rules as homework-alert.mjs
// (one more try on network/timeout, 429, 5xx). No token and no media URL in the message. Never rejects.
const TIMEOUT_MS = 5000;
const clean = (v, max) => Array.from(String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').trim()).slice(0, max).join('').trim();

export function mmss(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const LOOP_STATUS = { done: 'Đạt ✓', help: 'Cần giúp', heard_wrong: 'Máy nghe sai', no_check: 'Máy chưa chấm', gallery: 'Video có sẵn' };

/** The sendMessage body (pure). The name is made bold with an entity measured in UTF-16 units. */
export function buildSpeakingAlert({ info, chatId, origin }) {
  const name = clean(info?.name, 60) || 'Một bạn';
  const cls = clean(info?.class_name, 60);
  const lead = '🎙️ ';
  const first = `${lead}${name}${cls ? ` (${cls})` : ''} ${info?.replaced === true ? 'vừa nộp lại bài nói' : 'vừa nộp bài nói'}`;
  const status = LOOP_STATUS[info?.status]; // SPK-LOOP: only a finished loop has one
  const second = `${clean(info?.week_title, 120)} · ${mmss(info?.duration_s)}${status ? ` · ${status}` : ''}`;
  const link = `${String(origin ?? '').replace(/\/+$/, '')}/admin/speaking?student=${encodeURIComponent(info?.student_id ?? '')}&week=${encodeURIComponent(info?.week_id ?? '')}`;
  return {
    chat_id: chatId,
    text: `${first}\n${second}`,
    entities: [{ type: 'bold', offset: lead.length, length: name.length }],
    reply_markup: { inline_keyboard: [[{ text: '👉 Mở để chấm', url: link }]] },
  };
}

async function attempt(fetchImpl, url, body, timeoutMs) {
  const controller = new AbortController();
  let timer;
  const timedOut = new Promise((resolve) => { timer = setTimeout(() => { controller.abort(); resolve({ status: 'timeout' }); }, timeoutMs); });
  const sent = (async () => {
    try {
      const response = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: controller.signal });
      try { response.body?.cancel?.().catch?.(() => {}); } catch { /* nothing to drain */ }
      return response.ok ? { ok: true } : { status: response.status };
    } catch { return { status: 'network' }; }
  })();
  try { return await Promise.race([sent, timedOut]); } finally { clearTimeout(timer); }
}

/** Resolves true/false, never rejects. Missing keys = false without a call. A failure logs a status only. */
export async function sendSpeakingAlert({ env, info, origin, fetchImpl = globalThis.fetch, log = console.error, timeoutMs = TIMEOUT_MS }) {
  let status = 'error';
  try {
    const token = env?.TELEGRAM_BOT_TOKEN, chatId = env?.TELEGRAM_CHAT_ID;
    if (!token || !chatId) { try { log('speaking-alert', 'keys_missing'); } catch { /* ignore */ } return false; }
    const body = JSON.stringify(buildSpeakingAlert({ info, chatId, origin }));
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    for (let i = 0; i < 2; i++) {
      const result = await attempt(fetchImpl, url, body, timeoutMs);
      if (result.ok) return true;
      status = result.status;
      if (!(typeof status !== 'number' || status === 429 || status >= 500)) break;
    }
  } catch { /* fall through */ }
  try { log('speaking-alert', status); } catch { /* ignore */ }
  return false;
}

/** SPK-LOOP: the one alert when a loop ends. Fire and forget; no transcript. */
export function sendLoopAlert(context, { student, cls, week, record, status = record.loop.state }) {
  const alert = sendSpeakingAlert({
    env: context.env, fetchImpl: context.fetchImpl ?? globalThis.fetch, origin: new URL(context.request.url).origin,
    info: { name: student.name, class_name: cls.name, week_title: week.title, week_id: week.id, student_id: student.id, duration_s: record.duration_s, status },
  });
  try { context.waitUntil?.(alert); } catch { /* the alert never costs the child an answer */ }
}
