// R2L-SELF-PATH: the unlock rule (spec 9.2) and its source guards. Invented ids only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathStations, pathIsOpen, pathNextOpen, pathAfterPlay, pathFacts } from '../src/lib/osad-games/self-path.mjs';
import { SELF_SAY_URL } from '../src/lib/osad-games/wake.mjs';

const read = p => readFileSync(p, 'utf8');
const mk = (o = {}) => ({ listens: 0, pic: 0, boss: 0, fix_mem: 0, plays: { pic: 0, boss: 0, fix_mem: 0 }, listened: false, ...o });
const st = m => pathStations(m).rows.map(r => r.state).join(',');

test('station 1: done when listened, or when any later station was played', () => {
  assert.equal(st(mk()), 'now,lock,lock,lock,lock');
  assert.equal(st(mk({ listened: true })), 'done,now,lock,lock,lock');
  assert.equal(st(mk({ plays: { pic: 1, boss: 0, fix_mem: 0 } }))[0], 'd', 'a later play counts as listened');
  assert.equal(st(mk({ wake: { awake: [0], voiced: [], np: 4, runs: 0, plays: 1 } })).startsWith('done'), true);
});

test('games pass at 2 stars or more; 1 star does not pass', () => {
  assert.equal(st(mk({ listened: true, pic: 1, plays: { pic: 1, boss: 0, fix_mem: 0 } })), 'done,now,lock,lock,lock');
  assert.equal(st(mk({ listened: true, pic: 2, plays: { pic: 1, boss: 0, fix_mem: 0 } })), 'done,done,now,lock,lock');
  assert.equal(st(mk({ listened: true, pic: 3, plays: { pic: 1, boss: 0, fix_mem: 0 } })), 'done,done,now,lock,lock');
});

test('the next station opens after 2 tries, or when the next one was already played', () => {
  assert.equal(st(mk({ listened: true, pic: 1, plays: { pic: 2, boss: 0, fix_mem: 0 } })), 'done,now,now,lock,lock', 'two tries open station 3');
  assert.equal(st(mk({ listened: true, plays: { pic: 0, boss: 1, fix_mem: 0 } })), 'done,now,now,lock,lock', 'the next one played opens itself');
  assert.equal(pathNextOpen(mk({ listened: true, pic: 1, plays: { pic: 2, boss: 0, fix_mem: 0 } }), 'pic'), 'boss');
  assert.equal(pathNextOpen(mk({ listened: true, pic: 1, plays: { pic: 1, boss: 0, fix_mem: 0 } }), 'pic'), null);
  assert.equal(pathIsOpen(mk(), 'boss'), false);
  assert.equal(pathIsOpen(mk(), 'listen'), true);
});

test('station 5: done by one finished run or by every picture awake; nothing is locked behind it; counter counts done', () => {
  const full = { listened: true, pic: 3, boss: 3, fix_mem: 3, plays: { pic: 1, boss: 1, fix_mem: 1 } };
  assert.equal(st(mk({ ...full, wake: { awake: [], voiced: [], np: 4, runs: 1, plays: 4 } })), 'done,done,done,done,done');
  assert.equal(st(mk({ ...full, wake: { awake: [0, 1, 2, 3], voiced: [], np: 4, runs: 0, plays: 4 } })), 'done,done,done,done,done');
  assert.equal(st(mk({ ...full, wake: { awake: [0, 1], voiced: [0], np: 4, runs: 0, plays: 2 } })), 'done,done,done,done,now');
  assert.equal(pathStations(mk({ ...full, wake: { awake: [], voiced: [], np: 4, runs: 1, plays: 4 } })).done, 5);
  assert.equal(pathStations(mk()).done, 0);
});

