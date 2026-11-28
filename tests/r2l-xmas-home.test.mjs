// R2L-XMAS-OSAD Lane U: pure helpers behind the Christmas home, the prize and the parent history.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { weekdayVi, homeworkMode, doorStates, homeLinkAllowed, isNoStoryMessage, noStoryLinks, libraryStoryHref } from '../src/lib/r2l-xmas-home.mjs';

test('weekdayVi: "Hạn: Thứ Hai" comes from the due date; a missing or bad date gives no tag', () => {
  assert.equal(weekdayVi('2026-12-07'), 'Thứ Hai');
  assert.equal(weekdayVi('2026-12-06'), 'Chủ nhật');
  assert.equal(weekdayVi('2026-12-12'), 'Thứ Bảy');
  assert.equal(weekdayVi(undefined), ''); assert.equal(weekdayVi('7/12'), ''); assert.equal(weekdayVi('2026-13-45'), '');
});

test('homeworkMode: retell and dub have their own tag and tip text; unknown falls back to retell', () => {
  assert.equal(homeworkMode('retell').tag, 'Kể lại'); assert.equal(homeworkMode('dub').tag, 'Lồng tiếng');
  assert.equal(homeworkMode('???').mode, 'retell');
});

test('doorStates (5 Dec, doors 1-4 open): 4 open, door 5 is today, 6-24 closed', () => {
  const doors = doorStates({ active: true, today_vn: '2026-12-05', doors_open: [1, 2, 3, 4], next_door: 5, hat_unlocked: false });
  assert.equal(doors.length, 24);
  assert.deepEqual(doors.filter(d => d.state === 'open').map(d => d.n), [1, 2, 3, 4]);
  assert.deepEqual(doors.filter(d => d.state === 'today').map(d => d.n), [5]);
  assert.equal(doors.filter(d => d.state === 'closed').length, 19);
});

test('doorStates: the next door is "today" only when it is due (door n is not available before n December)', () => {
  const submitted = doorStates({ today_vn: '2026-12-05', doors_open: [1, 2, 3, 4, 5], next_door: 6 });
  assert.equal(submitted.filter(d => d.state === 'today').length, 0, 'door 6 waits for 6 Dec');
  assert.equal(doorStates({ today_vn: '2026-12-05', doors_open: [], next_door: 1 })[0].state, 'today', 'catch-up: a child starting on 5 Dec can open door 1');
  assert.equal(doorStates({ today_vn: '2027-01-01', doors_open: doorsTo(10), next_door: 11 })[10].state, 'today', '1 Jan: every remaining door is due');
  const all = doorStates({ today_vn: '2026-12-24', doors_open: doorsTo(24), next_door: null, hat_unlocked: true });
  assert.ok(all.every(d => d.state === 'open'));
  assert.equal(doorStates(null).length, 24, 'a missing christmas block never throws');
});
function doorsTo(n) { return Array.from({ length: n }, (_, i) => i + 1); }

test('the home may open the lesson page or the homework page, same origin only', () => {
  const origin = 'https://example.test';
  assert.equal(homeLinkAllowed(new URL('/read2lead/lesson?x=1', origin), origin), true);
  assert.equal(homeLinkAllowed(new URL('/read2lead/homework', origin), origin), true);
  assert.equal(homeLinkAllowed(new URL('/read2lead/shop', origin), origin), false);
  assert.equal(homeLinkAllowed(new URL('https://evil.test/read2lead/homework'), origin), false);
});

test('prize acknowledgement is remembered per child (key built from the access code, in a try/catch: storage is a per-device convenience)', () => {
  const script = fs.readFileSync(new URL('../src/scripts/read2lead-child-home.ts', import.meta.url), 'utf8');
  assert.match(script, /const prizeSeenKey = \(code: string\) => 'r2l_xmas_prize_seen:' \+ String\(code \|\| ''\)\.toUpperCase\(\);/);
  assert.match(script, /try \{ seen = localStorage\.getItem\(prizeSeenKey\(accessCode\)\) === '1'; \} catch \{ seen = false; \}/);
  assert.match(script, /try \{ localStorage\.setItem\(prizeSeenKey\(accessCode\), '1'\); \} catch/);
  assert.match(script, /xmas\?\.hat_unlocked === true && !seen/);
});

test('the home script opens only the lesson page or the homework page, same origin', () => {
  const script = fs.readFileSync(new URL('../src/scripts/read2lead-child-home.ts', import.meta.url), 'utf8');
  assert.match(script, /const HOME_TARGETS = \['\/read2lead\/lesson', '\/read2lead\/homework'\]/);
  assert.match(script, /target\.origin !== location\.origin \|\| !HOME_TARGETS\.includes\(target\.pathname\)/);
});

test('no-story answer: matched by the server text, and it offers the library AND home', () => {
  assert.equal(isNoStoryMessage('Chưa có truyện phù hợp lúc này. Bài đã lưu của con vẫn còn. Con quay lại sau nhé.'), true);
  assert.equal(isNoStoryMessage('Không tạo được bài.'), false);
  assert.deepEqual(noStoryLinks('R2L-X').map(l => l.text), ['Mở thư viện', 'Về trang nhà']);
  assert.match(noStoryLinks('R2L-X')[0].href, /^\/read2lead\/library\?code=R2L-X$/);
});

test('parent history, library story: no "redo a lesson that does not exist"; it links to the library story (rule 31: asserts the value the parent link renders)', () => {
  const lib = { pack_id: 'library:c1-b01-s01', lesson_path: '/read2lead/lesson?code=R2L-X&pack_id=library%3Ac1-b01-s01' };
  assert.equal(libraryStoryHref(lib), '/read2lead/library?story=c1-b01-s01&code=R2L-X');
  assert.equal(libraryStoryHref({ pack_id: 'pack_123', lesson_path: '/read2lead/lesson?code=R2L-X&pack_id=pack_123' }), '', 'an ordinary lesson keeps its own link');
  assert.equal(libraryStoryHref({}), '');
  const view = fs.readFileSync(new URL('../src/pages/ho-so/ho-so-parent-view.ts', import.meta.url), 'utf8');
  assert.match(view, /libraryStoryHref\(story\) \|\| story\.lesson_path/, 'the real parent renderer uses it');
});

test('old pages offer a way forward on the no-story answer (kid hồ sơ view + builder), not only a retry', () => {
  const kid = fs.readFileSync(new URL('../src/pages/ho-so/ho-so-kid-view.ts', import.meta.url), 'utf8');
  const builder = fs.readFileSync(new URL('../src/scripts/r2l-builder.client.ts', import.meta.url), 'utf8');
  for (const src of [kid, builder]) { assert.match(src, /isNoStoryMessage/); assert.match(src, /noStoryLinks/); }
});
