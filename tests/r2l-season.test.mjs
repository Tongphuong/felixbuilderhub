// R2L-XMAS-OSAD Lane U: the Christmas look switch (1 Dec - 1 Jan, Vietnam time, kid screens only).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { vietnamDate, isChristmasSeason, seasonNow, applySeason } from '../src/lib/r2l-season.mjs';

const at = iso => Date.parse(iso);

test('season window: on 1 Dec 00:00 Vietnam, off before it; on all of December and 1 Jan; off from 2 Jan 00:00', () => {
  assert.equal(isChristmasSeason(at('2026-11-30T23:59:59+07:00')), false);
  assert.equal(isChristmasSeason(at('2026-12-01T00:00:00+07:00')), true);
  assert.equal(isChristmasSeason(at('2026-12-25T12:00:00+07:00')), true);
  assert.equal(isChristmasSeason(at('2026-12-31T23:59:59+07:00')), true);
  assert.equal(isChristmasSeason(at('2027-01-01T23:59:59+07:00')), true);
  assert.equal(isChristmasSeason(at('2027-01-02T00:00:00+07:00')), false);
  assert.equal(isChristmasSeason(at('2026-07-04T12:00:00+07:00')), false);
});

test('season is judged on the VIETNAM date, not the browser time zone', () => {
  // 17:00 UTC on 30 Nov is already 1 Dec in Vietnam
  assert.equal(vietnamDate(at('2026-11-30T17:00:00Z')), '2026-12-01');
  assert.equal(isChristmasSeason(at('2026-11-30T17:00:00Z')), true);
  assert.equal(isChristmasSeason(at('2026-11-30T16:59:59Z')), false);
  assert.equal(isChristmasSeason(at('2027-01-01T17:00:00Z')), false); // 2 Jan 00:00 in Vietnam
  assert.equal(isChristmasSeason('garbage'), false);
});

test('seam: window.__R2L_SEASON_NOW__ overrides the clock; a bad value falls back to the real clock', () => {
  assert.equal(seasonNow({ __R2L_SEASON_NOW__: '2026-12-05T10:00:00+07:00' }), '2026-12-05T10:00:00+07:00');
  assert.equal(seasonNow({ __R2L_SEASON_NOW__: 1796000000000 }), 1796000000000);
  const real = seasonNow({ __R2L_SEASON_NOW__: 'nonsense' });
  assert.ok(Math.abs(real - Date.now()) < 5000);
});

const fakeWin = seam => { const attrs = new Map(); return { __R2L_SEASON_NOW__: seam, attrs, document: { documentElement: { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: k => attrs.delete(k) } } }; };

test('applySeason sets data-season="christmas" in season and clears it out of season', () => {
  const on = fakeWin('2026-12-05T10:00:00+07:00');
  assert.equal(applySeason(on), true); assert.equal(on.attrs.get('data-season'), 'christmas');
  const off = fakeWin('2027-01-02T10:00:00+07:00'); off.attrs.set('data-season', 'christmas');
  assert.equal(applySeason(off), false); assert.equal(off.attrs.has('data-season'), false);
});

test('the library page ships its own copy of the switch (it is a standalone Worker asset): it must agree with the module', () => {
  const lib = fs.readFileSync(new URL('../src/scripts/read2lead-book-library.mjs', import.meta.url), 'utf8');
  const block = /\ntry\{const seam=window\.__R2L_SEASON_NOW__[\s\S]*?catch\{\/\* decoration only \*\/\}/.exec(lib);
  assert.ok(block, 'inline season switch not found in read2lead-book-library.mjs');
  for (const [iso, want] of [['2026-11-30T23:59:59+07:00', false], ['2026-12-01T00:00:00+07:00', true], ['2027-01-01T20:00:00+07:00', true], ['2027-01-02T00:00:00+07:00', false], ['2026-11-30T17:00:00Z', true]]) {
    const win = fakeWin(iso); const run = new Function('window', 'document', block[0]);
    run(win, win.document);
    assert.equal(win.attrs.get('data-season') === 'christmas', want, iso);
    assert.equal(isChristmasSeason(Date.parse(iso)), want, 'module agrees at ' + iso);
  }
});

test('AC5: only the kid screens load the season switch; the parent page, main site and layout never do', () => {
  const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  for (const p of ['src/scripts/read2lead-child-home.ts', 'src/scripts/read2lead-homework.ts', 'src/scripts/read2lead-companion.ts', 'src/scripts/read2lead-stars.ts']) assert.match(read(p), /import '\.\/r2l-season';|import\('\.\/r2l-season'\)/, p);
  for (const p of ['src/layouts/BaseLayout.astro', 'src/pages/ho-so/ho-so.ts', 'src/pages/ho-so/ho-so-parent-view.ts', 'src/pages/ho-so/index.astro', 'src/pages/index.astro']) {
    if (!fs.existsSync(new URL('../' + p, import.meta.url))) continue;
    assert.doesNotMatch(read(p), /r2l-season/, p + ' must not load the season look');
  }
  const css = read('src/styles/r2l-season-christmas.css');
  // every rule that is not the token block is scoped to [data-season="christmas"] (or hides a decoration by default)
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(x => x.trim()).filter(Boolean)) {
    const sel = rule.split('{')[0].trim();
    if (sel.startsWith('@media')) continue;
    assert.ok(sel.includes('[data-season="christmas"]') || sel === '.rh__scene--xmas', 'unscoped rule: ' + sel);
  }
  assert.doesNotMatch(css, /@keyframes|animation\s*:/, 'no moving snow: reduced-motion safe by having no motion');
});

test('no inline script anywhere in the new kid pages (live CSP allows only hashed/self scripts)', () => {
  const page = fs.readFileSync(new URL('../src/pages/read2lead/homework.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(page, /<script(?![^>]*\bsrc=)[^>]*>/i);
  const library = fs.readFileSync(new URL('../src/pages/read2lead/library.html', import.meta.url), 'utf8');
  assert.doesNotMatch(library, /<script(?![^>]*\bsrc=)[^>]*>/i);
});
