// R2L-CLASS-LINK: "🔗 Chép link" — copy a kid's personal sign-in link. No DOM; everything is passed in so node tests can drive it.
const TOKEN = /^[0-9a-f]{32}$/;
const nm = (name) => String(name || '').trim() || 'học sinh này';

export const LINK_TEXT = {
  button: () => '🔗 Chép link',
  busy: () => 'Đang lấy link…',
  done: (name) => `Đã chép link của ${nm(name)}`,
  manual: (name) => `Máy không tự chép được. Thầy chép tay link của ${nm(name)} nhé:`,
  hide: () => 'Ẩn',
  error: (name) => `Chưa lấy được link của ${nm(name)}. Thầy thử lại nhé.`,
};

// The list is oldest first, so the newest usable link is the last usable item.
export function newestLinkToken(items) {
  const list = Array.isArray(items) ? items : [];
  for (let i = list.length - 1; i >= 0; i--) {
    const it = list[i];
    if (it && !it.is_expired && typeof it.token === 'string' && TOKEN.test(it.token)) return it.token;
  }
  return '';
}

const running = new Map();

export function getStudentLink({ fetch, code, origin }) {
  if (running.has(code)) return running.get(code);   // a double tap shares one request: never two links
  const url = `/api/admin/codes/${encodeURIComponent(code)}/links`;
  const p = (async () => {
    const res = await fetch(url);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data || data.ok === false || !Array.isArray(data.items)) throw new Error('list_failed');
    const token = newestLinkToken(data.items);
    if (token) return `${origin}/r2l/start?t=${token}`;
    const made = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const out = await made.json().catch(() => ({}));
    if (!made.ok || !out || !out.ok || !out.link) throw new Error('create_failed');
    return String(out.link);
  })();
  running.set(code, p);
  const forget = () => { if (running.get(code) === p) running.delete(code); };
  p.then(forget, forget);
  return p;
}

// Call straight from the tap: Safari only allows copying inside it.
export async function copyText({ linkPromise, clipboard, ClipboardItem, Blob }) {
  let early = null;
  if (clipboard && typeof clipboard.write === 'function' && ClipboardItem && Blob) {
    try {
      early = clipboard.write([new ClipboardItem({ 'text/plain': linkPromise.then((t) => new Blob([t], { type: 'text/plain' })) })]);
    } catch { early = null; }
  }
  linkPromise.catch(() => {});
  if (early) {
    const ok = await early.then(() => true, () => false);
    if (ok) return { copied: true, link: await linkPromise };
  }
  const link = await linkPromise;   // a failed link throws: that is not "could not copy"
  try {
    await clipboard.writeText(link);
    return { copied: true, link };
  } catch {
    return { copied: false, link };
  }
}

// One copy at a time, for any kid: a slow copy for kid A must never land after kid B's and leave A on the clipboard.
let copying = false;
export function copyStudentLink({ fetch, code, origin, clipboard, ClipboardItem, Blob }) {
  if (copying) return null;   // ignored tap: no request, no clipboard call
  copying = true;
  let p;
  try {
    p = copyText({ linkPromise: getStudentLink({ fetch, code, origin }), clipboard, ClipboardItem, Blob });
  } catch (e) { copying = false; throw e; }
  const release = () => { copying = false; };
  p.then(release, release);
  return p;
}
