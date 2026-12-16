// R2L-XMAS-OSAD Lane B: no original books for a NEW pick, library listening pays once,
// the 24-door Christmas countdown and the Santa hat lock. Synthetic content only.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { createRead2LeadAccountService } from '../functions/lib/read2lead/account-service.mjs';
import { ACCOUNT_ROUTES } from '../functions/lib/read2lead/account-routes.mjs';
import { onRequestGet as progressGet } from '../functions/api/read2lead-progress.js';
import { onRequestPost as libraryComplete } from '../functions/api/read2lead-library-complete.js';
import { buildParentSummary } from '../functions/lib/read2lead/parent-summary.mjs';
import { listCompletedStories } from '../functions/api/_read2lead-library.js';
import { learningStarTotals } from '../functions/lib/read2lead/learning-stars.mjs';
import { validateFreeMonster, applyGameOperation, defaultFreeMonster, isSeasonalHatId } from '../functions/lib/read2lead/self-learn/game-policy.mjs';
import { openChristmasDoor, christmasView, santaHatUnlocked, vietnamToday, maxDoorToday, isUnfinishedOriginalPack,
  LIBRARY_STORY_DIAMONDS } from '../functions/lib/read2lead/osad-listen.mjs';
import { makeStoredBookPack } from './helpers/book-pack-fixture.mjs';

const CODE = 'R2L-OSAD-LISTEN';
const hash = s => createHash('sha256').update(s).digest('hex');
const pdf = hash('abcdefghij'), mp3 = hash('sound'), part1 = hash('abcd'), part2 = hash('efghij');
// Synthetic library: one book, 31 stories. Titles are invented; no real OSAD text.
function library() {
  return { format: 'read2lead-book-library-v1',
    books: [{ id: 'c1-b01', collection: 1, month: 1, pdf, pages: 68, tracks: [{ day: 1, title: 'Track 1', media: mp3 }] }],
    media: { [pdf]: { bytes: 10, mime: 'application/pdf', parts: [{ hash: part1, bytes: 4 }, { hash: part2, bytes: 6 }] },
      [mp3]: { bytes: 5, mime: 'audio/mpeg', parts: [{ hash: mp3, bytes: 5 }] } },
    counts: { books: 1, recordings: 1 },
    stories: Array.from({ length: 31 }, (_, i) => ({ id: `c1-b01-s${String(i + 1).padStart(2, '0')}`, bookId: 'c1-b01', number: i + 1,
      title: 'Synthetic Story ' + (i + 1), pages: [6 + i * 2, 7 + i * 2], pageStatus: 'present', audio: i === 0 ? [mp3] : [] })) };
}
const S = n => `c1-b01-s${String(n).padStart(2, '0')}`;
// Vietnam is UTC+7: 2026-12-04T17:00Z is 00:00 on 5 Dec.
const AT = { nov28: '2026-11-28T05:00:00Z', nov30: '2026-11-30T05:00:00Z', dec1: '2026-12-01T05:00:00Z', dec5: '2026-12-05T05:00:00Z',
  dec24: '2026-12-24T05:00:00Z', jan1: '2027-01-01T05:00:00Z', jan2: '2027-01-02T05:00:00Z' };

