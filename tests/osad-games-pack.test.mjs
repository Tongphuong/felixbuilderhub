// R2L-OSAD-GAMES lane S: validateGamePack. Made-up fixtures only (public repo).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSentences, parseChunksFile } from '../scripts/osad/prep-osad-games.mjs';
import { buildApprovedPack, checksOf, keyOf, panelCount, toks, validateGamePack } from '../functions/lib/read2lead/osad-games.mjs';

const fx = (name) => JSON.parse(readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8'));
const orig = fx('orig.json');
const games = fx('games.json');
const chunkLines = parseChunksFile(readFileSync(new URL('./fixtures/osad-games/chunks.txt', import.meta.url), 'utf8'));
const clone = (v) => JSON.parse(JSON.stringify(v));

function validPack() {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines });
  return clone({ schema_version: 1, key: 'L1_Zzz_01', title: 'Zork Fox', level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra: games, status: 'draft', source: 'imported' });
}
const items = (r) => r.errors.map((e) => e.item);

test('the made-up fixture pack passes with no errors and no warnings', () => {
  const r = validateGamePack(validPack());
  assert.deepEqual(r, { ok: true, errors: [], warnings: [] });
  assert.equal(panelCount(validPack().sentences), 5);
});

// [name, mutate(pack), expected error item]
const ERROR_CASES = [
  ['bad key', (p) => { p.key = 'L3_Feb_04'; }, 'key'],
  ['one sentence only', (p) => { p.sentences = p.sentences.slice(0, 1); }, 'sentences'],
  ['sentence s >= e', (p) => { p.sentences[2].e = p.sentences[2].s; }, 'sentences.2'],
  ['si not an integer', (p) => { p.sentences[1].si = 1.5; }, 'sentences.1'],
  ['si negative', (p) => { p.sentences[1].si = -1; }, 'sentences.1'],
  ['too few panels', (p) => { p.sentences.forEach((s) => { s.si = 0; }); p.sentences[0].si = 0; }, 'panels'],
  ['too many panels', (p) => { p.sentences[7].si = 8; }, 'panels'],
  ['too few questions', (p) => { p.extra.quiz = p.extra.quiz.slice(0, 7); }, 'quiz'],
  ['too many questions', (p) => { p.extra.quiz = [...p.extra.quiz, ...clone(p.extra.quiz)].slice(0, 13); }, 'quiz'],
  ['question too short', (p) => { p.extra.quiz[0].q = 'Hi'; }, 'quiz.0'],
  ['question too long', (p) => { p.extra.quiz[0].q = 'A'.repeat(161); }, 'quiz.0'],
  ['three answers', (p) => { p.extra.quiz[1].a = p.extra.quiz[1].a.slice(0, 3); }, 'quiz.1'],
  ['duplicate answers (case-insensitive)', (p) => { p.extra.quiz[1].a[2] = p.extra.quiz[1].a[1].toUpperCase(); }, 'quiz.1'],
  ['answer too long', (p) => { p.extra.quiz[1].a[3] = 'B'.repeat(81); }, 'quiz.1'],
  ['empty answer', (p) => { p.extra.quiz[1].a[3] = ' '; }, 'quiz.1'],
  ['question sentence index out of range', (p) => { p.extra.quiz[2].s = 99; }, 'quiz.2'],
  ['one fix set', (p) => { p.extra.fix = [p.extra.fix[0]]; }, 'fix'],
  ['fix set too small', (p) => { p.extra.fix[0] = p.extra.fix[0].slice(0, 2); }, 'fix.0'],
  ['fix set too big', (p) => { p.extra.fix[0] = [...p.extra.fix[0], ...p.extra.fix[1]].slice(0, 6); }, 'fix.0'],
  ['fix word not in sentence', (p) => { p.extra.fix[0][0].word = 'zebra'; p.extra.fix[0][0].opts[0] = 'zebra'; }, 'fix.0.0'],
  ['opts length 2', (p) => { p.extra.fix[0][1].opts = p.extra.fix[0][1].opts.slice(0, 2); }, 'fix.0.1'],
  ['opts[0] is not the word', (p) => { const o = p.extra.fix[0][1].opts; [o[0], o[1]] = [o[1], o[0]]; }, 'fix.0.1'],
  ['fake in opts', (p) => { p.extra.fix[0][1].fake = p.extra.fix[0][1].opts[2]; }, 'fix.0.1'],
  ['fake equals word', (p) => { p.extra.fix[0][1].fake = p.extra.fix[0][1].word; }, 'fix.0.1'],
  ['duplicate (s, word) in a set', (p) => { p.extra.fix[0][1] = clone(p.extra.fix[0][0]); }, 'fix.0.1'],
  ['angle bracket in a question', (p) => { p.extra.quiz[3].q = 'Why <b>is the fox sad?'; }, 'quiz.3'],
  ['http in an answer', (p) => { p.extra.quiz[3].a[1] = 'see http now'; }, 'quiz.3'],
  ['markup in a sentence', (p) => { p.sentences[4].text += ' <i>'; }, 'sentences.4'],
  ['accented letter in an answer', (p) => { p.extra.quiz[4].a[2] = 'A grey cát'; }, 'quiz.4'],
  ['accented letter in a fix word', (p) => { p.extra.fix[1][0].fake = 'orángé'; }, 'fix.1.0'],
];
for (const [name, mutate, item] of ERROR_CASES) {
  test(`error: ${name}`, () => {
    const pack = validPack();
    mutate(pack);
    const r = validateGamePack(pack);
    assert.equal(r.ok, false);
    assert.ok(items(r).includes(item), `${JSON.stringify(r.errors)} should include ${item}`);
    assert.ok(r.errors.every((e) => /[ạ-ỹăâêôơưđ]|[^\x00-\x7f]/.test(e.msg_vi)), 'messages are Vietnamese');
  });
}

