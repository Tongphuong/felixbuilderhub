// SPK-HW server tests: admin API (A4 roster races, A5 deck fetch, A6 origin + password, A8 missing binding) and plan/mark rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as stateA from '../functions/api/admin/speaking/state.js';
import * as studentA from '../functions/api/admin/speaking/student.js';
import * as rosterA from '../functions/api/admin/speaking/roster.js';
import * as planA from '../functions/api/admin/speaking/plan.js';
import * as pdfA from '../functions/api/admin/speaking/deck-pdf.js';
import * as slideA from '../functions/api/admin/speaking/slide.js';
import * as slidesA from '../functions/api/admin/speaking/slides.js';
import * as markA from '../functions/api/admin/speaking/mark.js';
import * as unmarkA from '../functions/api/admin/speaking/unmark.js';
import * as stateC from '../functions/api/speaking/state.js';
import * as submitC from '../functions/api/speaking/submit.js';
import * as mediaC from '../functions/api/speaking/media.js';
import { onRequest as middleware } from '../functions/_middleware.js';
import { ORIGIN, DOC_A, DOC_B, admin, asJson, audioBytes, buildWorld, childGet, ctx, drain, makeBucket, taskOf, uploadRequest, weekOf } from './speaking-homework-fakes.test.mjs';

const routes = { roster: rosterA, plan: planA };
const P = (n) => `/api/admin/speaking/${n}`;
const plan = (w, body) => admin(planA, w.env, P('plan'), { body: { class_id: 'talk-lab-a', ...body } });

// ---------------- A4 ----------------
test('A4: two roster edits at once both survive', async () => {
  const w = await buildWorld(routes);
  w.bucket.stats.conflicts = 0;
  const [a, b] = await Promise.all([
    admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: 'Linh' } }),
    admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: 'Bao' } }),
  ]);
  assert.equal(a.status, 200); assert.equal(b.status, 200);
  assert.ok(w.bucket.stats.conflicts >= 1, 'the race really happened');
  const names = w.bucket.json('config/roster.json').students.map((s) => s.name).sort();
  assert.deepEqual(names, ['An', 'Bao', 'Linh', 'Minh', 'Vy']);
});

test('A4: a roster that keeps changing under us answers 409 busy_retry after 3 tries', async () => {
  const w = await buildWorld(routes);
  w.bucket.hooks.forceConflict = (key) => key === 'config/roster.json';
  const r = await admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: 'Linh' } });
  assert.equal(r.status, 409); assert.equal(r.json.error, 'busy_retry');
  assert.equal(w.bucket.stats.conflicts, 3);
});

test('A4: two plan edits at once both survive', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf('w02')] });
  const [a, b] = await Promise.all([plan(w, { action: 'open', week_id: 'w01' }), plan(w, { action: 'open', week_id: 'w02' })]);
  assert.deepEqual([a.status, b.status], [200, 200]);
  const weeks = w.bucket.json('plan/talk-lab-a.json').weeks;
  assert.ok(weeks.every((x) => x.opened_at), 'both opens kept');
});

// ---------------- roster ----------------
test('roster: names are cleaned, links are random, new_link kills the old one', async () => {
  const w = await buildWorld(routes);
  const r = await admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: '  Linh\u0007\n Nguyễn  ' } });
  assert.equal(r.json.student.name, 'Linh Nguyễn');
  assert.match(r.json.student.link_path, /^\/bai-noi\/#[A-Za-z0-9_-]{22}$/);
  for (const name of ['', '   ', 'x'.repeat(41), null]) {
    assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'rename', student_id: w.minh.id, name } })).status, 400);
  }
  assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'rename', student_id: w.minh.id, name: 'Minh B' } })).json.student.name, 'Minh B');
  assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'rename', class_id: 'ielts-b', name: 'IELTS C' } })).json.class.name, 'IELTS C');
  assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'nope' } })).status, 400);
  assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'nothere', name: 'Z' } })).status, 404);
});

