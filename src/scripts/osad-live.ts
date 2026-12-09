// R2L-OSAD-GAMES lane U: Live mode (/admin/live). A team game for the class TV: teacher-paced, no kid devices.
// Nothing is saved about any child. The game state lives only in this tab (sessionStorage, every access in try/catch).
// Game rules are in src/lib/osad-games/engine.mjs, sound in audio.mjs. Everything after Start works with no network:
// the pack JSON, both recordings (decoded) and the picture (a blob URL) are fully loaded before Start is enabled.
import {
  SURPRISE_INFO, buildUnits, unitIndexOf, panelCount, panelPosition, shuffleSeeded, mixSeed, answerOrder, tileBoard, nextTurn, applyAward,
  applySurprise, surpriseNote, fixModel, fixRender, fixMarkFound, fixErrIn, echoGap, podium, winnerTitle, missedList,
} from '../lib/osad-games/engine.mjs';
import { createAudio } from '../lib/osad-games/audio.mjs';

const API = '/api/admin/osad-games';
const STORE_KEY = 'osad-live-v1';
const TEAMS = [{ name: 'Sun', icon: '☀' }, { name: 'Sky', icon: '☁' }, { name: 'Leaf', icon: '❦' }, { name: 'Berry', icon: '❤' }];
const ROUNDS = [
  null,
  { icon: '👂', title: 'Listen', vi: 'Nghe cả truyện, nhìn tranh' },
  { icon: '🖼️', title: 'Which picture?', vi: 'Nghe câu, chỉ đúng bức tranh' },
  { icon: '❓', title: 'Mystery tiles', vi: 'Mỗi đội chọn 1 ô, thảo luận rồi trả lời' },
  { icon: '🛑', title: 'Stop! Fix it', vi: 'Nghe kỹ: thấy chữ sai thì hô “Stop!”' },
  { icon: '🗣️', title: 'Echo', vi: 'Nghe xong, cả lớp nhắc lại thật to' },
  { icon: '📖', title: 'Retell relay', vi: 'Nhìn tranh, kể lại bằng lời của con' },
];
const MONTHS: Record<string, string> = { Jan: 'January', Feb: 'February', Mar: 'March', Apr: 'April', May: 'May', Jun: 'June', Jul: 'July', Aug: 'August', Sep: 'September', Oct: 'October', Nov: 'November', Dec: 'December' };
const MSG_PACK = 'Không tải được gói game của truyện này. Bấm Thử lại.';
const MSG_LOAD = 'Không tải được tiếng của truyện. Bấm Thử lại.';

const app = document.getElementById('app') as HTMLElement;
const audio = createAudio({ win: window });
const win = window as any;

// ---------- storage: never throws ----------
let mem: string | null = null;
const storeGet = (): string | null => { try { return window.sessionStorage.getItem(STORE_KEY); } catch (e) { return mem; } };
const storeSet = (v: string) => { mem = v; try { window.sessionStorage.setItem(STORE_KEY, v); } catch (e) { /* blocked: the in-memory copy is enough for this page load */ } };
const storeClear = () => { mem = null; try { window.sessionStorage.removeItem(STORE_KEY); } catch (e) { /* blocked */ } };

// ---------- state ----------
let G: any = null; // the running game (saved)
const SU: any = { // setup screen
  stories: [], classes: [], classId: '', sel: '', teamsN: 4, names: TEAMS.map(t => t.name), opts: { surprises: true, timer: false },
  listState: 'loading', load: { state: 'idle', step: 0, total: 4 }, token: 0, error: '',
};
const T: any = { pack: null, picUrl: '', units: [], np: 5, timer: 0, bump: -1, resume: false, resumeErr: '' };

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const sent = (i: number) => T.pack.sentences[i];
const quiz = () => T.pack.extra.quiz;
const clearT = () => { clearTimeout(T.timer); T.timer = 0; };
const stopAll = () => { audio.stop(); clearT(); };
const persist = () => { if (G) storeSet(JSON.stringify(G)); };

win.__state = () => ({
  stage: G ? G.stage : 'setup', round: G ? G.round : 0, scores: G ? [...G.scores] : [], teams: G ? [...G.names] : SU.names.slice(0, SU.teamsN),
  turn: G ? G.turn : 0, tilesUsed: G ? [...G.tilesUsed] : [], found: foundNow(), listened: G ? G.listened : 0, ready: SU.load.state === 'ready',
});
function foundNow() {
  const m = G && G.r4 && G.r4.models && G.r4.models[G.r4.set];
  return m ? m.found : 0;
}

// ---------- html helpers ----------
const teamChip = (i: number, extra = '') => `<span class="team t${i + 1}${extra}"><i>${TEAMS[i].icon}</i>${esc(G.names[i])}<span class="pts">${G.scores[i]}</span></span>`;
function bar(r: number) {
  const d = ROUNDS[r] as any;
  const chips = G.names.map((_: string, i: number) => teamChip(i, ((G.round === 3 || G.round === 6) && G.turn === i ? ' turn' : '') + (T.bump === i ? ' bump' : ''))).join('');
  return `<div class="bar"><div class="round"><span class="no">${d.icon}</span><div><b>Round ${r} · ${d.title}</b><small>${d.vi}</small></div></div><span class="grow"></span><div class="teams" id="teams">${chips}</div></div>`;
}
const teamBtn = (i: number, act: string, picked = false) => `<button class="btn tm t${i + 1}${picked ? ' pick' : ''}" data-act="${act}" data-t="${i}"><i>${TEAMS[i].icon}</i>${esc(G.names[i])} <span class="key">${i + 1}</span></button>`;
const teamBtns = (act: string, skip: number[] = [], picked = -1) => G.names.map((_: string, i: number) => (skip.includes(i) ? '' : teamBtn(i, act, picked === i))).join('');
const nextBtn = () => `<button class="btn sun" data-act="next-round">${G.round === 6 ? 'Finish' : 'Next round'} ▶</button>`;

