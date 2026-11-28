// R2L-XMAS-OSAD Lane U: the Santa hat asset and its locked tile on the companion page.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SANTA_HAT_LOCKED_VI } from '../functions/api/_read2lead-v2-state.js';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const parts = JSON.parse(read('src/data/monster-parts.json'));

test('santa.svg exists, is a plain white silhouette like the other tinted hats, with no script or external reference', () => {
  const svg = read('public/assets/cosmetics/hat/santa.svg');
  const beanie = read('public/assets/cosmetics/hat/beanie.svg');
  assert.match(svg, /^<svg fill="#fff" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512">/);
  assert.match(beanie, /^<svg fill="#fff" xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 512 512">/, 'same format as the other hats');
  assert.doesNotMatch(svg, /<script|href=|url\(|on\w+=/i);
  assert.ok(!/fill="(?!#fff")/.test(svg.replace(/fill="#fff"/g, '')), 'only white fills (the colour comes from the tint mask)');
  assert.ok(svg.length < 2000);
});

test('every Santa catalogue entry points at the drawn file', () => {
  const santa = parts.hat.filter(p => p.id.startsWith('hat-santa-'));
  assert.equal(santa.length, 5);
  for (const p of santa) assert.equal(p.file, '/assets/cosmetics/hat/santa.svg');
});

test('the temporary Lane B santa stubs are gone from the two tests', () => {
  for (const p of ['tests/read2lead-self-learn-game-assets.test.mjs', 'tests/read2lead-self-learn-game-policy.test.mjs']) assert.doesNotMatch(read(p), /TEMPORARY \(R2L-XMAS-OSAD Lane B\)|santa-stub/, p);
});

test('companion: the locked tile shows the server message verbatim, the arrows can never reach it, and the Santa parts hide until unlocked', () => {
  const builder = read('src/lib/monster-builder.ts');
  const m = /export const SANTA_LOCKED_VI = '([^']+)'/.exec(builder);
  assert.equal(m[1], SANTA_HAT_LOCKED_VI, 'same Vietnamese sentence as the server refusal');
  assert.equal(SANTA_HAT_LOCKED_VI, 'Mũ Giáng sinh mở khi con mở đủ 24 cửa lịch nhé!');
  assert.match(builder, /parts = parts\.filter\(\(part\) => !isSantaPart\(part\.id\)\)/);
  assert.match(builder, /state\.santa_hat_unlocked !== true/);
  assert.match(builder, /if \(!isLockedPart\(parts\[index\]\.id\)\) return parts\[index\]\.id;/);
  assert.match(builder, /if \(isLockedPart\(part\.id\)\) \{ status\.textContent = SANTA_LOCKED_VI; return; \}/);
});

test('"Đội mũ cho bạn" opens the companion with the hat preselected, only when unlocked', () => {
  assert.match(read('src/components/Read2LeadChildHome.astro'), /href="\/read2lead\/companion\?hat=santa"/);
  assert.match(read('src/scripts/read2lead-companion.ts'), /preselectSantaHat: params\.get\('hat'\) === 'santa'/);
  assert.match(read('src/lib/monster-builder.ts'), /options\.preselectSantaHat && state\.santa_hat_unlocked === true/);
});

test('companion read-first path: the server flag unlocks the hat with no christmas block (e.g. 2 Jan); progress is only a fallback', () => {
  const script = read('src/scripts/read2lead-companion.ts');
  const flagCheck = script.indexOf('if (state.santa_hat_unlocked !== true)');
  const fallback = script.indexOf("body?.christmas?.hat_unlocked === true");
  assert.ok(flagCheck > 0 && fallback > flagCheck, 'the shop state flag is read first, the progress fetch happens only when it is not true');
  const builder = read('src/lib/monster-builder.ts');
  assert.match(builder, /if \(slot === 'hat' && state\.santa_hat_unlocked !== true\)/);
});
