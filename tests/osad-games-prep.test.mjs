// R2L-OSAD-GAMES lane S: the Lead-run prep tool, pure parts + a dry run on made-up files.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  autoChunks, buildPrompt, buildSentences, chunkSizesFromLine, cutWindow, draftQuestions, estimateCostUsd, ffmpegAudioArgs, ffmpegPictureArgs,
  formatPuts, main, mapWindowsPath, parseChunksFile, parseLlmReply, planPuts, sentenceTimes, spreadWords, usableSentences, wordTimes, wranglerArgs,
  COST_CAP_RUN_USD, COST_CAP_STORY_USD,
} from '../scripts/osad/prep-osad-games.mjs';
import { validateGamePack } from '../functions/lib/read2lead/osad-games.mjs';

const fxText = (name) => readFileSync(new URL(`./fixtures/osad-games/${name}`, import.meta.url), 'utf8');
const orig = JSON.parse(fxText('orig.json'));
const src = JSON.parse(fxText('sources.json'));
const games = JSON.parse(fxText('games.json'));
const heard = JSON.parse(fxText('words.json'));
const chunkLines = parseChunksFile(fxText('chunks.txt'));
const clone = (v) => JSON.parse(JSON.stringify(v));

// ---- Windows -> local path ----------------------------------------------------
test('path mapping: strips both Windows roots, matches case-insensitively and in NFC', () => {
  // The directory names on "disk" are NFD and differently cased than the Windows path.
  const tree = {
    '/m': ['level 1 - test', 'GIAO TRINH', 'Pictures'],
    '/m/level 1 - test': ['BOOK 01 - ZZZ'],
    '/m/level 1 - test/BOOK 01 - ZZZ': ['day 01 - fox.MP3'],
    '/m/Pictures': ['zzz_story_01_fox.PNG'],
  };
  const list = (dir) => tree[dir] ?? null;
  const a = mapWindowsPath(orig.mp3, '/m', { list });
  assert.deepEqual(a, { path: '/m/level 1 - test/BOOK 01 - ZZZ/day 01 - fox.MP3' });
  const nfd = 'D:\\gia\u0301o tri\u0300nh one story a day\\Pictures\\Zzz_Story_01_Fox.png';
  tree['/m'] = ['Pictures'];
  assert.deepEqual(mapWindowsPath(nfd, '/m', { list }), { path: '/m/Pictures/zzz_story_01_fox.PNG' });
  // NFC path vs NFD directory names
  const t2 = { '/m': ['Gia\u0301o'], '/m/Gia\u0301o': ['x.mp3'] };
  assert.deepEqual(mapWindowsPath('D:\\One Story a Day\\Giáo\\X.MP3', '/m', { list: (d) => t2[d] ?? null }), { path: '/m/Gia\u0301o/x.mp3' });
});

test('path mapping: a missing file reports the exact path and never throws', () => {
  const list = (dir) => ({ '/m': ['Level 1 - Test'], '/m/Level 1 - Test': [] })[dir] ?? null;
  assert.deepEqual(mapWindowsPath(orig.mp3, '/m', { list }), { missing: '/m/Level 1 - Test/Book 01 - Zzz/Day 01 - Fox.mp3' });
  assert.deepEqual(mapWindowsPath(orig.mp3, '/nowhere', { list: () => null }), { missing: '/nowhere/Level 1 - Test/Book 01 - Zzz/Day 01 - Fox.mp3' });
});

// ---- timing maths (expected values computed with the Python builder's formulas) ------
test('timing maths equal the Windows builder on the fixture orig json', () => {
  const sents = usableSentences(orig);
  assert.equal(sents.length, 8, 'the si=-1 title line is dropped');
  const { t0, t1 } = cutWindow(orig, sents);
  assert.equal(t0, 2.75);
  assert.equal(t1, 29.0);
  const got = sents.map((s) => { const t = sentenceTimes(s, t0, t1); return [t.s, t.e]; });
  assert.deepEqual(got, [[0.17, 2.9], [3.17, 6.4], [6.67, 8.9], [9.17, 12.4], [12.67, 15.4], [15.67, 18.9], [19.17, 22.4], [22.67, 25.9]]);
  assert.equal(cutWindow({ ...orig, length: 20 }, sents).t1, 20, 't1 is capped by the recording length');
  assert.equal(cutWindow(orig, [{ start: 0.1, end: 1 }]).t0, 0, 't0 never goes below 0');
  assert.equal(sentenceTimes({ start: 0.1, end: 1 }, 0.1, 5).s, 0, 's never goes below 0');
});