function picBox(p: number) {
  const np = T.np, w = `calc((100% - 16px)/${np})`;
  const dim = (l: string, wd: string) => `<span class="dim" style="left:${l};width:${wd}"></span>`;
  const left = p > 0 ? dim('8px', `calc(${w}*${p})`) : '';
  const right = p < np - 1 ? dim(`calc(8px + ${w}*${p + 1})`, `calc(${w}*${np - p - 1})`) : '';
  const frame = `<span class="frame" style="left:calc(8px + ${w}*${p} - 4px);width:calc(${w} + 8px)"></span>`;
  return `<div class="picwrap"><div class="pic"><img src="${T.picUrl}" alt="${esc(T.pack.title)}">${left}${right}${frame}</div></div>`;
}
const panelTile = (p: number, label: string | number, cls = '') => {
  const np = T.np;
  return `<div class="tile2 ${cls}" style="--par:${16 / np}/9;background-image:url('${T.picUrl}');background-size:${np * 100}% 100%;background-position:${panelPosition(p, np)}% 50%"><b>${label}</b></div>`;
};
const dots = (cur: number, n: number) => `<div class="prog">${Array.from({ length: n }, (_, i) => `<i class="${i < cur ? 'd' : i === cur ? 'c' : ''}"></i>`).join('')}</div>`;
const chunksHtml = (s: any, cls: string) => {
  const chunks = Array.isArray(s.chunks) && s.chunks.length ? s.chunks : [{ text: s.text, s: s.s, e: s.e }];
  return chunks.map((c: any) => `<span class="ck ${cls}" data-s="${c.s}" data-e="${c.e}">${esc(c.text)}</span>`).join(' ');
};
function lightChunks(t: number) {
  app.querySelectorAll<HTMLElement>('#line .ck').forEach(el => {
    const s = +(el.dataset.s as string), e = +(el.dataset.e as string);
    el.className = 'ck ' + (t === -1 || t >= e ? 'done' : t >= s ? 'on' : 'todo');
  });
}
const speedBtns = () => `<span class="speed"><button class="${G.fast ? '' : 'on'}" data-act="speed" data-v="slow">Slow</button><button class="${G.fast ? 'on' : ''}" data-act="speed" data-v="fast">Normal</button></span>`;
const timerBar = (sec: number, force = false) => (G.opts.timer || force ? `<div class="tbox" aria-hidden="true"><i style="--dur:${sec}s"></i></div>` : '');

// ============================== SETUP ==============================

const monthName = (m: string) => MONTHS[m] || m || '';
const storyMeta = (s: any) => `Level ${s.level} · ${monthName(s.month)} · Story ${Number(s.num)}`;
function weekKeys(): string[] {
  const k = SU.classes.find((c: any) => c.id === SU.classId);
  const set = new Set<string>();
  ((k && k.students) || []).forEach((st: any) => (((st.homework && st.homework.tasks) || []) as any[]).forEach(t => { if (t && t.type === 'osad_video' && t.story_key) set.add(t.story_key); }));
  return [...set];
}

function renderSetup() {
  const week = weekKeys();
  const weekStories = SU.stories.filter((s: any) => week.includes(s.key));
  const older = SU.stories.filter((s: any) => !week.includes(s.key));
  const cls = SU.classes.length
    ? `<label class="sel-class">Lớp: <select id="classSel" aria-label="Chọn lớp">${SU.classes.map((c: any) => `<option value="${esc(c.id)}"${c.id === SU.classId ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
  const loadedCount = T.pack && SU.load.state === 'ready' ? T.pack.sentences.length : 0;
  const card = (s: any) => `<button class="story${s.key === SU.sel ? ' sel' : ''}" data-act="pick-story" data-key="${esc(s.key)}" aria-pressed="${s.key === SU.sel}"><img src="${API}/${esc(s.key)}/asset/pic.jpg" alt="" loading="lazy"><div><b>${esc(s.title)}</b><span>${storyMeta(s)}${s.key === SU.sel && loadedCount ? ` · ${loadedCount} sentences` : ''}</span></div><span class="chip">✓ Approved</span></button>`;
  let left = '';
  if (SU.listState === 'loading') left = '<p class="vi">Đang tải danh sách truyện…</p>';
  else if (SU.listState === 'error') left = `<p class="msg">Không tải được danh sách truyện.</p><button class="btn sun" data-act="retry-list">Thử lại</button>`;
  else if (!SU.stories.length) left = '<p class="msg">Chưa có truyện nào được duyệt. Vào “Game truyện” để duyệt trước.</p><a class="btn" href="/admin/osad-games">Mở Game truyện</a>';
  else {
    left = `<div class="label">This week for this class · Tuần này của lớp</div>${weekStories.length ? weekStories.map(card).join('') : '<p class="vi">Lớp này chưa có truyện tuần này. Chọn một truyện cũ bên dưới.</p>'}
      <div class="label" style="margin-top:4px">Review an older story · Ôn truyện cũ</div>
      <select id="oldSel" class="pick" aria-label="Ôn truyện cũ"><option value="">Chọn truyện…</option>${older.map((s: any) => `<option value="${esc(s.key)}"${s.key === SU.sel ? ' selected' : ''}>${esc(s.title)} · L${esc(s.level)} ${esc(s.month)} ${String(s.num).padStart(2, '0')}</option>`).join('')}</select>
      <p class="vi">Only stories you approved in “Game truyện” show here. · Chỉ hiện truyện thầy đã duyệt.</p>`;
  }
  const L = SU.load;
  let ready = '<span class="ready wait">Chọn một truyện để bắt đầu</span>';
  if (L.state === 'loading') ready = `<span class="ready wait">Đang tải tiếng và tranh… ${L.step}/${L.total}<span class="prog-bar"><i style="width:${Math.round((100 * L.step) / L.total)}%"></i></span></span>`;
  else if (L.state === 'ready') ready = '<span class="ready" id="ready">✓ Sounds and pictures loaded<br><span class="vi">Đã tải xong, mất mạng giữa giờ vẫn chơi được</span></span>';
  else if (L.state === 'error') ready = `<span class="ready err" role="alert">${esc(SU.error || MSG_LOAD)}</span><button class="btn" data-act="retry-load">Thử lại</button>`;
  const teamRows = Array.from({ length: SU.teamsN }, (_, i) => `<div class="teamrow"><i style="background:var(--t${i + 1})${i === 0 ? ';color:var(--ink)' : ''}">${TEAMS[i].icon}</i><label class="name">Team <input data-team="${i}" value="${esc(SU.names[i])}" maxlength="12" aria-label="Tên đội ${i + 1}"></label></div>`).join('');
  app.innerHTML = `<div class="tv">
    <div class="bar"><h1>Live class</h1><span class="tip" style="margin-left:6px">Lớp học trực tiếp · mở trên laptop, chiếu lên TV · học sinh không cần máy</span><span class="grow"></span><a class="btn ghost" href="/admin">← Admin</a>${cls}</div>
    <div class="wrap">
      <div class="card panel"><div class="h2">1 · Pick the story <span class="vi">· Chọn truyện</span></div>${left}</div>
      <div class="card panel"><div class="h2">2 · Teams <span class="vi">· Chia đội</span></div>
        <div class="count"><span class="vi" style="margin-right:4px">How many</span>${[2, 3, 4].map(n => `<button class="n${n === SU.teamsN ? ' on' : ''}" data-act="teams-n" data-n="${n}" aria-pressed="${n === SU.teamsN}">${n}</button>`).join('')}</div>
        ${teamRows}
        <div class="h2" style="margin-top:4px">3 · Options <span class="vi">· Tuỳ chọn</span></div>
        <div class="opts"><button class="opt" data-act="opt" data-o="surprises" role="switch" aria-checked="${SU.opts.surprises}">Surprise tiles · Ô bất ngờ<span class="sw${SU.opts.surprises ? ' on' : ''}"></span></button><button class="opt" data-act="opt" data-o="timer" role="switch" aria-checked="${SU.opts.timer}">Timer · Đồng hồ<span class="sw${SU.opts.timer ? ' on' : ''}"></span></button></div>
        <div class="rounds">${ROUNDS.slice(1).map((r: any, i) => `<span><b>✓</b> ${i + 1} ${r.title}</span>`).join('')}</div>
        <div class="go"><button class="btn sun" id="start" data-act="start"${L.state === 'ready' ? '' : ' disabled'}>Start ▶</button>${ready}</div>
      </div>
    </div></div>`;
}

async function fetchJson(url: string) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error('http_' + r.status);
  return r.json();
}

