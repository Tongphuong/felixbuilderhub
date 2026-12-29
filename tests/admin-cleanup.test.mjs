// R2L-ADMIN-TIDY: clean-up, full delete of one code, class delete. Synthetic data, mocked KV only.
import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestPost as cleanup } from '../functions/api/admin/codes/cleanup.js';
import { onRequestDelete as deleteCode } from '../functions/api/admin/codes/[code].js';
import { onRequestDelete as deleteClass } from '../functions/api/admin/classes/[id].js';
import { authorizeParentCode } from '../functions/api/parent/portfolio.js';
import { todayVN } from '../functions/api/admin/_classes.js';
import { findDormantCodes } from '../scripts/cleanup-dormant-codes.mjs';
import { SAY_COUNTER_PREFIXES } from '../functions/lib/read2lead/code-records.mjs';
import { SELF_SAY_RATE_PREFIX } from '../functions/api/read2lead-self-say.js';
import { SAY_RATE_PREFIX } from '../functions/api/read2lead-homework-say.js';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { DatabaseSync } from 'node:sqlite';

const daysAgo = (n) => new Date(Date.parse(`${todayVN()}T00:00:00Z`) - n * 86400000).toISOString().slice(0, 10);

/** A KV mock with real prefix listing and two-key pages, so paging is exercised. */
function makeKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    values,
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return options?.type === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { values.set(key, value); },
    async delete(key) { values.delete(key); },
    async list({ prefix = '', cursor } = {}) {
      const all = [...values.keys()].filter((k) => k.startsWith(prefix)).sort();
      const rest = all.filter((k) => !cursor || k > cursor);
      const page = rest.slice(0, 2);
      return { keys: page.map((name) => ({ name })), list_complete: rest.length <= 2, cursor: rest.length > 2 ? page.at(-1) : null };
    },
  };
}

/** An R2 mock: prefix listing in pages of 1000 with a cursor, array delete capped at 1000 like the real one. */
function makeR2(keys = []) {
  const objects = new Set(keys);
  return {
    objects, batches: [], fail: null,
    async list({ prefix = '', cursor } = {}) {
      if (this.fail === 'list') throw new Error('r2 down');
      const rest = [...objects].filter((k) => k.startsWith(prefix) && (!cursor || k > cursor)).sort();
      const page = rest.slice(0, 1000);
      return { objects: page.map((key) => ({ key })), truncated: rest.length > 1000, cursor: rest.length > 1000 ? page.at(-1) : undefined };
    },
    async delete(batch) {
      if (this.fail === 'delete') throw new Error('r2 down');
      assert.ok(Array.isArray(batch) && batch.length <= 1000, 'array form, at most 1000 keys');
      this.batches.push(batch.length);
      for (const key of batch) objects.delete(key);
    },
  };
}

const code = (extra = {}) => ({
  origin: 'self_serve', issued_at: daysAgo(40), expires_at: daysAgo(-100), last_used_at: null,
  student_profile: { student_name: 'Kid' }, progress: { packs_created: 0 }, ...extra,
});

async function call(handler, env, { body, params = {}, method = 'POST' } = {}) {
  const response = await handler({
    request: new Request('https://example.com/x', { method, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) }),
    env, params,
  });
  return { status: response.status, body: await response.json() };
}

/** Every family of key one child can have. */
function everything(c, token = `tok-${c}`, task = `task-${c}`) {
  return {
    [c]: code({ is_test: true, progress: { current_pack: { task_id: task } } }),
    [`progress:${c}`]: { schema_version: 2 },
    [`osad_self:${c}`]: { days_seen: [daysAgo(1)] },
    [`osad_hw:${c}`]: { games: {} },
    [`portfolio:${c}`]: [],
    [`r2l_links:${c}`]: [{ token }, { token: `${token}-2` }],
    [`r2l_link:${token}`]: { access_code: c },
    [`r2l_link:${token}-2`]: { access_code: c },
    [`flagged-words:${c}`]: ['a'],
    [`shd-rl:${c}`]: { count: 1 },
    [`selfsay-rl:${c}`]: { count: 1 },
    [`hwsay-rl:${c}`]: { count: 1 },
    [`task:${task}`]: { state: 'done' },
    [`parent_tasks:${c}:2026-W52`]: {},
    [`parent_tasks:${c}:2026-W51`]: {},
    [`parent_tasks:${c}:2026-W50`]: {},
    [`convo-daily:${c}:2026-12-29`]: '1',
    [`dropoff:2026-12-28:${c}:pack-1`]: {},
    [`dropoff:2026-12-29:${c}:pack-2`]: {},
  };
}

