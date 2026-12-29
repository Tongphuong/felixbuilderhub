// SPK-LOOP server tests (spec SPEC_SPEAKING_LOOP.md): fakes only, stubbed AI and Telegram, invented names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as stateR from '../functions/api/speaking/state.js';
import * as submitR from '../functions/api/speaking/submit.js';
import * as checkR from '../functions/api/speaking/check.js';
import * as heardR from '../functions/api/speaking/heard-wrong.js';
import * as rosterR from '../functions/api/admin/speaking/roster.js';
import * as planR from '../functions/api/admin/speaking/plan.js';
import * as markR from '../functions/api/admin/speaking/mark.js';
import * as unmarkR from '../functions/api/admin/speaking/unmark.js';
import * as adminStateR from '../functions/api/admin/speaking/state.js';
import * as studentR from '../functions/api/admin/speaking/student.js';
import { matchPhrases, bestN, evaluate } from '../functions/lib/speaking/loop.mjs';
import { JUDGE_MODEL, transcribe, whisperPrompt } from '../functions/lib/speaking/judge.mjs';
import { validateTask } from '../functions/lib/speaking/validate.mjs';
import { ORIGIN, admin, asJson, audioBytes, buildWorld, childGet, ctx, drain, taskOf, uploadRequest, weekOf } from './speaking-homework-fakes.test.mjs';

const P = (name) => `/api/admin/speaking/${name}`;
const WHISPER = '@cf/openai/whisper-large-v3-turbo';

const phrases = { id: 'c1', kind: 'phrases', label: 'Use 2 phrases', phrases: ['in my opinion', 'for example', 'on the other hand'], min: 2, fix_en: 'Use For example', fix_vi: 'Dùng For example' };
const idea = { id: 'c2', kind: 'idea', label: 'Give a reason', meaning: 'The speaker gives a reason for the opinion.', fix_en: 'Add a reason', fix_vi: 'Thêm lý do' };
const seconds = { id: 'c3', kind: 'min_seconds', label: 'Speak 30 seconds', seconds: 30, fix_en: 'Say more', fix_vi: 'Nói thêm' };
const RUBRIC = [phrases, idea, seconds];

const GOOD = 'In my openion dogs are great. For example, they guard the house because they are loyal.';
const PART = 'In my opinions dogs are great and nice.'; // one phrase only
const REASON = 'because they are loyal';
const met = (quote = REASON) => [{ id: 'c2', met: true, quote }];
const unmet = [{ id: 'c2', met: false, quote: '' }];
const reply = (criteria) => ({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ criteria }) } }] });

/** Stubbed Workers AI: `heard` and `judged` are queues; an Error entry is thrown; a string judge entry is raw content. */
function makeAi() {
  const ai = { calls: [], heard: [], judged: [] };
  ai.run = async (model, input) => {
    ai.calls.push({ model, input });
    const next = (model === WHISPER ? ai.heard : ai.judged).shift();
    if (next === undefined) throw new Error(`unexpected AI call ${model}`);
    if (next instanceof Error) throw next;
    if (model === WHISPER) return { text: next };
    return typeof next === 'string' ? { choices: [{ finish_reason: 'stop', message: { content: next } }] } : reply(next);
  };
  return ai;
}

async function world({ media = 'video', rubric = RUBRIC } = {}) {
  const w = await buildWorld({ roster: rosterR, plan: planR });
  const task = taskOf({ media, ...(rubric ? { rubric } : {}) });
  await w.post(planR, P('plan'), { action: 'import', class_id: 'talk-lab-a', weeks: [weekOf('w01', { task })] });
  await w.post(planR, P('plan'), { action: 'open', class_id: 'talk-lab-a', week_id: 'w01' });
  w.ai = makeAi();
  w.alerts = [];
  Object.assign(w.env, { AI: w.ai, TELEGRAM_BOT_TOKEN: 't', TELEGRAM_CHAT_ID: '1' });
  w.extra = { fetchImpl: async (_url, init) => { w.alerts.push(JSON.parse(init.body).text); return new Response('{}'); } };
  w.token = w.tokens.minh;
  w.rec = () => w.bucket.json(`work/${w.minh.id}/w01/record.json`);
  w.files = () => w.bucket.keys(`work/${w.minh.id}/w01/`).filter((k) => !k.endsWith('.json'));
  return w;
}

