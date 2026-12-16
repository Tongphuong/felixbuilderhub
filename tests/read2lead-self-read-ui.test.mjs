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
  assert.match(libHtml, /Thử 2 lần chưa qua thì trạm sau vẫn mở\. Trạm đã qua thì con chơi lại bao nhiêu lần cũng được\./);
  for (const s of ['Which picture?', 'Boss Battle', 'Fix the Story', 'Chơi lại', 'Hôm nay con đã nhận đủ 200 💎. Con vẫn chơi và nghe tiếp được nhé!']) assert.ok(lib.includes(s), s);
  assert.doesNotMatch(lib, /Trạm|Thầy Felix|bài tập/, 'nothing about homework in the library script');
});

test('library: no new inline script and no import from src (standalone asset)', () => {
  assert.doesNotMatch(libHtml, /<script(?![^>]*\bsrc=)[^>]*>/, 'only external scripts');
  assert.equal((lib.match(/^import /gm) || []).length, 1, 'only the pdf.js import');
});

test('library: the finish button re-opens after a replay only when the new server answered; the old path is untouched', () => {
  assert.match(lib, /if\(selfOk&&finishDone&&!finishBusy&&realPlay\)\{finishDone=false;playedSincePay=0;finishOpen=false;/);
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
  assert.match(hw, /const SELF_GAMES = \['pic', 'boss', 'fix_mem', 'wake'\]/);
  assert.match(hw, /story_id: selfStory/); assert.doesNotMatch(hw.slice(hw.indexOf('async function selfPostPlay'), hw.indexOf('async function startSelf')), /task_id/);
});

test('games: homework paths keep their wording; self paths have their own', () => {
  assert.match(games, /'\/api\/read2lead-homework-pack\?code='/);
  assert.match(games, /a\.textContent = next \? 'Trạm tiếp →' : 'Đường truyện'/);
  assert.match(games, /'Chưa lưu được điểm\. Con bấm “Lưu lại” nhé\.'/);
  for (const s of ['Truyện này chưa có trò chơi. Con về truyện và nghe tiếp nhé!', 'Về truyện', 'Thử lại', 'Trạm tiếp →']) assert.ok(games.includes(s), s);
  assert.doesNotMatch(games.match(/MSG_NOT_READY_SELF[^;]*;/)[0] + games.match(/MSG_LIMIT_SELF[^;]*;/)[0], /Thầy|bài tập|Trạm/);
});

test('public page: lead, steps and removed promises', () => {
  assert.ok(home.includes('Read2Lead là góc đọc truyện tiếng Anh miễn phí, bổ trợ cho việc học tại nhà. Mỗi câu chuyện 3 bước:'));
  for (const s of ['<b>Nghe truyện</b><span>Con đọc và nghe truyện tiếng Anh.</span>', '<b>Vượt thử thách</b><span>Chọn tranh, đánh Boss, sửa truyện, rồi kể lại truyện.</span>', '<b>Nhận kim cương</b><span>Con chơi lại bao nhiêu lần cũng được.</span>']) assert.ok(home.includes(s), s);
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

test('round 2: a failed send makes "Thử lại" the yellow main button above the plain way out; homework mode never runs it', () => {
  assert.match(games, /const failLayout = \(fail: boolean\) => \{\s*if \(!X\.selfRead\) return;/);
  assert.match(games, /btns\.before\(retry\); retry\.className = 'hp-btn hp-btn--sun hp-btn--xl'/);
  assert.match(games, /\$\('hp-wnext'\)\.classList\.remove\('hp-btn--sun'\)/);
  assert.match(games, /failLayout\(true\); return; \}\s*failLayout\(false\);/, 'a good retry restores the normal pop-up');
});

test('round 2: "Truyện hôm nay" prefers stories with games when the ready list is there; an assigned story still wins', () => {
  assert.match(lib, /selfOk&&selfReady\.size\?pick\(catalogue\.stories\.filter\(s=>selfReady\.has\(s\.id\)\)\):\[\]/);
  assert.match(lib, /if\(!pool\.length\)pool=pick\(catalogue\.stories\)/);
  assert.ok(lib.indexOf('const assigned=assignedTitle') < lib.indexOf('let pool=selfOk'), 'assigned story is checked first');
});

test('round 2: public hero has sign-up first only when the card is rendered; the form itself is untouched', () => {
  assert.match(home, /TURNSTILE_SITE_KEY\s*\? <div class="ph-jump ph-jumps" data-design="parents\.jump">/);
  assert.match(home, /r2l-btn-sun r2l-btn-w" href="#signup-card">Tạo mã miễn phí/);
  assert.match(home, /<a class="r2l-btn r2l-btn-w" href="#home-code">Nhập mã/);
  assert.match(home, /: <a class="r2l-btn r2l-btn-sun r2l-btn-w ph-jump" href="#home-code" data-design="parents\.jump">Nhập mã/, 'without the key: as today');
  assert.equal((home.match(/data-design="parents\.jump"/g) || []).length, 2, 'one per branch, one rendered');
});

test('round 2: page meta, gifts spacing and the 403 wording', () => {
  assert.match(read('src/pages/read2lead.astro'), /description="Read2Lead: nghe truyện tiếng Anh One Story a Day, vượt thử thách \(chọn tranh, đánh Boss, sửa truyện, kể lại truyện\) và nhận kim cương\. Miễn phí cho mọi bạn nhỏ\."/);
  assert.match(gifts, /id="gifts-closed-text" class="r2l-b-l" style="margin:0 0 20px"/);
  for (const f of ['read2lead-gifts-list', 'read2lead-gifts-redeem', 'read2lead-gift-goal']) {
    const src = read(`functions/api/${f}.js`);
    assert.ok(src.includes('Shop đổi quà chỉ dành cho học sinh lớp thầy Felix nhé.'), f); assert.doesNotMatch(src, /Quà thật chỉ/, f);
  }
});

const childHome = read('src/scripts/read2lead-child-home.ts');
const homeCss = read('src/styles/read2lead-home-island.css');
const libCss = read('src/styles/read2lead-book-library.css');

test('round 3: a public child (gifts closed, no homework, no lesson started) gets the library home, never the old lesson', () => {
  assert.match(childHome, /const giftsClosed = data\.gifts_open === false \|\| state\.gifts_open === false \|\| progress\.gifts_open === false;/);
  assert.match(childHome, /const publicHome = giftsClosed && !hwState && !started;/, 'a started lesson keeps "Đọc tiếp"');
  assert.match(childHome, /setHomeState\(hwState \|\| \(publicHome \? 'public'/);
  assert.match(childHome, /const pub = name === 'public';\s*\n\s*const empty = name === 'no-story' \|\| pub;/, 'library is the one button, map and duplicate links go');
  assert.match(childHome, /el\('home-zz'\)\.hidden = !empty \|\| pub;/, 'the companion stays awake');
  assert.match(childHome, /'Mình nghe truyện nhé!'/);
  assert.match(childHome, /'Hôm nay mình nghe truyện nhé!'/);
  assert.match(childHome, /'Nghe truyện, vượt thử thách và nhận kim cương\.'/);
  assert.match(childHome, /giftsClosed \? 'Nghe hết' : 'Nộp bài tập hoặc nghe hết'/);
  assert.match(home, /<span id="home-cal-lead">Nộp bài tập hoặc nghe hết<\/span> 1 truyện để mở 1 cửa/, 'a class child keeps today\'s sentence');
  assert.match(home, /<a id="home-library"[^>]*>Mở thư viện/);
  // the class child path is unchanged: the same ternary chain still ends in the old states
  assert.match(childHome, /: noWork \? 'no-story' : homeState\)/);
  assert.match(childHome, /const noWork = !hwState && !publicHome && retired;/);
});

test('round 3: the shop link and the diamonds wording follow gifts_open', () => {
  assert.match(kid, /\$\{giftsClosed \? '' : `<a class="fx-btn fx-btn--ghost" href="\/read2lead\/gifts\?code=/);
  assert.match(kid, /Dùng để trang trí quái vật\$\{giftsClosed \? '' : ' & vào shop đổi quà'\}/);
  assert.match(parent, /dùng để trang trí quái vật\$\{giftsClosed\(data\) \? '' : ' & vào shop đổi quà'\}/);
  assert.ok(!/<a[^>]*>🎁 Shop đổi quà<\/a><\/nav>`;/.test(kid), 'no bare shop link left');
});

test('round 3: failed self-reading send hides "Chơi lại", and a late reply cannot write into a newer win', () => {
  assert.match(games, /\$\('hp-wagain'\)\.hidden = fail;/);
  assert.match(games, /const mine = \+\+winSeq;/);
  assert.match(games, /X\.setWallet\(resp\.diamonds\);[\s\S]*?if \(mine !== winSeq\) return;/);
  assert.match(games, /\$\('hp-win'\)\.hidden = true; winSeq\+\+;/, 'leaving the pop-up retires its send');
  // the hiding sits after the homework early return, so homework mode keeps its buttons
  assert.ok(games.indexOf("if (!X.selfRead) return;") < games.indexOf("$('hp-wagain').hidden = fail;"));
});

test('round 3: a paid story re-arms only after about 70% of real play (timeupdate steps under 2 s)', () => {
  assert.match(lib, /REPLAY_SHARE=0\.7/);
  assert.match(lib, /d>0&&d<2\)playedSincePay\+=d/);
  assert.match(lib, /playedSincePay>=audio\.duration\*REPLAY_SHARE/);
  assert.match(lib, /!Number\.isFinite\(audio\.duration\)\|\|!\(audio\.duration>0\)\|\|/, 'unknown duration re-arms as before');
  assert.match(lib, /if\(selfOk&&finishDone&&!finishBusy&&realPlay\)/, 'only the replay is gated; the first listen is not');
  assert.match(lib, /finishDone=true;finishBusy=false;playedSincePay=0;/, 'a payment resets the count');
  // a dragged slider produces big jumps: the step rule drops them
  const add = (t, last, total) => { const d = t - last; return d > 0 && d < 2 ? total + d : total; };
  assert.equal(add(100, 3, 5), 5);
  assert.equal(add(3.5, 3, 5), 5.5);
});

test('round 3: no focus box on the script-focused story title; real controls keep theirs', () => {
  assert.match(libCss, /#story-title:focus,#story-title:focus-visible\{outline:none\}/);
});

test('round 3: phone bubble wraps at every width; start page and send-failure copy', () => {
  assert.ok(!/@media \(max-width: 389px\) \{ \.rh__bubble--phone/.test(homeCss));
  assert.match(homeCss, /\.rh__bubble--phone \{ white-space: normal; width: 150px;/);
  assert.match(read('src/pages/r2l/start.astro'), /description="Con nghe truyện tiếng Anh và chơi trò chơi\."/);
  assert.match(hw, /'Chưa mở được bài tập'\), error\?\.vi/);
});

test('round 3: pdf.js reads small pieces (at most 64 KB) so a story opens fast on a phone', () => {
  const m = lib.match(/rangeChunkSize:(\d+)/);
  assert.ok(m && Number(m[1]) <= 65536, 'rangeChunkSize ' + (m && m[1]));
});

test('round 4: the public home shows the landscape picture, not the dashed no-story tile', () => {
  assert.match(childHome, /el\('home-nostory-tile'\)\.hidden = !empty \|\| pub;/);
  assert.match(childHome, /el\('home-cover'\)\.hidden = empty && !pub;/);
});

test('round 4: "Chơi lại" waits for the reply in self-reading; a late reply still updates the wallet but never the pop-up', () => {
  assert.match(games, /if \(X\.selfRead\) \$\('hp-wagain'\)\.hidden = true;\s*\n\s*const resp = await X\.postPlay\(body\);/);
  const i = games.indexOf('const resp = await X.postPlay(body);');
  const wallet = games.indexOf("X.setWallet(resp.diamonds)", i), stale = games.indexOf('if (mine !== winSeq) return;', i);
  assert.ok(wallet > i && wallet < stale, 'the wallet is updated before the stale check');
  assert.equal(games.split('X.setWallet(resp.diamonds)').length - 1, 1, 'and only once');
});

test('round 4: a public child with finished stories reads only "Con đã đọc n truyện."', () => {
  assert.match(childHome, /\$\{resting \|\| publicHome \? '' : ' Mình tiếp tục từng bước nhé!'\}/);
});

test('R2L-XMAS-STORY-TITLE: the story heading moves under the sky only in the Christmas look', () => {
  const rules = libCss.split('\n').filter(l => /R2L-XMAS-STORY-TITLE|#reader:not\(\[hidden\]\)\) \.night|\[data-season="christmas"\] #reader\{/.test(l));
  assert.ok(rules.some(l => /\[data-season="christmas"\] #reader\{margin-top:10px\}/.test(l)), 'phones: heading starts below the snow curve');
  const sky = rules.filter(l => /\.night\{height:/.test(l));
  assert.equal(sky.length, 2, 'one shorter sky for tablets, one for desktop');
  for (const l of sky) assert.match(l, /^@media\(min-width:\d+px\)\{\[data-season="christmas"\] body:has\(#reader:not\(\[hidden\]\)\) \.night\{height:\d+px\}\}$/, 'scoped to Christmas and to an open story');
  assert.ok(!/\n(?!@media|\[data-season)[^\n]*body:has\(#reader/.test(libCss), 'nothing outside Christmas');
});

test('round 4: Christmas story path: the "Đường truyện" line and the note turn light, only in season', () => {
  const css = read('src/styles/r2l-season-christmas.css');
  assert.match(css, /html\[data-season="christmas"\] \.hw\[data-state="path"\] \.hp-line \.hp-d[^{]*\.hp-note \{ color: #FFF8E7; \}/);
  assert.ok(!/\.hp-note/.test(read('src/styles/osad-homework.css').replace(/^\.hp-note.*$/m, '')), 'the plain look is untouched');
});