const classes = (...codes) => ({ 'admin:classes:v1': { classes: [{ id: 'class-a', name: 'Lớp A', student_codes: codes }] } });

test('the speech rate counters in the delete list are the ones the routes write', () => {
  assert.deepEqual([...SAY_COUNTER_PREFIXES], [SELF_SAY_RATE_PREFIX, SAY_RATE_PREFIX]);
});

test('dry run groups codes, keeps class kids and used kids out, deletes nothing', async () => {
  const kv = makeKv({
    ...classes('R2L-CLASS-1111'),
    'R2L-TEST-1111': code({ is_test: true, expires_at: daysAgo(3) }),
    'R2L-OLD-1111': code({ expires_at: daysAgo(1), origin: undefined }),
    'R2L-TODAY-1111': code({ expires_at: todayVN(), origin: undefined }),
    'R2L-DORM-1111': code(),
    'R2L-CLASS-1111': code({ is_test: true, expires_at: daysAgo(3) }),
    'R2L-EDGE-1111': code({ issued_at: daysAgo(30) }),
    'R2L-NEW-1111': code({ issued_at: daysAgo(5) }),
    'R2L-ADMIN-1111': code({ origin: undefined }),
    'R2L-PACK-1111': code({ progress: { packs_created: 1 } }),
    'R2L-PROG-1111': code(),
    'progress:R2L-PROG-1111': { schema_version: 2 },
    'R2L-LINK-1111': code(),
    'r2l_links:R2L-LINK-1111': [{ token: 'l1' }],
    'r2l_link:l1': { access_code: 'R2L-LINK-1111', last_used_at: daysAgo(35) },
    'R2L-SELF-1111': code(),
    'osad_self:R2L-SELF-1111': { listens: { 'c1-b01-s05': 1 } },
    'R2L-BROKEN-1111': code(),
    'osad_self:R2L-BROKEN-1111': '{not json',
  });
  const before = [...kv.values];
  const out = await call(cleanup, { READ2LEAD_CODES: kv }, { body: { dry_run: true } });
  assert.equal(out.status, 200);
  const names = Object.fromEntries(Object.entries(out.body.groups).map(([g, items]) => [g, items.map((i) => i.code).sort()]));
  assert.deepEqual(names, { test: ['R2L-TEST-1111'], expired: ['R2L-OLD-1111'], dormant: ['R2L-DORM-1111'] });
  assert.deepEqual(out.body.groups.dormant[0], {
    code: 'R2L-DORM-1111', student_name: 'Kid', issued_at: daysAgo(40), expires_at: daysAgo(-100), last_active: null, origin: 'self_serve',
  });
  assert.deepEqual([...kv.values], before, 'a dry run writes and deletes nothing');

  // Never wider than the dormant rule of the maintenance script (which includes day 30; "more than 30" does not).
  const script = (await findDormantCodes({ READ2LEAD_CODES: kv })).dormant.map((d) => d.code);
  for (const item of out.body.groups.dormant) assert.ok(script.includes(item.code));
});