async function loadList() {
  SU.listState = 'loading';
  render();
  try {
    const [list, classes] = await Promise.all([fetchJson(API), fetchJson('/api/admin/classes').catch(() => null)]);
    SU.stories = (list.stories || []).filter((s: any) => s.status === 'approved');
    SU.classes = classes && classes.ok ? classes.classes || [] : [];
    SU.classId = SU.classes.length ? SU.classes[0].id : '';
    SU.listState = 'ok';
    if (!G) autoPick();
  } catch (e) {
    SU.listState = 'error';
  }
  if (!G) render();
}

function autoPick() {
  const week = weekKeys();
  const first = SU.stories.find((s: any) => week.includes(s.key)) || null;
  if (first && first.key !== SU.sel) loadStory(first.key);
  else render();
}

// Fully load one story: detail JSON, picture (decoded) and both recordings (decoded). Start stays disabled until then.
async function loadStory(key: string) {
  const token = ++SU.token;
  SU.sel = key;
  SU.load = { state: 'loading', step: 0, total: 4 };
  SU.error = '';
  if (!G) render(); else renderLoadingScreen();
  const step = () => { if (token === SU.token) { SU.load.step++; if (!G) updateLoadProgress(); } };
  try {
    const d = await fetchJson(`${API}/${encodeURIComponent(key)}`);
    const pack = d.approved;
    if (!pack || !Array.isArray(pack.sentences) || !pack.extra) throw new Error('bad_pack');
    step();
    const get = async (name: string) => {
      const r = await fetch(`${API}/${encodeURIComponent(key)}/asset/${name}`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('asset_' + name);
      const v = name === 'pic.jpg' ? await r.blob() : await r.arrayBuffer();
      step();
      return v;
    };
    const [pic, a100, a85] = await Promise.all([get('pic.jpg'), get('a100.mp3'), get('a85.mp3')]);
    await audio.load({ a100, a85 } as any, pack.slow || 0.85);
    const url = URL.createObjectURL(pic as Blob);
    const im = new Image();
    im.src = url;
    await im.decode();
    step();
    if (token !== SU.token) { URL.revokeObjectURL(url); return; }
    if (T.picUrl) URL.revokeObjectURL(T.picUrl);
    T.pack = pack; T.picUrl = url; T.units = buildUnits(pack.sentences); T.np = panelCount(pack.sentences);
    SU.load = { state: 'ready', step: 4, total: 4 };
  } catch (e) {
    if (token !== SU.token) return;
    SU.load = { state: 'error', step: 0, total: 4 };
    const em = (e as Error).message;
    SU.error = em === 'no_audio' ? 'Trình duyệt này không phát được tiếng. Hãy mở bằng Chrome.' : em === 'bad_pack' ? MSG_PACK : MSG_LOAD;
  }
  if (G) afterResumeLoad(); else render();
}
function updateLoadProgress() {
  const bar = app.querySelector<HTMLElement>('.prog-bar i');
  if (bar) bar.style.width = Math.round((100 * SU.load.step) / SU.load.total) + '%';
}

async function startGame() {
  if (SU.load.state !== 'ready') return;
  try { await audio.unlock(); } catch (e) { /* silent room: the game still runs */ }
  const n = SU.teamsN;
  G = {
    v: 1, stage: 'game', key: SU.sel, title: T.pack.title, n, names: SU.names.slice(0, n).map((x: string, i: number) => (x || '').trim() || TEAMS[i].name),
    opts: { ...SU.opts }, seed: (Date.now() % 900000) + 1, round: 0, scores: Array(n).fill(0), turn: 0, fast: false, hide: false, listened: 0,
    tilesUsed: [], tileRes: {}, rec: { quizWrong: {} },
  };
  enterRound(1);
}

// ============================== ROUNDS ==============================

function enterRound(r: number) {
  stopAll();
  G.round = r;
  if (r === 1) { G.r1 = { si: 0, state: 'pause' }; render(); T.timer = setTimeout(() => r1Play(0), 400); }
  else if (r === 2) {
    G.r2 = { queue: shuffleSeeded(T.units.map((_: any, i: number) => i), mixSeed(G.seed, 'r2queue', 0)), k: 0, awarded: -1, revealed: false };
    render(); T.timer = setTimeout(r2Play, 600);
  } else if (r === 3) { G.r3 = { open: null, phase: '', showAns: false, tried: [], retry: -1, note: '' }; render(); }
  else if (r === 4) { G.r4 = { set: 0, models: [fixModel(T.pack.sentences, T.pack.extra.fix[0]), null], si: 0, started: false, stopped: false, reading: false, finished: false, team: -1, wrong: [], msg: '' }; render(); T.timer = setTimeout(() => r4Read(0), 700); }
  else if (r === 5) { G.r5 = { si: 0, auto: true, phase: 'idle' }; render(); T.timer = setTimeout(() => r5Go(0), 500); }
  else if (r === 6) { G.r6 = { k: 0, done: false }; render(); }
}

function nextRound() {
  stopAll();
  if (G.round >= 6) { G.stage = 'end'; audio.tada(); render(); return; }
  enterRound(G.round + 1);
}

function renderRound() {
  const r = G.round;
  let html = bar(r);
  if (r === 1) html += r1Html(); else if (r === 2) html += r2Html(); else if (r === 3) html += r3Html();
  else if (r === 4) html += r4Html(); else if (r === 5) html += r5Html(); else html += r6Html();
  app.innerHTML = `<div class="tv">${html}</div>`;
  T.bump = -1;
}

// ---------- round 1: Listen ----------
function r1Html() {
  const si = G.r1.si, s = sent(si), n = T.pack.sentences.length, st = G.r1.state;
  const line = G.hide ? '<span class="todo">· · ·</span><small>Từ đang ẩn · Hide words</small>' : chunksHtml(s, st === 'play' ? 'todo' : 'done');
  const pbtn = st === 'play' ? '❚❚ Pause' : st === 'done' ? '↻ Play again' : '▶ Play';
  return `<div class="stage">${picBox(s.si)}<div class="card line" id="line">${line}</div>${dots(si, n)}</div>
    <div class="ctl"><button class="btn" data-act="prev" aria-label="Câu trước">⏮ <span class="key">←</span></button><button class="btn sun" data-act="pause">${pbtn} <span class="key">space</span></button><button class="btn" data-act="next" aria-label="Câu sau">⏭ <span class="key">→</span></button>
    ${speedBtns()}<button class="btn" data-act="hide" aria-pressed="${G.hide}">${G.hide ? 'Show words' : 'Hide words'}</button><span class="grow"></span><span class="tip">Listened ${G.listened}× today · Đã nghe ${G.listened} lần</span>${nextBtn()}</div>`;
}
function r1Play(si: number) {
  stopAll();
  const n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  G.r1.si = si; G.r1.state = 'play';
  render();
  const s = sent(si);
  audio.playSeg(s.s, s.e, G.fast, lightChunks, () => {
    if (si + 1 < n) T.timer = setTimeout(() => r1Play(si + 1), 250);
    else { G.listened++; G.r1.state = 'done'; render(); }
  });
}

// ---------- round 2: Which picture? ----------
const r2Unit = () => T.units[G.r2.queue[G.r2.k]];
const r2Panels = () => shuffleSeeded(Array.from({ length: T.np }, (_, i) => i), mixSeed(G.seed, 'r2panels', G.r2.k));
function r2Html() {
  const R = G.r2, u = r2Unit(), panels = r2Panels(), total = R.queue.length;
  const tiles = panels.map((p: number, i: number) => panelTile(p, i + 1, R.revealed ? (p === u.si ? 'right' : 'faded') : '')).join('');
  const right = panels.indexOf(u.si) + 1;
  const line = R.revealed ? `<span class="turn-say">✓ Picture ${right}</span>${esc(u.text)}` : `Which picture? <span class="vi">(${R.k + 1} / ${total}) · Bức tranh nào?</span>`;
  const last = R.k >= total - 1;
  return `<div class="stage"><div class="panels" style="--np:${T.np}">${tiles}</div><div class="card line" id="line" style="font-size:${R.revealed ? 34 / 16 : 44 / 16}rem">${line}</div>${R.revealed || R.awarded >= 0 || !G.opts.timer ? '' : timerBar(10)}${dots(R.k, total)}</div>
    <div class="ctl"><button class="btn" data-act="r2-replay">🔊 Replay</button><button class="btn" data-act="r2-reveal"${R.revealed ? ' disabled' : ''}>👁 Reveal</button>${teamBtns('team', [], R.awarded)}
    <button class="btn" data-act="r2-next"${last ? ' disabled' : ''}>${R.awarded >= 0 || R.revealed ? 'Next' : 'Nobody'} ▶</button><span class="grow"></span><span class="tip">Tap the team that answered first: +10 · Chạm đội trả lời đúng trước</span>${nextBtn()}</div>`;
}
function r2Play() { const u = r2Unit(); audio.playSeg(u.s, u.e, G.fast, null, null); }

// ---------- round 3: Mystery tiles ----------
const board = () => tileBoard(quiz().length, { surprises: G.opts.surprises, seed: G.seed });
function r3Html() {
  const R = G.r3, b = board(), cols = Math.ceil(b.length / 2);
  const tiles = b.map((t: any) => {
    const res = G.tileRes[t.no];
    if (res) {
      if (res.k === 'sp') { const inf = (SURPRISE_INFO as any)[res.sp]; return `<button class="tile sp" disabled>${inf.icon}<br><small>${inf.en}</small></button>`; }
      return `<button class="tile ${res.k}" disabled>${res.k === 'ok' ? '✓' : '✗'} ${esc(G.names[res.team])}</button>`;
    }
    return `<button class="tile" data-act="tile" data-no="${t.no}"${R.open ? ' tabindex="-1"' : ''}>${t.no}</button>`;
  }).join('');
  const nq = quiz().length;
  const tip = `${b.length} tiles: ${nq} questions${G.opts.surprises ? ' + 4 surprises (×2 · steal 5 · give 5 · swap)' : ''}. Wrong → another team may try. · ${nq} câu hỏi${G.opts.surprises ? ' + 4 ô bất ngờ' : ''}`;
  return `<div class="stage rel"><div class="board${R.open ? ' dimmed' : ''}" style="grid-template-columns:repeat(${cols},1fr)">${tiles}</div>${R.open ? r3Overlay(b[R.open - 1]) : ''}</div>
    <div class="ctl"><span class="tip">${tip}</span><span class="grow"></span>${nextBtn()}</div>`;
}
function r3Overlay(tile: any) {
  const R = G.r3, turnChip = `<span class="team t${G.turn + 1}"><i>${TEAMS[G.turn].icon}</i>${esc(G.names[G.turn])}'s turn</span>`;
  if (tile.kind === 'sp') {
    const inf = (SURPRISE_INFO as any)[tile.sp];
    const body = R.phase === 'sp-target'
      ? `<div class="label">Which team? · Chọn đội</div><div class="who">${teamBtns('team', [G.turn])}</div>`
      : `<p class="note-big">${esc(R.note)}</p><div class="who"><span class="grow"></span><button class="btn sun" data-act="r3-ok">OK ▶</button></div>`;
    return `<div class="card q"><div class="sp-big"><span class="ico">${inf.icon}</span><div><b>${inf.en}</b><span>${inf.vi}</span></div><span class="grow"></span>${turnChip}</div>${body}</div>`;
  }
  const q = quiz()[tile.qi];
  const order = answerOrder(q.a, mixSeed(G.seed, 'answers', tile.qi));
  const answers = order.map((a: any, i: number) => `<div class="a${R.showAns && a.correct ? ' right' : ''}"><b>${'ABCD'[i]}</b>${esc(a.text)}</div>`).join('');
  const head = `<div class="qhead"><span class="qno">${tile.no}</span><span class="qtxt">${esc(q.q)}</span>${turnChip}</div><div class="ans">${answers}</div>`;
  const common = `<button class="btn" data-act="r3-play">🔊 Play the sentence</button><button class="btn" data-act="r3-show">👁 ${R.showAns ? 'Hide answer' : 'Show answer'}</button>`;
  let foot: string;
  if (R.phase === 'retry') {
    const tryTeam = R.retry >= 0;
    foot = `<div class="who">${common}<span class="grow"></span>${tryTeam
      ? `<span class="tip" style="color:var(--ink);text-shadow:none">${esc(G.names[R.retry])} (+5) →</span><button class="btn ok" data-act="r3-right">✓ Right +5 <span class="key">R</span></button><button class="btn bad" data-act="r3-wrong">✗ Wrong <span class="key">W</span></button>`
      : `<span class="vi">Another team can try for +5 · Đội khác thử nhé:</span>${teamBtns('team', R.tried)}<button class="btn" data-act="r3-nobody">Nobody ▶</button>`}</div>`;
  } else {
    foot = `<div class="who">${common}<span class="grow"></span><button class="btn ok" data-act="r3-right">✓ Right +10 <span class="key">R</span></button><button class="btn bad" data-act="r3-wrong">✗ Wrong <span class="key">W</span></button></div>`;
  }
  return `<div class="card q">${head}${G.opts.timer && R.phase === 'ask' ? timerBar(30) : ''}${foot}</div>`;
}
function r3Open(no: number) {
  const R = G.r3;
  if (R.open || G.tilesUsed.includes(no)) return;
  const t = board()[no - 1];
  G.r3 = { open: no, phase: 'ask', showAns: false, tried: [G.turn], retry: -1, note: '' };
  if (t.kind === 'sp') {
    const inf = (SURPRISE_INFO as any)[t.sp];
    if (inf.needsTarget) G.r3.phase = 'sp-target';
    else { applySp(t.sp, undefined); }
  }
  render();
}
function applySp(kind: string, target: any) {
  const before = G.scores, after = applySurprise(before, G.turn, kind, target);
  G.scores = after;
  G.r3.note = surpriseNote(before, after, G.turn, kind, target, G.names);
  G.r3.phase = 'sp-done';
  T.bump = G.turn;
  audio.ding(2);
}
function r3Close(res: any) {
  const no = G.r3.open;
  G.tilesUsed.push(no);
  G.tileRes[no] = res;
  G.r3 = { open: null, phase: '', showAns: false, tried: [], retry: -1, note: '' };
  G.turn = nextTurn(G.turn, G.n);
  audio.stop();
  render();
}
function r3Team(t: number) {
  const R = G.r3;
  if (!R.open) return;
  const tile = board()[R.open - 1];
  if (R.phase === 'sp-target' && t !== G.turn) { applySp(tile.sp, t); render(); }
  else if (R.phase === 'retry' && !R.tried.includes(t)) { R.retry = t; render(); }
}
function r3Right() {
  const R = G.r3;
  if (!R.open) return;
  if (R.phase === 'ask') { G.scores = applyAward(G.scores, G.turn, 10); T.bump = G.turn; audio.ding(3); r3Close({ k: 'ok', team: G.turn }); }
  else if (R.phase === 'retry' && R.retry >= 0) { G.scores = applyAward(G.scores, R.retry, 5); T.bump = R.retry; audio.ding(1); r3Close({ k: 'ok', team: R.retry }); }
}
function r3Wrong() {
  const R = G.r3;
  if (!R.open) return;
  const tile = board()[R.open - 1];
  const bump = () => { const w = G.rec.quizWrong; w[tile.qi] = (w[tile.qi] || 0) + 1; audio.bonk(); };
  if (R.phase === 'ask') { bump(); R.phase = 'retry'; R.retry = -1; if (R.tried.length >= G.n) r3Close({ k: 'no', team: G.turn }); else render(); }
  else if (R.phase === 'retry' && R.retry >= 0) {
    bump(); R.tried.push(R.retry); R.retry = -1;
    if (R.tried.length >= G.n) r3Close({ k: 'no', team: G.turn }); else render();
  }
}
function r3PlaySentence() {
  const R = G.r3;
  if (!R.open) return;
  const tile = board()[R.open - 1];
  if (tile.kind !== 'q') return;
  const ui = unitIndexOf(T.units, quiz()[tile.qi].s);
  const u = T.units[ui >= 0 ? ui : 0];
  audio.playSeg(u.s, u.e, G.fast, null, null);
}

// ---------- round 4: Stop! Fix it ----------
const r4Model = () => G.r4.models[G.r4.set];
function r4Html() {
  const R = G.r4, m = r4Model(), toks = fixRender(m), sents = T.pack.sentences;
  const bySent = sents.map((_: any, si: number) => toks.filter((t: any) => t.si === si));
  const text = bySent.map((ts: any[], si: number) => {
    const cls = !R.started ? 's' : si < R.si ? 's read' : si === R.si ? 's now' : 's';
    const words = ts.map((t: any) => (t.fixed ? `<span class="fixed">${esc(t.w)}</span>` : t.err >= 0 && R.stopped && si === R.si ? `<span class="fake">${esc(t.w)}</span>` : esc(t.w))).join(' ');
    return `<span class="${cls}">${words}</span>`;
  }).join(' ');
  const errIdx = R.stopped ? fixErrIn(m, R.si) : -1;
  let box: string;
  if (!R.stopped) {
    box = `<div class="label">Hô “Stop!” khi thấy chữ sai · Call “Stop!”</div><div class="found">Wrong words found: <b>${m.found}</b> / ${m.errs.length}</div>`;
  } else if (errIdx < 0) {
    box = `<div class="msg good" role="status">Câu này không còn chữ sai · Nothing wrong here</div><div class="found">Wrong words found: <b>${m.found}</b> / ${m.errs.length}</div>`;
  } else {
    const e = m.errs[errIdx], opts = shuffleSeeded(e.opts, mixSeed(G.seed, 'fixopts' + R.set, errIdx));
    box = `<div class="label">Which team stopped first? · Đội nào hô trước?</div><div class="teams2">${teamBtns('team', [], R.team)}</div>
      <div class="label">The right word is… · Chữ đúng là…</div><div class="opts4">${opts.map((o: string) => `<button class="o${R.wrong.includes(o) ? ' wrong' : ''}" data-act="r4-opt" data-o="${esc(o)}"${R.wrong.includes(o) ? ' disabled' : ''}>${esc(o)}</button>`).join('')}</div>
      ${R.msg ? `<div class="msg" role="alert">${esc(R.msg)}</div>` : ''}<div class="found">Wrong words found: <b>${m.found}</b> / ${m.errs.length}</div>`;
  }
  const sub = R.stopped ? 'the voice paused on this sentence · đã dừng ở câu này' : 'bấm khi nghe thấy chữ sai · press when you hear it';
  const done = m.found >= m.errs.length;
  return `<div class="stage two"><div class="card text" id="fixtext">${text}</div><div class="side"><button class="stop${R.stopped ? '' : ' idle'}" data-act="stop" aria-label="Stop"> STOP!<small>${sub}</small></button><div class="card box">${box}</div></div></div>
    <div class="ctl"><button class="btn" data-act="r4-again">🔊 Play again</button><button class="btn sun" data-act="r4-keep"${R.finished && !R.stopped ? ' disabled' : ''}>▶ Keep reading</button>
    <span class="setsw"><button class="${R.set === 0 ? 'on' : ''}" data-act="r4-set" data-v="0">Set 1</button><button class="${R.set === 1 ? 'on' : ''}" data-act="r4-set" data-v="1">Set 2 · second play</button></span>
    <span class="tip">${done ? 'Tìm đủ rồi! All found! 🎉' : `The voice reads the REAL story; the screen shows ${m.errs.length} wrong words. · Giọng đọc truyện đúng, màn hình có ${m.errs.length} chữ sai.`}</span><span class="grow"></span>${nextBtn()}</div>`;
}
function r4Read(si: number) {
  stopAll();
  const R = G.r4, n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  Object.assign(R, { si, started: true, stopped: false, reading: true, finished: false, wrong: [], msg: '', team: -1 });
  render();
  const s = sent(si);
  audio.playSeg(s.s, s.e, G.fast, null, () => {
    if (si + 1 < n) T.timer = setTimeout(() => { if (G.round === 4 && G.r4.reading) r4Read(si + 1); }, 350);
    else { R.reading = false; R.finished = true; render(); }
  });
}
function r4Stop() {
  const R = G.r4;
  if (!R.started || R.stopped) return;
  stopAll();
  Object.assign(R, { reading: false, stopped: true, wrong: [], msg: '', team: -1 });
  render();
}
function r4Opt(word: string) {
  const R = G.r4, m = r4Model(), ei = fixErrIn(m, R.si);
  if (ei < 0) return;
  if (R.team < 0) { R.msg = 'Chọn đội trước nhé · Pick a team first'; render(); return; }
  if (word === m.errs[ei].word) {
    G.scores = applyAward(G.scores, R.team, 10);
    T.bump = R.team;
    R.models[R.set] = fixMarkFound(m, ei);
    Object.assign(R, { team: -1, wrong: [], msg: '' });
    if (R.models[R.set].found >= R.models[R.set].errs.length) audio.tada(); else audio.ding(3);
  } else { R.wrong.push(word); R.msg = ''; audio.bonk(); }
  render();
}
function r4SetSwitch(v: number) {
  stopAll();
  const R = G.r4;
  if (!R.models[v]) R.models[v] = fixModel(T.pack.sentences, T.pack.extra.fix[v]);
  Object.assign(R, { set: v, si: 0, started: false, stopped: false, reading: false, finished: false, team: -1, wrong: [], msg: '' });
  render();
  T.timer = setTimeout(() => r4Read(0), 600);
}

// ---------- round 5: Echo ----------
function r5Html() {
  const R = G.r5, si = R.si, s = sent(si), n = T.pack.sentences.length;
  const gapSec = echoGap((s.e - s.s) / (G.fast ? 1 : T.pack.slow || 0.85));
  let line: string;
  if (R.phase === 'gap') line = `<span class="turn-say">Your turn! <span class="vi">· Đến lượt các con!</span></span>${esc(s.text)}`;
  else if (R.phase === 'play') line = chunksHtml(s, 'todo');
  else line = `${R.phase === 'idle' && si >= n - 1 ? '<span class="turn-say">✓ Hết truyện · End of story</span>' : ''}${esc(s.text)}`;
  const pbtn = R.phase === 'play' || R.phase === 'gap' ? '❚❚ Pause' : '▶ Play';
  return `<div class="stage">${picBox(s.si)}<div class="card line" id="line">${line}</div>${R.phase === 'gap' ? timerBar(+gapSec.toFixed(2), true) : ''}${dots(si, n)}</div>
    <div class="ctl"><button class="btn" data-act="prev" aria-label="Câu trước">⏮ <span class="key">←</span></button><button class="btn sun" data-act="pause">${pbtn} <span class="key">space</span></button><button class="btn" data-act="next" aria-label="Câu sau">⏭ <span class="key">→</span></button>
    <button class="btn" data-act="r5-auto" aria-pressed="${R.auto}">Auto-advance: ${R.auto ? 'on' : 'off'}</button>${speedBtns()}${teamBtns('team').replace(/<span class="key">/g, '<span class="key">+5 ')}
    <span class="grow"></span>${nextBtn()}</div>`;
}
function r5Go(si: number) {
  stopAll();
  const R = G.r5, n = T.pack.sentences.length;
  si = clamp(si, 0, n - 1);
  R.si = si; R.phase = 'play';
  render();
  const s = sent(si);
  const dur = audio.playSeg(s.s, s.e, G.fast, lightChunks, () => {
    R.phase = 'gap';
    render();
    T.timer = setTimeout(() => {
      if (R.auto && si + 1 < n) r5Go(si + 1); else { R.phase = 'idle'; render(); }
    }, echoGap(dur) * 1000);
  });
}

// ---------- round 6: Retell relay ----------
function r6Html() {
  const R = G.r6, np = T.np;
  if (R.done) {
    return `<div class="stage"><div class="card line" style="margin:auto;padding:40px 60px"><span class="turn-say">🎉 Retell relay finished!</span>Cả lớp kể rất hay · Great retelling!</div></div><div class="ctl"><span class="grow"></span>${nextBtn()}</div>`;
  }
  const t = G.turn;
  return `<div class="stage"><div class="panels single" style="--np:${np}">${panelTile(R.k, R.k + 1)}</div>
    <div class="card line" id="line"><span class="turn-say">${esc(G.names[t])}, your turn!</span>Tell the story of this picture! <span class="vi">· Nhìn tranh, kể lại nhé!</span></div>${dots(R.k, np)}</div>
    <div class="ctl"><button class="btn" data-act="r6-hint">🔊 Hint</button><button class="btn ok" data-act="r6-award" data-p="10">✓ ${esc(G.names[t])} +10 <span class="key">R</span></button><button class="btn" data-act="r6-award" data-p="5">+5 (with hint)</button><button class="btn" data-act="r6-skip">Skip ▶</button>
    <span class="grow"></span><span class="tip">Panel ${R.k + 1} of ${np} · Tranh ${R.k + 1}/${np}</span>${nextBtn()}</div>`;
}
function r6Advance() {
  stopAll();
  const R = G.r6;
  R.k++;
  G.turn = nextTurn(G.turn, G.n);
  if (R.k >= T.np) R.done = true;
  render();
}
function r6Hint() {
  const idx = T.pack.sentences.filter((s: any) => s.si === G.r6.k);
  if (!idx.length) return;
  audio.playSeg(Math.min(...idx.map((s: any) => s.s)), Math.max(...idx.map((s: any) => s.e)), G.fast, null, null);
}

// ---------- end ----------
// Underline the missed word with a whole-word match on the UNESCAPED text, then escape each piece.
function underline(text: string, word: string) {
  const re = new RegExp(`(^|[^A-Za-z'])(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?![A-Za-z'])`, 'i');
  const m = re.exec(text);
  if (!m) return esc(text);
  const i = m.index + m[1].length;
  return esc(text.slice(0, i)) + '<u>' + esc(m[2]) + '</u>' + esc(text.slice(i + m[2].length));
}
function renderEnd() {
  const rows = podium(G.scores, G.names);
  const order = rows.length > 1 ? [rows[1], rows[0], ...rows.slice(2)] : rows;
  const H: Record<number, number> = { 1: 250, 2: 190, 3: 150, 4: 115 };
  const pod = order.map(r => `<div class="col">${r.place === 1 ? '<span class="crown">👑</span>' : ''}<div class="step t${r.team + 1}" style="height:${(H[r.place] || 115) / 16}rem"><b>${r.place}</b><span>${esc(r.name)}</span><span class="pts">${r.score}</span></div></div>`).join('');
  const list = missedList({ quiz: quiz(), quizWrong: G.rec.quizWrong, fixModels: G.r4 ? G.r4.models : [], sentences: T.pack.sentences });
  const miss = list.length ? list.map((m: any) => {
    const txt = m.kind === 'fix' ? `“${underline(m.text, m.word)}”` : esc(m.text);
    return `<div class="miss"><b>✗ ${m.n} team${m.n > 1 ? 's' : ''}</b><div>${txt}<small>${esc(m.note)}</small></div></div>`;
  }).join('') : '<div class="miss none"><div>Cả lớp trả lời tốt, không có câu nào cần giảng lại 🎉</div></div>';
  const conf = [['8%', '12%', 't1', 20], ['22%', '6%', 't4', -30], ['38%', '16%', 't3', 50], ['52%', '5%', '', -10], ['30%', '28%', 't2', 70]].map(([l, t, c, r]) => `<span class="conf ${c}" style="left:${l};top:${t};transform:rotate(${r}deg);${c ? '' : 'background:#fff'}"></span>`).join('');
  app.innerHTML = `<div class="tv">${conf}
    <div class="bar"><div class="round"><span class="no">🏆</span><div><b>${esc(G.title)} · class finished!</b><small>Hết giờ chơi · 6 vòng · đã nghe truyện ${G.listened} lần</small></div></div><span class="grow"></span><button class="btn ghost" data-act="again">Play again</button><button class="btn ghost" data-act="new-story">New story</button></div>
    <div class="stage end"><div class="left"><h1>${esc(winnerTitle(rows))}</h1><div class="pod">${pod}</div></div>
      <div class="card right-card"><div class="label">Explain again next time · Lần sau giảng lại</div>${miss}
      <div class="give">Nothing is saved about any child. · Không lưu gì về từng em.<br><b>Give 💎 by hand:</b> class page → <b>Thưởng</b> (as you do now).</div></div></div></div>`;
}

// ============================== ROUTER ==============================

function render() {
  if (!G) { renderSetup(); return; }
  if (T.resume) { renderResume(); return; }
  if (G.stage === 'end') renderEnd(); else renderRound();
  persist();
}
function renderLoadingScreen() {
  app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b>Đang tải truyện…</b><span class="vi">Tiếng và tranh đang tải, đợi một chút nhé</span><span class="prog-bar" style="width:16rem"><i style="width:${Math.round((100 * SU.load.step) / SU.load.total)}%"></i></span></div></div></div>`;
}
function renderResume() {
  if (SU.load.state === 'error') {
    app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b role="alert">${esc(SU.error || MSG_LOAD)}</b><div class="who"><button class="btn sun" data-act="resume-retry">Thử lại</button><button class="btn" data-act="resume-drop">Bỏ ván này</button></div></div></div></div>`;
  } else if (SU.load.state !== 'ready') renderLoadingScreen();
  else app.innerHTML = `<div class="tv"><div class="center"><div class="card"><b>Tiếp tục ván đang chơi?</b><span class="vi">${esc(G.title)} · vòng ${G.round}${G.stage === 'end' ? ' · đã kết thúc' : ''}</span><div class="who"><button class="btn sun" data-act="resume">Continue ▶</button><button class="btn" data-act="resume-drop">Chơi ván mới</button></div></div></div></div>`;
}
function afterResumeLoad() { if (T.resume) renderResume(); }