test('admin state: classes, weeks with deck slide summary, students with link and status', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01')] });
  await plan(w, { action: 'open', week_id: 'w01' });
  const empty = (await admin(stateA, w.env, P('state'), { method: 'GET' })).json;
  assert.equal(empty.storage, true);
  const talk = empty.classes.find((c) => c.id === 'talk-lab-a');
  assert.equal(talk.current, 'w01');
  assert.equal(talk.weeks[0].decks[0].slides, null);
  const minh = empty.students.find((s) => s.id === w.minh.id);
  assert.deepEqual(minh.current, { week_id: 'w01', status: 'none', sent_at: null });
  assert.equal(minh.link_path, `/bai-noi/#${w.tokens.minh}`);

  const c = ctx(w.env, uploadRequest('/api/speaking/submit?week=w01&d=5', { token: w.tokens.minh, type: 'video/mp4', length: 8, bytes: audioBytes(8) }));
  assert.equal((await submitC.onRequestPost(c)).status, 200);
  w.bucket.setJson(`work/${w.an.id}/w01/record.json`, { v: 1, nonsense: true });
  const s = (await admin(stateA, w.env, P('state'), { method: 'GET' })).json.students;
  assert.equal(s.find((x) => x.id === w.minh.id).current.status, 'sent');
  assert.equal(s.find((x) => x.id === w.an.id).current.status, 'unreadable');
  const rec = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  await admin(markA, w.env, P('mark'), { body: { student_id: w.minh.id, week_id: 'w01', record_id: rec.id, fix: 'x' } });
  assert.equal((await admin(stateA, w.env, P('state'), { method: 'GET' })).json.students.find((x) => x.id === w.minh.id).current.status, 'marked');

  const hist = (await admin(studentA, w.env, `${P('student')}?id=${w.minh.id}`, { method: 'GET' })).json.records;
  assert.equal(hist.length, 1); assert.ok(hist[0].media_url.startsWith('/api/speaking/media?k=')); assert.equal(hist[0].title, 'Week w01 · Minh’s trip');
  const hist2 = (await admin(studentA, w.env, `${P('student')}?id=${w.an.id}`, { method: 'GET' })).json.records;
  assert.equal(hist2[0].unreadable, true, 'a damaged record is shown, not hidden');
  assert.equal((await admin(studentA, w.env, `${P('student')}?id=s_zzzzzzzzzz`, { method: 'GET' })).status, 404);
});

// ---------------- plan import / open / close ----------------
test('import accepts decks without from/to, mock weeks, 3-6 steps, max_s 150 and rich text', async () => {
  const w = await buildWorld(routes);
  const step = (i) => ({ label: `Bước ${i} → ý chính…`, starter: `“Hôm nay” · tôi ${i}` });
  const weeks = [
    weekOf('w01', { decks: [{ title: 'No cut', doc: DOC_A }] }),
    weekOf('w02', { kind: 'mock', decks: [{ title: 'Cut', doc: DOC_B, from: 2, to: 5 }], task: taskOf({ steps: [1, 2, 3, 4, 5, 6].map(step), max_s: 150, media: 'audio' }) }),
    weekOf('w03', { task: null, decks: [] }),
    weekOf('w04', { task: taskOf({ steps: [1, 2, 3].map(step) }) }),
  ];
  const r = await plan(w, { action: 'import', weeks });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const saved = w.bucket.json('plan/talk-lab-a.json').weeks;
  assert.equal(saved[1].task.steps[5].label, 'Bước 6 → ý chính…');
  assert.equal(saved[1].task.max_s, 150);
  assert.equal(saved[0].decks[0].from, undefined);
  assert.equal(saved[1].kind, 'mock');
  assert.equal(saved[0].opened_at, null);
});

test('import refuses bad data with an error that names the week', async () => {
  const w = await buildWorld(routes);
  const bad = [
    ['w05', { task: taskOf({ steps: taskOf().steps.slice(0, 2) }) }, /w05/],
    ['w06', { task: taskOf({ steps: [...taskOf().steps, ...taskOf().steps, ...taskOf().steps] }) }, /w06/],
    ['w07', { task: taskOf({ max_s: 151 }) }, /w07/],
    ['w08', { task: taskOf({ media: 'image' }) }, /w08/],
    ['w09', { task: taskOf({ due: '2026-02-31' }) }, /w09/],
    ['w10', { decks: [{ title: 'x', doc: 'short' }] }, /w10/],
    ['w11', { decks: [{ title: 'x', doc: DOC_A, from: 5, to: 2 }] }, /w11/],
    ['w12', { kind: 'exam' }, /w12/],
    ['w13', { starts: '12/12/2026' }, /w13/],
    ['w14', { title: '   ' }, /w14/],
  ];
  for (const [id, over, re] of bad) {
    const r = await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf(id, over)] });
    assert.equal(r.status, 400, id); assert.equal(r.json.error, 'plan_invalid'); assert.match(r.json.message, re);
  }
  const dup = await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf('w01')] });
  assert.equal(dup.status, 400);
  assert.equal((await plan(w, { action: 'import', weeks: 'x' })).status, 400);
  assert.ok(!w.bucket.store.has('plan/talk-lab-a.json'), 'nothing saved from bad imports');
});