function fixture({ account = {}, wallet = {}, bookPool = true, storyIndex = [], assets = true, qa = false } = {}) {
  const db = new DatabaseSync(':memory:');
  const transaction = work => { db.exec('BEGIN'); try { const v = work(); db.exec('COMMIT'); return v; } catch (e) { db.exec('ROLLBACK'); throw e; } };
  const infrastructure = { R2L_CONTENT_SOURCE: 'combined', ...(qa ? { R2L_PRIVATE_QA: 'adult-isolated' } : {}), READ2LEAD_BACKEND_URL: 'https://synthetic-provider.invalid', READ2LEAD_BACKEND_SECRET: 'x',
    // "Story voice off": the selection catalogue answers an empty shelf, exactly what the Worker serves.
    R2L_STORY_CATALOGUE: { async get(key) { return key.startsWith('index:') ? storyIndex : null; } },
    ...(assets ? { ASSETS: { fetch: async req => new URL(req.url).pathname === '/__private/book-library.json'
      ? new Response(JSON.stringify(library())) : new Response('', { status: 404 }) } } : {}) };
  const service = createRead2LeadAccountService({ db, transaction, infrastructure });
  const put = (ns, key, value) => db.prepare('INSERT INTO read2lead_account_kv VALUES(?,?,?,NULL,NULL) ON CONFLICT(namespace,key) DO UPDATE SET value=excluded.value').run(ns, key, JSON.stringify(value));
  const get = (ns, key) => { const row = db.prepare('SELECT value FROM read2lead_account_kv WHERE namespace=? AND key=?').get(ns, key); return row ? JSON.parse(row.value) : null; };
  put('codes', CODE, { uses_remaining: 9, custom_preserved: 'kept', student_profile: { student_name: 'Synthetic', age: 8, child_gender: 'boy', level: 'L1' },
    completed_books: [], progress: { current_level: 'L1', packs_created: 0, current_pack: null, review_history: [], completed_packs: 0 }, ...account });
  put('progress', 'progress:' + CODE, { schema_version: 2, level_reset_version: 20260606, current_level: 'L1', initial_level: 'L1', total_xp: 0,
    diamonds: 2000, rank_points: 0, unlocked_parts: [], ...wallet });
  put('codes', 'config:book_levels', bookPool ? ['L0', 'L1', 'L2', 'L3', 'L4'] : []);
  put('codes', 'book_index:L1', ['book_1']); put('codes', 'book:book_1', makeStoredBookPack('book_1'));
  const call = (pathname, body) => service(new Request('https://synthetic.test' + pathname, { method: body === undefined ? 'GET' : 'POST',
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }));
  return { db, put, get, call, account: () => get('codes', CODE), wallet: () => get('progress', 'progress:' + CODE),
    assign: () => call('/api/generate-read2lead-pack', { access_code: CODE, collection: 'auto' }),
    finish: id => call('/api/read2lead-library-complete', { code: CODE, story_id: id }),
    progress: () => call('/api/read2lead-progress?code=' + CODE) };
}
/** Run `fn` with the wall clock pinned (Date only). */
async function at(iso, fn) {
  mock.timers.enable({ apis: ['Date'], now: Date.parse(iso) });
  try { return await fn(); } finally { mock.timers.reset(); }
}
const oldBook = (extra = {}) => ({ pack_id: 'old-book-pack', status: 'awaiting_review', created_at: '2026-10-20T03:00:00.000Z', level: 'L1',
  story_title: 'Old Indian Book', topic: 'animals', schema_version: 2, ...extra });
const doors = n => ({ christmas_2026: { doors: Array.from({ length: n }, (_, i) => i + 1), opened: {}, hat_unlocked: n === 24 } });

test('the route is registered in the account host as a POST-only transactional route', () => {
  const route = ACCOUNT_ROUTES.find(r => r.pattern === '/api/read2lead-library-complete');
  assert.ok(route); assert.equal(route.state, 'transactional'); assert.deepEqual([...route.methods], ['POST']);
});

test('AC3: library finish pays 10 once per story; a second time pays 0; completed_packs and the weekly board credit it once', async () => {
  const f = fixture();
  try {
    await at(AT.nov28, async () => {
      const before = f.wallet();
      const first = await f.finish(S(1)); const a = await first.json();
      assert.equal(first.status, 200); assert.equal(a.already_completed, false); assert.equal(a.diamonds_awarded, LIBRARY_STORY_DIAMONDS);
      assert.equal(f.wallet().diamonds, before.diamonds + 10); assert.equal(f.wallet().completed_packs, 1);
      assert.equal(f.account().progress.completed_packs, 1);
      assert.equal(f.account().custom_preserved, 'kept');
      assert.equal(f.account().library_completions[S(1)].diamonds, 10);
      const board = learningStarTotals(f.wallet().learning_receipts, { now: new Date(), startsAt: '2026-01-01T00:00:00Z' });
      assert.deepEqual(board, { reading: 1, diamonds: 10 });
      const second = await (await f.finish(S(1))).json();
      assert.equal(second.already_completed, true); assert.equal(second.diamonds_awarded, 0);
      assert.equal(f.wallet().diamonds, before.diamonds + 10); assert.equal(f.wallet().completed_packs, 1);
      assert.equal(f.account().progress.review_history.filter(r => r.pack_id === 'library:' + S(1)).length, 1);
      // A different story pays again; the board counts two.
      assert.equal((await (await f.finish(S(2))).json()).diamonds_awarded, 10);
      assert.equal(learningStarTotals(f.wallet().learning_receipts, { now: new Date(), startsAt: '2026-01-01T00:00:00Z' }).reading, 2);
    });
  } finally { f.db.close(); }
});

test('pay-twice stays refused even after the per-pack ledger has forgotten the story (last-100 rollover)', async () => {
  const f = fixture();
  try {
    await at(AT.nov28, async () => {
      await f.finish(S(1));
      const forgotten = { ...f.wallet(), completed_pack_ids: [], page_diamonds_paid: {} };
      f.put('progress', 'progress:' + CODE, forgotten);
      const again = await (await f.finish(S(1))).json();
      assert.equal(again.already_completed, true); assert.equal(f.wallet().diamonds, forgotten.diamonds);
    });
  } finally { f.db.close(); }
});

