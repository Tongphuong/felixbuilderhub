// R2L-SELF-READ lane S: self-reading library stories with the three homework games, the shared 200 a day,
// gifts closed for self-serve codes, the class board count. SYNTHETIC fixtures only (the repo is public):
// invented titles, the pack comes from tests/fixtures/osad-games.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { onRequestGet as storiesGet } from '../functions/api/read2lead-self-stories.js';
import { isCachedReady, readyStories, resetReadyCache } from '../functions/lib/read2lead/osad-self-ready.mjs';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { DatabaseSync } from 'node:sqlite';
import { onRequestGet as packGet } from '../functions/api/read2lead-self-pack.js';
import { onRequestGet as assetGet } from '../functions/api/read2lead-self-asset.js';
import { onRequestPost as selfPlay } from '../functions/api/read2lead-self-play.js';
import { onRequestPost as libraryComplete } from '../functions/api/read2lead-library-complete.js';
import { onRequestPost as giftsList } from '../functions/api/read2lead-gifts-list.js';
import { onRequestPost as giftsRedeem } from '../functions/api/read2lead-gifts-redeem.js';
import { onRequestPost as giftGoal } from '../functions/api/read2lead-gift-goal.js';
import { onRequestGet as progressGet } from '../functions/api/read2lead-progress.js';
import { onRequestGet as boardGet } from '../functions/api/admin/classes/[id]/osad-board.js';
import { loadProgressState } from '../functions/api/_read2lead-v2-state.js';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import { OSAD_CATALOGUE_KEY, loadOsadRecord, saveOsadRecord } from '../functions/lib/read2lead/osad-homework.mjs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';
import {
  SELF_PAID_PER_DAY, awardFor, emptySelfRecord, isSelfStoryId, loadSelfReadCount, normalizeSelfRecord, selfRecordKey,
  storyIdToKey, storyKeyToId,
} from '../functions/lib/read2lead/osad-self-read.mjs';

const fx = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const games = JSON.parse(fx('games.json'));
const orig = JSON.parse(fx('orig.json'));
const clone = (v) => JSON.parse(JSON.stringify(v));

const ID = 'c1-b01-s05';
const KEY = 'L1_Jan_05';
const ID2 = 'c1-b01-s06';
const KEY2 = 'L1_Jan_06';
const DRAFT_ID = 'c2-b02-s10';
const DRAFT_KEY = 'L2_Feb_10';
const packOf = (key) => {
  const built = buildSentences(key, orig, { chunkLines: parseChunksFile(fx('chunks.txt')) });
  return { schema_version: 1, key, title: 'Zork Fox', level: 1, month: 'Jan', num: 1, slow: 0.85, sentences: built.sentences, extra: clone(games), status: 'approved', source: 'imported', drafted_at: '2026-12-09T00:00:00.000Z', approved_at: '2026-12-09T01:00:00.000Z', checks: [] };
};