test('delete re-checks every code and removes only the ones that still match', async () => {
  const kv = makeKv({
    ...classes('R2L-CLASS-1111'),
    ...everything('R2L-GONE-1111'),
    ...everything('R2L-KEEP-2222'),
    'R2L-CLASS-1111': code({ is_test: true }),
    'R2L-USED-1111': code(),
    'progress:R2L-USED-1111': { schema_version: 2 },
  });
  const keep = [...kv.values].filter(([k]) => !k.includes('R2L-GONE-1111') && !k.includes('tok-R2L-GONE') && !k.includes('task-R2L-GONE'));
  const out = await call(cleanup, { READ2LEAD_CODES: kv, R2L_MEDIA: makeR2() }, {
    body: { dry_run: false, codes: ['R2L-GONE-1111', 'R2L-CLASS-1111', 'R2L-USED-1111', 'R2L-NOPE-0000', 'admin:classes:v1', 'R2L-GONE-1111'] },
  });
  assert.deepEqual(out.body, { ok: true, deleted: ['R2L-GONE-1111'], skipped: [
    { code: 'R2L-CLASS-1111', reason: 'in_class' },
    { code: 'R2L-USED-1111', reason: 'no_longer_matches' },
    { code: 'R2L-NOPE-0000', reason: 'not_found' },
    { code: 'admin:classes:v1', reason: 'not_found' },
  ], files_removed: 0 });
  assert.deepEqual([...kv.values], keep, 'every record of the deleted code is gone and nothing else');
});

test('bad bodies are refused and nothing but an explicit dry_run:false deletes', async () => {
  const kv = makeKv(everything('R2L-GONE-1111'));
  const env = { READ2LEAD_CODES: kv };
  const size = kv.values.size;
  assert.equal((await call(cleanup, env, { body: '{oops' })).body.error, 'invalid_json');
  for (const body of [
    { codes: ['R2L-GONE-1111'] }, { dry_run: 'false', codes: ['R2L-GONE-1111'] }, { dry_run: false }, { dry_run: false, codes: [] },
    { dry_run: false, codes: [5] }, { dry_run: false, codes: Array.from({ length: 201 }, (_, i) => `R2L-X-${i}`) },
  ]) {
    const out = await call(cleanup, env, { body });
    assert.equal(out.status, 400, JSON.stringify(body).slice(0, 60));
    assert.equal(out.body.error, 'codes_invalid');
  }
  assert.equal(kv.values.size, size);
});

test('single delete removes every record of that child and nothing of another', async () => {
  const kv = makeKv({ ...everything('R2L-GONE-1111'), ...everything('R2L-GONE-11112') });
  const progressKv = makeKv({ 'progress:R2L-GONE-1111': { schema_version: 2 } });
  kv.values.delete('progress:R2L-GONE-1111');
  const other = [...kv.values].filter(([k]) => /11112/.test(k));
  const out = await call(deleteCode, { READ2LEAD_CODES: kv, READ2LEAD_PROGRESS: progressKv, R2L_MEDIA: makeR2() }, { method: 'DELETE', params: { code: 'R2L-GONE-1111' } });
  assert.deepEqual(out.body, { ok: true, code: 'R2L-GONE-1111', removed: Object.keys(everything('R2L-GONE-1111')).length, files_removed: 0 });
  assert.deepEqual([...kv.values], other);
  assert.equal(progressKv.values.size, 0);
});

test('single delete refuses a child in a class, an unknown code and a system key', async () => {
  const kv = makeKv({ ...classes('R2L-CLASS-1111'), ...everything('R2L-CLASS-1111') });
  const env = { READ2LEAD_CODES: kv };
  const size = kv.values.size;
  const refused = await call(deleteCode, env, { method: 'DELETE', params: { code: 'R2L-CLASS-1111' } });
  assert.equal(refused.status, 409);
  assert.deepEqual(refused.body, { ok: false, error: 'code_in_class', class_id: 'class-a', class_name: 'Lớp A',
    message: 'Mã này đang ở lớp Lớp A. Hãy xóa khỏi lớp trước.' });
  for (const params of [{ code: 'R2L-NOPE-0000' }, { code: 'admin:classes:v1' }]) {
    const out = await call(deleteCode, env, { method: 'DELETE', params });
    assert.equal(out.status, 404);
    assert.equal(out.body.error, 'not_found');
  }
  assert.equal(kv.values.size, size);
});