test('a crash between the balance save and the account save is recovered without paying twice', async () => {
  const f = fixture();
  try {
    await at(AT.nov28, async () => {
      await f.finish(S(1));
      const saved = f.account(); delete saved.library_completions; f.put('codes', CODE, saved); // balance kept, record lost
      const again = await (await f.finish(S(1))).json();
      assert.equal(again.diamonds_awarded, 0); assert.equal(f.wallet().diamonds, 2010);
      assert.ok(f.account().library_completions[S(1)]);
    });
  } finally { f.db.close(); }
});

test('library finish refuses a malformed id, an unknown story, a missing library, an unknown code and a GET', async () => {
  const f = fixture();
  try {
    await at(AT.nov28, async () => {
      for (const id of ['../x', 'c4-b01-s01', 'c1-b01-s1', 7, null, undefined]) assert.equal((await f.finish(id)).status, 400);
      assert.equal((await f.finish('c1-b01-s32')).status, 404); // well-formed, not in the library (January has 31)
      assert.equal((await f.call('/api/read2lead-library-complete', { code: 'R2L-NOBODY', story_id: S(1) })).status, 404);
      assert.equal((await f.call('/api/read2lead-library-complete', { story_id: S(1) })).status, 400);
      assert.equal((await f.call('/api/read2lead-library-complete')).status, 405);
      assert.equal(f.wallet().diamonds, 2000);
    });
  } finally { f.db.close(); }
  const noAssets = fixture({ assets: false });
  try { await at(AT.nov28, async () => { const r = await noAssets.finish(S(1)); assert.equal(r.status, 503); assert.equal(noAssets.wallet().diamonds, 2000); }); }
  finally { noAssets.db.close(); }
});

test('AC4: door seams. 30 Nov refused, 1 Dec door 1, 5 Dec catch-up to door 5, 24 Dec door 24 and no 25th, 1 Jan still on, 2 Jan off', () => {
  const open = (account, iso) => openChristmasDoor(account, { now: new Date(iso) });
  // 30 Nov 23:59 Vietnam time is still November; 00:00 on 1 Dec Vietnam time opens the season.
  assert.equal(open({}, '2026-11-30T16:59:59Z').reason, 'not_in_season');
  assert.equal(christmasView({}, { now: '2026-11-30T16:59:59Z' }), null);
  assert.equal(open({}, '2026-11-30T17:00:00Z').door, 1);
  assert.equal(vietnamToday('2026-11-30T17:00:00Z'), '2026-12-01');
  // One activity per call; door 2 is not available on 1 Dec.
  let account = open({}, AT.dec1).account;
  assert.deepEqual(christmasView(account, { now: AT.dec1 }).doors_open, [1]);
  const early = open(account, AT.dec1); assert.equal(early.ok, false); assert.equal(early.reason, 'door_not_yet'); assert.equal(early.account, account);
  // Catch-up: a child starting on 5 Dec opens 1..5 that day, then door 6 is refused.
  account = {};
  for (let n = 1; n <= 5; n++) { const r = open(account, AT.dec5); assert.equal(r.door, n); account = r.account; }
  assert.equal(open(account, AT.dec5).reason, 'door_not_yet'); assert.equal(maxDoorToday(AT.dec5), 5);
  assert.deepEqual(christmasView(account, { now: AT.dec5 }), { active: true, today_vn: '2026-12-05', doors_open: [1, 2, 3, 4, 5], next_door: 6, hat_unlocked: false });
  // 24 Dec: everything open; the 25th does not exist.
  let late = {};
  for (let n = 1; n <= 24; n++) { const r = open(late, AT.dec24); assert.equal(r.door, n); late = r.account; }
  const extra = open(late, AT.dec24); assert.equal(extra.ok, false); assert.equal(extra.reason, 'all_doors_open');
  assert.equal(christmasView(late, { now: AT.dec24 }).next_door, null);
  // 1 Jan (Vietnam) is the last day; 2 Jan the view disappears and no door opens.
  assert.equal(christmasView(late, { now: '2027-01-01T16:59:59Z' }).today_vn, '2027-01-01');
  assert.equal(christmasView(late, { now: '2027-01-01T17:00:00Z' }), null);
  assert.equal(open({}, AT.jan2).reason, 'not_in_season');
  assert.equal(open(doors(23), AT.jan1).door, 24); // catch-up still allowed on the last day
  assert.equal(open({}, '2026-12-30T05:00:00Z').door, 1); // after 24 Dec every door is available
});

test('the input account is never mutated and a door pays no diamonds', () => {
  const account = Object.freeze({ library_completions: {} });
  const r = openChristmasDoor(account, { now: AT.dec1 });
  assert.equal(r.ok, true); assert.equal(Object.hasOwn(account, 'christmas_2026'), false);
  assert.equal(JSON.stringify(r.account).includes('diamond'), false);
});