function memoryKv(initial = {}) {
  const values = new Map(Object.entries(initial).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  return {
    values,
    async get(key, options) {
      const raw = values.get(key);
      if (raw == null) return null;
      return (typeof options === 'string' ? options : options?.type) === 'json' ? JSON.parse(raw) : raw;
    },
    async put(key, value) { values.set(key, value); },
    async delete(key) { values.delete(key); },
  };
}
function fakeR2(initial = {}) {
  const objects = new Map(Object.entries(initial));
  return {
    objects, lists: 0, failList: false,
    async get(key) { const v = objects.get(key); return v == null ? null : { size: 1, body: 'x', async json() { return JSON.parse(v); }, async text() { return v; } }; },
    async list({ prefix = '' } = {}) {
      this.lists += 1;
      if (this.failList) throw new Error('r2 down');
      return { objects: [...objects.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false };
    },
  };
}

const KID = 'R2L-SELFAA-0001'; // self-serve, no class
const CLASSKID = 'R2L-CLASSB-0002';
const ADMIN = 'R2L-ADMINC-0003'; // admin code, no class, no origin
const dayStart = Date.parse('2026-12-09T03:00:00Z'); // Wed 9 Dec, VN 10:00
const WEEK = '2026-12-07';
const packs = () => ({
  [`osad/games/${KEY}/data.json`]: JSON.stringify(packOf(KEY)),
  [`osad/games/${KEY}/a100.mp3`]: 'a',
  [`osad/games/${KEY2}/data.json`]: JSON.stringify(packOf(KEY2)),
  [`osad/games/${DRAFT_KEY}/draft.json`]: JSON.stringify(packOf(DRAFT_KEY)),
  [`osad/games/${DRAFT_KEY}/a100.mp3`]: 'a',
  [OSAD_CATALOGUE_KEY]: '{"schema_version":1,"stories":[]}',
});

function libraryAssets() {
  const stories = ['05', '06', '07', '08'].map((n) => ({ id: `c1-b01-s${n}`, title: `Synthetic Story ${n}` }));
  return { fetch: async () => new Response(JSON.stringify({ format: 'read2lead-book-library-v1', stories })) };
}

function world({ r2 = packs(), codes = {} } = {}) {
  resetReadyCache(); // the ready list is cached per isolate; every test world starts cold
  const kv = memoryKv({
    'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [CLASSKID] }] },
    [KID]: { origin: 'self_serve', student_profile: { student_name: 'Self' }, progress: { review_history: [] } },
    [CLASSKID]: { student_profile: { student_name: 'Class' }, progress: { review_history: [] } },
    [ADMIN]: { student_profile: { student_name: 'Admin' }, progress: { review_history: [] } },
    ...codes,
  });
  const bucket = fakeR2(r2);
  return { env: { READ2LEAD_CODES: kv, R2L_MEDIA: bucket, ASSETS: libraryAssets() }, kv, bucket };
}

const req = (extra = {}) => ({ headers: new Headers(), ...extra });
async function play(env, body, now = dayStart) {
  const res = await selfPlay({ request: req({ json: async () => body }), env, now });
  return { res, body: await res.json() };
}
const game = (env, g, stars, now, code = KID, story_id = ID) => play(env, { code, story_id, game: g, stars }, now);
async function getJson(handler, env, path, now = dayStart) {
  const res = await handler({ request: req({ url: `https://x.test${path}` }), env, now });
  return { res, body: await res.json().catch(() => null) };
}
async function listen(env, id = ID, now = dayStart, code = KID) {
  const res = await libraryComplete({ request: req({ json: async () => ({ code, story_id: id }) }), env, now });
  return { res, body: await res.json() };
}
const diamondsOf = async (env, code = KID) => (await loadProgressState(env, code, await env.READ2LEAD_CODES.get(code, { type: 'json' }))).diamonds;
const selfOf = (kv, code = KID) => JSON.parse(kv.values.get(selfRecordKey(code)));
// Pretend the kid already earned `paid` today (Vietnam 9 Dec) so the cap edge is reachable without 20 requests.
const seedPaid = (kv, paid, code = KID, date = '2026-12-09') => kv.put(selfRecordKey(code), JSON.stringify({ ...emptySelfRecord(), day: { date, paid, n: 0 } }));

// ---- A1: ids ---------------------------------------------------------------------

test('A1 ids: all 180 keys of Jan-Mar levels 1 and 2 map both ways; levels 3 works too', () => {
  const months = [['Jan', 31], ['Feb', 28], ['Mar', 31]];
  let n = 0;
  for (const level of [1, 2]) {
    months.forEach(([mon, days], mi) => {
      for (let d = 1; d <= days; d++) {
        const dd = String(d).padStart(2, '0');
        const key = `L${level}_${mon}_${dd}`;
        const id = `c${level}-b${String(mi + 1).padStart(2, '0')}-s${dd}`;
        assert.equal(storyIdToKey(id), key);
        assert.equal(storyKeyToId(key), id);
        n += 1;
      }
    });
  }
  assert.equal(n, 180);
  assert.equal(storyIdToKey('c3-b12-s31'), 'L3_Dec_31');
  assert.equal(storyKeyToId('L3_Dec_31'), 'c3-b12-s31');
});

test('A1 ids: bad ids and keys are refused in both directions', () => {
  for (const bad of ['c4-b01-s01', 'c0-b01-s01', 'c1-b00-s01', 'c1-b13-s01', 'c1-b01-s00', 'c1-b01-s32', 'c1-b02-s29', 'c1-b04-s31', 'c1-b1-s05', 'c1-b01-s5', 'C1-b01-s05', ' c1-b01-s05', 'c1-b01-s05 ', 'c1-b01-s05x', '../c1-b01-s05', '', null, undefined, 5, {}, ['c1-b01-s05']]) {
    assert.equal(storyIdToKey(bad), null, String(bad));
    assert.equal(isSelfStoryId(bad), false);
  }
  for (const bad of ['L4_Jan_01', 'L1_Foo_01', 'L1_jan_01', 'L1_Feb_29', 'L1_Apr_31', 'L1_Jan_00', 'L1_Jan_1', 'L1_Jan_01x', 'L1_Zzz_01', '', null, 7]) assert.equal(storyKeyToId(bad), null, String(bad));
});

test('A1 route: a bad story id is 400 invalid_story_id on pack, asset and play, and nothing is read or written', async () => {
  const { env, kv } = world();
  const before = JSON.stringify([...kv.values]);
  for (const bad of ['c1-b02-s29', 'c9-b01-s01', 'L1_Jan_05', '..']) {
    assert.equal((await getJson(packGet, env, `/p?code=${KID}&story=${bad}`)).body.error, 'invalid_story_id', bad);
    assert.equal((await getJson(assetGet, env, `/a?code=${KID}&story=${bad}&name=a100.mp3`)).body.error, 'invalid_story_id', bad);
    const p = await play(env, { code: KID, story_id: bad, game: 'pic', stars: 3 });
    assert.equal(p.res.status, 400); assert.equal(p.body.error, 'invalid_story_id');
    const l = await listen(env, bad);
    assert.notEqual(l.res.status, 200, 'the library listen refuses it too');
    assert.equal(l.body.diamonds_awarded, undefined);
  }
  assert.equal(JSON.stringify([...kv.values]), before);
});

// ---- A2: pay ---------------------------------------------------------------------

test('A2 pay: first play, replay, better and worse replay each pay by THAT play\'s stars', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env);
  const a = await game(env, 'pic', 2);
  assert.equal(a.res.status, 200);
  assert.deepEqual([a.body.ok, a.body.diamonds_awarded, a.body.game, a.body.day], [true, 10, { best: 2, plays: 1 }, { paid: 10, cap: 200 }]);
  assert.equal((await game(env, 'pic', 2)).body.diamonds_awarded, 10, 'a replay pays again');
  const better = await game(env, 'pic', 3);
  assert.equal(better.body.diamonds_awarded, 15); assert.equal(better.body.game.best, 3);
  const worse = await game(env, 'pic', 2);
  assert.equal(worse.body.diamonds_awarded, 10, 'worse replay pays by its own stars'); assert.equal(worse.body.game.best, 3); assert.equal(worse.body.game.plays, 4);
  for (const stars of [0, 1]) assert.equal((await game(env, 'boss', stars)).body.diamonds_awarded, 0);
  assert.equal(await diamondsOf(env), start + 10 + 10 + 15 + 10, 'the real balance moved, not just the response');
  assert.equal(worse.body.diamonds, start + 45);
  assert.deepEqual(selfOf(kv).day, { date: '2026-12-09', paid: 45, n: 6 });
  assert.equal(a.body.daily_limit_reached, undefined);
});

test('A2 pay: at 190 a 15 pays 10; at 200 pays 0 and the stars still save', async () => {
  const { env, kv } = world();
  await seedPaid(kv, 190);
  const start = await diamondsOf(env);
  const cut = await game(env, 'fix_mem', 3);
  assert.equal(cut.body.diamonds_awarded, 10); assert.equal(cut.body.daily_limit_reached, true);
  assert.deepEqual(cut.body.day, { paid: 200, cap: 200 });
  const full = await game(env, 'boss', 3);
  assert.equal(full.body.diamonds_awarded, 0); assert.equal(full.body.daily_limit_reached, true);
  assert.equal(full.body.game.best, 3, 'the stars saved');
  assert.equal(selfOf(kv).games[ID].boss.best, 3);
  assert.equal(await diamondsOf(env), start + 10, 'nothing paid above the limit');
  assert.match(full.body.message, /200/);
});