test('class delete keeps the children, their records and their sign-in', async () => {
  const kv = makeKv({
    'admin:classes:v1': { classes: [
      { id: 'class-a', name: 'A', student_codes: ['R2L-KID-1111', 'R2L-KID-2222'] },
      { id: 'class-b', name: 'B', student_codes: [] },
    ] },
    ...everything('R2L-KID-1111'),
    'osad_assign:class-a': { assignments: [] },
    'osad_assign:class-b': { assignments: [] },
  });
  const env = { READ2LEAD_CODES: kv };
  const kid = [...kv.values].filter(([k]) => k !== 'admin:classes:v1' && !k.startsWith('osad_assign:'));
  const out = await call(deleteClass, env, { method: 'DELETE', params: { id: 'class-a' } });
  assert.deepEqual(out.body, { ok: true, id: 'class-a', students_kept: 2 });
  assert.deepEqual(JSON.parse(kv.values.get('admin:classes:v1')).classes.map((c) => c.id), ['class-b']);
  assert.equal(kv.values.has('osad_assign:class-a'), false);
  assert.equal(kv.values.has('osad_assign:class-b'), true);
  assert.deepEqual([...kv.values].filter(([k]) => k !== 'admin:classes:v1' && !k.startsWith('osad_assign:')), kid);
  const auth = await authorizeParentCode({ request: new Request('https://example.com/'), env }, 'R2L-KID-1111');
  assert.equal(auth.code, 'R2L-KID-1111');
  assert.equal(auth.response, undefined);
  const again = await call(deleteClass, env, { method: 'DELETE', params: { id: 'class-a' } });
  assert.equal(again.status, 404);
  assert.equal(again.body.error, 'class_not_found');
});

test('the unified account host serves clean-up, full delete and class delete', async (t) => {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const transaction = (work) => { db.exec('BEGIN'); try { const r = work(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const media = makeR2(['osad/subs/R2L-ONE-1111/a.mp4', 'portfolio/R2L-TWO-2222/b.mp4', 'homework/class-a/c.jpg']);
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { ADMIN_PASSWORD: 'pw', R2L_MEDIA: media } });
  const rows = (ns) => db.prepare('SELECT key FROM read2lead_account_kv WHERE namespace=? ORDER BY key').all(ns).map((r) => r.key);
  const put = (key, value, ns = 'codes') => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL)').run(ns, key, JSON.stringify(value));
  const send = async (path, method, body) => {
    const response = await service(new Request(`https://example.com${path}`, { method,
      headers: { Authorization: `Basic ${btoa('admin:pw')}`, Origin: 'https://example.com', 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}) }));
    return { status: response.status, body: await response.json() };
  };
  for (const c of ['R2L-ONE-1111', 'R2L-TWO-2222']) {
    put(c, code({ is_test: true }));
    put(`progress:${c}`, { schema_version: 2 }, 'progress');
    put(`dropoff:2026-12-29:${c}:p`, {});
  }
  put('admin:classes:v1', { classes: [{ id: 'class-a', name: 'A', student_codes: [] }] });

  const dry = await send('/api/admin/codes/cleanup', 'POST', { dry_run: true });
  assert.deepEqual(dry.body.groups.test.map((i) => i.code).sort(), ['R2L-ONE-1111', 'R2L-TWO-2222']);
  const before = rows('codes');
  media.fail = 'delete';
  assert.equal((await send('/api/admin/codes/cleanup', 'POST', { dry_run: false, codes: ['R2L-ONE-1111', 'R2L-TWO-2222'] })).status, 502);
  assert.equal((await send('/api/admin/codes/R2L-TWO-2222', 'DELETE')).status, 502);
  assert.deepEqual(rows('codes'), before, 'no record goes while its files are still there');
  media.fail = null;
  const cleaned = await send('/api/admin/codes/cleanup', 'POST', { dry_run: false, codes: ['R2L-ONE-1111'] });
  assert.deepEqual([cleaned.body.deleted, cleaned.body.files_removed], [['R2L-ONE-1111'], 1]);
  const single = await send('/api/admin/codes/R2L-TWO-2222', 'DELETE');
  assert.deepEqual([single.body.removed, single.body.files_removed], [3, 1]);
  assert.deepEqual([...media.objects], ['homework/class-a/c.jpg']);
  assert.equal((await send('/api/admin/classes/class-a', 'DELETE')).body.ok, true);
  assert.deepEqual(rows('codes'), ['admin:classes:v1']);
  assert.deepEqual(rows('progress'), []);
});