async function resumeGame() {
  try { await audio.unlock(); } catch (e) { /* silent */ }
  T.resume = false;
  // every round comes back paused: the teacher presses play, nothing starts talking by itself
  if (G.r1) G.r1.state = G.r1.state === 'done' ? 'done' : 'pause';
  if (G.r4) Object.assign(G.r4, { reading: false });
  if (G.r5) G.r5.phase = 'idle';
  render();
}
function dropGame() {
  stopAll();
  G = null; T.resume = false;
  storeClear();
  render();
}

function onTeam(t: number) {
  if (!G || G.stage !== 'game' || t >= G.n) return;
  const r = G.round;
  if (r === 2) {
    const R = G.r2;
    if (R.awarded < 0) { R.awarded = t; G.scores = applyAward(G.scores, t, 10); T.bump = t; audio.ding(3); render(); }
  } else if (r === 3) r3Team(t);
  else if (r === 4) { const R = G.r4; if (R.stopped && fixErrIn(r4Model(), R.si) >= 0) { R.team = t; R.msg = ''; render(); } }
  else if (r === 5) { G.scores = applyAward(G.scores, t, 5); T.bump = t; audio.ding(1); render(); }
}

function pauseToggle() {
  const r = G.round;
  if (r === 1) { const R = G.r1; if (R.state === 'play') { stopAll(); R.state = 'pause'; render(); } else r1Play(R.state === 'done' ? 0 : R.si); }
  else if (r === 4) { if (G.r4.stopped) r4Keep(); else r4Stop(); }
  else if (r === 5) { const R = G.r5; if (R.phase === 'play' || R.phase === 'gap') { stopAll(); R.phase = 'paused'; render(); } else r5Go(R.si); }
  else { audio.playing ? audio.stop() : (r === 2 ? r2Play() : null); }
}
function r4Keep() {
  const R = G.r4;
  if (R.si + 1 < T.pack.sentences.length) r4Read(R.si + 1);
  else { R.stopped = false; R.finished = true; render(); }
}
function stepSentence(d: number) {
  const r = G.round;
  if (r === 1) r1Play(G.r1.si + d);
  else if (r === 5) r5Go(G.r5.si + d);
}