test('A2 pay: a new Vietnam day starts at 0; listening and games share the limit', async () => {
  const { env, kv } = world();
  const lateNight = Date.parse('2026-12-09T16:59:00Z'); // 23:59 VN on 9 Dec
  const midnight = Date.parse('2026-12-09T17:00:00Z'); // 00:00 VN on 10 Dec
  await seedPaid(kv, 195, KID, '2026-12-09');
  assert.equal((await listen(env, ID, lateNight)).body.diamonds_awarded, 5, 'a listen shares the same 200');
  assert.equal((await game(env, 'pic', 3, lateNight)).body.diamonds_awarded, 0);
  const next = await game(env, 'pic', 3, midnight);
  assert.equal(next.body.diamonds_awarded, 15); assert.deepEqual(next.body.day, { paid: 15, cap: 200 });
  // and the other way round: games fill the day, then a listen of a new story pays 0
  const { env: e2, kv: kv2 } = world();
  await seedPaid(kv2, 200);
  const blocked = await listen(e2, ID2);
  assert.equal(blocked.body.diamonds_awarded, 0); assert.equal(blocked.body.daily_limit_reached, true);
  assert.equal(SELF_PAID_PER_DAY, 200);
  assert.deepEqual(awardFor({ day: { date: 'd', paid: 190, n: 0 } }, 'd', 15), { award: 10, limited: true });
});

test('A2 pay: the 400-event daily cap answers 429 and changes nothing', async () => {
  const { env, kv } = world();
  await kv.put(selfRecordKey(KID), JSON.stringify({ ...emptySelfRecord(), day: { date: '2026-12-09', paid: 0, n: 400 } }));
  const before = kv.values.get(selfRecordKey(KID));
  const r = await game(env, 'pic', 3);
  assert.equal(r.res.status, 429); assert.equal(r.body.error, 'too_many');
  assert.equal(kv.values.get(selfRecordKey(KID)), before);
});

test('A2 validation: game_invalid, stars_invalid, invalid_json, game_not_ready, expired code', async () => {
  const { env } = world({ codes: { 'R2L-OLD-0009': { origin: 'self_serve', expires_at: '2026-01-01', progress: {} } } });
  assert.equal((await play(env, { code: KID, story_id: ID, game: 'say', stars: 3 })).body.error, 'game_invalid');
  assert.equal((await play(env, { code: KID, story_id: ID, game: 'rain', stars: 3 })).body.error, 'game_invalid');
  for (const stars of [4, -1, 1.5, '3', null]) assert.equal((await play(env, { code: KID, story_id: ID, game: 'pic', stars })).body.error, 'stars_invalid');
  const bad = await selfPlay({ request: req({ json: async () => { throw new Error('x'); } }), env, now: dayStart });
  assert.equal(bad.status, 400); assert.equal((await bad.json()).error, 'invalid_json');
  assert.equal((await play(env, { code: KID, story_id: 'c1-b03-s01', game: 'pic', stars: 3 })).res.status, 404);
  const expired = await play(env, { code: 'R2L-OLD-0009', story_id: ID, game: 'pic', stars: 3 });
  assert.equal(expired.res.status, 403); assert.equal(expired.body.error, 'code_expired');
  assert.equal((await getJson(storiesGet, env, '/s?code=R2L-OLD-0009')).res.status, 403);
  assert.equal((await getJson(packGet, env, `/p?code=R2L-OLD-0009&story=${ID}`)).res.status, 403);
  assert.equal((await getJson(assetGet, env, `/a?code=R2L-OLD-0009&story=${ID}&name=a100.mp3`)).res.status, 403);
  assert.equal((await play(env, { code: 'R2L-NOPE-0000', story_id: ID, game: 'pic', stars: 3 })).res.status, 404);
});

test('A2 stories list: ready ids, my results, the day, a failed list never an error, and it is cached', async () => {
  const { env, bucket, kv } = world();
  await game(env, 'pic', 3); await listen(env, ID);
  const r = await getJson(storiesGet, env, `/s?code=${KID}`);
  assert.equal(r.res.status, 200);
  assert.deepEqual(r.body.ready, [ID, ID2]); // the draft-only story is not ready
  assert.deepEqual(r.body.mine[ID], { listens: 1, pic: 3, boss: 0, fix_mem: 0, plays: { pic: 1, boss: 0, fix_mem: 0 }, listened: true });
  assert.deepEqual(r.body.day, { paid: 25, cap: 200 });
  assert.equal(r.body.ready_unavailable, undefined);
  const lists = bucket.lists;
  await getJson(storiesGet, env, `/s?code=${KID}`);
  assert.equal(bucket.lists, lists, 'cached for 10 minutes');
  await getJson(storiesGet, env, `/s?code=${KID}`, dayStart + 11 * 60 * 1000);
  assert.equal(bucket.lists, lists + 1, 'refreshed after 10 minutes');
  const down = world(); down.bucket.failList = true;
  const failed = await getJson(storiesGet, down.env, `/s?code=${KID}`);
  assert.equal(failed.res.status, 200); assert.deepEqual(failed.body.ready, []); assert.equal(failed.body.ready_unavailable, true);
  down.bucket.failList = false;
  assert.deepEqual((await getJson(storiesGet, down.env, `/s?code=${KID}`)).body.ready, [ID, ID2], 'a failure is not cached');
  assert.equal(await readyStories(null, 0), null);
  assert.ok(kv);
});

// ---- A3: listen ------------------------------------------------------------------

test('A3 listen: the first listen gives the credits once, a replay gives only 💎', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env);
  const first = await listen(env, ID);
  assert.equal(first.body.already_completed, false); assert.equal(first.body.diamonds_awarded, 10);
  assert.deepEqual(first.body.day, { paid: 10, cap: 200 });
  let state = await loadProgressState(env, KID, await kv.get(KID, { type: 'json' }));
  assert.equal(state.completed_packs, 1); assert.equal(state.learning_receipts.length, 1);
  assert.equal((await kv.get(KID, { type: 'json' })).progress.review_history.length, 1);
  const later = dayStart + 60 * 1000;
  const replay = await listen(env, ID, later);
  assert.equal(replay.body.already_completed, true); assert.equal(replay.body.diamonds_awarded, 10); assert.equal(replay.body.door_opened, null);
  assert.equal(replay.body.diamonds, start + 20);
  state = await loadProgressState(env, KID, await kv.get(KID, { type: 'json' }));
  assert.equal(state.completed_packs, 1, 'no second credit'); assert.equal(state.learning_receipts.length, 1);
  assert.equal((await kv.get(KID, { type: 'json' })).progress.review_history.length, 1, 'no second review row');
  assert.equal(selfOf(kv).listens[ID], 2);
  assert.deepEqual(selfOf(kv).weeks[WEEK], [ID]);
});