test('old server: best > 0 counts as played, listens > 0 as listened, number form of the games', () => {
  const old = { listens: 1, pic: 2, boss: 0, fix_mem: 0 };
  assert.equal(st(old), 'done,done,now,lock,lock');
  assert.equal(st({ listens: 0, pic: 1, boss: 0, fix_mem: 0 }), 'done,now,lock,lock,lock', 'a 1-star play with no plays field counts as ONE play (listen done, station 3 still shut)');
  assert.equal(st(undefined), 'now,lock,lock,lock,lock'); assert.equal(st(null), 'now,lock,lock,lock,lock'); assert.equal(st({}), 'now,lock,lock,lock,lock');
  assert.equal(pathFacts(old).wakeDone, false);
});

test('pathAfterPlay: records the play without mutating, keeps the best', () => {
  const m = mk({ listened: true, pic: 2, plays: { pic: 1, boss: 0, fix_mem: 0 } });
  const n = pathAfterPlay(m, 'pic', 1, { plays: 2 });
  assert.equal(n.pic, 2); assert.equal(n.plays.pic, 2); assert.equal(m.plays.pic, 1);
  assert.equal(pathAfterPlay(mk({ listened: true }), 'boss', 3).boss, 3);
});

const between = s => s.slice(s.indexOf('/*path:start*/'), s.indexOf('/*path:end*/') + 12);
test('the standalone library carries a verbatim copy of the unlock rule', () => {
  const a = between(read('src/lib/osad-games/self-path.mjs')), b = between(read('src/scripts/read2lead-book-library.mjs'));
  assert.ok(a.length > 500 && a.startsWith('/*path:start*/')); assert.equal(a, b);
});

test('the homework page and Wake use one scorer address', () => {
  assert.equal(SELF_SAY_URL, '/api/read2lead-self-say');
  assert.match(read('src/scripts/read2lead-homework.ts'), /const SELF_SAY_URL = '\/api\/read2lead-self-say'/);
});

test('payout labels: only what was really paid (station 1 claim failed, station 5 passed without a voice)', () => {
  const lib = read('src/scripts/read2lead-book-library.mjs');
  assert.match(lib, /r\.id==='wake'\?\(Number\(rw\.runs\)>=1\?10:0\)/, 'station 5 shows +10 only when runs >= 1');
  assert.match(lib, /raw\.listened===true\|\|\(raw\.listened===undefined&&Number\(raw\.listens\)>0\)\?10:0/, 'station 1 reads the server record, not this visit');
  assert.match(lib, /if\(r\.id==='wake'&&!pay\)go\.append\(el\('span','btn btn-sun btn-sm','Kể lại'\)\)/, 'a way back in to station 5');
  // a failed claim sets only the visit flag, never the stored record
  const failed = lib.slice(lib.indexOf('const failed=text=>'), lib.indexOf('const failed=text=>') + 260);
  assert.doesNotMatch(failed, /selfMine/);
});

