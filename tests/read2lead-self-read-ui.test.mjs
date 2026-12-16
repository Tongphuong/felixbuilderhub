// R2L-SELF-READ lane U: the screens of library self-reading. Source-level + pure-helper checks (hand-rolled, no jsdom, AGENTS.md section 7);
// the real behaviour is in scripts/osad/self-read-e2e.mjs. All titles/ids here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { selfReadText } from '../src/lib/osad-board-view.mjs';

const read = p => readFileSync(p, 'utf8');
const lib = read('src/scripts/read2lead-book-library.mjs');
const libHtml = read('src/pages/read2lead/library.html');
const hw = read('src/scripts/read2lead-homework.ts');
const games = read('src/scripts/osad-homework-games.ts');
const gifts = read('src/pages/read2lead/gifts.astro');
const giftUx = read('src/lib/gift-ux.ts');
const home = read('src/components/Read2LeadChildHome.astro');
const header = read('src/components/Header.astro');
const kid = read('src/pages/ho-so/ho-so-kid-view.ts');
const parent = read('src/pages/ho-so/ho-so-parent-view.ts');
const board = read('src/scripts/osad-board.ts');

test('library: self-stories is optional, guarded, and every failure leaves selfOk false (today\'s library)', () => {
  assert.match(lib, /\/api\/read2lead-self-stories\?code=/);
  assert.match(lib, /if\(!r\.ok\)return;/, 'a 404/500 returns without state');
  assert.match(lib, /j\.ok!==true\|\|!Array\.isArray\(j\.ready\)/, 'an unexpected body is ignored');
  assert.match(lib, /catch\{selfOk=false;/);
  assert.match(lib, /if\(selfOk&&selfReady\.size\)rest=/, 'ready first only when the server answered');
  assert.match(lib, /Có trò chơi/);
});

test('library: card text and the exact limit sentence', () => {
  assert.match(libHtml, /Chơi với truyện này/);
  for (const s of ['Which picture?', 'Boss Battle', 'Fix the Story', 'Chơi lại', 'từ tự đọc.', 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!']) assert.ok(lib.includes(s), s);
  assert.doesNotMatch(lib, /Trạm|Thầy Felix|bài tập/, 'nothing about homework in the library script');
});

test('library: no new inline script and no import from src (standalone asset)', () => {
  assert.doesNotMatch(libHtml, /<script(?![^>]*\bsrc=)[^>]*>/, 'only external scripts');
  assert.equal((lib.match(/^import /gm) || []).length, 1, 'only the pdf.js import');
});

test('library: the finish button re-opens after a replay only when the new server answered; the old path is untouched', () => {
  assert.match(lib, /if\(selfOk&&finishDone&&!finishBusy\)\{finishDone=false;finishOpen=false;/);
  assert.match(lib, /else if\(body\.already_completed&&!paid\)parts\.push\('Con đã nhận thưởng truyện này rồi\. Giỏi lắm!'\)/);
});

test('library: the code the page opened with is kept for the game link (updateUrl clears the query)', () => {
  assert.match(lib, /let bootCode=/);
  assert.match(lib, /if\(bootCode\)q\.set\('code',bootCode\)/);
  assert.match(lib, /u\.search='';if\(selected\)u\.searchParams\.set\('story'/, 'coming back opens ?story=');
});

test('homework page: ?task= output is unchanged; ?story= is a separate path that builds its own ctx', () => {
  assert.match(hw, /return '\/read2lead\/homework' \+ \(text \? '\?' \+ text : ''\)/, 'pageUrl for homework untouched');
  assert.match(hw, /const assetUrl = \(task: string, name: string\) => '\/api\/read2lead-homework-asset\?code='/);
  assert.match(hw, /selfStory = !taskId \? params\.get\('story'\)/, 'task wins over story');
  assert.match(hw, /\/api\/read2lead-self-play/); assert.match(hw, /\/api\/read2lead-self-pack/); assert.match(hw, /\/api\/read2lead-self-asset/);
  assert.match(hw, /const SELF_GAMES = \['pic', 'boss', 'fix_mem'\]/);
  assert.match(hw, /story_id: selfStory/); assert.doesNotMatch(hw.slice(hw.indexOf('async function selfPostPlay'), hw.indexOf('async function startSelf')), /task_id/);
});

test('games: homework paths keep their wording; self paths have their own', () => {
  assert.match(games, /'\/api\/read2lead-homework-pack\?code='/);
  assert.match(games, /a\.textContent = next \? 'Trạm tiếp →' : 'Đường truyện'/);
  assert.match(games, /'Chưa lưu được điểm\. Con bấm “Lưu lại” nhé\.'/);
  for (const s of ['Truyện này chưa có trò chơi. Con về truyện và nghe tiếp nhé!', 'Về truyện', 'Thử lại', 'Trò tiếp →']) assert.ok(games.includes(s), s);
  assert.doesNotMatch(games.match(/MSG_NOT_READY_SELF[^;]*;/)[0] + games.match(/MSG_LIMIT_SELF[^;]*;/)[0], /Thầy|bài tập|Trạm/);
});

test('public page: lead, steps and removed promises', () => {
  assert.ok(home.includes('Read2Lead là góc đọc truyện tiếng Anh miễn phí, bổ trợ cho việc học tại nhà. Mỗi câu chuyện 3 bước:'));
  for (const s of ['<b>Nghe truyện</b><span>Con đọc và nghe truyện tiếng Anh.</span>', '<b>Chơi 3 trò chơi</b><span>Chọn tranh, đánh Boss, sửa truyện.</span>', '<b>Nhận kim cương</b><span>Con chơi lại bao nhiêu lần cũng được.</span>']) assert.ok(home.includes(s), s);
  const entry = home.slice(home.indexOf('<section id="home-entry"'), home.indexOf('<section id="home-error"'));
  assert.doesNotMatch(entry, /Trả lời Minny|Kể qua tranh|luyện nói/);
  for (const s of ['Tên con sẽ hiện trên bảng xếp hạng công khai.', 'Read2Lead miễn phí cho mọi bạn nhỏ. Nếu ba mẹ thấy hữu ích, có thể ủng hộ để duy trì trang.', 'MB Bank · 0396868675']) assert.ok(home.includes(s), s + ' word for word');
});

test('gifts: gifts_open false hides every link; a missing value means open; the gifts page shows the closed state', () => {
  assert.match(header, /data\?\.gifts_open === false/); assert.match(header, /link\.hidden = closed/);
  assert.match(kid, /gifts_open === false/); assert.match(kid, /if \(!giftsClosed\) void loadGiftGoalCard/);
  assert.match(parent, /function giftsClosed/); assert.match(parent, /\$\{giftsClosed\(data\) \? '' :/);
  assert.match(giftUx, /error === 'gifts_not_open'/); assert.doesNotMatch(giftUx.slice(giftUx.indexOf("'gifts_not_open'")), /'Quà thật/, 'the sentence is the server message; no literal in the client (final-ui rule)'); assert.match(giftUx, /Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé\./);
  assert.match(gifts, /id="gifts-closed"/); assert.match(gifts, /id="gifts-closed-home"/);
  assert.doesNotMatch(gifts, /Quà thật/, 'Phương 2026-10-19: no "Quà thật" in the page markup (the sentence comes from the server / gift-ux)');
});

test('board: "Tự đọc: n truyện", a missing or damaged count reads 0', () => {
  assert.equal(selfReadText(4), 'Tự đọc: 4 truyện');
  for (const v of [undefined, null, 'x', -3, NaN]) assert.equal(selfReadText(v), 'Tự đọc: 0 truyện');
  assert.match(board, /selfReadText\(r\.self_read\)/);
});