test('import keeps opened_at, refuses to drop an opened week', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf('w02')] });
  await plan(w, { action: 'open', week_id: 'w01' });
  const before = w.bucket.json('plan/talk-lab-a.json').weeks[0];
  assert.ok(before.opened_at && before.slides_opened_at, 'lesson: slides open with the week');
  const re = await plan(w, { action: 'import', weeks: [weekOf('w01', { title: 'Renamed' }), weekOf('w02')] });
  assert.equal(re.status, 200);
  const after = w.bucket.json('plan/talk-lab-a.json').weeks[0];
  assert.equal(after.opened_at, before.opened_at); assert.equal(after.title, 'Renamed');
  const drop = await plan(w, { action: 'import', weeks: [weekOf('w02')] });
  assert.equal(drop.status, 409); assert.equal(drop.json.error, 'week_opened'); assert.match(drop.json.message, /w01/);
  assert.equal(w.bucket.json('plan/talk-lab-a.json').weeks.length, 2);
  assert.equal((await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf('w03')] })).status, 200, 'an unopened week can go');
});

test('open / close / open_slides / edit_task / set_deck', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01'), weekOf('w02', { kind: 'mock' })] });
  await plan(w, { action: 'open', week_id: 'w02' });
  let weeks = w.bucket.json('plan/talk-lab-a.json').weeks;
  assert.ok(weeks[1].opened_at); assert.equal(weeks[1].slides_opened_at, null, 'mock: slides stay closed');
  await plan(w, { action: 'open_slides', week_id: 'w02' });
  assert.ok(w.bucket.json('plan/talk-lab-a.json').weeks[1].slides_opened_at);
  assert.equal((await plan(w, { action: 'edit_task', week_id: 'w01', task: taskOf({ max_s: 60 }) })).status, 200);
  assert.equal((await plan(w, { action: 'edit_task', week_id: 'w01', task: taskOf({ max_s: 1 }) })).status, 400);
  assert.equal((await plan(w, { action: 'edit_task', week_id: 'w01', task: null })).status, 200);
  assert.equal(w.bucket.json('plan/talk-lab-a.json').weeks[0].task, null);
  assert.equal((await plan(w, { action: 'set_deck', week_id: 'w01', index: 1, doc: DOC_B, title: 'Second' })).status, 200);
  assert.equal(w.bucket.json('plan/talk-lab-a.json').weeks[0].decks.length, 2);
  assert.equal((await plan(w, { action: 'set_deck', week_id: 'w01', index: 5, doc: DOC_B, title: 'Gap' })).status, 400);
  assert.equal((await plan(w, { action: 'open', week_id: 'w77' })).status, 404);
  assert.equal((await plan(w, { action: 'open', week_id: 'bad' })).status, 400);
  assert.equal((await admin(planA, w.env, P('plan'), { body: { action: 'open', class_id: 'nope', week_id: 'w01' } })).status, 404);

  await plan(w, { action: 'close', week_id: 'w02' });
  assert.equal(w.bucket.json('plan/talk-lab-a.json').weeks[1].opened_at, null);
  await plan(w, { action: 'open', week_id: 'w01' });
  await plan(w, { action: 'edit_task', week_id: 'w01', task: taskOf() });
  const c = ctx(w.env, uploadRequest('/api/speaking/submit?week=w01&d=5', { token: w.tokens.minh, type: 'video/mp4', length: 8, bytes: audioBytes(8) }));
  assert.equal((await submitC.onRequestPost(c)).status, 200);
  const closed = await plan(w, { action: 'close', week_id: 'w01' });
  assert.equal(closed.status, 409); assert.equal(closed.json.error, 'has_submissions');
  assert.ok(w.bucket.json('plan/talk-lab-a.json').weeks[0].opened_at);
});