test('code delete removes that code\'s videos only, over more than 1000 files', async () => {
  const kv = makeKv({ 'R2L-ABC': code({ is_test: true }), 'R2L-ABCD': code({ is_test: true }) });
  const others = ['osad/subs/R2L-ABCD/1.mp4', 'portfolio/R2L-ABCD/2.mp4', 'portfolio/old.mp4', 'homework/class-a/3.jpg', 'osad/stories/s.mp4'];
  const mine = [...Array.from({ length: 2100 }, (_, i) => `osad/subs/R2L-ABC/${String(i).padStart(4, '0')}.mp4`), 'portfolio/R2L-ABC/p.mp4'];
  const media = makeR2([...mine, ...others]);
  const out = await call(deleteCode, { READ2LEAD_CODES: kv, R2L_MEDIA: media }, { method: 'DELETE', params: { code: 'R2L-ABC' } });
  assert.deepEqual(out.body, { ok: true, code: 'R2L-ABC', removed: 1, files_removed: 2101 });
  assert.deepEqual([...media.objects].sort(), [...others].sort());
  assert.deepEqual(media.batches, [1000, 1000, 101]);
  assert.deepEqual([...kv.values.keys()], ['R2L-ABCD']);
});

test('no R2 binding or an R2 failure: the delete fails and every record stays', async () => {
  const kv = makeKv(everything('R2L-GONE-1111'));
  const before = [...kv.values];
  const video = 'osad/subs/R2L-GONE-1111/a.mp4';
  const broken = [undefined, Object.assign(makeR2([video]), { fail: 'list' }), Object.assign(makeR2([video]), { fail: 'delete' })];
  for (const media of broken) {
    const env = { READ2LEAD_CODES: kv, R2L_MEDIA: media };
    for (const out of [
      await call(deleteCode, env, { method: 'DELETE', params: { code: 'R2L-GONE-1111' } }),
      await call(cleanup, env, { body: { dry_run: false, codes: ['R2L-GONE-1111'] } }),
    ]) {
      assert.equal(out.status, 502);
      assert.equal(out.body.error, 'storage_error');
      assert.match(out.body.message, /video/);
    }
    assert.deepEqual([...kv.values], before);
  }
});

test('links beyond the newest 20 are deleted too, and only this code\'s', async () => {
  const links = (c, from, n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`r2l_link:${from}-${i}`, { access_code: c }]));
  const kv = makeKv({
    'R2L-MANY-1111': code({ is_test: true }),
    'r2l_links:R2L-MANY-1111': Array.from({ length: 20 }, (_, i) => ({ token: `mine-${i + 3}` })),
    ...links('R2L-MANY-1111', 'mine', 23),
    ...links('R2L-MANY-11112', 'longer', 2),
    ...links('r2l-many-1111', 'other-case', 1),
    'r2l_link:damaged': '{not json',
  });
  const out = await call(deleteCode, { READ2LEAD_CODES: kv, R2L_MEDIA: makeR2() }, { method: 'DELETE', params: { code: 'R2L-MANY-1111' } });
  assert.equal(out.body.removed, 25);
  assert.deepEqual([...kv.values.keys()].sort(), ['r2l_link:damaged', 'r2l_link:longer-0', 'r2l_link:longer-1', 'r2l_link:other-case-0']);
});

