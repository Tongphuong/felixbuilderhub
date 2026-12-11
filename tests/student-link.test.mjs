// R2L-CLASS-LINK: the copy-a-kid's-link logic, driven with fake fetch/clipboard. Made-up codes and tokens only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newestLinkToken, getStudentLink, copyText, LINK_TEXT } from '../src/lib/student-link.mjs';

const T1 = 'a'.repeat(32), T2 = 'b'.repeat(32), T3 = 'c'.repeat(32);
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
function api({ items = [], listStatus = 200, listBody, post } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push([init?.method || 'GET', url]);
    if (init?.method === 'POST') return post ? post() : res({ ok: true, token: T3, link: `https://x.test/r2l/start?t=${T3}` });
    return res(listBody || { ok: true, items }, listStatus);
  };
  return { fetch, calls };
}

test('newestLinkToken: last usable item; skips expired and malformed tokens', () => {
  assert.equal(newestLinkToken([{ token: T1 }, { token: T2 }]), T2);
  assert.equal(newestLinkToken([{ token: T1 }, { token: T2, is_expired: true }]), T1);
  assert.equal(newestLinkToken([{ token: 'ABC' }, { token: 'A'.repeat(32) }, { token: T1.slice(1) }, null, {}]), '');
  assert.equal(newestLinkToken(undefined), '');
});

test('getStudentLink: reuses the newest unexpired link and never POSTs', async () => {
  const a = api({ items: [{ token: T1 }, { token: T2 }] });
  assert.equal(await getStudentLink({ fetch: a.fetch, code: 'K1', origin: 'https://x.test' }), `https://x.test/r2l/start?t=${T2}`);
  assert.deepEqual(a.calls, [['GET', '/api/admin/codes/K1/links']]);
});

test('getStudentLink: creates one only when the list loaded fine and has no usable link', async () => {
  const a = api({ items: [{ token: T1, is_expired: true }] });
  assert.equal(await getStudentLink({ fetch: a.fetch, code: 'K2', origin: 'https://x.test' }), `https://x.test/r2l/start?t=${T3}`);
  assert.deepEqual(a.calls.map((c) => c[0]), ['GET', 'POST']);
  const bad = api({ items: [], post: () => res({ ok: false }, 500) });
  await assert.rejects(getStudentLink({ fetch: bad.fetch, code: 'K3', origin: 'o' }));
});

test('getStudentLink: a failed list (HTTP or ok:false or thrown) never makes a link', async () => {
  for (const a of [api({ listStatus: 500, listBody: { ok: false } }), api({ listBody: { ok: false } }), { calls: [], fetch: async () => { throw new Error('offline'); } }]) {
    await assert.rejects(getStudentLink({ fetch: a.fetch, code: 'K4', origin: 'o' }));
    assert.ok(!a.calls.some((c) => c[0] === 'POST'));
  }
});

test('getStudentLink: a double tap shares one promise (one link), and it is forgotten after', async () => {
  const a = api({ items: [] });
  const [x, y] = await Promise.all([getStudentLink({ fetch: a.fetch, code: 'K5', origin: 'o' }), getStudentLink({ fetch: a.fetch, code: 'K5', origin: 'o' })]);
  assert.equal(x, y);
  assert.equal(a.calls.filter((c) => c[0] === 'POST').length, 1);
  await getStudentLink({ fetch: a.fetch, code: 'K5', origin: 'o' });   // settled: the next tap asks again
  assert.equal(a.calls.filter((c) => c[0] === 'GET').length, 2);
});

class CI { constructor(o) { this.o = o; } }
class BL { constructor(p) { this.p = p; } }

test('copyText: writes the link through ClipboardItem synchronously (inside the tap)', async () => {
  let writes = 0, sawSync = false;
  const clipboard = { write: (items) => { writes++; sawSync = true; return items[0].o['text/plain'].then((b) => assert.equal(b.p[0], 'LINK')); }, writeText: async () => { throw new Error('unused'); } };
  const p = copyText({ linkPromise: Promise.resolve('LINK'), clipboard, ClipboardItem: CI, Blob: BL });
  assert.ok(sawSync, 'write() was called before any await');
  assert.deepEqual(await p, { copied: true, link: 'LINK' });
  assert.equal(writes, 1);
});

test('copyText: falls back to writeText, then to manual; a failed link throws and never reads as "could not copy"', async () => {
  const t = [];
  assert.deepEqual(await copyText({ linkPromise: Promise.resolve('L'), clipboard: { writeText: async (x) => t.push(x) } }), { copied: true, link: 'L' });
  assert.deepEqual(t, ['L']);
  const rej = { write: async () => { throw new Error('denied'); }, writeText: async (x) => t.push('wt:' + x) };
  assert.deepEqual(await copyText({ linkPromise: Promise.resolve('L'), clipboard: rej, ClipboardItem: CI, Blob: BL }), { copied: true, link: 'L' });
  const none = { write: async () => { throw new Error('d'); }, writeText: async () => { throw new Error('d'); } };
  assert.deepEqual(await copyText({ linkPromise: Promise.resolve('L'), clipboard: none, ClipboardItem: CI, Blob: BL }), { copied: false, link: 'L' });
  assert.deepEqual(await copyText({ linkPromise: Promise.resolve('L'), clipboard: undefined }), { copied: false, link: 'L' });
  const failing = { write: (items) => items[0].o['text/plain'].then(() => {}), writeText: async () => {} };
  await assert.rejects(copyText({ linkPromise: Promise.reject(new Error('nolink')), clipboard: failing, ClipboardItem: CI, Blob: BL }), /nolink/);
});

test('Vietnamese strings; empty name reads "học sinh này"', () => {
  assert.equal(LINK_TEXT.button(), '🔗 Chép link');
  assert.equal(LINK_TEXT.busy(), 'Đang lấy link…');
  assert.equal(LINK_TEXT.done('Na'), 'Đã chép link của Na');
  assert.equal(LINK_TEXT.manual('Na'), 'Máy không tự chép được. Thầy chép tay link của Na nhé:');
  assert.equal(LINK_TEXT.hide(), 'Ẩn');
  assert.equal(LINK_TEXT.error(''), 'Chưa lấy được link của học sinh này. Thầy thử lại nhé.');
});

test('the library has no DOM access', () => {
  assert.ok(!/\b(document|window|navigator|location)\b/.test(readFileSync('src/lib/student-link.mjs', 'utf8').replace(/\/\/.*$/gm, '')));
});