// ---------------- mark / unmark ----------------
test('mark: record_changed, fix required, edit, unmark unlocks', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01')] });
  await plan(w, { action: 'open', week_id: 'w01' });
  const send = async () => submitC.onRequestPost(ctx(w.env, uploadRequest('/api/speaking/submit?week=w01&d=5', { token: w.tokens.minh, type: 'video/mp4', length: 8, bytes: audioBytes(8) })));
  await send();
  const rec1 = w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  const base = { student_id: w.minh.id, week_id: 'w01', record_id: rec1.id };
  const mk = (over) => admin(markA, w.env, P('mark'), { body: { ...base, ...over } });
  assert.equal((await mk({ good: 'ok' })).json.error, 'fix_required');
  assert.equal((await mk({ fix: '  ' })).status, 400);
  assert.equal((await mk({ fix: 'x'.repeat(601) })).status, 400);
  assert.equal((await mk({ fix: 'ok', level: 'expert' })).status, 400);
  assert.equal((await mk({ fix: 'ok', correct10: 11 })).status, 400);
  assert.equal((await mk({ fix: 'ok', weakest: 'sound ' })).status, 400);
  assert.equal((await mk({ fix: 'Pause between ideas', level: 'alone' })).status, 200);
  assert.equal((await mk({ fix: 'Edited fix', good: 'Edited good' })).status, 200, 'marking again edits');
  assert.equal(w.bucket.json(`work/${w.minh.id}/w01/record.json`).mark.fix, 'Edited fix');
  assert.equal((await send()).status, 409, 'locked');

  const un = await admin(unmarkA, w.env, P('unmark'), { body: base });
  assert.equal(un.status, 200); assert.equal(w.bucket.json(`work/${w.minh.id}/w01/record.json`).mark, null);
  assert.equal((await send()).status, 200, 'unlocked: the child can send again');
  const stale = await mk({ fix: 'late' });
  assert.equal(stale.status, 409); assert.equal(stale.json.error, 'record_changed', 'the child replaced it meanwhile');
  assert.equal((await admin(unmarkA, w.env, P('unmark'), { body: base })).json.error, 'record_changed');
  assert.equal((await admin(markA, w.env, P('mark'), { body: { ...base, student_id: 's_zzzzzzzzzz', fix: 'x' } })).status, 404);
  assert.equal((await admin(markA, w.env, P('mark'), { body: { ...base, week_id: 'w02', fix: 'x' } })).status, 404);
});

// ---------------- A5: deck fetch ----------------
const PDF = new TextEncoder().encode('%PDF-1.7\nfake deck for tests');
function fakeFetch(plan) {
  const seen = [];
  const f = async (url, init) => {
    seen.push(String(url));
    const step = plan(String(url), init);
    if (step instanceof Promise) return step;
    return step;
  };
  f.seen = seen;
  return f;
}
const redirect = (to) => new Response(null, { status: 302, headers: { location: to } });
const pdfGet = (w, doc, extra) => admin(pdfA, w.env, `${P('deck-pdf')}?doc=${doc}`, { method: 'GET', extra });

