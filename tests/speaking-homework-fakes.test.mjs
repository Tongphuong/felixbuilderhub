// SPK-HW test helpers (no network, no real R2): an R2 fake that really honours onlyIf / etags, plus small builders.
// Only invented names (Minh, An, Vy) and made-up document ids live in this file.
import test from 'node:test';
import assert from 'node:assert/strict';

export const ORIGIN = 'https://example.test';
export const NOW = Date.parse('2026-12-21T03:00:00Z'); // 10:00 in Vietnam
export const DOC_A = 'DOCAAAAAAAAAAAAAAAAAAAA1';
export const DOC_B = 'DOCBBBBBBBBBBBBBBBBBBBB2';

const enc = new TextEncoder();
async function toBytes(value) {
  if (typeof value === 'string') return enc.encode(value);
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  const reader = value.getReader();
  const parts = [];
  for (;;) { const { done, value: v } = await reader.read(); if (done) break; parts.push(v); }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.byteLength; }
  return out;
}
const streamOf = (bytes) => new ReadableStream({ start(c) { c.enqueue(bytes); c.close(); } });

/** R2 fake. put() awaits the body, THEN checks the precondition and commits in one synchronous step (so races are real). */
export function makeBucket() {
  const store = new Map();
  let counter = 0;
  const b = {
    store,
    stats: { conflicts: 0, puts: [] },
    hooks: { afterBody: null, forceConflict: null }, // afterBody(key) may mutate the store between body read and commit
    async get(key, opts) {
      const o = store.get(key);
      if (!o) return null;
      let bytes = o.bytes;
      let range;
      if (opts?.range) { range = { offset: opts.range.offset, length: opts.range.length }; bytes = bytes.slice(range.offset, range.offset + range.length); }
      return {
        key, size: o.bytes.length, etag: o.etag, httpEtag: `"${o.etag}"`, httpMetadata: o.meta, range, body: streamOf(bytes),
        async text() { return new TextDecoder().decode(o.bytes); }, async json() { return JSON.parse(new TextDecoder().decode(o.bytes)); },
      };
    },
    async head(key) { const o = store.get(key); return o ? { key, size: o.bytes.length, etag: o.etag, httpEtag: `"${o.etag}"` } : null; },
    async put(key, value, opts = {}) {
      b.stats.puts.push({ key, kind: typeof value === 'string' ? 'string' : value instanceof Uint8Array ? 'bytes' : 'stream' });
      const bytes = await toBytes(value);
      if (b.hooks.afterBody) await b.hooks.afterBody(key);
      const cur = store.get(key);
      const c = opts.onlyIf;
      const forced = b.hooks.forceConflict?.(key);
      if (forced || (c && ((c.etagMatches !== undefined && (!cur || cur.etag !== c.etagMatches)) ||
        (c.etagDoesNotMatch !== undefined && cur && (c.etagDoesNotMatch === '*' || cur.etag === c.etagDoesNotMatch))))) {
        b.stats.conflicts++;
        return null;
      }
      const etag = `e${++counter}`;
      store.set(key, { bytes, etag, meta: opts.httpMetadata });
      return { key, size: bytes.length, etag };
    },
    async delete(key) { store.delete(key); },
    async list({ prefix = '', cursor } = {}) {
      const keys = [...store.keys()].filter((k) => k.startsWith(prefix)).sort();
      const start = cursor ? Number(cursor) : 0;
      const page = keys.slice(start, start + 2); // tiny pages so cursor handling is exercised
      const next = start + 2;
      return { objects: page.map((key) => ({ key })), truncated: next < keys.length, cursor: String(next) };
    },
    keys: (prefix = '') => [...store.keys()].filter((k) => k.startsWith(prefix)).sort(),
    json: (key) => JSON.parse(new TextDecoder().decode(store.get(key).bytes)),
    setJson: (key, v) => store.set(key, { bytes: enc.encode(JSON.stringify(v)), etag: `e${++counter}` }),
  };
  return b;
}

export function ctx(env, request, extra = {}) {
  const waits = [];
  return { request, env, waits, waitUntil: (p) => waits.push(p), now: () => NOW, ...extra };
}
export const drain = (c) => Promise.allSettled(c.waits);

export async function asJson(response) {
  let json = null;
  try { json = await response.clone().json(); } catch { /* not json */ }
  return { status: response.status, json, response };
}