test('AC4: hat locked at 23 doors, unlocked at 24, kept for good after the season', () => {
  const at23 = doors(23), r = openChristmasDoor(at23, { now: AT.dec24 });
  assert.equal(santaHatUnlocked(at23), false); assert.equal(christmasView(at23, { now: AT.dec24 }).hat_unlocked, false);
  const monster = { ...defaultFreeMonster(), hat: 'hat-santa-mint' };
  assert.equal(isSeasonalHatId(monster.hat), true);
  assert.throws(() => validateFreeMonster(monster, { santaHatUnlocked: santaHatUnlocked(at23) }), { code: 'seasonal_part_locked' });
  assert.throws(() => validateFreeMonster(monster), { code: 'seasonal_part_locked' }); // fail-closed default
  assert.throws(() => applyGameOperation({ diamonds: 0 }, { type: 'select_monster', monster }), { code: 'seasonal_part_locked' });
  assert.equal(r.ok, true); assert.equal(r.door, 24); assert.equal(r.hat_unlocked, true); assert.equal(santaHatUnlocked(r.account), true);
  assert.equal(validateFreeMonster(monster, { santaHatUnlocked: santaHatUnlocked(r.account) }).hat, 'hat-santa-mint');
  assert.equal(applyGameOperation({ diamonds: 0 }, { type: 'select_monster', monster }, { santaHatUnlocked: true }).monster.hat, 'hat-santa-mint');
  // Kept for good: the season view is gone on 2 Jan but the hat stays unlocked.
  assert.equal(christmasView(r.account, { now: AT.jan2 }), null); assert.equal(santaHatUnlocked(r.account), true);
  // Only the exact flag unlocks it, never a truthy string; a corrupt store cannot grant the hat.
  assert.throws(() => validateFreeMonster(monster, { santaHatUnlocked: 'yes' }), { code: 'seasonal_part_locked' });
  assert.equal(santaHatUnlocked({ christmas_2026: { doors: [1, 2, 3], hat_unlocked: 'yes' } }), false);
  assert.equal(santaHatUnlocked({ christmas_2026: { doors: [1, 1, 99, -1, 'x'] } }), false);
});

test('AC4 through the route: a finished story opens a door only from its date, and pays 10 either way', async () => {
  const f = fixture();
  try {
    await at(AT.nov30, async () => {
      const a = await (await f.finish(S(1))).json();
      assert.equal(a.diamonds_awarded, 10); assert.equal(a.door_opened, null); assert.equal(a.christmas, null);
      assert.equal(Object.hasOwn(await (await f.progress()).json(), 'christmas'), false);
    });
    await at(AT.dec1, async () => {
      const b = await (await f.finish(S(2))).json();
      assert.equal(b.door_opened, 1); assert.equal(b.diamonds_awarded, 10);
      assert.deepEqual(b.christmas, { active: true, today_vn: '2026-12-01', doors_open: [1], next_door: 2, hat_unlocked: false });
      const c = await (await f.finish(S(3))).json(); // door 2 is not available on 1 Dec
      assert.equal(c.door_opened, null); assert.equal(c.diamonds_awarded, 10);
      const progress = await (await f.progress()).json();
      assert.deepEqual(progress.christmas.doors_open, [1]);
      // Already-paid story opens no door.
      assert.equal((await (await f.finish(S(2))).json()).door_opened, null);
    });
    await at(AT.dec5, async () => {
      const d = await (await f.finish(S(4))).json(); assert.equal(d.door_opened, 2);
    });
    await at(AT.jan2, async () => {
      const e = await (await f.finish(S(5))).json();
      assert.equal(e.diamonds_awarded, 10); assert.equal(e.door_opened, null); assert.equal(e.christmas, null);
      assert.equal(Object.hasOwn(await (await f.progress()).json(), 'christmas'), false);
    });
    assert.equal(f.wallet().diamonds, 2000 + 50);
  } finally { f.db.close(); }
});

test('AC1: never an original book for a NEW pick, even with a full book shelf and the story voice off', async () => {
  const f = fixture({ bookPool: true, storyIndex: [] });
  try {
    await at(AT.nov28, async () => {
      const wallet = f.wallet();
      const r = await f.assign(); const body = await r.json();
      assert.equal(r.status, 503); assert.equal(body.ok, false);
      assert.match(body.message, /^Chưa có truyện phù hợp/); // the exact text home turns into the library state
      assert.equal(f.account().progress.current_pack, null); assert.equal(f.account().progress.packs_created, 0);
      assert.equal(f.account().uses_remaining, 9); assert.deepEqual(f.wallet(), wallet);
      for (const collection of ['auto']) { const again = await f.call('/api/generate-read2lead-pack', { access_code: CODE, collection }); assert.equal(again.status, 503); }
    });
  } finally { f.db.close(); }
});