// ---- auto_chunks parity (expected arrays printed by the Python auto_chunks on these inputs) ----
test('autoChunks matches the Python auto_chunks on fixtures', () => {
  const expected = {
    'One two three four five six seven eight nine ten.': [3, 3, 4],
    'Mia said hello, and then she ran to the big red bus because it was late!': [3, 4, 2, 3, 4],
    'Go!': [1],
    'Run, run, run away from the dog.': [2, 2, 3],
    'They say so but we do not agree when it rains in the town of Zork on Friday.': [3, 2, 3, 3, 3, 2, 2],
    'A purple fox lives in a tiny house.': [4, 4],
    'Every morning, he bakes bread and jam tarts.': [2, 3, 3],
    'Today the bread is burnt!': [2, 3],
    'He is sad, so he sings a silly song.': [3, 3, 3],
    'A green frog hears the song.': [3, 3],
    'The frog brings fresh flour to the fox.': [2, 3, 3],
    'Now they bake a giant cake together.': [3, 4],
    'They share it with the whole town.': [3, 4],
  };
  for (const [text, sizes] of Object.entries(expected)) assert.deepEqual(autoChunks(text.split(' ')), sizes, text);
});

// ---- chunks file ----------------------------------------------------------------
test('chunks file: parsed lines pass, a different word list is the builder assert', () => {
  assert.equal(chunkLines.length, 8, 'comment lines are skipped');
  assert.deepEqual(chunkSizesFromLine('K', 0, 'A purple fox|lives in|a tiny house.', ['A', 'purple', 'fox', 'lives', 'in', 'a', 'tiny', 'house.']), [3, 2, 3]);
  assert.throws(() => chunkSizesFromLine('K', 0, 'A purple|fox lives', ['A', 'purple', 'cat', 'lives']), /K line 1/);
  assert.throws(() => chunkSizesFromLine('K', 0, 'A purple', ['A', 'purple', 'fox']), /K line 1/);
  assert.throws(() => buildSentences('K', orig, { chunkLines: chunkLines.slice(1) }), /7 chunk lines, 8 sentences/);
  const wrong = clone(chunkLines); wrong[1] = 'Every evening, he bakes bread and jam tarts.';
  assert.throws(() => buildSentences('K', orig, { chunkLines: wrong }), /line 2/);
});

// ---- words ----------------------------------------------------------------------
test('even word spread: contiguous, weighted by length, covers the whole sentence', () => {
  const t = spreadWords(['a', 'bbb', 'cc'], 10, 16);
  assert.deepEqual(t, [[10, 11], [11, 14], [14, 16]]);
  for (let i = 1; i < t.length; i++) assert.equal(t[i][0], t[i - 1][1]);
  assert.equal(spreadWords(['x'], 1, 2)[0][1], 2);
  assert.deepEqual(spreadWords([], 1, 2), []);
});

test('words: heard times are used only when the token sequence matches, else spread', () => {
  const s0 = usableSentences(orig)[0];
  const ok = wordTimes(s0, heard);
  assert.equal(ok.source, 'heard');
  assert.equal(ok.times.length, 8);
  assert.ok(ok.times.every(([a, b]) => a >= s0.start && b <= s0.end));
  const broken = clone(heard); broken[2].w = 'cat';
  assert.equal(wordTimes(s0, broken).source, 'spread');
  assert.equal(wordTimes(s0, null).source, 'spread');
  const s1 = usableSentences(orig)[1];
  assert.equal(wordTimes(s1, heard).source, 'spread', 'no heard words in range');
});

test('buildSentences: times on the 100% timeline relative to t0, chunks cover each sentence', () => {
  const b = buildSentences('L1_Zzz_01', orig, { heard, chunkLines });
  assert.equal(b.t0, 2.75);
  assert.equal(b.sentences.length, 8);
  const s = b.sentences[0];
  assert.equal(s.s, 0.17);
  assert.equal(s.si, 0);
  assert.deepEqual(s.chunks.map((c) => c.text), ['A purple fox', 'lives in', 'a tiny house.']);
  assert.equal(s.chunks[0].s, 0.25);
  assert.equal(s.chunks[2].e, 2.75);
  assert.deepEqual(s.words[0].slice(0, 1), ['A']);
  for (const sent of b.sentences) {
    assert.equal(sent.chunks.map((c) => c.text).join(' '), sent.words.map((w) => w[0]).join(' '));
    assert.ok(sent.chunks.every((c) => c.s <= c.e));
  }
  assert.equal(b.wordSources[0], 'heard');
  assert.equal(b.wordSources[1], 'spread');
  const auto = buildSentences('L1_Zzz_01', orig);
  assert.deepEqual(auto.sentences[1].chunks.map((c) => c.text.split(' ').length), [2, 3, 3]);
});