test('A3 listen: a second listen of the SAME story under 20 seconds pays 0 and is not counted; another story is not blocked', async () => {
  const { env, kv } = world();
  await listen(env, ID);
  const quick = await listen(env, ID, dayStart + 19 * 1000);
  assert.equal(quick.body.already_completed, true); assert.equal(quick.body.diamonds_awarded, 0);
  assert.equal(selfOf(kv).listens[ID], 1);
  assert.equal((await listen(env, ID, dayStart + 20 * 1000)).body.diamonds_awarded, 10, 'exactly 20 seconds is allowed');
  assert.equal((await listen(env, ID2, dayStart + 21 * 1000)).body.diamonds_awarded, 10);
});

test('A3 listen: a first listen over the limit is recorded, pays 0, says so, and credits nothing', async () => {
  const { env, kv } = world();
  await seedPaid(kv, 200);
  const r = await listen(env, ID);
  assert.equal(r.body.already_completed, false); assert.equal(r.body.diamonds_awarded, 0); assert.equal(r.body.daily_limit_reached, true);
  assert.equal((await kv.get(KID, { type: 'json' })).library_completions[ID].diamonds, 0);
  assert.equal((await loadProgressState(env, KID, await kv.get(KID, { type: 'json' }))).completed_packs, 0);
});

test('A3 listen: 200 already paid today, then a replay of an old story over 20 seconds later pays 0 and says daily_limit_reached', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env);
  assert.equal((await listen(env, ID)).body.diamonds_awarded, 10);
  await seedPaid(kv, 200);
  const replay = await listen(env, ID, dayStart + 60 * 1000);
  assert.equal(replay.body.already_completed, true);
  assert.equal(replay.body.diamonds_awarded, 0, 'a replay never pays past the limit');
  assert.equal(replay.body.daily_limit_reached, true);
  assert.equal(replay.body.diamonds, start + 10, 'the balance did not move');
  assert.deepEqual(replay.body.day, { paid: 200, cap: 200 });
});