test('AC2: a child mid-way through an original book is archived (history, balance, history list kept), not stuck', async () => {
  const f = fixture({ account: { progress: { current_level: 'L1', packs_created: 3, current_pack: oldBook(), completed_packs: 2,
    review_history: [{ pack_id: 'done-book', status: 'reviewed_pass_web_v2', title: 'Finished Old Book', level: 'L1', reviewed_at: '2026-10-10T03:00:00Z', score_percent: 90, schema_version: 2 }] } } });
  try {
    await at(AT.nov28, async () => {
      const before = (await (await f.progress()).json());
      assert.equal(before.original_pack_retired, true); // home must not show "Đọc tiếp"
      const wallet = f.wallet(), r = await f.assign(), body = await r.json();
      assert.equal(r.status, 409); assert.equal(body.original_pack_retired, true); // 409, not 5xx: the host rolls back writes behind a 5xx
      const account = f.account();
      assert.equal(account.progress.current_pack, null);
      assert.equal(account.story_pack_history['old-book-pack'].story_title, 'Old Indian Book');
      assert.match(account.story_pack_history['old-book-pack'].paused_at, /^2026-11-28T/);
      assert.equal(account.progress.packs_created, 3); assert.equal(account.uses_remaining, 9); assert.deepEqual(f.wallet(), wallet);
      assert.equal(account.progress.review_history.length, 1); assert.equal(account.custom_preserved, 'kept');
      const after = await (await f.progress()).json();
      assert.equal(Object.hasOwn(after, 'original_pack_retired'), false); assert.equal(after.progress.current_pack, null);
      // A second request is the plain "no story" answer: nothing more to retire.
      const again = await (await f.assign()).json(); assert.equal(Object.hasOwn(again, 'original_pack_retired'), false);
      // Rule 31, at the surface the fix claims: what the parent reads.
      const parent = after.parent_summary.entries.map(e => e.title);
      assert.ok(parent.includes('Old Indian Book'), 'archived original book still in the parent summary');
      assert.ok(after.story_progress.stories.some(s => s.title === 'Finished Old Book'), 'finished book still in Truyện đã đọc');
    });
  } finally { f.db.close(); }
});

test('Sky (a pinned story in progress) may still be finished: resumed, not archived', async () => {
  const sky = { pack_id: 'sky-pack', schema_version: 'story-mission-v1', status: 'story_in_progress', created_at: '2026-10-20T03:00:00.000Z', level: 'L1',
    story_title: 'The Sky Is Blue!', story_reference: { id: 'sky', version: '1', source_id: 'sky-source' }, picture_retell_required: false };
  const f = fixture({ account: { progress: { current_level: 'L1', packs_created: 1, current_pack: sky, review_history: [] } } });
  try {
    await at(AT.nov28, async () => {
      const r = await f.assign(), body = await r.json();
      assert.equal(r.status, 200); assert.equal(body.pack_id, 'sky-pack');
      assert.equal(f.account().progress.current_pack.pack_id, 'sky-pack');
      assert.equal(Object.hasOwn(f.account(), 'story_pack_history'), false);
      assert.equal(Object.hasOwn(await (await f.progress()).json(), 'original_pack_retired'), false);
    });
  } finally { f.db.close(); }
});

test('a FINISHED original book is left alone (nothing to archive) and the child still gets the no-story answer', async () => {
  const done = oldBook({ pack_id: 'finished-book', status: 'reviewed_pass_web_v2' });
  const f = fixture({ account: { progress: { current_level: 'L1', packs_created: 1, current_pack: done, review_history: [] } } });
  try {
    await at(AT.nov28, async () => {
      assert.equal(isUnfinishedOriginalPack(done), false);
      const r = await f.assign(); assert.equal(r.status, 503);
      assert.equal(f.account().progress.current_pack.pack_id, 'finished-book'); assert.equal(Object.hasOwn(f.account(), 'story_pack_history'), false);
      assert.equal(Object.hasOwn(await r.json(), 'original_pack_retired'), false);
    });
  } finally { f.db.close(); }
});