// ---- ffmpeg argument lists --------------------------------------------------------
test('ffmpeg argument lists', () => {
  assert.deepEqual(ffmpegAudioArgs('/m/a.mp3', 2.75, 29, '/o/a100.mp3'),
    ['-v', 'error', '-y', '-ss', '2.750', '-to', '29.000', '-i', '/m/a.mp3', '-ac', '1', '-ar', '44100', '-b:a', '80k', '/o/a100.mp3']);
  assert.deepEqual(ffmpegAudioArgs('/m/a.mp3', 2.75, 29, '/o/a85.mp3', { slow: true }),
    ['-v', 'error', '-y', '-ss', '2.750', '-to', '29.000', '-i', '/m/a.mp3', '-ac', '1', '-ar', '44100', '-filter:a', 'atempo=0.85', '-b:a', '80k', '/o/a85.mp3']);
  assert.deepEqual(ffmpegPictureArgs('/m/p.png', '/o/pic.jpg'), ['-v', 'error', '-y', '-i', '/m/p.png', '-vf', 'scale=1600:-2', '-q:v', '5', '/o/pic.jpg']);
});

// ---- LLM ---------------------------------------------------------------------------
function storyFor(extra = null) {
  const built = buildSentences('L1_Zzz_01', orig, { chunkLines });
  return { schema_version: 1, key: 'L1_Zzz_01', title: src.title, level: 1, month: 'Zzzember', num: 1, slow: 0.85, sentences: built.sentences, extra };
}

test('LLM reply parsing: plain, fenced, wrapped in prose, and garbage', () => {
  const body = JSON.stringify({ quiz: games.quiz, fix: games.fix });
  assert.equal(parseLlmReply(body).quiz.length, 10);
  assert.equal(parseLlmReply('```json\n' + body + '\n```').fix.length, 2);
  assert.equal(parseLlmReply('Here you go: ' + body + ' Enjoy!').quiz.length, 10);
  assert.throws(() => parseLlmReply('no json here'), /no JSON/);
  assert.throws(() => parseLlmReply('{"quiz": []}'), /needs/);
  assert.throws(() => parseLlmReply('{bad json}'));
});

test('LLM draft: valid on the first call = ONE call', async () => {
  const calls = [];
  const r = await draftQuestions(storyFor(), async (m) => { calls.push(m); return JSON.stringify(games); });
  assert.equal(calls.length, 1);
  assert.equal(r.calls, 1);
  assert.equal(r.extra.quiz.length, 10);
  assert.match(calls[0][0].content, /Use ONLY the story below/);
});

test('LLM draft: an invalid reply gets exactly one repair retry that carries the errors', async () => {
  const bad = clone(games); bad.quiz = bad.quiz.slice(0, 4);
  const seen = [];
  const replies = [JSON.stringify(bad), JSON.stringify(games)];
  const r = await draftQuestions(storyFor(), async (m) => { seen.push(m.length); return replies.shift(); });
  assert.equal(r.calls, 2);
  assert.deepEqual(seen, [1, 3]);
  assert.equal(r.extra.quiz.length, 10);
});

test('LLM draft: still invalid after the retry = skip with the errors; never a third call; unparsable also retried once', async () => {
  const bad = clone(games); bad.quiz = bad.quiz.slice(0, 4);
  let n = 0;
  const r = await draftQuestions(storyFor(), async () => { n++; return JSON.stringify(bad); });
  assert.equal(n, 2);
  assert.equal(r.extra, undefined);
  assert.ok(r.errors.some((e) => e.item === 'quiz'));
  let m = 0;
  const g = await draftQuestions(storyFor(), async () => { m++; return 'sorry, no'; });
  assert.equal(m, 2);
  assert.equal(g.errors[0].item, 'reply');
  const t = await draftQuestions(storyFor(), async () => { throw new Error('HTTP 500'); });
  assert.equal(t.calls, 1);
  assert.equal(t.errors[0].item, 'llm');
});

test('cost estimate stays under the per-story cap for a normal story', () => {
  const est = estimateCostUsd(buildPrompt(storyFor()));
  assert.ok(est > 0 && est < COST_CAP_STORY_USD, String(est));
  assert.equal(COST_CAP_STORY_USD, 0.05);
  assert.equal(COST_CAP_RUN_USD, 2);
});