test('review round 1: the unclaimed listen is remembered per tab; the pop-up never offers a next station before the server has the play; stalls and labels', () => {
  const lib = read('src/scripts/read2lead-book-library.mjs'), hw = read('src/scripts/read2lead-homework.ts'), games = read('src/scripts/osad-homework-games.ts');
  assert.match(lib, /const vlKey=id=>'r2l_vl:'\+id;/); assert.match(hw, /sessionStorage\.getItem\('r2l_vl:' \+ story\) === who[\s\S]*if \(heardHere\) mine = \{ \.\.\.mine, listened: true \}/);
  assert.match(lib, /vlSet\(id\)\}?/); assert.match(lib, /vlClear\(id\);\n/, 'a paid claim removes the key');
  for (const f of ['getItem', 'setItem', 'removeItem']) assert.ok(lib.includes('sessionStorage.' + f), f + ' is wrapped in try/catch: ' + /const vl(Get|Set|Clear)/.test(lib));
  assert.match(lib, /const vlGet=id=>\{try\{/); assert.match(lib, /const vlSet=id=>\{try\{/); assert.match(lib, /const vlClear=id=>\{try\{/);
  assert.match(games, /selfLayout\(null\);/, 'next is hidden until the reply'); assert.match(games, /if \(X\.selfRead\) a\.hidden = true;/); assert.match(games, /if \(fail\) \{ \$\('hp-wnext'\)\.hidden = true;/);
  assert.match(lib, /dayFull=!!selfDay&&selfDay\.paid>=selfDay\.cap/);
  assert.match(lib, /const STALL_MS=60000/); assert.match(lib, /\(audioStage===2\|\|stalled\)\?'Con đọc xong rồi!'/);
  assert.match(lib, /status\.textContent=story\.pages\.length&&!path\?'Đang mở câu chuyện…':''/);
});

test('the unclaimed-listen note belongs to one child: value is the normalised code; clear never removes another child\'s note', () => {
  const lib = read('src/scripts/read2lead-book-library.mjs'), hw = read('src/scripts/read2lead-homework.ts');
  assert.match(lib, /const vlWho=\(\)=>String\(accessCode\(\)\|\|''\)\.trim\(\)\.toUpperCase\(\);/);
  assert.match(lib, /return !!who&&sessionStorage\.getItem\(vlKey\(id\)\)===who;/);
  assert.match(lib, /if\(who\)sessionStorage\.setItem\(vlKey\(id\),who\)/);
  assert.match(lib, /const vlClear=id=>\{try\{if\(vlGet\(id\)\)sessionStorage\.removeItem/);
  assert.match(hw, /const who = String\(code \|\| ''\)\.trim\(\)\.toUpperCase\(\);/);
  assert.match(hw, /heardHere = !!who && sessionStorage/);
});

test('spec 9.8: one named switch hides the words while recording; homework keeps its recording screen byte for byte', () => {
  const w = read('src/scripts/osad-homework-wake.ts');
  assert.match(w, /const hideWordsWhileRec = \(\) => !!X\.selfRead;/, 'self mode only; homework follows by changing this one function');
  assert.match(w, /if \(rec && r >= 2 && hideWordsWhileRec\(\)\) \{/);
  // the line homework still takes, unchanged
  assert.ok(w.includes("set(`${top}<div class=\"wk-sen\" lang=\"en\">${esc(text)}</div><p class=\"wk-ask\">${rec ? 'Đến lượt con! Nói giống sách nhé.' : 'Nghe sách nhé…'}</p><div class=\"wk-grow\"></div>${micBlock({ recording: rec, label: rec ? 'Đang nghe con nói…' : 'Nghe sách…', act: 'stoptake' })}`);"));
  for (const s of ['Con nói cả câu nhé, cả chữ bị mất nữa!', 'Con nhìn tranh và kể nhé!']) assert.ok(w.includes(s), s);
  assert.match(w, /X\.selfRead \? \(W\.fit \|\| 0\) : 0/, 'the picture-strip fit is self mode only');
});

test('spec 9.8 polish: the strip floor and the sentence shrink are self mode only; the fit key holds the window size; the sentence never goes under 18px', () => {
  const ts = read('src/scripts/osad-homework-wake.ts');
  const css = read('src/styles/osad-wake.css');
  assert.match(ts, /h: X\.selfRead \? Math\.max\(SELF_STRIP_MIN, raw\) : raw/, 'homework strip height has no floor');
  assert.match(ts, /SELF_STRIP_MIN = 80, SELF_SEN_MAX = 31, SELF_SEN_MIN = 18/);
  assert.match(ts, /window\.innerWidth\}x\$\{window\.innerHeight\}/, 'the fit key holds the window size');
  assert.match(ts, /if \(!W\.floored\) W\.fit = /, 'W.fit stops growing at the floor');
  assert.match(ts, /W\.screen !== 'rec'\) render\(\)/, 'a resize never re-renders a running recording');
  assert.match(css, /\.wk-fitsen \.wk-sen \{ font-size: var\(--wk-sen-fz, 31px\)/);
});