test('founder, test-account and testbot codes are never listed and never deleted', async () => {
  const codes = ['R2L-FOUNDER-1111', 'R2L-LEGACY-2222', 'R2L-TESTBOT-UPVW', 'R2L-PLAIN-3333'];
  const kv = makeKv(Object.fromEntries(codes.map((c) => [c, code({ is_test: true })])));
  const env = { READ2LEAD_CODES: kv, R2L_MEDIA: makeR2(), R2L_PROTECTED_CODES: ' r2l-founder-1111 ', R2L_TEST_ACCOUNT_CODE: 'R2L-LEGACY-2222' };
  const dry = await call(cleanup, env, { body: { dry_run: true } });
  assert.deepEqual(dry.body.groups.test.map((i) => i.code), ['R2L-PLAIN-3333']);
  for (const c of codes.slice(0, 3)) {
    const out = await call(deleteCode, env, { method: 'DELETE', params: { code: c } });
    assert.equal(out.status, 409);
    assert.deepEqual(out.body, { ok: false, error: 'code_protected', message: 'Mã này là mã quản trị, không xóa được.' });
  }
  const bulk = await call(cleanup, env, { body: { dry_run: false, codes: codes.slice(0, 3) } });
  assert.deepEqual(bulk.body.skipped, codes.slice(0, 3).map((c) => ({ code: c, reason: 'protected' })));
  assert.equal(kv.values.size, 4);
});

test('a missing or empty protected value protects nothing extra', async () => {
  for (const extra of [{}, { R2L_PROTECTED_CODES: '', R2L_TEST_ACCOUNT_CODE: '' }, { R2L_PROTECTED_CODES: ' , ', R2L_TEST_ACCOUNT_CODE: undefined }]) {
    const kv = makeKv({ 'R2L-PLAIN-3333': code({ is_test: true }), 'R2L-TESTBOT-UPVW': code({ is_test: true }) });
    const env = { READ2LEAD_CODES: kv, R2L_MEDIA: makeR2(), ...extra };
    const dry = await call(cleanup, env, { body: { dry_run: true } });
    assert.deepEqual(dry.body.groups.test.map((i) => i.code), ['R2L-PLAIN-3333']);
    assert.equal((await call(deleteCode, env, { method: 'DELETE', params: { code: 'R2L-PLAIN-3333' } })).status, 200);
    assert.deepEqual([...kv.values.keys()], ['R2L-TESTBOT-UPVW']);
  }
});

test('a later delete that fails leaves the code record, so the delete can be run again', async () => {
  const kv = makeKv(everything('R2L-GONE-1111'));
  const remove = kv.delete;
  let count = 0;
  kv.delete = async (key) => {
    if (key === 'progress:R2L-GONE-1111') throw new Error('kv down');
    count += 1;
    await remove(key);
  };
  const env = { READ2LEAD_CODES: kv, R2L_MEDIA: makeR2() };
  const out = await call(deleteCode, env, { method: 'DELETE', params: { code: 'R2L-GONE-1111' } });
  assert.equal(out.status, 500);
  assert.ok(count > 0 && kv.values.has('R2L-GONE-1111'));
  kv.delete = remove;
  assert.equal((await call(deleteCode, env, { method: 'DELETE', params: { code: 'R2L-GONE-1111' } })).status, 200);
  assert.equal(kv.values.size, 0);
});

test('the R2 failure message says whether some videos are already gone', async () => {
  const none = 'Chưa xóa được video của mã này nên mã vẫn còn. Thử lại nhé.';
  const some = 'Chưa xóa xong. Một số video đã được xóa. Bấm xóa lại để hoàn tất.';
  const run = async (failAt) => {
    const kv = makeKv({ 'R2L-ONE-1111': code({ is_test: true }), 'R2L-TWO-2222': code({ is_test: true }) });
    const media = makeR2(['osad/subs/R2L-ONE-1111/a.mp4', 'osad/subs/R2L-TWO-2222/b.mp4']);
    const real = media.delete.bind(media);
    let call_ = 0;
    media.delete = async (batch) => { if (++call_ === failAt) throw new Error('r2 down'); await real(batch); };
    return call(cleanup, { READ2LEAD_CODES: kv, R2L_MEDIA: media }, { body: { dry_run: false, codes: ['R2L-ONE-1111', 'R2L-TWO-2222'] } });
  };
  assert.equal((await run(1)).body.message, none);
  assert.equal((await run(2)).body.message, some);
});