// ---- main: dry run on made-up files ---------------------------------------------------
function workspace({ withMedia = true, withGames = true, withKey = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'osad-prep-'));
  const video = join(root, 'ws', '_build_video');
  mkdirSync(join(video, 'orig'), { recursive: true });
  mkdirSync(join(video, 'sources'), { recursive: true });
  writeFileSync(join(video, 'orig', 'L1_Zzz_01.json'), JSON.stringify(orig));
  writeFileSync(join(video, 'sources', 'L1_Zzz_01.json'), JSON.stringify(src));
  writeFileSync(join(root, 'pack.json'), JSON.stringify([{ key: 'L1_Zzz_01', level: 1, month: 'Zzz' }]));
  const media = join(root, 'media');
  if (withMedia) {
    mkdirSync(join(media, 'LEVEL 1 - TEST', 'book 01 - zzz'), { recursive: true });
    writeFileSync(join(media, 'LEVEL 1 - TEST', 'book 01 - zzz', 'DAY 01 - FOX.MP3'), 'x');
    mkdirSync(join(media, 'pictures'), { recursive: true });
    writeFileSync(join(media, 'pictures', 'zzz_story_01_fox.png'), 'x');
  } else mkdirSync(media, { recursive: true });
  const content = join(root, 'content');
  mkdirSync(join(content, 'games'), { recursive: true });
  mkdirSync(join(content, 'chunks'), { recursive: true });
  if (withGames) writeFileSync(join(content, 'games', 'L1_Zzz_01.json'), JSON.stringify(games));
  writeFileSync(join(content, 'chunks', 'L1_Zzz_01.txt'), fxText('chunks.txt'));
  const out = join(root, 'out');
  const argv = ['--pack', join(root, 'pack.json'), '--workspace', join(root, 'ws'), '--media', media, '--content', content, '--out', out, ...(withKey ? ['--keys', 'L1_Zzz_01'] : [])];
  return { root, out, argv, media };
}

test('dry run: writes the draft locally, runs ffmpeg only, prints the put plan, writes nothing to R2, never puts data.json', async () => {
  const w = workspace();
  const logs = []; const runs = [];
  const { summary, plans } = await main([...w.argv, '--no-llm', '--upload'], { log: (l) => logs.push(l), run: (cmd, args) => runs.push([cmd, args]) });
  assert.deepEqual(runs.map((r) => r[0]), ['ffmpeg', 'ffmpeg', 'ffmpeg'], 'no wrangler/npx call without --apply');
  assert.ok(runs[1][1].includes('atempo=0.85'));
  assert.ok(runs[0][1].some((a) => /DAY 01 - FOX\.MP3$/.test(a)), 'case-insensitive mapping found the file');
  const draft = JSON.parse(readFileSync(join(w.out, 'L1_Zzz_01', 'draft.json'), 'utf8'));
  assert.equal(draft.status, 'draft');
  assert.equal(draft.source, 'imported');
  assert.equal(draft.month, 'Zzzember');
  assert.equal(validateGamePack(draft).ok, true);
  assert.deepEqual(readdirSync(join(w.out, 'L1_Zzz_01')), ['draft.json'], 'ffmpeg was stubbed, data.json never created');
  assert.equal(summary[0].quiz, 10);
  assert.deepEqual(plans.map((p) => p.r2_key), ['osad/games/L1_Zzz_01/draft.json', 'osad/games/L1_Zzz_01/a100.mp3', 'osad/games/L1_Zzz_01/a85.mp3', 'osad/games/L1_Zzz_01/pic.jpg']);
  assert.ok(!plans.some((p) => /data\.json/.test(p.r2_key)));
  assert.ok(logs.some((l) => /dry run: nothing is written/.test(l)));
  assert.ok(logs.some((l) => /Dry run\. Nothing was written to R2/.test(l)));
});

test('--apply without --bucket refuses before doing any work; --apply without --upload refuses', async () => {
  const w = workspace();
  const runs = [];
  await assert.rejects(main([...w.argv, '--upload', '--apply'], { log: () => {}, run: (...a) => runs.push(a) }), /--apply requires --bucket/);
  await assert.rejects(main([...w.argv, '--apply', '--bucket', 'b'], { log: () => {}, run: (...a) => runs.push(a) }), /--apply requires --upload/);
  assert.equal(runs.length, 0);
  assert.equal(existsSync(join(w.out, 'L1_Zzz_01')), false);
});

test('--apply with a bucket runs wrangler once per planned file and never for data.json', async () => {
  const w = workspace();
  const runs = [];
  const checked = [];
  await main([...w.argv, '--no-llm', '--upload', '--apply', '--bucket', 'test-bucket'], { log: () => {}, run: (cmd, args) => runs.push([cmd, args]), dataExists: (bucket, key) => { checked.push([bucket, key]); return false; } });
  assert.deepEqual(checked, [['test-bucket', 'L1_Zzz_01']], 'the approved data.json is looked up once per story');
  const wr = runs.filter((r) => r[0] === 'npx');
  assert.equal(wr.length, 4);
  assert.deepEqual(wr[0][1].slice(0, 5), ['wrangler', 'r2', 'object', 'put', 'test-bucket/osad/games/L1_Zzz_01/draft.json']);
  assert.ok(wr.every((r) => r[1].includes('--remote') && !r[1].join(' ').includes('data.json')));
});