function act(name: string, el: HTMLElement) {
  const d = el.dataset;
  switch (name) {
    // setup
    case 'pick-story': if (d.key && d.key !== SU.sel) loadStory(d.key); break;
    case 'retry-load': loadStory(SU.sel); break;
    case 'retry-list': loadList(); break;
    case 'teams-n': SU.teamsN = +(d.n as string); render(); break;
    case 'opt': SU.opts[d.o as string] = !SU.opts[d.o as string]; render(); break;
    case 'start': startGame(); break;
    // resume
    case 'resume': resumeGame(); break;
    case 'resume-retry': loadStory(G.key); break;
    case 'resume-drop': dropGame(); break;
    // end
    case 'again': { const g = G; G = { ...g, stage: 'game', seed: (Date.now() % 900000) + 1, scores: Array(g.n).fill(0), turn: 0, listened: 0, tilesUsed: [], tileRes: {}, rec: { quizWrong: {} }, r4: undefined }; enterRound(1); break; }
    case 'new-story': dropGame(); break;
    // shared
    case 'next-round': nextRound(); break;
    case 'team': onTeam(+(d.t as string)); break;
    case 'prev': stepSentence(-1); break;
    case 'next': stepSentence(1); break;
    case 'pause': pauseToggle(); break;
    case 'speed': G.fast = d.v === 'fast'; if (G.round === 1 && G.r1.state === 'play') r1Play(G.r1.si); else render(); break;
    case 'hide': G.hide = !G.hide; render(); break;
    // round 2
    case 'r2-replay': r2Play(); break;
    case 'r2-reveal': G.r2.revealed = true; render(); break;
    case 'r2-next': { const R = G.r2; if (R.k < R.queue.length - 1) { R.k++; R.awarded = -1; R.revealed = false; render(); r2Play(); } break; }
    // round 3
    case 'tile': r3Open(+(d.no as string)); break;
    case 'r3-right': r3Right(); break;
    case 'r3-wrong': r3Wrong(); break;
    case 'r3-nobody': r3Close({ k: 'no', team: G.turn }); break;
    case 'r3-ok': r3Close({ k: 'sp', sp: board()[G.r3.open - 1].sp, team: G.turn }); break;
    case 'r3-show': G.r3.showAns = !G.r3.showAns; render(); break;
    case 'r3-play': r3PlaySentence(); break;
    // round 4
    case 'stop': r4Stop(); break;
    case 'r4-opt': r4Opt(d.o as string); break;
    case 'r4-keep': r4Keep(); break;
    case 'r4-again': r4Read(G.r4.si); break;
    case 'r4-set': r4SetSwitch(+(d.v as string)); break;
    // round 5
    case 'r5-auto': G.r5.auto = !G.r5.auto; render(); break;
    // round 6
    case 'r6-hint': r6Hint(); break;
    case 'r6-award': if (!G.r6.done) { G.scores = applyAward(G.scores, G.turn, +(d.p as string)); T.bump = G.turn; audio.ding(3); r6Advance(); } break;
    case 'r6-skip': if (!G.r6.done) r6Advance(); break;
  }
}

