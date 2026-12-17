// PUT /api/admin/speaking/slide?doc=&version=&n=  body image/webp, <= 2 MB, RIFF....WEBP signature, n <= 120. Spec section 4.5.
// The cap is small and fixed, so the body is read with a hard byte limit (never trusting Content-Length alone).
import { adminGate, fail, guarded, ok } from '../../../lib/speaking/access.mjs';
import { deckStoreId, slideKey } from '../../../lib/speaking/store.mjs';
import { ID, MAX_SLIDES, bareType } from '../../../lib/speaking/validate.mjs';

const MAX_BYTES = 2 * 1024 * 1024;

async function readCapped(body, cap) {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) { try { await reader.cancel(); } catch { /* stop reading */ } return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}
const isWebp = (b) => b.length >= 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP';

export async function onRequestPut(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { request } = context;
    const q = new URL(request.url).searchParams;
    const doc = q.get('doc') ?? '', version = q.get('version') ?? '', n = Number(q.get('n'));
    if (!ID.doc.test(doc) || !ID.version.test(version) || !Number.isInteger(n) || n < 1 || n > MAX_SLIDES) return fail(400, 'bad_request', 'Mã slide, phiên bản hoặc số trang không đúng.');
    if (bareType(request.headers.get('content-type')) !== 'image/webp') return fail(415, 'type_invalid', 'Trang slide phải là ảnh WebP.');
    const declared = request.headers.get('content-length');
    if (declared && Number(declared) > MAX_BYTES) { try { request.body?.cancel().catch(() => {}); } catch { /* ignore */ } return fail(413, 'too_large', 'Trang slide lớn hơn 2MB.'); }
    const bytes = await readCapped(request.body, MAX_BYTES);
    if (bytes === null) return fail(413, 'too_large', 'Trang slide lớn hơn 2MB.');
    if (bytes.length === 0) return fail(400, 'empty', 'Trang slide đang trống.');
    if (!isWebp(bytes)) return fail(415, 'type_invalid', 'Tệp này không phải ảnh WebP.');
    await gate.bucket.put(slideKey(await deckStoreId(doc), version, n), bytes, { httpMetadata: { contentType: 'image/webp' } });
    return ok({ n });
  }, { admin: true });
}
