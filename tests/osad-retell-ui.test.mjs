// R2L-RETELL-LADDER lane S: structure of the film screen helps. The real behaviour (listen, stop, filming while it plays,
// chips, a missing clip, 360x640) is driven in real Chrome by scripts/osad/homework-e2e.mjs (filmRetell).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ts = read('src/scripts/read2lead-homework.ts');
const css = read('src/styles/osad-wake.css');
const area = ts.slice(ts.indexOf('// R2L-RETELL-LADDER'), ts.indexOf('// ---- the week list'));

test('retell helps only exist after retell.json passes parseRetell; otherwise paintFilm is today\'s', () => {
  assert.match(area, /import\('\.\.\/lib\/osad-games\/retell\.mjs'\)/);
  assert.match(area, /fetch\(assetUrl\(taskId, 'retell\.json'\)\)/);
  assert.match(area, /if \(!res\.ok\) return;/);
  assert.match(area, /parseRetell\(await res\.json\(\), filmNp\)/);
  assert.match(area, /if \(!parsed \|\| /);
  assert.match(area, /catch \{ \/\* no retell: the film screen stays as it is \*\/ \}/);
  // without rt the strip call is the old one: all pictures 'awake', ticks on, 300/240 high
  assert.match(area, /if \(!rt\) \{\s*host\.innerHTML = filmMod\.stripHtml\(\{ url: assetUrl\(taskId, 'pic\.jpg'\), np: filmNp, size: filmSize, width, h: Math\.round\(\(recording \? 300 : 240\) \* scale\), states: Array\.from\(\{ length: filmNp \}, \(\) => 'awake'\), cur: filmIdx, ticks: true \}\);/);
});

test('text from R2 goes in with textContent or text nodes, never innerHTML', () => {
  assert.doesNotMatch(area, /rt[A-Za-z]*\.innerHTML|\.innerHTML\s*=\s*[^;]*(say|keys|starter)/);
  assert.match(area, /n\.textContent = text/);
  assert.match(area, /document\.createTextNode\(seg\.t\)/);
  assert.match(area, /k\.textContent = seg\.t/);
  assert.match(area, /if \(en\) n\.lang = 'en'/);
  assert.match(area, /rtEl\('div', 'rt-sent', '', true\)/);
  assert.match(area, /rtEl\('span', 'rt-starter', rt\.mod\.starterChip\(filmIdx, filmNp\), true\)/);
  assert.match(area, /rtEl\('span', 'rt-kw', k, true\)/);
});

test('key chips are de-duplicated case-insensitively', () => {
  assert.match(area, /const low = k\.toLowerCase\(\); if \(seen\.has\(low\)\) continue;/);
});

test('the voice never stalls and "Bắt đầu quay" stops it first', () => {
  assert.match(area, /window\.setTimeout\(end, 4000\)/);
  assert.match(area, /window\.setTimeout\(end, 25000\)/);
  assert.match(area, /rtAudio \|\| \(rtAudio = new Audio\(\)\)/);
  assert.match(ts, /async function startRecording\(\) \{\s*\/\/[^\n]*\n\s*retellStop\(\);/);
  assert.match(ts, /document\.addEventListener\('visibilitychange', \(\) => \{ if \(document\.hidden\) retellIdle\(\); \}\);/);
  assert.match(ts, /addEventListener\('pagehide', \(\) => \{ retellIdle\(\);/);
  assert.match(ts, /function pick\(file: File \| undefined, statusId: string\) \{\s*retellIdle\(\);/);
  assert.match(ts, /function toReview\([^)]*\) \{\s*retellIdle\(\);/);
  assert.match(ts, /function show\(next: State\) \{\s*if \(next !== 'watch'\) retellIdle\(\);/);
  assert.match(area, /await rtSleep\(600\)/);
  assert.match(area, /rt\.mode = 'done'; filmIdx = 0/);
});

test('Vietnamese labels, no "cô", all buttons are real buttons with a visible name', () => {
  for (const t of ['Nghe kể mẫu', 'Nghe lại', 'Dừng', 'Nghe kể mẫu trước, rồi tới lượt con nhé!']) assert.ok(area.includes(t), t);
  assert.doesNotMatch(area, /\bcô\b/i);
  assert.match(area, /rtEl\('button', 'rt-btn rt-listen'\); b\.type = 'button'/);
});

test('styles: the rt-* classes used are defined; targets are at least 44px', () => {
  const used = [...new Set([...area.matchAll(/'(rt-[a-z]+(?: rt-[a-z]+)?)'/g)].flatMap(m => m[1].split(' ')))];
  for (const c of used) assert.match(css, new RegExp('\\.' + c + '\\b'), c);
  assert.match(css, /\.rt-btn \{[^}]*min-height: 60px/);
  assert.match(css, /\.rt-pause \{[^}]*min-height: 48px/);
  assert.match(css, /\.rt-starter, \.rt-kw \{[^}]*min-height: 44px/);
});