test('A5: a public deck comes back as a PDF, redirects only to Google hosts', async () => {
  const w = await buildWorld(routes);
  const f = fakeFetch((url) => (url.startsWith('https://docs.google.com/') ? redirect('https://doc-0c-aa-slides.googleusercontent.com/export/abc') : new Response(PDF, { status: 200, headers: { 'content-type': 'application/pdf' } })));
  const r = await pdfGet(w, DOC_A, { fetchImpl: f });
  assert.equal(r.status, 200);
  assert.equal(r.response.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(new Uint8Array(await r.response.arrayBuffer()), PDF);
  assert.equal(f.seen[0], `https://docs.google.com/presentation/d/${DOC_A}/export/pdf`);
  assert.equal(f.seen.length, 2);
  assert.ok(f.seen.every((u) => new URL(u).hostname === 'docs.google.com' || new URL(u).hostname.endsWith('.googleusercontent.com')));
});

test('A5: a private deck answers 422 deck_private with the teacher message, and no other host is fetched', async () => {
  const w = await buildWorld(routes);
  const message = 'File này đang để riêng tư. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé.';
  for (const target of ['https://accounts.google.com/ServiceLogin?x=1', 'https://evil.example/steal', 'http://docs.google.com/plain', 'https://docs.google.com.evil.example/x', 'https://evilgoogleusercontent.com/x', 'https://user:pw@docs.google.com/x']) {
    const f = fakeFetch(() => redirect(target));
    const r = await pdfGet(w, DOC_A, { fetchImpl: f });
    assert.equal(r.status, 422, target); assert.equal(r.json.error, 'deck_private'); assert.equal(r.json.message, message);
    assert.equal(f.seen.length, 1, `${target} is never fetched`);
  }
  for (const status of [401, 403, 404]) assert.equal((await pdfGet(w, DOC_A, { fetchImpl: fakeFetch(() => new Response('no', { status })) })).json.error, 'deck_private');
  assert.equal((await pdfGet(w, DOC_A, { fetchImpl: fakeFetch(() => new Response('<html>sign in</html>', { status: 200 })) })).json.error, 'deck_private', 'a 200 that is not a PDF');
});

test('A5: bad doc ids never reach the network; big, slow and broken fetches are clean answers', async () => {
  const w = await buildWorld(routes);
  const never = fakeFetch(() => { throw new Error('should not fetch'); });
  for (const doc of ['short', `${DOC_A}/../x`, `${DOC_A}%2F..`, `${DOC_A}?x=1`, '']) {
    assert.equal((await pdfGet(w, doc, { fetchImpl: never })).status, 400, doc);
  }
  assert.equal(never.seen.length, 0);
  const big = await pdfGet(w, DOC_A, { fetchImpl: fakeFetch(() => new Response(PDF, { status: 200, headers: { 'content-length': String(31 * 1024 * 1024) } })) });
  assert.equal(big.status, 413);
  const endless = new ReadableStream({ start(c) { c.enqueue(PDF); }, pull(c) { c.enqueue(new Uint8Array(1024 * 1024)); } });
  const stream = await pdfGet(w, DOC_A, { fetchImpl: fakeFetch(() => new Response(endless, { status: 200 })) });
  assert.equal(stream.status, 200);
  await assert.rejects(async () => { const reader = stream.response.body.getReader(); for (;;) { const { done } = await reader.read(); if (done) break; } }, /too_large/, 'cut at 30 MB while streaming');
  const slow = await pdfGet(w, DOC_A, { deckTimeoutMs: 20, fetchImpl: (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')))) });
  assert.equal(slow.status, 504); assert.equal(slow.json.error, 'deck_timeout');
  assert.equal((await pdfGet(w, DOC_A, { fetchImpl: async () => { throw new Error('dns'); } })).json.error, 'fetch_failed');
});

test('A5: slide upload rules (type, signature, size, page number)', async () => {
  const w = await buildWorld(routes);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 9]);
  const put = async (qs, body, type = 'image/webp') => asJson(await slideA.onRequestPut(ctx(w.env, new Request(`${ORIGIN}${P('slide')}?${qs}`, { method: 'PUT', headers: { origin: ORIGIN, 'content-type': type }, body }))));
  const q = (n, v = '1700000000001') => `doc=${DOC_A}&version=${v}&n=${n}`;
  assert.equal((await put(q(1), webp)).status, 200);
  assert.equal((await put(q(1), new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]))).status, 415, 'not a webp');
  assert.equal((await put(q(1), webp, 'image/png')).status, 415);
  assert.equal((await put(q(121), webp)).status, 400);
  assert.equal((await put(q(0), webp)).status, 400);
  assert.equal((await put(q(1, 'abc'), webp)).status, 400);
  assert.equal((await put(`doc=short&version=1700000000001&n=1`, webp)).status, 400);
  const big = new Uint8Array(2 * 1024 * 1024 + 1); big.set(webp);
  assert.equal((await put(q(2), big)).status, 413);
  assert.ok(!w.bucket.keys('slides/').some((k) => k.endsWith('/2.webp')));
  assert.ok(!w.bucket.keys().some((k) => k.includes(DOC_A)), 'the Google id is never part of a storage key');
});