test('rule 30 cross product: mid-old-book x story voice off x 24 Dec x already-paid story, through the real host', async () => {
  const f = fixture({ storyIndex: [], bookPool: true,
    account: { progress: { current_level: 'L1', packs_created: 3, current_pack: oldBook(), completed_packs: 0, review_history: [] },
      library_completions: { [S(1)]: { at: '2026-11-29T03:00:00.000Z', diamonds: 10, title: 'Synthetic Story 1' } }, ...doors(23) },
    wallet: { completed_pack_ids: ['library:' + S(1)], completed_packs: 1 } });
  try {
    await at(AT.dec24, async () => {
      const wallet = f.wallet();
      // 1. The old book is retired, never replaced by another original book.
      const r = await f.assign(); assert.equal(r.status, 409);
      const account = f.account(); assert.equal(account.progress.current_pack, null); assert.ok(account.story_pack_history['old-book-pack'].paused_at);
      assert.equal(account.progress.packs_created, 3); assert.deepEqual(f.wallet(), wallet);
      // 2. A replay (R2L-SELF-READ) pays the 10 again but opens nothing and credits nothing, whatever the date.
      const paid = await (await f.finish(S(1))).json();
      assert.equal(paid.already_completed, true); assert.equal(paid.diamonds_awarded, 10); assert.equal(paid.door_opened, null);
      assert.equal(f.wallet().diamonds, wallet.diamonds + 10); assert.equal(f.wallet().completed_packs, 1); assert.equal(santaHatUnlocked(f.account()), false);
      // 3. A new story pays 10 and opens door 24: the hat unlocks.
      const fresh = await (await f.finish(S(2))).json();
      assert.equal(fresh.diamonds_awarded, 10); assert.equal(fresh.door_opened, 24); assert.equal(fresh.christmas.hat_unlocked, true);
      assert.equal(f.wallet().diamonds, wallet.diamonds + 20); assert.equal(santaHatUnlocked(f.account()), true);
      // 4. There is no 25th door: the next story still pays, opens nothing.
      const more = await (await f.finish(S(3))).json();
      assert.equal(more.diamonds_awarded, 10); assert.equal(more.door_opened, null); assert.equal(f.account().christmas_2026.doors.length, 24);
      // 5. The parent surfaces (real functions) show the archived old book AND both library stories by title.
      const progress = await (await f.progress()).json();
      const titles = progress.parent_summary.entries.map(e => e.title);
      for (const title of ['Old Indian Book', 'Synthetic Story 2', 'Synthetic Story 3']) assert.ok(titles.includes(title), title);
      const read = listCompletedStories(f.account().progress.review_history).map(s => s.title);
      assert.deepEqual(read.sort(), ['Synthetic Story 2', 'Synthetic Story 3']);
      assert.ok(progress.story_progress.stories.some(s => s.title === 'Synthetic Story 2'));
      const direct = buildParentSummary(f.account(), f.wallet(), f.account().progress.current_pack);
      assert.ok(direct.entries.some(e => e.title === 'Old Indian Book' && e.kind === 'original'));
      assert.ok(direct.entries.some(e => e.title === 'Synthetic Story 2' && e.stage === 'lesson_completed'));
      // The level shown under a library story is the child's own level, never a foreign tag.
      assert.ok(f.account().progress.review_history.every(r => r.level === 'L1'));
    });
  } finally { f.db.close(); }
});

test('the progress `christmas` object exists only 1 Dec to 1 Jan (Vietnam time) and keeps the exact shape', async () => {
  const f = fixture({ account: { ...doors(3) } });
  try {
    for (const [iso, present] of [[AT.nov30, false], [AT.dec1, true], [AT.dec5, true], [AT.dec24, true], [AT.jan1, true], [AT.jan2, false]]) {
      await at(iso, async () => {
        const body = await (await f.progress()).json();
        assert.equal(Object.hasOwn(body, 'christmas'), present, iso);
        if (present) {
          assert.deepEqual(Object.keys(body.christmas), ['active', 'today_vn', 'doors_open', 'next_door', 'hat_unlocked']);
          assert.equal(body.christmas.active, true); assert.deepEqual(body.christmas.doors_open, [1, 2, 3]); assert.equal(body.christmas.next_door, 4);
        }
      });
    }
  } finally { f.db.close(); }
});

test('`now` is a test seam on the handlers, never a request value', async () => {
  const f = fixture({ account: { ...doors(1) } });
  const env = { READ2LEAD_CODES: { async get(k) { return f.get('codes', k) ?? f.get('progress', k); }, async put() {} } };
  try {
    await at(AT.nov28, async () => {
      // A `now` in the query string cannot move the clock: it is still 28 Nov, so no season.
      const spoof = new Request('https://t.example/api/read2lead-progress?code=' + CODE + '&now=2026-12-02T05:00:00Z');
      assert.equal(Object.hasOwn(await (await progressGet({ request: spoof, env })).json(), 'christmas'), false);
      // The server-side seam on the handler context does.
      const seeded = await (await progressGet({ request: new Request('https://t.example/api/read2lead-progress?code=' + CODE), env, now: AT.dec5 })).json();
      assert.equal(seeded.christmas.today_vn, '2026-12-05');
    });
    assert.equal(typeof libraryComplete, 'function');
  } finally { f.db.close(); }
});

