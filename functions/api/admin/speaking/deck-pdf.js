// GET /api/admin/speaking/deck-pdf?doc=  Spec section 4.5: fetches the deck as a PDF from Google, fixed host,
// redirects only to https docs.google.com or *.googleusercontent.com, 15 s, 30 MB cap, must start with %PDF-.
import { adminGate, fail, guarded } from '../../../lib/speaking/access.mjs';
import { ID } from '../../../lib/speaking/validate.mjs';

const MAX_BYTES = 30 * 1024 * 1024;
const TIMEOUT_MS = 15000;
const MAX_HOPS = 5;
const PRIVATE_VI = 'File này đang để riêng tư. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé.';

export const allowedHost = (url) => url.protocol === 'https:' && !url.username && !url.password && !url.port &&
  (url.hostname === 'docs.google.com' || url.hostname.endsWith('.googleusercontent.com'));

export async function onRequestGet(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const doc = new URL(context.request.url).searchParams.get('doc') ?? '';
    if (!ID.doc.test(doc)) return fail(400, 'bad_request', 'Mã slide không đúng.');
    const fetchImpl = context.fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), context.deckTimeoutMs ?? TIMEOUT_MS);
    let handedOff = false;
    try {
      let url = new URL(`https://docs.google.com/presentation/d/${doc}/export/pdf`);
      let response = null;
      for (let hop = 0; hop <= MAX_HOPS; hop++) {
        response = await fetchImpl(url.toString(), { redirect: 'manual', signal: controller.signal, headers: { Accept: 'application/pdf' } });
        if (response.status >= 300 && response.status < 400) {
          let next = null;
          try { next = new URL(response.headers.get('location') ?? '', url); } catch { next = null; }
          try { response.body?.cancel?.().catch?.(() => {}); } catch { /* ignore */ }
          if (!next || !allowedHost(next)) return fail(422, 'deck_private', PRIVATE_VI); // a login page or anything else: not ours to follow
          url = next;
          response = null;
          continue;
        }
        break;
      }
      if (!response || response.status !== 200 || !response.body) {
        try { response?.body?.cancel?.().catch?.(() => {}); } catch { /* ignore */ }
        return fail(422, 'deck_private', PRIVATE_VI);
      }
      const declared = Number(response.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > MAX_BYTES) { try { response.body.cancel(); } catch { /* ignore */ } return fail(413, 'deck_too_large', 'File PDF lớn hơn 30MB.'); }

      const reader = response.body.getReader();
      const head = [];
      let headLen = 0, total = 0;
      while (headLen < 5) {
        const { done, value } = await reader.read();
        if (done) break;
        head.push(value); headLen += value.byteLength;
      }
      const first = new Uint8Array(headLen);
      let at = 0;
      for (const c of head) { first.set(c, at); at += c.byteLength; }
      if (String.fromCharCode(...first.slice(0, 5)) !== '%PDF-') { try { await reader.cancel(); } catch { /* ignore */ } return fail(422, 'deck_private', PRIVATE_VI); }
      total = headLen;
      if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } return fail(413, 'deck_too_large', 'File PDF lớn hơn 30MB.'); }
      let sentFirst = false;
      const stream = new ReadableStream({
        async pull(ctrl) {
          if (!sentFirst) { sentFirst = true; ctrl.enqueue(first); return; }
          const { done, value } = await reader.read();
          if (done) { clearTimeout(timer); ctrl.close(); return; }
          total += value.byteLength;
          if (total > MAX_BYTES) { try { await reader.cancel(); } catch { /* ignore */ } clearTimeout(timer); ctrl.error(new Error('too_large')); return; }
          ctrl.enqueue(value);
        },
        cancel() { clearTimeout(timer); return reader.cancel(); },
      });
      handedOff = true;
      return new Response(stream, { status: 200, headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    } catch (error) {
      clearTimeout(timer);
      if (controller.signal.aborted) return fail(504, 'deck_timeout', 'Google trả lời quá lâu. Thầy thử lại nhé.');
      return fail(502, 'fetch_failed', 'Chưa tải được file từ Google. Thầy thử lại hoặc chọn file PDF nhé.');
    } finally {
      if (!handedOff) clearTimeout(timer);
    }
  }, { admin: true });
}