// ---------------- A6 ----------------
test('A6: every admin write from another origin (or none) is refused and writes nothing', async () => {
  const w = await buildWorld(routes);
  const before = w.bucket.keys();
  const writes = [
    [rosterA, P('roster'), { action: 'add_student', class_id: 'talk-lab-a', name: 'X' }], [planA, P('plan'), { action: 'import', class_id: 'talk-lab-a', weeks: [] }],
    [markA, P('mark'), { student_id: w.minh.id, week_id: 'w01', record_id: 'r_aaaaaaaaaaaa', fix: 'x' }], [unmarkA, P('unmark'), {}], [slidesA, P('slides'), {}],
  ];
  for (const [mod, path, body] of writes) {
    for (const origin of ['https://evil.example', 'http://example.test', `${ORIGIN}.evil.example`, null]) {
      const r = await admin(mod, w.env, path, { body, origin });
      assert.equal(r.status, 403, `${path} from ${origin}`); assert.equal(r.json.error, 'bad_origin');
    }
  }
  const put = await slideA.onRequestPut(ctx(w.env, new Request(`${ORIGIN}${P('slide')}?doc=${DOC_A}&version=1700000000001&n=1`, { method: 'PUT', headers: { origin: 'https://evil.example', 'content-type': 'image/webp' }, body: new Uint8Array(20) })));
  assert.equal(put.status, 403);
  assert.deepEqual(w.bucket.keys(), before);
  assert.equal((await admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: 'Ok' } })).status, 200, 'same origin passes');
});

test('A6: the admin routes sit behind the admin password (middleware untouched)', async () => {
  const run = (auth) => middleware({ request: new Request(`${ORIGIN}${P('state')}`, { headers: auth ? { authorization: auth } : {} }), env: { ADMIN_PASSWORD: 'pw-for-tests' }, next: async () => new Response('through'), data: {} });
  assert.equal((await run(null)).status, 401);
  assert.equal((await run(`Basic ${btoa('x:wrong')}`)).status, 401);
  assert.equal((await run(`Basic ${btoa('x:pw-for-tests')}`)).status, 200);
  for (const p of ['/api/admin/speaking/roster', '/API/ADMIN/SPEAKING/plan', '/api/%61dmin/speaking/mark']) {
    const r = await middleware({ request: new Request(ORIGIN + p, { method: 'POST' }), env: { ADMIN_PASSWORD: 'pw-for-tests' }, next: async () => new Response('through'), data: {} });
    assert.equal(r.status, 401, p);
  }
});

// ---------------- A8 ----------------
test('A8: no SPEAKING_MEDIA binding: every route says 503 storage_unavailable, nothing crashes', async () => {
  for (const env of [{}, { R2L_MEDIA: makeBucket(), SPEAKING_KV: {} }]) {
    const bucketUntouched = env.R2L_MEDIA;
    const answers = [];
    answers.push(await childGet(stateC, env, 'tok', '/api/speaking/state'));
    answers.push(await childGet(mediaC, env, null, '/api/speaking/media?k=x&e=1&s=2'));
    answers.push(await submitC.onRequestPost(ctx(env, uploadRequest('/api/speaking/submit?week=w01', { token: 'tok', type: 'video/mp4', length: 4, bytes: audioBytes(4) }))));
    for (const [mod, name, method] of [[stateA, 'state', 'GET'], [studentA, 'student?id=s_aaaaaaaaaa', 'GET'], [pdfA, `deck-pdf?doc=${DOC_A}`, 'GET'], [rosterA, 'roster', 'POST'], [planA, 'plan', 'POST'],
      [markA, 'mark', 'POST'], [unmarkA, 'unmark', 'POST'], [slidesA, 'slides', 'POST']]) {
      answers.push((await admin(mod, env, P(name), { method, body: {} })).response);
    }
    answers.push((await asJson(await slideA.onRequestPut(ctx(env, new Request(`${ORIGIN}${P('slide')}?doc=${DOC_A}&version=1700000000001&n=1`, { method: 'PUT', headers: { origin: ORIGIN, 'content-type': 'image/webp' }, body: new Uint8Array(20) }))))).response);
    for (const r of answers) {
      const j = await r.clone().json();
      assert.equal(r.status, 503); assert.equal(j.error, 'storage_unavailable'); assert.equal(j.ok, false); assert.ok(j.message.length > 5);
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }
    if (bucketUntouched) assert.equal(bucketUntouched.store.size, 0, 'another bucket is never used as a fallback');
  }
});

test('a damaged roster is a clean 503 and is never overwritten', async () => {
  const w = await buildWorld(routes);
  w.bucket.store.set('config/roster.json', { bytes: new TextEncoder().encode('{broken'), etag: 'zz' });
  const c = await childGet(stateC, w.env, w.tokens.minh, '/api/speaking/state');
  assert.equal(c.status, 503);
  const a = await admin(rosterA, w.env, P('roster'), { body: { action: 'add_student', class_id: 'talk-lab-a', name: 'Z' } });
  assert.equal(a.status, 503);
  assert.equal(new TextDecoder().decode(w.bucket.store.get('config/roster.json').bytes), '{broken');
});

