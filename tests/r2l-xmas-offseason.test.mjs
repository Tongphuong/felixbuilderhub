// R2L-XMAS-OSAD fix packet (rc3 fidelity findings): out of season no Christmas-only word or picture may render, plus
// the one-sun, step-strip id, DOM-order and companion-numbering fixes. Source-level checks in the repo's usual style;
// the real browser run (season seam 2027-01-02, no progress.christmas) is recorded in the packet report.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const home = read('src/components/Read2LeadChildHome.astro');
const hwPage = read('src/pages/read2lead/homework.astro');
const lib = read('src/pages/read2lead/library.html');
const seasonCss = read('src/styles/r2l-season-christmas.css');
const libCss = read('src/styles/read2lead-book-library.css');

// Remove every season-gated element (class contains xmas-only) from markup; what is left renders all year.
const withoutXmasOnly = html => {
  let out = html, prev;
  do { prev = out; out = out.replace(/<(span|div|svg)\b[^>]*\bclass="[^"]*\bxmas-only\b[^"]*"[^>]*>(?:(?!<\1\b)[\s\S])*?<\/\1>/g, ''); } while (out !== prev);
  return out;
};
const CHRISTMAS_WORDS = /cửa lịch|mở cửa|lịch giáng sinh/i;

test('the calendar/door wording is not on the Homework mode home card, and the calendar stays hidden until the server says christmas.active', () => {
  // R2L-OSAD-HOMEWORK-PATH (picture 1) replaced the R1 card: it carries no calendar-door wording at all, in or out of season.
  const card = /<section id="home-hw"[\s\S]*?<\/section>/.exec(home)[0];
  assert.doesNotMatch(card, CHRISTMAS_WORDS);
  assert.doesNotMatch(withoutXmasOnly(card), CHRISTMAS_WORDS);
  assert.match(card, /Bài về nhà tuần này/);
  assert.doesNotMatch(card, /r2l-xmas-only|rh__garland/, 'no season-only decoration inside the new card');
  // the calendar section itself is hidden by script unless the server says christmas.active
  assert.match(home, /id="home-cal"[^>]*\bhidden\b/);
});

test('library finish note: "+10 kim cương" all year, "và mở 1 cửa lịch" in season only; the door line needs the season', () => {
  assert.match(lib, /\+10 kim cương<span class="xmas-only"> và mở 1 cửa lịch<\/span>/);
  assert.doesNotMatch(withoutXmasOnly(lib), CHRISTMAS_WORDS);
  assert.match(libCss, /\.xmas-only\{display:none\}/);
  assert.match(libCss, /\[data-season="christmas"\] \.xmas-only\{display:inline\}/);
  assert.match(read('src/scripts/read2lead-book-library.mjs'), /Number\.isInteger\(body\.door_opened\)&&document\.documentElement\.getAttribute\('data-season'\)==='christmas'/);
});

test('homework page: the door card and its text only render for a server-sent christmas block; no door words elsewhere', () => {
  const ts = read('src/scripts/read2lead-homework.ts');
  assert.match(ts, /el\('hw-door'\)\.hidden = !\(door && body\.christmas\)/);
  assert.match(hwPage, /id="hw-door"[^>]*\bhidden\b/);
  // the static "Mở cửa 5!" is only a placeholder inside the hidden #hw-door card
  assert.doesNotMatch(hwPage.replace(/<div id="hw-door"[\s\S]*?<\/div>\s*<\/div>/, ''), CHRISTMAS_WORDS);
});

