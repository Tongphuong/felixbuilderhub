// Tests for the Christmas state driver (scripts/design/drivers/r2l-xmas.mjs): value replacement keeps the real response SHAPE, the two samples
// differ in every value the page shows, the generated media is valid, and a state the page cannot reach THROWS (bite: a wrong state FAILS).
import test from 'node:test';
import assert from 'node:assert/strict';
import xmasDriver, { XMAS_STATES, loadXmasSample, xmasProgress, xmasBinding, submitResponse, libraryCatalogue, tinyPdf, silentWav, weekdayVi, expectVisible, XMAS_ALT_SAMPLE_PATH } from '../scripts/design/drivers/r2l-xmas.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const S = loadXmasSample(), ALT = loadXmasSample(XMAS_ALT_SAMPLE_PATH);
const here = path.dirname(fileURLToPath(import.meta.url));
// the contracts live outside the repo (Elon-owned): walk up to find them (main checkout and worktrees sit at different depths)
const contractsDir = (() => { for (let d = here, i = 0; i < 8; d = path.dirname(d), i++) { const c = path.join(d, '_ops/specs/design-contracts/r2l-christmas'); if (fs.existsSync(c)) return c; } return null; })();
// the real response SHAPE (trimmed): the island driver's own mutation runs on it
const real = () => ({ ok: true, state: 'no_pack', progress: { student_name: 'Bình', current_pack: null, streak_days: 0 }, read2lead_state: { diamonds: 270, streak_days: 0, rank_ladder: {} } });

test('xmasProgress: name, wallet, calendar and homework_today are VALUES in the real shape (todo / submitted / prize)', () => {
  const todo = xmasProgress(real(), S, 'todo');
  assert.equal(todo.progress.student_name, 'Minh');
  assert.equal(todo.read2lead_state.diamonds, 55);
  assert.deepEqual(todo.christmas, { active: true, today_vn: '2026-12-05', doors_open: [1, 2, 3, 4], next_door: 5, hat_unlocked: false });
  assert.equal(todo.progress.homework_today.status, 'todo');
  assert.equal(todo.progress.homework_today.mode, 'retell');
  assert.equal(xmasProgress(real(), S, 'submitted').progress.homework_today.status, 'submitted');
  assert.equal(xmasProgress(real(), S, 'submitted').read2lead_state.diamonds, 75);
  const prize = xmasProgress(real(), S, 'prize');
  assert.equal(prize.christmas.hat_unlocked, true);
  assert.equal(prize.christmas.doors_open.length, 24);
  assert.equal(prize.christmas.next_door, null);
  assert.equal(xmasProgress(real(), S, 'todo', { mode: 'dub' }).progress.homework_today.mode, 'dub');
});

test('the alternate sample changes every value the page shows (so a hard-coded value fails the binding pass)', () => {
  const b = xmasBinding(ALT, 'christmas-homework-todo', S);
  for (const v of ['Chào Bảo!', 'My Red Cat', 'Hạn: Thứ Sáu', 'Hôm nay: 9/12', '6 / 24 cửa', '130', '6 ngày', 'Quyên']) assert.ok(b.expect.includes(v), 'expects ' + v);
  for (const v of ['Chào Minh!', 'The Sky Is Blue!', 'Hạn: Thứ Hai', 'Hôm nay: 5/12', '4 / 24 cửa', '55', '3 ngày', 'Hoang']) assert.ok(b.absent.includes(v), 'old value gone: ' + v);
  const sub = xmasBinding(ALT, 'christmas-homework-submitted', S);
  assert.ok(sub.expect.includes('Cửa 10 mở được từ ngày mai (10/12).') && sub.absent.includes('Cửa 6 mở được từ ngày mai (6/12).'));
  assert.ok(xmasBinding(ALT, 'submitted', S).expect.includes('Mở cửa 9!'));
  assert.ok(xmasBinding(ALT, 'story-heard-to-end', S).expect.includes('Đã nghe hết · 1:23'));
  assert.ok(xmasBinding(S, 'story-heard-to-end').expect.includes('Đã nghe hết · 1:42'));
  assert.deepEqual(xmasBinding(ALT, 'christmas-prize', S), { expect: [], absent: [] }, 'the prize screen shows no per-child value');
  assert.ok(!xmasBinding(S, 'christmas-homework-todo', null, 1280).expect.includes('4 / 24 cửa'), 'the laptop home hides the counter');
});

test('weekdayVi: Vietnam calendar days', () => { assert.equal(weekdayVi('2026-12-07'), 'Thứ Hai'); assert.equal(weekdayVi('2026-12-11'), 'Thứ Sáu'); });

test('submitResponse / libraryCatalogue keep the real response shapes the pages read', () => {
  const r = submitResponse(S);
  assert.deepEqual([r.ok, r.diamonds_awarded, r.door_opened, r.christmas.doors_open.length], [true, 20, 5, 5]);
  const c = libraryCatalogue(S);
  assert.equal(c.books.length, 3);
  assert.ok(c.stories[0].audio.length === 1 && c.stories[0].pages.length === 2 && c.books.every(b => b.pdf));
  assert.deepEqual(libraryCatalogue(S, { audio: false }).stories[0].audio, []);
});