test('A3 listen: library-complete still has a small dependency set (no R2, no media streamer)', () => {
  const src = readFileSync(new URL('../functions/api/read2lead-library-complete.js', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
  assert.ok(!imports.some((i) => /osad-homework|osad-games|_classes|portfolio/.test(i)), imports.join(','));
  assert.ok(!/R2L_MEDIA/.test(src));
  const lib = readFileSync(new URL('../functions/lib/read2lead/osad-self-read.mjs', import.meta.url), 'utf8');
  assert.ok(!/^import /m.test(lib), 'the self-read lib imports nothing');
});

// ---- A4: homework untouched --------------------------------------------------------

test('A4 osad_hw: the homework record is byte-identical before and after self-reading', async () => {
  const { env, kv } = world();
  await saveOsadRecord(kv, KID, { submissions: [{ task_id: 't1', story_key: KEY, sub_id: 's1' }], games: { [KEY]: { pic: { best: 2, plays: 1, paid: 10 } } }, missed: {}, listens: {}, listen_last: {}, day: { date: '2026-12-09', n: 3 } });
  const hwKey = `osad_hw:${KID}`;
  const before = kv.values.get(hwKey);
  await game(env, 'pic', 3); await game(env, 'boss', 2); await game(env, 'fix_mem', 1); await listen(env, ID);
  await listen(env, ID, dayStart + 60000);
  assert.equal(kv.values.get(hwKey), before);
  assert.equal(JSON.stringify((await loadOsadRecord(kv, KID)).games), JSON.stringify({ [KEY]: { pic: { best: 2, plays: 1, paid: 10 } } }));
  const noHw = world();
  await game(noHw.env, 'pic', 3);
  assert.ok(![...noHw.kv.values.keys()].some((k) => k.startsWith('osad_hw:')), 'self-reading never creates a homework record');
  assert.ok(kv.values.has(selfRecordKey(KID)));
});

// ---- A5: draft-only ----------------------------------------------------------------

test('A5 draft-only: no pack, no asset and no play for a story without an approved data.json', async () => {
  const { env, kv, bucket } = world();
  const before = JSON.stringify([...kv.values]);
  const pack = await getJson(packGet, env, `/p?code=${KID}&story=${DRAFT_ID}`);
  assert.equal(pack.res.status, 404); assert.equal(pack.body.error, 'game_not_ready');
  for (const name of ['a100.mp3', 'a85.mp3', 'pic.jpg']) {
    const a = await getJson(assetGet, env, `/a?code=${KID}&story=${DRAFT_ID}&name=${name}`);
    assert.equal(a.res.status, 404, name); assert.equal(a.body.error, 'asset_not_found');
  }
  const p = await play(env, { code: KID, story_id: DRAFT_ID, game: 'pic', stars: 3 });
  assert.equal(p.res.status, 404); assert.equal(p.body.error, 'game_not_ready');
  assert.equal(JSON.stringify([...kv.values]), before, 'nothing written');
  // a data.json that fails the pack check serves nothing either
  bucket.objects.set('osad/games/L1_Jan_07/data.json', '{"sentences":[]}');
  const broken = await getJson(packGet, env, `/p?code=${KID}&story=c1-b01-s07`);
  assert.equal(broken.res.status, 404); assert.equal(broken.body.error, 'game_not_ready');
  // an approved story serves, and an asset the approved story lacks is 404
  const ok = await getJson(packGet, env, `/p?code=${KID}&story=${ID}`);
  assert.equal(ok.res.status, 200); assert.equal(ok.body.story_id, ID); assert.equal(ok.body.story_key, KEY);
  assert.ok(Array.isArray(ok.body.sentences) && ok.body.extra.quiz && ok.body.extra.fix);
  assert.equal((await getJson(assetGet, env, `/a?code=${KID}&story=${ID}&name=a100.mp3`)).res.status, 200);
  assert.equal((await getJson(assetGet, env, `/a?code=${KID}&story=${ID}&name=pic.jpg`)).res.status, 404);
  assert.equal((await getJson(assetGet, env, `/a?code=${KID}&story=${ID}&name=data.json`)).body.error, 'asset_invalid');
});

// ---- A6: gifts ---------------------------------------------------------------------

test('A6 gifts: a self-serve code is refused on list, redeem and goal with nothing written', async () => {
  const { env, kv } = world({ codes: { 'admin:gift-store:v1': '' } });
  const before = JSON.stringify([...kv.values]);
  for (const [handler, body] of [[giftsList, { code: KID }], [giftsRedeem, { code: KID, gift_id: 'x' }], [giftGoal, { code: KID, gift_id: 'x' }], [giftGoal, { code: KID, gift_id: null }]]) {
    const res = await handler({ request: req({ json: async () => body }), env });
    assert.equal(res.status, 403);
    const out = await res.json();
    assert.equal(out.error, 'gifts_not_open'); assert.equal(out.message, 'Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé.');
  }
  assert.equal(JSON.stringify([...kv.values]), before);
});

test('A6 gifts: a class code and an admin code with no class are unchanged; progress says gifts_open', async () => {
  const { env } = world();
  for (const code of [CLASSKID, ADMIN]) {
    const res = await giftsList({ request: req({ json: async () => ({ code }) }), env });
    assert.equal(res.status, 200, code); assert.equal((await res.json()).ok, true);
    const goal = await giftGoal({ request: req({ json: async () => ({ code, gift_id: null }) }), env });
    assert.equal(goal.status, 200, code);
    const redeem = await giftsRedeem({ request: req({ json: async () => ({ code, gift_id: 'nope' }) }), env });
    assert.notEqual(redeem.status, 403, code);
    assert.equal((await redeem.json()).error, 'gift_not_found');
  }
  const open = await progressGet({ request: req({ url: `https://x.test/p?code=${CLASSKID}` }), env, now: dayStart });
  assert.equal((await open.json()).gifts_open, true);
  const admin = await progressGet({ request: req({ url: `https://x.test/p?code=${ADMIN}` }), env, now: dayStart });
  assert.equal((await admin.json()).gifts_open, true);
  const closed = await progressGet({ request: req({ url: `https://x.test/p?code=${KID}` }), env, now: dayStart });
  assert.equal((await closed.json()).gifts_open, false);
});

// ---- A7: board ---------------------------------------------------------------------

test('A7 board: each row shows self_read, and a damaged or missing self record is 0, never an error', async () => {
  const { env, kv } = world({ codes: { 'admin:classes:v1': { classes: [{ id: 'class-a', name: 'A', student_codes: [KID, CLASSKID, ADMIN] }] } } });
  await game(env, 'pic', 3); await game(env, 'boss', 2, dayStart, KID, ID2); await listen(env, ID);
  await game(env, 'pic', 2, dayStart, KID, ID);
  kv.values.set(selfRecordKey(CLASSKID), '{not json');
  const board = async (week) => {
    const res = await boardGet({ request: req({ url: `https://x.test/b${week ? `?week=${week}` : ''}` }), env, params: { id: 'class-a' }, now: dayStart });
    return { res, body: await res.json() };
  };
  const { res, body } = await board();
  assert.equal(res.status, 200);
  const row = (code) => body.rows.find((r) => r.code === code);
  assert.equal(row(KID).self_read, 2, 'distinct stories, not events');
  assert.equal(row(CLASSKID).self_read, 0, 'damaged');
  assert.equal(row(ADMIN).self_read, 0, 'missing');
  assert.equal((await board('2026-11-30')).body.rows.find((r) => r.code === KID).self_read, 0, 'another week');
  assert.equal(await loadSelfReadCount(kv, CLASSKID, WEEK), 0);
  assert.equal(await loadSelfReadCount({ get: async () => { throw new Error('down'); } }, KID, WEEK), 0);
});

test('A7 record: normalizeSelfRecord drops junk and keeps the newest 12 weeks', () => {
  const weeks = {};
  for (let i = 1; i <= 15; i++) weeks[`2026-01-${String(i).padStart(2, '0')}`] = [ID, ID, 'bad'];
  const rec = normalizeSelfRecord({ games: { [ID]: { pic: { best: 9, plays: 1 }, boss: { best: 2, plays: 3 } }, bad: {} }, listens: { [ID]: 2, x: 1 }, weeks, day: 'x' });
  assert.deepEqual(Object.keys(rec.games[ID]), ['boss']);
  assert.equal(Object.keys(rec.weeks).length, 12); assert.deepEqual(rec.weeks['2026-01-15'], [ID]);
  assert.deepEqual(rec.listens, { [ID]: 2 }); assert.deepEqual(rec.day, { date: null, paid: 0, n: 0 });
  assert.deepEqual(normalizeSelfRecord(null), emptySelfRecord());
});

// ---- routes ------------------------------------------------------------------------

test('routes: the four new routes are registered like their homework twins (media-read)', () => {
  for (const [pattern, method] of [['/api/read2lead-self-stories', 'GET'], ['/api/read2lead-self-pack', 'GET'], ['/api/read2lead-self-asset', 'GET'], ['/api/read2lead-self-play', 'POST']]) {
    const route = ACCOUNT_ROUTES.find((r) => r.pattern === pattern);
    assert.ok(route, pattern);
    assert.equal(route.execution, 'media-read'); assert.equal(route.state, 'transactional'); assert.deepEqual([...route.methods], [method]);
    assert.ok(route.handlers[method === 'GET' ? 'onRequestGet' : 'onRequestPost']);
  }
});

// ---- CHECK FIRST: what rewardStudent writes ---------------------------------------------

test('CHECK FIRST: a self-read reward changes the diamond balance only (no history, no teacher-reward trace, no celebration field)', async () => {
  const { env, kv } = world();
  const rawBefore = JSON.parse(kv.values.get(KID) ? JSON.stringify(await kv.get(KID, { type: 'json' })) : '{}');
  const before = await loadProgressState(env, KID, rawBefore);
  for (let i = 0; i < 20; i++) await game(env, 'pic', 3, dayStart, KID, ID); // 20 small rewards (13 are cut by the cap: 200/15)
  const after = await loadProgressState(env, KID, await kv.get(KID, { type: 'json' }));
  // calculated_at / created_at are clock stamps the loader re-derives on every read, not something the reward writes.
  const strip = (s) => { const { diamonds, updated_at, ...rest } = s; return JSON.parse(JSON.stringify(rest).replace(/"(calculated_at|created_at)":"[^"]*"/g, '"$1":"-"')); };
  assert.deepEqual(strip(after), strip(before), 'every field except the balance is unchanged');
  assert.ok(after.diamonds > before.diamonds);
  assert.deepEqual(await kv.get(KID, { type: 'json' }), rawBefore, 'the account record (where review_history and the homework marks live) is untouched');
  assert.ok(![...kv.values.keys()].some((k) => k.startsWith('osad_hw:') || k.startsWith('osad_assign:')));
});

// ---- the ready list is cached once per isolate, through the REAL account host ---------------

test('ready cache: through the real account service two stories requests make ONE list(); a play and an asset for a ready story add none', async () => {
  resetReadyCache();
  const db = new DatabaseSync(':memory:');
  const transaction = (work) => { db.exec('BEGIN'); try { const v = work(); db.exec('COMMIT'); return v; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const bucket = fakeR2(packs()); // the host wraps this in a NEW read-only object for every request
  const service = createRead2LeadAccountService({ db, transaction, infrastructure: { R2L_MEDIA: bucket, READ2LEAD_BACKEND_SECRET: 'x' } });
  db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL) ON CONFLICT(namespace,key) DO UPDATE SET value=excluded.value')
    .run('codes', KID, JSON.stringify({ origin: 'self_serve', student_profile: { student_name: 'Self' }, progress: { review_history: [] } }));
  const get = (path) => service(new Request(`https://synthetic.test${path}`));
  const post = (path, body) => service(new Request(`https://synthetic.test${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  const first = await (await get(`/api/read2lead-self-stories?code=${KID}`)).json();
  assert.deepEqual(first.ready, [ID, ID2]);
  const second = await (await get(`/api/read2lead-self-stories?code=${KID}`)).json();
  assert.deepEqual(second.ready, [ID, ID2]);
  assert.equal(bucket.lists, 1, 'two stories requests, one list()');
  const played = await post('/api/read2lead-self-play', { code: KID, story_id: ID, game: 'pic', stars: 3 });
  assert.equal(played.status, 200); assert.equal((await played.json()).diamonds_awarded, 15);
  const asset = await get(`/api/read2lead-self-asset?code=${KID}&story=${ID}&name=a100.mp3`);
  assert.equal(asset.status, 200);
  assert.equal(bucket.lists, 1, 'a ready story needs no list for play or asset');
  // a story approved after the list was taken still works: one per-story list, as before
  bucket.objects.set(`osad/games/L1_Jan_08/data.json`, JSON.stringify(packOf('L1_Jan_08')));
  const fresh = await post('/api/read2lead-self-play', { code: KID, story_id: 'c1-b01-s08', game: 'pic', stars: 3 });
  assert.equal(fresh.status, 200);
  assert.equal(bucket.lists, 2);
  db.close();
});

test('ready cache: a failing list leaves nothing cached, even when two requests arrive together', async () => {
  resetReadyCache();
  const bucket = fakeR2(packs());
  bucket.failList = true;
  const both = await Promise.all([readyStories(bucket, dayStart), readyStories(bucket, dayStart)]);
  assert.deepEqual(both, [null, null]);
  assert.equal(isCachedReady(ID, dayStart), false);
  bucket.failList = false;
  assert.deepEqual(await readyStories(bucket, dayStart), [ID, ID2], 'the next request lists again');
  assert.equal(isCachedReady(ID, dayStart), true); assert.equal(isCachedReady(DRAFT_ID, dayStart), false);
  assert.equal(isCachedReady(ID, dayStart + 10 * 60 * 1000), false, 'stale after 10 minutes');
});

// ---- R2L-SELF-PATH: wake record, stories fields, wake event ---------------------------------------------------------

import { panelsOf } from '../functions/lib/read2lead/osad-wake.mjs';
import { applySelfWake, completedLibraryIds, mineView, saveSelfRecord, loadSelfRecord, applySelfGame, applySelfListen, countSelfEvent } from '../functions/lib/read2lead/osad-self-read.mjs';

const PANELS = panelsOf(packOf(KEY));
const wake = (env, panel, voiced = true, now = dayStart, extra = {}, id = ID, code = KID) => play(env, { code, story_id: id, event: 'wake', panel, voiced, ...extra }, now);
const runAll = async (env, now = dayStart, id = ID) => { let last; for (const p of PANELS) last = await wake(env, p, true, now, {}, id); return last; };

test('B1 record: wake survives normalize and save; a game or a listen save never drops it, and the other way round', async () => {
  assert.ok(PANELS.length >= 2, 'the fixture pack has several pictures');
  const kv = memoryKv();
  const w = applySelfWake(emptySelfRecord(), { storyId: ID, panels: PANELS, panel: PANELS[0], voiced: true, secs: 12, tries: { said: 1 }, weekStart: WEEK, nowIso: '2026-12-09T03:00:00.000Z' });
  await saveSelfRecord(kv, KID, w.record);
  let rec = await loadSelfRecord(kv, KID);
  assert.deepEqual(rec.wake[ID].awake, [PANELS[0]]); assert.deepEqual(rec.wake[ID].tries, { said: 1, low: 0, off: 0 });
  rec = applySelfGame(rec, { storyId: ID, game: 'pic', stars: 3, weekStart: WEEK, nowIso: 'x' });
  rec = applySelfListen(rec, { storyId: ID, weekStart: WEEK });
  await saveSelfRecord(kv, KID, rec);
  const after = await loadSelfRecord(kv, KID);
  assert.deepEqual(after.wake, w.record.wake, 'wake kept through game + listen saves');
  assert.equal(after.games[ID].pic.best, 3);
  const w2 = applySelfWake(after, { storyId: ID, panels: PANELS, panel: PANELS[1], voiced: false, secs: 0, tries: null, weekStart: WEEK, nowIso: 'y' });
  assert.deepEqual([w2.record.games, w2.record.listens], [after.games, after.listens], 'a wake event keeps games and listens');
  assert.deepEqual(w2.record.wake[ID].awake, [PANELS[0], PANELS[1]].sort((a, b) => a - b));
  // old records and damaged wake read as empty, never throw
  assert.deepEqual(normalizeSelfRecord({ games: {} }).wake, {});
  assert.deepEqual(normalizeSelfRecord({ wake: 'junk' }).wake, {});
  assert.deepEqual(normalizeSelfRecord({ wake: { [ID]: { awake: 'x', voiced: [1], plays: -3 }, bad: { plays: 2 } } }).wake, {});
  assert.deepEqual(normalizeSelfRecord({ wake: { [ID]: { awake: [2, 2, 1], voiced: [1, 9], plays: 2, runs: 1.5 } } }).wake[ID].voiced, [1], 'voiced is a subset of awake');
  assert.deepEqual(normalizeSelfRecord(emptySelfRecord()), emptySelfRecord());
});

test('B1 stories: plays, listened, wake; old fields keep their form; a pre-existing library completion is listened with no self record', async () => {
  const { env, kv } = world({ codes: { [KID]: { origin: 'self_serve', student_profile: { student_name: 'S' }, progress: { review_history: [] }, library_completions: { [ID2]: { at: '2026-11-01T00:00:00.000Z', last_at: '2026-11-01T00:00:00.000Z', diamonds: 5, title: 'x' } } } } });
  assert.equal(kv.values.has(selfRecordKey(KID)), false);
  let r = await getJson(storiesGet, env, `/s?code=${KID}`);
  assert.deepEqual(r.body.mine[ID2], { listens: 0, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: true });
  assert.equal(r.body.mine[ID], undefined);
  await game(env, 'boss', 2); await game(env, 'boss', 3);
  await wake(env, PANELS[0], true);
  r = await getJson(storiesGet, env, `/s?code=${KID}`);
  assert.deepEqual(Object.keys(r.body.mine[ID]).sort(), ['boss', 'fix_mem', 'listened', 'listens', 'pic', 'plays', 'wake']);
  assert.deepEqual(r.body.mine[ID].plays, { pic: 0, boss: 2, fix_mem: 0 }); assert.equal(r.body.mine[ID].boss, 3);
  assert.equal(r.body.mine[ID].listened, false, 'playing is not listening');
  assert.deepEqual(r.body.mine[ID].wake, { awake: [PANELS[0]], voiced: [PANELS[0]], np: PANELS.length, runs: 0, plays: 1 });
  assert.equal(r.body.mine[ID2].wake, undefined, 'no wake state, no wake field');
  // completed_pack_ids is read too
  assert.deepEqual(completedLibraryIds({ library_completions: { [ID]: {}, 'bad': {} } }, ['library:c1-b01-s06', 'x', 'library:nope']).sort(), [ID, ID2]);
  assert.deepEqual(mineView(emptySelfRecord(), [ID])[ID].listened, true);
});

test('B1 stories: if the second read fails the answer still goes out', async () => {
  const { env } = world();
  const real = env.READ2LEAD_CODES.get.bind(env.READ2LEAD_CODES);
  env.READ2LEAD_CODES.get = async (key, o) => { if (String(key).includes('progress')) throw new Error('kv down'); return real(key, o); };
  const r = await getJson(storiesGet, env, `/s?code=${KID}`);
  assert.equal(r.res.status, 200); assert.deepEqual(r.body.ready, [ID, ID2]);
});

test('B2 wake run: pays once per COMPLETED run; a skipped picture pays 0 and can be repaired; the second run pays again', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env);
  const first = PANELS[0];
  const skip = await wake(env, first, false);
  assert.equal(skip.res.status, 200); assert.equal(skip.body.diamonds_awarded, 0);
  assert.deepEqual(skip.body.wake, { awake: [first], voiced: [], np: PANELS.length, runs: 0, plays: 1, run_done: false });
  for (const p of PANELS.slice(1)) assert.equal((await wake(env, p, true)).body.diamonds_awarded, 0, 'not complete yet');
  assert.equal(selfOf(kv).wake[ID].runs, 0, 'one picture is awake but not voiced: the run stays open');
  const done = await wake(env, first, true); // the repair
  assert.deepEqual([done.body.diamonds_awarded, done.body.wake.run_done, done.body.wake.runs], [10, true, 1]);
  assert.deepEqual(done.body.wake.voiced, PANELS, 'the COMPLETED list is returned');
  assert.equal(done.body.daily_limit_reached, undefined);
  assert.deepEqual(selfOf(kv).wake[ID].awake, []); assert.deepEqual(selfOf(kv).wake[ID].voiced, []);
  assert.deepEqual(done.body.day, { paid: 10, cap: 200 });
  const again = await runAll(env);
  assert.deepEqual([again.body.diamonds_awarded, again.body.wake.runs], [10, 2], 'a second run pays again');
  assert.equal(await diamondsOf(env), start + 20, 'the real balance moved');
  assert.ok(selfOf(kv).weeks[WEEK].includes(ID), 'a wake event adds the story to the week list');
});

test('B2 wake run: at 195 paid it pays 5; at 200 it pays 0, still counts and says so; a new day pays again', async () => {
  const { env, kv } = world();
  await seedPaid(kv, 195);
  const start = await diamondsOf(env);
  const cut = await runAll(env);
  assert.deepEqual([cut.body.diamonds_awarded, cut.body.daily_limit_reached, cut.body.day.paid], [5, true, 200]);
  assert.match(cut.body.message, /200/);
  const none = await runAll(env);
  assert.deepEqual([none.body.diamonds_awarded, none.body.daily_limit_reached, none.body.wake.runs, none.body.wake.run_done], [0, true, 2, true]);
  assert.equal(await diamondsOf(env), start + 5);
  assert.equal(selfOf(kv).day.paid, 200);
  const next = await runAll(env, dayStart + 24 * 3600 * 1000);
  assert.equal(next.body.diamonds_awarded, 10, 'a new Vietnam day starts at 0');
});

test('B2 cross product: the daily limit reached x a run that completes, with games and listens sharing the same 200', async () => {
  const { env, kv } = world();
  await seedPaid(kv, 190);
  assert.equal((await game(env, 'pic', 3)).body.diamonds_awarded, 10); // 200 now
  const r = await runAll(env);
  assert.deepEqual([r.body.diamonds_awarded, r.body.daily_limit_reached, r.body.wake.runs], [0, true, 1]);
  assert.equal(selfOf(kv).day.paid, 200);
  assert.equal((await listen(env, ID)).body.diamonds_awarded, 0);
  assert.ok(selfOf(kv).day.paid <= SELF_PAID_PER_DAY);
});

test('B2 a duplicated last event never pays beyond what a new run honestly pays', async () => {
  const { env, kv } = world();
  const start = await diamondsOf(env);
  await runAll(env); // 10
  const last = PANELS[PANELS.length - 1];
  const dup = await wake(env, last, true); // the retry of a lost answer: it opens a fresh run with ONE picture
  assert.equal(dup.body.diamonds_awarded, 0, 'a many-picture story: the repeat alone completes nothing');
  assert.equal(await diamondsOf(env), start + 10);
  assert.deepEqual(selfOf(kv).wake[ID].voiced, [last]);
  // a mid-run duplicate changes nothing but the play count
  const mid = await wake(env, last, true);
  assert.deepEqual([mid.body.diamonds_awarded, mid.body.wake.voiced], [0, [last]]);
  // many repeats can never push the total over the cap
  for (let i = 0; i < 30; i += 1) await runAll(env);
  assert.ok(selfOf(kv).day.paid <= 200 && selfOf(kv).day.n <= 400);
  assert.equal(await diamondsOf(env), start + selfOf(kv).day.paid);
});

test('B2 wake validation: panel_invalid, event_invalid, game_not_ready, expired, 400 events a day, bad id', async () => {
  const { env, kv } = world();
  for (const bad of [{ panel: 999, voiced: true }, { panel: -1, voiced: true }, { panel: '0', voiced: true }, { panel: PANELS[0], voiced: 'yes' }, { panel: PANELS[0] }, { voiced: true }]) {
    const r = await play(env, { code: KID, story_id: ID, event: 'wake', ...bad });
    assert.deepEqual([r.res.status, r.body.error, r.body.message], [400, 'panel_invalid', 'Bức tranh không hợp lệ.'], JSON.stringify(bad));
  }
  const ev = await play(env, { code: KID, story_id: ID, event: 'sing', panel: PANELS[0], voiced: true });
  assert.deepEqual([ev.res.status, ev.body.error], [400, 'event_invalid']);
  const draft = await wake(env, 0, true, dayStart, {}, DRAFT_ID);
  assert.deepEqual([draft.res.status, draft.body.error], [404, 'game_not_ready']);
  assert.equal((await wake(env, 0, true, dayStart, {}, 'c9-b01-s01')).body.error, 'invalid_story_id');
  assert.equal(kv.values.has(selfRecordKey(KID)), false, 'refused events wrote nothing');
  const gone = world({ codes: { [KID]: { origin: 'self_serve', expires_at: '2020-01-01', progress: {} } } });
  assert.equal((await wake(gone.env, PANELS[0])).res.status, 403);
  await kv.put(selfRecordKey(KID), JSON.stringify({ ...emptySelfRecord(), day: { date: '2026-12-09', paid: 0, n: 400 } }));
  const capped = await wake(env, PANELS[0]);
  assert.deepEqual([capped.res.status, capped.body.error], [429, 'too_many']);
});

test('B2 wake: secs and tries add up with clean values; the answer never carries them', async () => {
  const { env, kv } = world();
  const r = await wake(env, PANELS[0], true, dayStart, { secs: 5000, said: 2, low: 99, off: 1 });
  assert.equal(JSON.stringify(r.body).includes('tries'), false);
  const w = selfOf(kv).wake[ID];
  assert.equal(w.secs, 1800); assert.deepEqual(w.tries, { said: 2, low: 0, off: 1 });
});

test('B4 osad_hw is byte-identical across wake events, and homework keeps its own records', async () => {
  const { env, kv } = world();
  await saveOsadRecord(kv, KID, { submissions: [], games: { [KEY]: { pic: { best: 2, plays: 1, paid: 10 } } }, missed: {}, listens: {}, listen_last: {}, day: { date: '2026-12-09', n: 3 } });
  const before = kv.values.get(`osad_hw:${KID}`);
  await runAll(env); await wake(env, PANELS[0], false);
  assert.equal(kv.values.get(`osad_hw:${KID}`), before);
});

test('B9 the live page of today: a body without event is today\'s game play, answers unchanged', async () => {
  const { env } = world();
  const r = await game(env, 'pic', 2);
  assert.deepEqual(Object.keys(r.body).sort(), ['day', 'diamonds', 'diamonds_awarded', 'game', 'ok']);
  const n = await play(env, { code: KID, story_id: ID, event: undefined, game: 'pic', stars: 3 });
  assert.equal(n.body.diamonds_awarded, 15);
});

test('B2 routes: self-say is registered with the account state host', () => {
  const route = ACCOUNT_ROUTES.find((r) => r.pattern === '/api/read2lead-self-say');
  assert.ok(route); assert.equal(route.state, 'self-say'); assert.deepEqual([...route.methods], ['POST']);
  assert.equal(route.file, 'functions/api/read2lead-self-say.js');
});

test('days_seen: every listen, game and wake adds the Vietnam day once; newest 60 kept; old records read as []', async () => {
  assert.deepEqual(normalizeSelfRecord({ games: {} }).days_seen, []);
  assert.deepEqual(normalizeSelfRecord({ days_seen: 'junk' }).days_seen, []);
  assert.deepEqual(normalizeSelfRecord({ days_seen: ['2026-12-09', 'x', 5, '2026-12-01', '2026-12-09'] }).days_seen, ['2026-12-01', '2026-12-09']);

  const kv = memoryKv();
  const first = countSelfEvent(emptySelfRecord(), '2026-12-09').record;
  const twice = countSelfEvent(first, '2026-12-09').record;
  assert.deepEqual(twice.days_seen, ['2026-12-09']);
  await saveSelfRecord(kv, KID, twice);
  assert.deepEqual((await loadSelfRecord(kv, KID)).days_seen, ['2026-12-09'], 'kept through save and load');

  let record = emptySelfRecord();
  for (let i = 0; i < 65; i++) record = countSelfEvent(record, new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)).record;
  assert.equal(record.days_seen.length, 60);
  assert.equal(record.days_seen[0], '2026-01-06');
  assert.equal(record.days_seen.at(-1), '2026-03-06');
});