test('AC1 for EVERY collection value on a combined host: no collection, "read2lead", "auto" (others fail validation, 400)', async () => {
  for (const collection of [undefined, 'read2lead', 'auto']) {
    const f = fixture({ bookPool: true });
    try {
      await at(AT.nov28, async () => {
        const before = f.account(), wallet = f.wallet();
        const body = { access_code: CODE, ...(collection === undefined ? {} : { collection }) };
        const r = await f.call('/api/generate-read2lead-pack', body), data = await r.json();
        assert.equal(r.status, 503, String(collection)); assert.match(data.message, /^Chưa có truyện phù hợp/);
        assert.deepEqual(f.account(), before); assert.deepEqual(f.wallet(), wallet);
        // An easier request through the old path is a new original too: refused, nothing changes.
        const easier = await f.call('/api/generate-read2lead-pack', { ...body, easier_from_pack: 'x' });
        assert.ok(easier.status >= 400, String(easier.status)); assert.deepEqual(f.account(), before);
      });
    } finally { f.db.close(); }
  }
});

test('AC1 leaves resume alone: an assigned unfinished original is still offered back, not replaced or archived', async () => {
  for (const collection of [undefined, 'read2lead']) {
    const f = fixture({ account: { progress: { current_level: 'L1', packs_created: 1, current_pack: oldBook(), review_history: [] } } });
    try {
      await at(AT.nov28, async () => {
        const before = f.account();
        const r = await f.call('/api/generate-read2lead-pack', { access_code: CODE, ...(collection ? { collection } : {}) }), data = await r.json();
        assert.equal(r.status, 409); assert.equal(data.error, 'previous_pack_needs_review'); assert.match(data.lesson_link, /pack_id=old-book-pack/);
        assert.deepEqual(f.account(), before);
      });
    } finally { f.db.close(); }
  }
});

test('bite control: the same fixture DOES hand out an original book on the founder QA host, so the refusals above are not vacuous', async () => {
  const f = fixture({ bookPool: true, qa: true });
  try {
    await at(AT.nov28, async () => {
      const legacy = await f.call('/api/generate-read2lead-pack', { access_code: CODE, collection: 'read2lead' });
      assert.equal(legacy.status, 200); assert.ok((await legacy.json()).pack_id);
    });
  } finally { f.db.close(); }
});

test('Santa hat on the LIVE save path (shop routes): refused at 23 doors, accepted at 24, still equippable after the season', async () => {
  const shop = (f, monster) => f.call('/api/read2lead-shop', { code: CODE, action: 'avatar', monster });
  const f23 = fixture({ account: doors(23) });
  try {
    await at(AT.dec24, async () => {
      const before = f23.wallet();
      const r = await shop(f23, { hat: 'hat-santa-mint' }), data = await r.json();
      assert.equal(r.status, 400); assert.equal(data.error, 'seasonal_part_locked');
      const buy = await f23.call('/api/read2lead-shop-buy', { code: CODE, part_id: 'hat-santa-coral' });
      // shop-buy resolves parts from the geometry catalogue, which has no Santa entry: refused either way, never equipped.
      assert.equal(buy.status, 400); assert.ok(['seasonal_part_locked', 'part_not_found'].includes((await buy.json()).error));
      assert.deepEqual(f23.wallet(), before);
      assert.notEqual(f23.wallet().avatar?.monster?.hat, 'hat-santa-mint');
      assert.equal((await shop(f23, { hat: 'hat-crown-mint' })).status, 200); // other hats stay free
    });
  } finally { f23.db.close(); }
  const f24 = fixture({ account: doors(24) });
  try {
    await at(AT.dec24, async () => {
      assert.equal((await shop(f24, { hat: 'hat-santa-mint' })).status, 200);
      assert.equal(f24.wallet().avatar.monster.hat, 'hat-santa-mint');
    });
    await at(AT.jan2, async () => { assert.equal((await shop(f24, { hat: 'hat-santa-sky' })).status, 200); });
  } finally { f24.db.close(); }
});

test('Santa hat flag in the public shop list: true at 24 doors even on 2 Jan 2027 (and the save works), false at 23', async () => {
  const list = async f => (await (await f.call('/api/read2lead-shop', { code: CODE, action: 'list' })).json()).read2lead_state;
  const f24 = fixture({ account: doors(24) });
  try {
    await at(AT.jan2, async () => {
      assert.equal(christmasView(f24.account(), { now: AT.jan2 }), null, 'the season view is gone');
      assert.equal((await list(f24)).santa_hat_unlocked, true);
      assert.equal((await f24.call('/api/read2lead-shop', { code: CODE, action: 'avatar', monster: { hat: 'hat-santa-mint' } })).status, 200);
    });
  } finally { f24.db.close(); }
  const f23 = fixture({ account: doors(23) });
  try {
    await at(AT.jan2, async () => {
      assert.equal((await list(f23)).santa_hat_unlocked, false);
      assert.equal((await f23.call('/api/read2lead-shop', { code: CODE, action: 'avatar', monster: { hat: 'hat-santa-mint' } })).status, 400);
    });
  } finally { f23.db.close(); }
});