async function submit(w, { d = 40, src = 'rec', type, bytes = audioBytes(64) } = {}) {
  const t = type ?? (w.media === 'audio' ? 'audio/webm' : 'video/mp4');
  const c = ctx(w.env, uploadRequest(`/api/speaking/submit?week=w01&d=${d}&src=${src}`, { token: w.token, type: t, length: bytes.length, bytes }), w.extra);
  const r = await asJson(await submitR.onRequestPost(c));
  await drain(c);
  return r;
}
async function check(w, n, { sound = audioBytes(32), type = 'audio/webm', length } = {}) {
  const headers = { 'x-speaking-token': w.token, 'content-length': String(length ?? sound?.length ?? 0) };
  if (sound) headers['content-type'] = type;
  const c = ctx(w.env, new Request(`${ORIGIN}/api/speaking/check?week=w01&try=${n}`, { method: 'POST', headers, body: sound ?? undefined }), w.extra);
  const r = await asJson(await checkR.onRequestPost(c));
  await drain(c);
  return r;
}
async function heardWrong(w) {
  const c = ctx(w.env, new Request(`${ORIGIN}/api/speaking/heard-wrong?week=w01`, { method: 'POST', headers: { 'x-speaking-token': w.token } }), w.extra);
  const r = await asJson(await heardR.onRequestPost(c));
  await drain(c);
  return r;
}
/** Sends one try and checks it with the given transcript / judge reply. */
async function round(w, heard, judged, d = 40) {
  const s = await submit(w, { d });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  w.ai.heard.push(heard);
  if (judged) w.ai.judged.push(judged);
  const n = s.json.record.loop.tries.length;
  const r = await check(w, n);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.record.loop;
}
const mark = (w, recordId) => admin(markR, w.env, P('mark'), { body: { student_id: w.minh.id, week_id: 'w01', record_id: recordId, fix: 'ok' } });
const childState = async (w) => (await asJson(await childGet(stateR, w.env, w.token, '/api/speaking/state'))).json;
const adminStatus = async (w) => (await admin(adminStateR, w.env, P('state'), { method: 'GET' })).json.students.find((s) => s.id === w.minh.id).current;

// ---------------- pure rules ----------------
test('L3: phrase matching hears near words, in order and next to each other', () => {
  const p = ['in my opinion'];
  assert.deepEqual(matchPhrases('Well, in my opinions, yes', p), { count: 1, quote: 'in my opinions' });
  assert.deepEqual(matchPhrases('In my openion it is', p), { count: 1, quote: 'In my openion' });
  assert.equal(matchPhrases('my opinion is this', p).count, 0);
  assert.equal(matchPhrases('opinion my in', p).count, 0);
  assert.equal(matchPhrases('in the end that is my opinion', p).count, 0);
  const two = matchPhrases('For example, I swim. On the other hand… for example!', ['for example', 'For Example', 'on the other hand']);
  assert.deepEqual(two, { count: 2, quote: 'For example | On the other hand' });
  assert.equal(matchPhrases('I don’t think so', ["I don't think"]).count, 1, 'curly and straight apostrophes');
});

test('best try: most checks met, a tie goes to the later; unchecked tries never count', () => {
  const t = (n, k, status = 'checked') => ({ n, status, checks: status === 'checked' ? [{ met: k > 0 }, { met: k > 1 }] : null });
  assert.equal(bestN([t(1, 1), t(2, 2), t(3, 1)]), 2);
  assert.equal(bestN([t(1, 1), t(2, 1)]), 2);
  assert.equal(bestN([t(1, 0), t(2, 0, 'pending')]), 1);
  assert.equal(bestN([t(1, 0, 'check_failed')]), null);
});

test('fix = the first unmet check in rubric order; fewer than 3 words = all unmet and unclear', () => {
  const a = evaluate(RUBRIC, { transcript: GOOD, duration_s: 10, ideas: new Map([['c2', { met: true, quote: REASON }]]) });
  assert.deepEqual(a.checks.map((c) => c.met), [true, true, false]);
  assert.deepEqual(a.fix, { en: 'Say more', vi: 'Nói thêm' });
  const b = evaluate(RUBRIC, { transcript: 'for example', duration_s: 90 });
  assert.ok(b.checks.every((c) => !c.met && c.quote === ''));
  assert.deepEqual(b.fix, { en: 'Use For example', vi: 'Dùng For example', unclear: true });
});