test('home season gate: day look all year, the night look only in season (the new card keeps its own day colours either way)', () => {
  const card = /<section id="home-hw"[\s\S]*?<\/section>/.exec(home)[0];
  assert.doesNotMatch(card, /#1B3358/, 'the card is cream/white in both looks');
  // the night scene is switched on by the season attribute only; the day scene is the default
  assert.match(home, /<svg class="rh__scene rh__scene--phone"/);
  assert.match(home, /<svg class="rh__scene rh__scene--xmas rh__scene--xmas-phone"/);
  assert.match(seasonCss, /^\.rh__scene--xmas \{ display: none; \}/m, 'the night scene is off by default');
  assert.match(seasonCss, /\[data-season="christmas"\] \.rh__scene--phone,/);
  assert.match(seasonCss, /\[data-season="christmas"\] \.rh__scene--xmas-phone \{ display: block;/);
  assert.match(read('src/styles/read2lead-home-island.css'), /^\.rh \.r2l-xmas-only \{ display: none; \}/m);
  // the homework pages follow the same switch: day ground, night ground only in season
  const hw = read('src/styles/osad-homework.css');
  assert.match(hw, /\.hw\[data-state="list"\], \.hw\[data-state="path"\] \{ background: var\(--r2l-sky\); \}/);
  assert.match(hw, /html\[data-season="christmas"\] \.hw\[data-state="list"\], html\[data-season="christmas"\] \.hw\[data-state="path"\] \{ background: #1B3358; \}/);
  assert.match(read('src/scripts/read2lead-child-home.ts'), /import\('\.\/r2l-season'\)/);
});

test('one sun control: the watch-state video play button is white, like the review one', () => {
  assert.match(hwPage, /id="hw-play" class="hw__play hw__play--white"/);
  assert.match(hwPage, /id="hw-review-play" class="hw__play hw__play--white"/);
});

test('one sun control in the library: "Bài tiếp theo" is white until the reward is claimed, then it takes the sun', () => {
  assert.match(lib, /<button id="next-story" class="secondary" type="button">/);
  assert.match(libCss, /#next-story:not\(\.is-primary\)\{background:#fff;/);
  assert.match(libCss, /#next-story\.is-primary\{background:#FFC83D\}/);
  const js = read('src/scripts/read2lead-book-library.mjs');
  assert.match(js, /finishDone=true;finishBusy=false;playedSincePay=0;\$\('next-story'\)\.classList\.add\('is-primary'\)/);
  assert.match(js, /function resetFinish\(\)\{\$\('next-story'\)\.classList\.remove\('is-primary'\)/);
});

test('library arrows are inline SVG, not font glyphs, and a disabled page arrow stays readable', () => {
  const nav = /<nav class="page-controls"[\s\S]*?<\/nav>/.exec(lib)[0];
  assert.doesNotMatch(nav, /[←→]/);
  assert.equal((nav.match(/<svg /g) || []).length, 2);
  assert.doesNotMatch(/<nav class="story-navigation"[\s\S]*?<\/nav>/.exec(lib)[0], /[←→]/);
  assert.match(libCss, /\.page-controls button:disabled\{opacity:1;background:#E8ECF0/);
});

test('homework step strip carries data-design="hw.steps"', () => {
  assert.match(hwPage, /<ol id="hw-steps" class="hw__steps" data-design="hw\.steps"/);
});

test('home DOM order is homework before library; each design id has exactly one visible carrier per width', () => {
  const at = s => home.indexOf(s);
  assert.ok(at('data-design="home.homework"') < at('id="home-lib-b"'), 'stacked library link follows the homework card');
  assert.ok(at('id="home-lib"') < at('data-design="home.homework"'), 'column copy stays in the left column for 1024+');
  const css = read('src/styles/read2lead-home-island.css');
  assert.match(css, /\.rh \.rh__lib--col \{ display: none !important; \}/);
  assert.match(css, /@media \(min-width: 1024px\) \{ \.rh \.rh__lib--col:not\(\[hidden\]\) \{ display: flex !important; \} \.rh \.rh__lib--stack \{ display: none !important; \} \}/);
  // the script keeps the twins in step (hidden state and the ?code= link)
  const ts = read('src/scripts/read2lead-child-home.ts');
  assert.match(ts, /el\('home-lib-b'\)\.hidden = el\('home-lib'\)\.hidden/);
  assert.match(ts, /el<HTMLAnchorElement>\('home-lib-b'\)\.href/);
  // the no-story primary "Mở thư viện" never carries home.library
  assert.doesNotMatch(/<a id="home-library"[^>]*>/.exec(home)[0], /home\.library/);
});

test('companion hat list: the locked Santa tile is LAST so stepping reads 1, 2, 3', () => {
  const b = read('src/lib/monster-builder.ts');
  assert.match(b, /parts = \[\.\.\.parts, \{ id: SANTA_LOCKED_ID, file: '' \}\]/);
  assert.doesNotMatch(b, /\[\{ id: SANTA_LOCKED_ID, file: '' \}, \.\.\.parts\]/);
  // windowed tiles would hide a last tile, so it is pinned after them; the "N / total" counter skips it
  assert.match(b, /if \(lockedTile\) nodes\.push\(make\(lockedTile\)\)/);
  assert.match(b, /getAvailablePartsForSlot\(selectedSlot, state\)\.filter\(p => !isLockedPart\(p\.id\)\)/);
});

test('homework page: day header and day done-sky all year; the night art only under the season', () => {
  const css = read('src/styles/read2lead-homework.css');
  assert.match(hwPage, /<svg class="hw__dayhead"/);
  assert.match(hwPage, /<svg class="hw__daysky"/);
  // night art is display:none unless the season is on
  assert.match(css, /^\.hw__night, \.hw__sky, \.hw__daysky \{ display: none;/m);
  assert.match(css, /html\[data-season="christmas"\] \.hw__night \{ display: block; \}/);
  assert.match(css, /html\[data-season="christmas"\] \.hw\[data-state="done"\] \.hw__sky \{ display: block; \}/);
  assert.match(css, /html\[data-season="christmas"\] \.hw__dayhead, html\[data-season="christmas"\] \.hw__daysky \{ display: none !important; \}/);
  assert.match(css, /^\.hw\[data-state="done"\] \{ background: #6CC7F5; \}/m);
  // header / done text is ink on the day art, cream only in season
  assert.match(css, /\.hw__h1 \{ margin: 0; font-size: 22px; color: var\(--r2l-ink\); \}/);
  assert.match(css, /html\[data-season="christmas"\] \.hw__doneh, html\[data-season="christmas"\] \.hw__donep \{ color: #FFF8E7; \}/);
});

// Runs the REAL partsForSlot source (types stripped), with a small hat catalogue that includes the five Santa parts.
const partsForSlot = (() => {
  const src = read('src/lib/monster-builder.ts');
  const start = src.indexOf('function partsForSlot'), end = src.indexOf('\n}\n', start) + 2;
  const js = src.slice(start, end).replace('(state: Read2LeadState, slot: MonsterSlot): MonsterPartEntry[]', '(state, slot)').replace('let parts: MonsterPartEntry[] =', 'let parts =');
  const MONSTER_MANIFEST = { hat: [{ id: 'hat-crown', file: 'c.svg' }, { id: 'hat-santa-coral', file: 's.svg' }, { id: 'hat-santa-mint', file: 's.svg' }, { id: 'hat-beanie', file: 'b.svg' }] };
  const isSantaPart = id => id.startsWith('hat-santa-');
  return new Function('MONSTER_MANIFEST', 'isSantaPart', 'SANTA_LOCKED_ID', js + '\nreturn partsForSlot;')(MONSTER_MANIFEST, isSantaPart, 'locked:santa');
})();
const hatIds = state => partsForSlot(state, 'hat').map(p => p.id);

test('Santa tile: out of season and not unlocked, no Santa tile at all and the counter is the plain hat count', () => {
  const ids = hatIds({ christmas_season: false });
  assert.deepEqual(ids, ['', 'hat-crown', 'hat-beanie']);
  assert.deepEqual(hatIds({}), ids, 'no season flag means out of season');
});

test('Santa tile: out of season but unlocked, the hat stays a normal selectable hat', () => {
  const ids = hatIds({ christmas_season: false, santa_hat_unlocked: true });
  assert.ok(ids.includes('hat-santa-coral') && ids.includes('hat-santa-mint'));
  assert.ok(!ids.includes('locked:santa'));
});

test('Santa tile: in season and not unlocked, one locked tile, last', () => {
  const ids = hatIds({ christmas_season: true });
  assert.equal(ids.filter(i => i === 'locked:santa').length, 1);
  assert.equal(ids.at(-1), 'locked:santa');
  assert.ok(!ids.some(i => i.startsWith('hat-santa-')));
});

test('companion page sets the season flag from data-season, and from progress.christmas.active', () => {
  const s = read('src/scripts/read2lead-companion.ts');
  assert.match(s, /state\.christmas_season = document\.documentElement\.getAttribute\('data-season'\) === 'christmas'/);
  assert.match(s, /body\?\.christmas\?\.active === true\) state\.christmas_season = true/);
});

test('library: a disabled "Bài tiếp theo" is grey, never a faded sun', () => {
  assert.match(libCss, /#next-story:disabled,#next-story\.is-primary:disabled\{background:#E8ECF0/);
});

test('library: disabled nav buttons ("Bài trước", "Bài tiếp theo", pages) are styled grey, never merely faded', () => {
  assert.match(libCss, /#previous-story:disabled\{background:#E8ECF0;color:#4F6478;opacity:1;border-style:dashed/);
  assert.match(libCss, /#next-story:disabled svg path,#previous-story:disabled svg path\{stroke:#4F6478\}/);
  assert.match(libCss, /\.page-controls button:disabled\{opacity:1;/);
  assert.match(libCss, /\.finish \.btn:disabled\{[^}]*opacity:1/);
  // the only remaining generic fade must be overridden by every nav button the page disables
  for (const id of ['previous-story', 'next-story']) {
    assert.match(libCss, new RegExp('#' + id + ':disabled'), id + ' needs its own disabled style');
  }
});