test('the same rules pass when the value is fixed (passing twins)', () => {
  const pack = validPack();
  pack.sentences[2].e = pack.sentences[2].s + 1;
  pack.extra.quiz[0].q = 'Who?!';
  pack.extra.quiz[1].a[3] = 'B'.repeat(80);
  pack.extra.quiz[2].q = 'Why is it ___ today?';
  pack.extra.fix[0] = pack.extra.fix[0].slice(0, 3);
  pack.extra.fix[1].push(clone(pack.extra.fix[1][0]));
  pack.extra.fix[1][4] = { s: 5, word: 'fresh', fake: 'stale', opts: ['fresh', 'flesh', 'frost'] };
  pack.extra.fix[1].pop();
  assert.equal(validateGamePack(pack).ok, true);
  const nine = validPack(); nine.extra.quiz = nine.extra.quiz.slice(0, 8);
  assert.equal(validateGamePack(nine).ok, true);
  const twelve = validPack(); twelve.extra.quiz.push(clone(twelve.extra.quiz[0]), clone(twelve.extra.quiz[1])); twelve.extra.quiz[10].q = 'Where is the fox from?'; twelve.extra.quiz[11].q = 'When does he bake?';
  assert.equal(validateGamePack(twelve).ok, true);
});

test('quiz and fix strings may carry the curly apostrophe (normalised) but never other symbols', () => {
  const pack = validPack();
  pack.extra.quiz[0].q = 'Where does the fox’s house stand?';
  assert.equal(validateGamePack(pack).ok, true);
  pack.extra.quiz[0].q = 'Where does the fox & house stand?';
  assert.equal(validateGamePack(pack).ok, false);
});

test('non-object / missing parts fail cleanly instead of throwing', () => {
  for (const bad of [null, undefined, 5, [], {}, { key: 'L1_Zzz_01', extra: { quiz: 'x', fix: 'y' }, sentences: 'z' }]) {
    const r = validateGamePack(bad);
    assert.equal(r.ok, false);
  }
});

test('warning: "How many" question (and the passing twin)', () => {
  const pack = validPack();
  assert.equal(validateGamePack(pack).warnings.length, 0);
  pack.extra.quiz[0].q = 'How many tarts does he bake?';
  const r = validateGamePack(pack);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [{ item: 'quiz.0', msg_vi: 'Câu đếm: máy không tự đếm được, thầy kiểm tra lại.' }]);
});

test('warning: a wrong answer that is word-for-word in the story (and the passing twin)', () => {
  const pack = validPack();
  pack.extra.quiz[0].a[2] = 'a tiny house';
  const r = validateGamePack(pack);
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [{ item: 'quiz.0', msg_vi: 'Đáp án sai này cũng có trong truyện: kiểm tra lại.' }]);
  pack.extra.quiz[0].a[2] = 'a tiny hut';
  assert.equal(validateGamePack(pack).warnings.length, 0);
  // the CORRECT answer may of course be in the story
  assert.equal(validateGamePack(validPack()).warnings.length, 0);
});

test('warning: duplicate questions (and the passing twin)', () => {
  const pack = validPack();
  pack.extra.quiz[5].q = pack.extra.quiz[4].q.toUpperCase();
  const r = validateGamePack(pack);
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
  assert.equal(r.warnings[0].item, 'quiz.5');
});

test('warning: NP is not 5 (and the passing twin)', () => {
  const pack = validPack();
  pack.sentences[7].si = 5; pack.sentences[6].si = 5;
  const r = validateGamePack(pack);
  assert.equal(r.ok, true);
  assert.equal(r.warnings[0].item, 'panels');
  assert.match(r.warnings[0].msg_vi, /6 tranh/);
});

test('toks / keyOf port the builder helpers', () => {
  assert.deepEqual(toks('“Hello,” said Mia’s dog.'), ['Hello,', 'said', "Mia's", 'dog.']);
  assert.equal(keyOf('Mia’s!'), "mia's");
  assert.equal(keyOf('(Fox)'), 'fox');
});

test('buildApprovedPack replaces extra, stamps approval and keeps only known item fields', () => {
  const base = validPack();
  base.checks = [{ level: 'warn', item: 'x', msg_vi: 'x' }];
  const body = clone(games);
  body.quiz[0].evil = 'x';
  body.fix[0][0].evil = 'y';
  const out = buildApprovedPack(base, body, '2026-12-09T00:00:00.000Z');
  assert.equal(out.status, 'approved');
  assert.equal(out.approved_at, '2026-12-09T00:00:00.000Z');
  assert.equal(out.checks, undefined);
  assert.equal(out.extra.quiz[0].evil, undefined);
  assert.equal(out.extra.fix[0][0].evil, undefined);
  assert.deepEqual(checksOf({ errors: [{ item: 'a', msg_vi: 'b' }], warnings: [{ item: 'c', msg_vi: 'd' }] }).map((c) => c.level), ['error', 'warn']);
});