export async function admin(mod, env, path, { method = 'POST', body, origin = ORIGIN, extra = {} } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (origin) headers.origin = origin;
  const request = new Request(ORIGIN + path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body) });
  const handler = mod[method === 'GET' ? 'onRequestGet' : method === 'PUT' ? 'onRequestPut' : 'onRequestPost'];
  return asJson(await handler(ctx(env, request, extra)));
}

export function childGet(mod, env, token, path, extra = {}) {
  const headers = token === null ? {} : { 'x-speaking-token': token };
  return mod.onRequestGet(ctx(env, new Request(ORIGIN + path, { headers }), extra));
}

/** A POST that fails the test if anything tries to buffer the body. Declared length may differ from the real bytes. */
export function uploadRequest(path, { token, type, length, bytes }) {
  const headers = new Headers();
  if (token) headers.set('x-speaking-token', token);
  if (type) headers.set('content-type', type);
  if (length !== undefined && length !== null) headers.set('content-length', String(length));
  const trap = (name) => () => { throw new Error(`body buffered via ${name}`); };
  const o = { method: 'POST', url: ORIGIN + path, headers, body: bytes ? streamOf(bytes) : null };
  for (const m of ['arrayBuffer', 'text', 'blob', 'formData', 'json', 'clone']) o[m] = trap(m);
  return o;
}
export const audioBytes = (n, fill = 7) => new Uint8Array(n).fill(fill);

export const taskOf = (over = {}) => ({
  question: 'What did you do at the weekend? … “tell us” → why?', hint: 'Use the past · speak slowly. Xin chào, con nhé.',
  steps: [{ label: 'First', starter: 'On Saturday I…' }, { label: 'Then', starter: 'After that…' }, { label: 'Because', starter: 'I liked it because…' }],
  media: 'video', max_s: 90, due: '2026-12-28', ...over,
});
export const weekOf = (id, over = {}) => ({ id, starts: `2026-12-${String(10 + Number(id.slice(1))).padStart(2, '0')}`, title: `Week ${id} · Minh’s trip`, kind: 'lesson', decks: [{ title: 'Deck one', doc: DOC_A }], task: taskOf(), ...over });

/** A roster with Minh and An in the talk class, Vy in the ielts class, built through the real admin routes. */
export async function buildWorld(routes, bucket = makeBucket()) {
  const env = { SPEAKING_MEDIA: bucket };
  const post = async (mod, path, body) => { const r = await admin(mod, env, path, { body }); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; };
  await post(routes.roster, '/api/admin/speaking/roster', { action: 'add_class', name: 'Talk Lab A', kind: 'talk' });
  await post(routes.roster, '/api/admin/speaking/roster', { action: 'add_class', name: 'IELTS B', kind: 'ielts' });
  const minh = (await post(routes.roster, '/api/admin/speaking/roster', { action: 'add_student', class_id: 'talk-lab-a', name: 'Minh' })).student;
  const an = (await post(routes.roster, '/api/admin/speaking/roster', { action: 'add_student', class_id: 'talk-lab-a', name: 'An' })).student;
  const vy = (await post(routes.roster, '/api/admin/speaking/roster', { action: 'add_student', class_id: 'ielts-b', name: 'Vy' })).student;
  const tok = (s) => s.link_path.split('#')[1];
  return { bucket, env, post, minh, an, vy, tokens: { minh: tok(minh), an: tok(an), vy: tok(vy) } };
}

test('the R2 fake really honours onlyIf and etags', async () => {
  const b = makeBucket();
  assert.ok(await b.put('k', 'a', { onlyIf: { etagDoesNotMatch: '*' } }));
  assert.equal(await b.put('k', 'b', { onlyIf: { etagDoesNotMatch: '*' } }), null, 'create-only refuses an existing key');
  const { etag } = await b.head('k');
  assert.equal(await b.put('k', 'c', { onlyIf: { etagMatches: 'stale' } }), null);
  assert.ok(await b.put('k', 'd', { onlyIf: { etagMatches: etag } }));
  assert.equal(await b.put('k', 'e', { onlyIf: { etagMatches: etag } }), null, 'the old etag no longer matches');
  assert.equal(await b.put('missing', 'x', { onlyIf: { etagMatches: 'e1' } }), null);
  const part = await b.get('k', { range: { offset: 0, length: 0 } });
  assert.equal(part.range.length, 0);
});