// pointerdown for speed on a touch screen; a keyboard Enter on a focused button arrives as a click with detail 0
function onPress(e: Event) {
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el || (el as HTMLButtonElement).disabled) return;
  if (e.type === 'click' && (e as MouseEvent).detail !== 0) return;
  e.preventDefault();
  act(el.dataset.act as string, el);
}
app.addEventListener('pointerdown', onPress);
app.addEventListener('click', onPress);
app.addEventListener('input', e => {
  const i = (e.target as HTMLInputElement).dataset.team;
  if (i !== undefined) SU.names[+i] = (e.target as HTMLInputElement).value;
});
app.addEventListener('change', e => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'classSel') { SU.classId = t.value; autoPick(); }
  else if (t.id === 'oldSel' && t.value) loadStory(t.value);
});

document.addEventListener('keydown', e => {
  if (!G || G.stage !== 'game' || T.resume || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = ((e.target as HTMLElement) || ({} as any)).tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  const k = e.key;
  if (k === ' ') { e.preventDefault(); if (!e.repeat) pauseToggle(); }
  else if (k === 'ArrowLeft') { e.preventDefault(); stepSentence(-1); }
  else if (k === 'ArrowRight') { e.preventDefault(); stepSentence(1); }
  else if (k >= '1' && k <= '4') onTeam(+k - 1);
  else if (k === 'r' || k === 'R') { if (G.round === 3) r3Right(); else if (G.round === 6 && !G.r6.done) { G.scores = applyAward(G.scores, G.turn, 10); T.bump = G.turn; audio.ding(3); r6Advance(); } }
  else if (k === 'w' || k === 'W') { if (G.round === 3) r3Wrong(); }
});
document.addEventListener('keyup', e => { if (e.key === ' ' && G && G.stage === 'game' && (e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault(); });

// ---------- boot ----------
(function boot() {
  let saved: any = null;
  try { const raw = storeGet(); saved = raw ? JSON.parse(raw) : null; } catch (e) { saved = null; }
  if (saved && saved.v === 1 && (saved.stage === 'game' || saved.stage === 'end') && saved.key && Array.isArray(saved.scores)) {
    G = saved; T.resume = true;
    loadStory(G.key);
    loadList().catch(() => {});
  } else loadList();
})();