// S-2 follow-up 3 (R2L-OSAD-HOMEWORK-PATH): an approved pack is Phương's work.
test('--apply refuses a story whose approved data.json exists; nothing is put', async () => {
  const w = workspace();
  const runs = [];
  await assert.rejects(
    main([...w.argv, '--no-llm', '--upload', '--apply', '--bucket', 'test-bucket'], { log: () => {}, run: (cmd, args) => runs.push([cmd, args]), dataExists: () => true }),
    /refusing --apply: L1_Zzz_01 already has an approved data\.json.*--replace-approved/,
  );
  assert.equal(runs.filter((r) => r[0] === 'npx').length, 0, 'no wrangler put ran');
});

test('--apply --replace-approved goes ahead over an approved story, still never putting data.json', async () => {
  const w = workspace();
  const runs = [];
  let asked = 0;
  await main([...w.argv, '--no-llm', '--upload', '--apply', '--replace-approved', '--bucket', 'test-bucket'], { log: () => {}, run: (cmd, args) => runs.push([cmd, args]), dataExists: () => { asked += 1; return true; } });
  assert.equal(asked, 0, 'the flag skips the lookup');
  const wr = runs.filter((r) => r[0] === 'npx');
  assert.equal(wr.length, 4);
  assert.ok(wr.every((r) => !r[1].join(' ').includes('data.json')));
});

test('a dry run (--upload without --apply) never looks at the bucket', async () => {
  const w = workspace();
  await main([...w.argv, '--no-llm', '--upload'], { log: () => {}, run: () => {}, dataExists: () => { throw new Error('must not be called'); } });
});

test('missing media: the story is skipped with the exact path and the batch carries on', async () => {
  const w = workspace({ withMedia: false });
  const logs = []; const runs = [];
  const { summary } = await main([...w.argv, '--no-llm'], { log: (l) => logs.push(l), run: (...a) => runs.push(a) });
  assert.match(logs[0], /^SKIP L1_Zzz_01: file not found: .*Day 01 - Fox\.mp3/);
  assert.match(logs[0], /Zzz_Story_01_Fox\.png/);
  assert.equal(summary[0].skipped, 'missing file');
  assert.equal(runs.length, 0);
});

test('no imported questions and --no-llm is a skip; the LLM path prints its estimate first and records the cost', async () => {
  const w = workspace({ withGames: false });
  const logs = [];
  const r = await main([...w.argv, '--no-llm'], { log: (l) => logs.push(l), run: () => {} });
  assert.equal(r.summary[0].skipped, 'no questions');
  const calls = [];
  const order = [];
  const r2 = await main(w.argv, {
    log: (l) => order.push(`log:${l}`), run: () => {},
    llmFor: (model) => async () => { order.push(`call:${model}`); calls.push(model); return JSON.stringify(games); },
  });
  assert.equal(calls.length, 1);
  assert.match(order[0], /^log:L1_Zzz_01: estimated LLM/);
  assert.equal(order[1].startsWith('call:'), true, 'estimate is printed before the call');
  assert.equal(r2.summary[0].source, 'llm');
  assert.ok(r2.summary[0].cost > 0);
});

test('refuses to write inside the repo, and a bad flag is an error', async () => {
  const w = workspace();
  const argv = w.argv.map((a) => (a === w.out ? new URL('../', import.meta.url).pathname + 'x-out' : a));
  await assert.rejects(main(argv, { log: () => {}, run: () => {} }), /refusing to write inside the repo/);
  await assert.rejects(main([...w.argv, '--bogus'], { log: () => {} }), /unknown flag/);
});

test('plan helpers: wrangler arguments and the printed plan', () => {
  const plan = planPuts('L1_Zzz_01', '/o', { size: () => 5 });
  assert.equal(plan.length, 4);
  assert.deepEqual(wranglerArgs('b', plan[1]), ['wrangler', 'r2', 'object', 'put', 'b/osad/games/L1_Zzz_01/a100.mp3', '--file', '/o/L1_Zzz_01/a100.mp3', '--content-type', 'audio/mpeg', '--remote']);
  assert.match(formatPuts(plan, { apply: false }), /dry run: nothing is written/);
});
