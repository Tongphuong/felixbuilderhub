// POST /api/admin/speaking/slides {doc, version, count, w, h}: checks every page exists, writes the manifest LAST,
// then deletes versions older than the previous one. Children only ever see a manifest's complete version. Spec 4.5.
import { adminGate, badBody, busy, clock, fail, guarded, ok, readBody } from '../../../lib/speaking/access.mjs';
import { deckStoreId, manifestKey, slideKey, updateJson } from '../../../lib/speaking/store.mjs';
import { ID, MAX_SLIDES } from '../../../lib/speaking/validate.mjs';

const int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;

async function listAll(bucket, prefix) {
  const keys = [];
  let cursor;
  do {
    const page = await bucket.list({ prefix, cursor });
    for (const o of page.objects ?? []) keys.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return keys;
}

export async function onRequestPost(context) {
  return guarded(async () => {
    const gate = adminGate(context);
    if (gate.response) return gate.response;
    const { bucket } = gate;
    const b = await readBody(context.request);
    if (!b) return badBody();
    if (!ID.doc.test(String(b.doc)) || !ID.version.test(String(b.version)) || !int(b.count, 1, MAX_SLIDES) || !int(b.w, 1, 8000) || !int(b.h, 1, 8000)) {
      return fail(400, 'bad_request', 'Thông tin slide không đúng.');
    }
    const store = await deckStoreId(b.doc);
    const heads = await Promise.all(Array.from({ length: b.count }, async (_, i) => ((await bucket.head(slideKey(store, b.version, i + 1))) ? 0 : i + 1)));
    const missing = heads.filter(Boolean);
    if (missing.length) return fail(409, 'pages_missing', `Còn thiếu ${missing.length} trang, thầy gửi lại các trang đó nhé.`, { missing });

    let previous = null;
    const r = await updateJson(bucket, manifestKey(store), (cur) => {
      previous = cur?.version ?? null;
      return { write: { v: 1, version: b.version, count: b.count, w: b.w, h: b.h, updated_at: new Date(clock(context)).toISOString() } };
    });
    if (r.busy) return busy(true);

    // Cleanup is best effort and only after the swap: keep the new copy and the one before it.
    try {
      const keepFrom = previous && previous < b.version ? previous : b.version;
      const prefix = `slides/${store}/`;
      for (const key of await listAll(bucket, prefix)) {
        const version = key.slice(prefix.length).split('/')[0];
        if (ID.version.test(version) && version < keepFrom) await bucket.delete(key);
      }
    } catch { /* an old copy left behind costs nothing */ }
    return ok({ count: b.count, version: b.version });
  }, { admin: true });
}