test('daily cap (shared 200): 20 listens pay, the 21st is unpaid but recorded; the next Vietnam day pays again; doors unaffected', async () => {
  const f = fixture();
  try {
    // 23:59 Vietnam on 5 Dec = 16:59Z; 00:00 on 6 Dec = 17:00Z.
    await at('2026-12-05T16:59:00Z', async () => {
      for (let n = 1; n <= 20; n++) assert.equal((await (await f.finish(S(n))).json()).diamonds_awarded, 10);
      const over = await f.finish(S(21)), body = await over.json();
      assert.equal(over.status, 200); assert.equal(body.ok, true); assert.equal(body.diamonds_awarded, 0);
      assert.equal(body.daily_limit_reached, true); assert.match(body.message, /^Hôm nay con đã nhận đủ 200/);
      assert.deepEqual(body.day, { paid: 200, cap: 200 });
      assert.equal(f.wallet().diamonds, 2200); assert.equal(f.wallet().completed_packs, 20);
      assert.equal(f.account().library_completions[S(21)].diamonds, 0); // recorded for the parent history
      assert.ok(f.account().progress.review_history.some(r => r.library_story_id === S(21)));
      assert.equal(learningStarTotals(f.wallet().learning_receipts, { now: new Date(), startsAt: '2026-01-01T00:00:00Z' }).reading, 20);
      assert.equal(body.door_opened, null); // doors are date-limited on 5 Dec; date rule, not the cap
    });
    await at('2026-12-05T17:00:00Z', async () => {
      const next = await (await f.finish(S(22))).json();
      assert.equal(next.diamonds_awarded, 10); assert.equal(next.daily_limit_reached, undefined);
      assert.equal(f.wallet().diamonds, 2210);
    });
    // A capped story opens its door when the date allows (catch-up on 24 Dec).
    await at(AT.dec24, async () => {
      const g = fixture({ account: doors(3) });
      try {
        for (let n = 1; n <= 20; n++) await g.finish(S(n));
        const capped = await (await g.finish(S(21))).json();
        assert.equal(capped.diamonds_awarded, 0); assert.equal(capped.door_opened, 24); assert.equal(g.account().christmas_2026.doors.length, 24);
      } finally { g.db.close(); }
    });
  } finally { f.db.close(); }
});

test('daily cap holds under 22 concurrent finishes of 22 different stories through the real runner', async () => {
  const f = fixture();
  try {
    await at(AT.nov28, async () => {
      const bodies = await Promise.all(Array.from({ length: 22 }, (_, i) => i + 1).map(async n => (await f.finish(S(n))).json()));
      const paid = bodies.filter(b => b.diamonds_awarded === 10).length;
      assert.equal(paid, 20, JSON.stringify(bodies.map(b => [b.ok, b.diamonds_awarded, b.error])));
      assert.equal(f.wallet().diamonds, 2200); assert.equal(f.wallet().completed_packs, 20);
      assert.equal(Object.values(f.account().library_completions).filter(r => r.diamonds > 0).length, 20);
    });
  } finally { f.db.close(); }
});

test('library completions never touch pack_history or level_progress (the level quality-gate window)', async () => {
  const f = fixture({ wallet: { pack_history: [{ pack_id: 'real', completed_at: '2026-10-01T00:00:00.000Z', score_percent: 90, passed: true }], level_progress: { L1: 2 } } });
  try {
    const before = f.wallet();
    // All 31 library stories, 5 per Vietnam day over 7 days (the synthetic library has 31).
    for (let day = 0; day < 7; day++) {
      await at(new Date(Date.parse('2026-11-01T05:00:00Z') + day * 86400000).toISOString(), async () => {
        for (let n = day * 5 + 1; n <= Math.min(31, day * 5 + 5); n++) assert.equal((await (await f.finish(S(n))).json()).diamonds_awarded, 10);
      });
    }
    const after = f.wallet();
    assert.equal(JSON.stringify(after.pack_history), JSON.stringify(before.pack_history));
    assert.equal(after.level_progress.L1, 2); assert.equal(Object.values(after.level_progress).reduce((a, b) => a + b, 0), 2); // normalisation only adds zero levels
    assert.equal(Object.keys(f.account().library_completions).length, 31);
    assert.equal(after.completed_packs, 31);
  } finally { f.db.close(); }
});