test('every answer is no-store JSON in the {ok} shape (media: private, max-age=3600)', async () => {
  const w = await buildWorld(routes);
  const r = await childGet(stateC, w.env, 'wrong', '/api/speaking/state');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.match(r.headers.get('content-type'), /json/);
  const ok = await childGet(stateC, w.env, w.tokens.minh, '/api/speaking/state');
  assert.equal(ok.headers.get('cache-control'), 'no-store');
  assert.equal((await ok.json()).ok, true);
  await drain(ctx(w.env, null));
});

// ---------------- round 2 ----------------
test('a damaged plan refuses every plan action with 503 plan_unreadable and is never overwritten; a missing plan is empty', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01')] });
  await plan(w, { action: 'open', week_id: 'w01' });
  const good = w.bucket.store.get('plan/talk-lab-a.json');
  w.bucket.store.set('plan/talk-lab-a.json', { bytes: new TextEncoder().encode('{"v":1,"weeks":'), etag: 'zz' });
  for (const body of [{ action: 'import', weeks: [weekOf('w01')] }, { action: 'open', week_id: 'w01' }, { action: 'close', week_id: 'w01' },
    { action: 'open_slides', week_id: 'w01' }, { action: 'edit_task', week_id: 'w01', task: null }, { action: 'set_deck', week_id: 'w01', index: 0, doc: DOC_A, title: 'x' }]) {
    const r = await plan(w, body);
    assert.equal(r.status, 503, body.action); assert.equal(r.json.error, 'plan_unreadable'); assert.ok(r.json.message.length > 10);
  }
  assert.equal(new TextDecoder().decode(w.bucket.store.get('plan/talk-lab-a.json').bytes), '{"v":1,"weeks":', 'untouched');
  const child = await childGet(stateC, w.env, w.tokens.minh, '/api/speaking/state');
  assert.equal(child.status, 200); assert.deepEqual((await child.json()).weeks, [], 'the child page keeps working');
  assert.equal((await admin(stateA, w.env, P('state'), { method: 'GET' })).status, 200);
  w.bucket.store.delete('plan/talk-lab-a.json');
  assert.equal((await plan(w, { action: 'import', weeks: [weekOf('w01')] })).status, 200, 'missing = empty, import creates it');
  void good;
});

test('a week closed during an upload refuses the recording and cleans up', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01')] });
  await plan(w, { action: 'open', week_id: 'w01' });
  let closed = false;
  w.bucket.hooks.afterBody = async (key) => {
    if (closed || !key.endsWith('.mp4')) return;
    closed = true;
    assert.equal((await plan(w, { action: 'close', week_id: 'w01' })).status, 200, 'nothing sent yet, so closing is allowed');
  };
  const c = ctx(w.env, uploadRequest('/api/speaking/submit?week=w01&d=5', { token: w.tokens.minh, type: 'video/mp4', length: 8, bytes: audioBytes(8) }));
  const r = await asJson(await submitC.onRequestPost(c));
  assert.ok(closed);
  assert.equal(r.status, 404); assert.equal(r.json.error, 'task_not_found');
  assert.deepEqual(w.bucket.keys(`work/${w.minh.id}/`).filter((k) => !k.includes('uploads-')), [], 'object removed, no record written');
  assert.equal(w.bucket.json(`work/${w.minh.id}/uploads-2026-12-21.json`).n, 0, 'refunded');
});

test('admin state reads each distinct doc once and keeps the answer order', async () => {
  const w = await buildWorld(routes);
  await plan(w, { action: 'import', weeks: [weekOf('w01', { decks: [{ title: 'A', doc: DOC_A }, { title: 'A again', doc: DOC_A }] }), weekOf('w02')] });
  const reads = [];
  const real = w.bucket.get.bind(w.bucket);
  w.bucket.get = async (k, o) => { reads.push(k); return real(k, o); };
  const s = (await admin(stateA, w.env, P('state'), { method: 'GET' })).json;
  assert.equal(reads.filter((k) => k.endsWith('/manifest.json')).length, 1, 'one manifest read for the shared doc');
  assert.deepEqual(s.classes.map((c) => c.id), ['talk-lab-a', 'ielts-b']);
  assert.deepEqual(s.classes[0].weeks.map((x) => x.id), ['w02', 'w01']);
});