test('generated media is valid: the PDF xref offsets point at real objects, the WAV is exactly the sample length', () => {
  const pdf = tinyPdf(8).toString('latin1');
  const start = Number(/startxref\n(\d+)/.exec(pdf)[1]);
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.slice(start).startsWith('xref'));
  const offs = [...pdf.slice(start).matchAll(/(\d{10}) 00000 n/g)].map(m => Number(m[1]));
  assert.equal(offs.length, 2 + 8 * 2);
  offs.forEach((o, i) => assert.ok(pdf.slice(o).startsWith(`${i + 1} 0 obj`), 'object ' + (i + 1)));
  const w = silentWav(102);
  assert.equal(w.toString('latin1', 0, 4), 'RIFF');
  assert.equal(w.readUInt32LE(40) / w.readUInt32LE(28), 102, 'data bytes / byte rate = seconds');
});

// ---- the bite: a page that cannot reach the state makes the driver THROW (a throw is a FAIL in the harness) ----
const blankPage = () => {
  const noop = async () => {}, never = async () => { throw new Error('timeout'); };
  return {
    addInitScript: noop, route: noop, goto: noop, waitForTimeout: noop, click: noop, context: () => ({ newPage: async () => blankPage() }),
    waitForFunction: never, waitForSelector: never,
    evaluate: async () => null, // data-state / data-phase / visible-text probes all find nothing
  };
};
for (const state of XMAS_STATES) {
  test(`bite: a wrong page is a FAIL, not a silent pass (${state})`, async () => {
    await assert.rejects(() => xmasDriver(blankPage(), { built: { state, path: '/read2lead/' }, primary: { text: 'x' }, texts_mode: {}, state_texts: {} }, 'http://127.0.0.1:1', { width: 390, opts: {} }), /wrong state|DEAD END/);
  });
}
test('expectVisible: a string only in a HIDDEN node does not count (it throws)', async () => {
  const page = { evaluate: async (fn, texts) => texts }; // "everything missing"
  await assert.rejects(() => expectVisible(page, ['Đã nộp bài!'], 'the done screen'), /not visible: "Đã nộp bài!"/);
});

test('every Christmas contract state has a driver branch and the samples agree on shape', () => {
  assert.equal(XMAS_STATES.length, 8);
  assert.deepEqual(Object.keys(S.states).sort(), Object.keys(ALT.states).sort());
  assert.deepEqual(Object.keys(S.library.story).sort(), Object.keys(ALT.library.story).sort());
  if (contractsDir) { // absent in CI / a bare clone: the other assertions above still run
    const states = fs.readdirSync(contractsDir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(contractsDir, f), 'utf8')).built.state);
    assert.deepEqual(states.sort(), [...XMAS_STATES].sort(), 'the driver covers exactly the built.state of the 8 contracts');
  }
});

// island screens that need no pack (Lane B closed pack generation, so r2l.mjs cannot reach them on a Christmas candidate)
import { NO_PACK_STATES } from '../scripts/design/drivers/r2l-xmas.mjs';
test('NO_PACK_STATES: companion, leaderboard-xp, shop-goal; a blank page FAILS them (bite)', async () => {
  assert.deepEqual([...NO_PACK_STATES].sort(), ['companion', 'leaderboard-xp', 'shop-goal']);
  for (const state of NO_PACK_STATES) {
    await assert.rejects(() => xmasDriver({ ...blankPage(), evaluate: async (fn, t) => (Array.isArray(t) ? t : null), getByRole: () => ({ first: () => ({ click: async () => { throw new Error('wrong state: no button'); } }) }) },
      { built: { state, path: '/read2lead/x' }, primary: { text: 'x' } }, 'http://127.0.0.1:1', { width: 390, opts: {} }), /wrong state/);
  }
});

import { offSeasonProgress } from '../scripts/design/xmas-offseason-shots.mjs';
test('offSeasonProgress: the server answer after 1 Jan has no `christmas` but keeps the homework task (bite for the off-season check)', () => {
  const j = offSeasonProgress(real(), S);
  assert.equal(j.christmas, undefined);
  assert.equal(j.progress.homework_today.status, 'todo');
  assert.ok(xmasProgress(real(), S, 'todo').christmas, 'control: the in-season answer HAS it');
});

test('offSeason option: no `christmas` in progress, no door in the submit answer; library label is "Bài 1" and XP is a constant expectation', () => {
  assert.equal(xmasProgress(real(), S, 'todo', { offSeason: true }).christmas, undefined);
  const s = submitResponse(S, { offSeason: true });
  assert.equal(s.door_opened, null);
  assert.equal(s.christmas, undefined);
  assert.ok(xmasBinding(S, 'story-heard-to-end').expect.includes('Bộ 1 · Quyển 1 · Bài 1'));
  assert.ok(xmasBinding(ALT, 'christmas-homework-todo', S).expect.includes('XP'));
});

test('xmasProgress: the sample companion replaces an empty avatar (real shape kept, equipped kept, NO hat)', () => {
  const j = real(); j.read2lead_state.avatar = { monster: {}, other: 1 }; j.read2lead_state.equipped = { hat: 'x' };
  const m = xmasProgress(j, S, 'todo').read2lead_state;
  assert.equal(m.avatar.monster.body, 'png-default-body-whitea');
  assert.equal(m.avatar.monster.hat, '', 'the Santa hat is never in the sample companion');
  assert.equal(m.avatar.other, 1);
  assert.deepEqual(m.equipped, { hat: 'x' });
  assert.deepEqual(Object.keys(ALT.monster).sort(), Object.keys(S.monster).sort());
  assert.ok(xmasProgress(real(), S, 'prize').read2lead_state.avatar.monster.eyes, 'prize screen gets the companion too');
});