test('whisper prompt: whole phrases only, at most 200 characters', () => {
  assert.equal(whisperPrompt(RUBRIC), 'in my opinion, for example, on the other hand');
  const long = whisperPrompt([{ kind: 'phrases', phrases: Array.from({ length: 8 }, (_, i) => `${i}${'x'.repeat(59)}`) }]);
  assert.ok(long.length <= 200 && long.split(', ').every((p) => p.length === 60));
});

test('the Whisper call: exact fields, base64 across chunks, initial_prompt only when set; no tie to the Read2Lead speaking check', async () => {
  const sent = [];
  const ai = { run: async (model, input) => { sent.push({ model, input }); return { text: '  hello  ' }; } };
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 251);
  assert.equal(await transcribe({ ai, blob: new Blob([bytes]), rubric: RUBRIC }), 'hello');
  await transcribe({ ai, blob: new Blob([bytes]), rubric: [idea, seconds] });
  const audio = Buffer.from(bytes).toString('base64');
  assert.deepEqual(sent[0], { model: WHISPER, input: { audio, task: 'transcribe', language: 'en', initial_prompt: whisperPrompt(RUBRIC) } });
  assert.deepEqual(sent[1].input, { audio, task: 'transcribe', language: 'en' });
  const source = readFileSync(new URL('../functions/lib/speaking/judge.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /read2lead-speaking-check/);
});

test('rubric validation: accepted, cleaned, refused with the week named; no rubric stays as before', () => {
  assert.ok(!('rubric' in validateTask(taskOf()).value));
  assert.ok(!('rubric' in validateTask(taskOf({ rubric: null })).value));
  assert.deepEqual(validateTask(taskOf({ rubric: RUBRIC })).value.rubric, RUBRIC);
  const bad = [
    [phrases], [...RUBRIC, { ...seconds, id: 'c4' }, { ...seconds, id: 'c4' }], [phrases, { ...idea, id: 'c1' }], [phrases, { ...idea, id: 'c5' }],
    [phrases, { ...idea, kind: 'vibe' }], [phrases, { ...idea, meaning: 'short' }], [phrases, { ...idea, label: '' }], [phrases, { ...idea, fix_vi: 'x'.repeat(161) }],
    [{ ...phrases, min: 4 }, idea], [{ ...phrases, min: 0 }, idea], [{ ...phrases, phrases: [] }, idea], [{ ...phrases, phrases: ['...'] , min: 1 }, idea],
    [phrases, { ...seconds, seconds: 91 }], [phrases, { ...seconds, seconds: 4 }], 'nope',
  ];
  for (const rubric of bad) {
    const v = validateTask(taskOf({ rubric }), 'Tuần w07');
    assert.equal(v.ok, false, JSON.stringify(rubric));
    assert.equal(v.error, 'plan_invalid');
    assert.match(v.message, /Tuần w07/);
  }
});

// ---------------- the loop ----------------
test('done on try 1: top fields, alert once, week closed, label-only rubric', async () => {
  const w = await world();
  assert.deepEqual((await childState(w)).weeks[0].task.rubric, RUBRIC.map((c) => ({ id: c.id, label: c.label })));
  const s = await submit(w);
  assert.equal(s.json.record.loop.state, 'open');
  assert.equal(s.json.record.loop.tries[0].status, 'pending');
  assert.equal(w.alerts.length, 0, 'no alert for a waiting try');
  assert.deepEqual((await adminStatus(w)).status, 'loop_open');
  assert.equal((await adminStatus(w)).try_n, 1);
  assert.equal((await mark(w, w.rec().id)).json.error, 'loop_open');

  w.ai.heard.push(GOOD); w.ai.judged.push(met());
  const r = await check(w, 1);
  const { loop } = r.json.record;
  assert.equal(loop.state, 'done');
  assert.ok(loop.ended_at);
  assert.equal(loop.best, 1);
  assert.equal(loop.tries[0].fix, null);
  assert.equal(loop.tries[0].checks[0].quote, 'In my openion | For example');
  assert.ok(loop.tries[0].media_url);
  assert.equal(w.alerts.length, 1);
  assert.match(w.alerts[0], /Đạt ✓/);
  assert.ok(!w.alerts[0].includes('openion'), 'no transcript in the alert');
  const [asr, judge] = w.ai.calls;
  assert.equal(asr.input.initial_prompt, whisperPrompt(RUBRIC));
  assert.equal(judge.model, JUDGE_MODEL);
  assert.equal(judge.input.temperature, 0);
  assert.equal(judge.input.reasoning_effort, 'low');
  assert.deepEqual(judge.input.response_format, { type: 'json_object' });
  assert.equal(w.files().length, 1, 'the sound copy is never stored');

  const again = await check(w, 1);
  assert.deepEqual(again.json.record.loop.tries[0].checks, loop.tries[0].checks, 'idempotent');
  assert.equal(w.ai.calls.length, 2);
  assert.equal(w.alerts.length, 1);
  const late = await submit(w);
  assert.equal(late.status, 409); assert.equal(late.json.error, 'week_done');
  assert.equal(w.files().length, 1);
  assert.equal((await heardWrong(w)).json.error, 'week_done');
  assert.equal((await adminStatus(w)).status, 'done');

  assert.equal((await mark(w, w.rec().id)).status, 200);
  assert.equal((await adminStatus(w)).status, 'marked');
  const un = await admin(unmarkR, w.env, P('unmark'), { body: { student_id: w.minh.id, week_id: 'w01', record_id: w.rec().id } });
  assert.equal(un.status, 200);
  assert.equal(w.rec().loop.state, 'done', 'unmark never reopens the loop');
  assert.equal((await submit(w)).json.error, 'week_done');
});

test('help after try 3: only first, best and latest keep files; the best goes to Coach', async () => {
  const w = await world();
  await round(w, 'I like dogs a lot.', unmet, 5); // 0 met
  await round(w, GOOD, met(), 10); // 2 met
  const firstKey = w.rec().loop.tries[0].key, secondKey = w.rec().loop.tries[1].key;
  assert.equal(w.files().length, 2);
  const loop = await round(w, PART, unmet, 40); // 1 met
  assert.equal(loop.state, 'help');
  assert.equal(loop.best, 2);
  const rec = w.rec();
  assert.equal(rec.key, secondKey);
  assert.equal(rec.id, rec.loop.tries[1].id);
  assert.equal(rec.duration_s, 10);
  assert.equal(rec.tries, 3);
  assert.equal(w.files().length, 3);
  assert.ok(w.files().includes(firstKey));
  assert.equal(w.alerts.length, 1);
  assert.match(w.alerts[0], /0:10 · Cần giúp/);
  const student = (await admin(studentR, w.env, `${P('student')}?id=${w.minh.id}`, { method: 'GET' })).json.records[0];
  assert.deepEqual(student.loop.tries.map((t) => Boolean(t.media_url)), [true, true, false]);
  assert.equal((await adminStatus(w)).status, 'help');
});

test('a middle try that is neither best nor latest loses its file but keeps its transcript', async () => {
  const w = await world();
  await round(w, GOOD, met(), 10); // 2 met, open (too short)
  await round(w, 'I like dogs a lot.', unmet, 10);
  const middle = w.rec().loop.tries[1].key;
  await submit(w);
  const t = w.rec().loop.tries[1];
  assert.equal(t.key, null);
  assert.equal(t.transcript, 'I like dogs a lot.');
  assert.ok(!w.files().includes(middle));
  assert.equal(w.files().length, 2);
  assert.equal((await submit(w)).json.error, 'tries_used');
  assert.equal(w.files().length, 2);
  const state = await childState(w);
  assert.equal(state.weeks[0].record.loop.tries[1].media_url, null);
  w.ai.heard.push(PART); w.ai.judged.push(unmet);
  assert.equal((await check(w, 2)).json.record.loop.tries[2].status, 'pending', 'a non-latest try is never checked');
  assert.equal(w.ai.heard.length, 1);
});

test('done on try 2 and on try 3', async () => {
  for (const rounds of [2, 3]) {
    const w = await world();
    for (let i = 1; i < rounds; i++) assert.equal((await round(w, PART, unmet)).state, 'open');
    const loop = await round(w, GOOD, met());
    assert.equal(loop.state, 'done');
    assert.equal(loop.best, rounds);
    assert.equal(w.rec().id, w.rec().loop.tries[rounds - 1].id);
    assert.equal(w.alerts.length, 1);
  }
});

test('fewer than 3 words is a checked try, with no AI judge call', async () => {
  const w = await world();
  const loop = await round(w, '  um ', null);
  assert.equal(loop.state, 'open');
  assert.equal(loop.tries[0].status, 'checked');
  assert.equal(loop.tries[0].fix.unclear, true);
  assert.deepEqual(w.ai.calls.map((c) => c.model), [WHISPER]);
});

test('no AI judge call without an idea check', async () => {
  const w = await world({ rubric: [phrases, seconds] });
  assert.equal((await round(w, GOOD, null)).state, 'done');
  assert.equal(w.ai.calls.length, 1);
});

test('bad judge replies: one retry, then no_check; bad quotes only unmet the check', async () => {
  const retried = await world();
  await submit(retried);
  retried.ai.heard.push(GOOD); retried.ai.judged.push('not json', met());
  assert.equal((await check(retried, 1)).json.record.loop.state, 'done');

  for (const badReply of [[{ id: 'c9', met: true, quote: '' }], [...unmet, ...unmet], [], 'not json']) {
    const w = await world();
    await submit(w);
    w.ai.heard.push(GOOD); w.ai.judged.push(badReply, badReply);
    const { loop } = (await check(w, 1)).json.record;
    assert.equal(loop.state, 'no_check', JSON.stringify(badReply));
    assert.equal(loop.tries[0].status, 'check_failed');
    assert.equal(w.ai.calls.length, 3, 'one retry only');
    assert.match(w.alerts[0], /Máy chưa chấm/);
  }

  const w = await world();
  const loop = await round(w, GOOD, met('words the child never said'), 40);
  assert.equal(loop.tries[0].checks[1].met, false);
  assert.equal(loop.tries[0].checks[1].quote, '');
  assert.equal(loop.tries[0].fix.en, 'Add a reason');
});

test('Whisper or AI failing ends as no_check with the latest try, and nothing is logged', async (t) => {
  const logged = [];
  for (const m of ['log', 'warn', 'error', 'info']) t.mock.method(console, m, (...a) => logged.push(a.join(' ')));
  for (const fail of ['asr', 'ai', 'nobinding']) {
    const w = await world();
    await round(w, GOOD, met(), 10);
    await submit(w);
    w.ai.heard.push(fail === 'asr' ? new Error(GOOD) : GOOD);
    if (fail === 'ai') w.ai.judged.push(new Error(GOOD));
    if (fail === 'nobinding') delete w.env.AI;
    const { loop } = (await check(w, 2)).json.record;
    assert.equal(loop.state, 'no_check', fail);
    assert.equal(loop.best, 1);
    assert.equal(w.rec().id, w.rec().loop.tries[1].id);
    assert.equal(w.alerts.length, 1);
  }
  assert.ok(!logged.join('\n').includes('openion'));
});

test('video without a sound copy, or one over 6 MB, is no_check; bad requests leave the try pending', async () => {
  for (const over of [{ sound: null }, { sound: new Uint8Array(6 * 1024 * 1024 + 1) }]) {
    const w = await world();
    await submit(w);
    const { loop } = (await check(w, 1, over)).json.record;
    assert.equal(loop.state, 'no_check');
    assert.equal(w.ai.calls.length, 0);
    assert.equal(w.alerts.length, 1);
  }
  const w = await world();
  await submit(w);
  assert.equal((await check(w, 1, { type: 'text/plain' })).status, 415);
  assert.equal((await check(w, 1, { length: 999 })).json.error, 'upload_incomplete');
  assert.equal(w.rec().loop.tries[0].status, 'pending');
  assert.equal((await check(w, 2)).json.error, 'try_not_found');
});

test('audio task: the stored try is transcribed; missing or too big = no_check', async () => {
  const w = await world({ media: 'audio' }); w.media = 'audio';
  await submit(w, { bytes: audioBytes(9, 5) });
  w.ai.heard.push(GOOD); w.ai.judged.push(met());
  assert.equal((await check(w, 1, { sound: null })).json.record.loop.state, 'done');
  assert.equal(w.ai.calls[0].input.audio, Buffer.from(audioBytes(9, 5)).toString('base64'));

  const big = await world({ media: 'audio' }); big.media = 'audio';
  await submit(big, { bytes: new Uint8Array(6 * 1024 * 1024 + 1) });
  assert.equal((await check(big, 1, { sound: null })).json.record.loop.state, 'no_check');
  assert.equal(big.ai.calls.length, 0);

  const gone = await world({ media: 'audio' }); gone.media = 'audio';
  await submit(gone);
  gone.bucket.store.delete(gone.rec().key);
  assert.equal((await check(gone, 1, { sound: null })).json.record.loop.state, 'no_check');
});

test('a gallery video ends the loop at once', async () => {
  const w = await world();
  await round(w, PART, unmet);
  const r = await submit(w, { src: 'file' });
  assert.equal(r.json.record.loop.state, 'no_check');
  assert.equal(r.json.record.loop.tries[1].status, 'check_failed');
  assert.equal(w.rec().id, w.rec().loop.tries[1].id);
  assert.equal(w.alerts.length, 1);
  assert.match(w.alerts[0], /Video có sẵn/);
  assert.equal((await submit(w)).json.error, 'week_done');
});

test('heard-wrong: needs a checked try; sends the latest try, even a waiting one', async () => {
  const w = await world();
  assert.equal((await heardWrong(w)).json.error, 'nothing_checked');
  await submit(w);
  assert.equal((await heardWrong(w)).json.error, 'nothing_checked');
  w.ai.heard.push(PART); w.ai.judged.push(unmet);
  await check(w, 1);
  await submit(w);
  const r = await heardWrong(w);
  assert.equal(r.json.record.loop.state, 'heard_wrong');
  assert.equal(w.rec().id, w.rec().loop.tries[1].id);
  assert.equal(w.alerts.length, 1);
  assert.match(w.alerts[0], /Máy nghe sai/);
  const calls = w.ai.calls.length;
  assert.equal((await check(w, 2)).json.record.loop.state, 'heard_wrong');
  assert.equal(w.ai.calls.length, calls);
  assert.equal((await adminStatus(w)).status, 'heard_wrong');
});

test('two checks at once: one result is written and one alert sent', async () => {
  const w = await world();
  await submit(w);
  w.ai.heard.push(GOOD, GOOD); w.ai.judged.push(met(), met());
  const [a, b] = await Promise.all([check(w, 1), check(w, 1)]);
  assert.equal(a.json.record.loop.state, 'done');
  assert.equal(b.json.record.loop.state, 'done');
  assert.equal(w.alerts.length, 1);
});

// ---------------- old data ----------------
test('a no-rubric week is unchanged: alert on submit, no loop, markable', async () => {
  const w = await world({ rubric: null });
  const r = await submit(w);
  assert.ok(!('loop' in r.json.record));
  assert.equal(w.alerts.length, 1);
  await submit(w);
  assert.equal(w.files().length, 1);
  assert.equal((await adminStatus(w)).status, 'sent');
  assert.equal((await mark(w, w.rec().id)).status, 200);
});

test('an old record without a loop joins the loop and its file is replaced; a plan reload keeps opened_at and records', async () => {
  const w = await world({ rubric: null });
  await submit(w);
  const oldKey = w.rec().key;
  const openedAt = w.bucket.json('plan/talk-lab-a.json').weeks[0].opened_at;
  await w.post(planR, P('plan'), { action: 'import', class_id: 'talk-lab-a', weeks: [weekOf('w01', { task: taskOf({ rubric: RUBRIC }) })] });
  assert.equal(w.bucket.json('plan/talk-lab-a.json').weeks[0].opened_at, openedAt);
  assert.equal((await childState(w)).weeks[0].record.media_url !== null, true);
  const r = await submit(w);
  assert.equal(r.json.record.loop.tries.length, 1);
  assert.equal(w.rec().tries, 2);
  assert.ok(!w.files().includes(oldKey));
  assert.equal(w.files().length, 1);
});

test('rubric removed mid-loop: check ends no_check; a new send drops the loop and all its files', async () => {
  const w = await world();
  await submit(w);
  await w.post(planR, P('plan'), { action: 'edit_task', class_id: 'talk-lab-a', week_id: 'w01', task: taskOf() });
  assert.equal((await check(w, 1)).json.record.loop.state, 'no_check');

  const x = await world();
  await round(x, GOOD, met(), 10);
  await round(x, PART, unmet, 10);
  await x.post(planR, P('plan'), { action: 'edit_task', class_id: 'talk-lab-a', week_id: 'w01', task: taskOf() });
  const r = await submit(x);
  assert.ok(!('loop' in r.json.record));
  assert.equal(x.files().length, 1);
});

test('a damaged loop or a key outside the child folder makes the record bad', async () => {
  const w = await world();
  await submit(w);
  const good = w.rec();
  for (const loop of [{ ...good.loop, state: 'weird' }, { ...good.loop, tries: [{ ...good.loop.tries[0], key: 'work/s_aaaaaaaaaa/w01/r_aaaaaaaaaaaa.mp4' }] }, { ...good.loop, tries: [] }, null]) {
    w.bucket.setJson(`work/${w.minh.id}/w01/record.json`, { ...good, loop });
    assert.equal((await childState(w)).weeks[0].record, null);
    assert.equal((await adminStatus(w)).status, 'unreadable');
  }
});
