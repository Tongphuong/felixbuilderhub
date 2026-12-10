// R2L-OSAD-GAMES lane U: "Game truyen" approval page. Self-contained on purpose (no imports) so the controller can be unit-tested.
// Save = approve: POST /api/admin/osad-games/{key}/approve with { quiz, fix }; the server validates and answers 400 in Vietnamese.
const API = '/api/admin/osad-games';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MIN_QUIZ = 8;

const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const clone = (x: any) => JSON.parse(JSON.stringify(x));

/** ?story=L1_Feb_05 -> 1 (the level tab to load first); 0 when absent or not an L1_/L2_ key. */
export function storyLevelFromSearch(search: string) {
  const m = /^L([12])_/.exec(new URLSearchParams(search).get('story') || '');
  return m ? Number(m[1]) : 0;
}
/** The key from ?story= when it is in the loaded pack list and has a game (a "none" row cannot be opened); '' otherwise. */
export function storyToOpen(search: string, stories: any[]) {
  const key = new URLSearchParams(search).get('story') || '';
  const row = key ? (stories || []).find((x: any) => x.key === key) : null;
  return row && row.status !== 'none' ? key : '';
}

export function createAdmin(deps: { fetch: (u: string, i?: any) => Promise<any>; play?: (url: string, s: number, e: number) => void }) {
  const st: any = {
    level: 1, month: '', stories: [], listState: 'loading', sel: '', loadState: 'idle', base: null, draft: null, status: 'none',
    quiz: [], fix: [[], []], orig: null, selQ: -1, checks: [], errors: {}, general: [], warnings: [], saveState: 'idle', chip: '',
  };

  async function loadList() {
    st.listState = 'loading';
    const q = [`level=${st.level}`, st.month ? `month=${encodeURIComponent(st.month)}` : ''].filter(Boolean).join('&');
    try {
      const r = await deps.fetch(`${API}?${q}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error('list');
      st.stories = d.stories || [];
      st.listState = 'ok';
    } catch (e) { st.listState = 'error'; }
  }
  async function setLevel(l: number) { st.level = l; await loadList(); }
  async function setMonth(m: string) { st.month = m; await loadList(); }

  async function select(key: string) {
    st.sel = key; st.loadState = 'loading'; st.errors = {}; st.general = []; st.warnings = []; st.chip = ''; st.selQ = -1;
    try {
      const r = await deps.fetch(`${API}/${encodeURIComponent(key)}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error('detail');
      const base = d.approved || d.draft;
      if (!base) throw new Error('empty');
      st.base = base; st.draft = d.draft || null; st.status = d.status; st.checks = d.checks || [];
      st.quiz = (base.extra.quiz || []).map((x: any, i: number) => ({ q: x.q, a: [...x.a], s: x.s, src: i }));
      st.fix = (base.extra.fix || [[], []]).map((set: any[]) => set.map((f, i) => ({ s: f.s, word: f.word, fake: f.fake, opts: [...f.opts], src: i })));
      st.orig = clone({ quiz: st.quiz, fix: st.fix });
      st.chip = d.status === 'approved' ? 'Đã duyệt ✓' : '';
      st.loadState = 'ok';
    } catch (e) { st.loadState = 'error'; }
  }

  const selectQ = (i: number) => { st.selQ = i; };
  const editQ = (i: number, v: string) => { st.quiz[i].q = v; };
  const editA = (i: number, j: number, v: string) => { st.quiz[i].a[j] = v; };
  function editFix(set: number, j: number, field: string, v: string) {
    const f = st.fix[set][j];
    if (field === 'word') { f.word = v; f.opts[0] = v; } else if (field === 'fake') f.fake = v; else if (field === 'o1') f.opts[1] = v; else if (field === 'o2') f.opts[2] = v;
  }
  function deleteQ() {
    st.general = [];
    if (st.selQ < 0) { st.general = ['Bấm vào một câu hỏi trước, rồi bấm Xoá.']; return; }
    if (st.quiz.length <= MIN_QUIZ) { st.general = [`Cần giữ ít nhất ${MIN_QUIZ} câu hỏi, không xoá thêm được.`]; return; }
    st.quiz.splice(st.selQ, 1);
    st.errors = {}; st.selQ = -1; st.chip = '';
  }
  function revert() {
    st.general = [];
    const i = st.selQ;
    if (i < 0) { st.general = ['Bấm vào một câu hỏi trước, rồi bấm Hoàn tác.']; return; }
    // Undo my unsaved edits: back to the row as LOADED FROM THE SERVER (approved if approved, else draft). Never a draft lookup by index.
    const from = st.orig.quiz.find((x: any) => x.src === st.quiz[i].src);
    if (!from) return;
    st.quiz[i].q = from.q; st.quiz[i].a = [...from.a]; st.quiz[i].s = from.s;
    delete st.errors['quiz.' + i];
  }

  function body() {
    const t = (s: any) => String(s ?? '').trim();
    return {
      quiz: st.quiz.map((x: any) => ({ q: t(x.q), a: x.a.map(t), s: x.s })),
      fix: st.fix.map((set: any[]) => set.map(f => ({ s: f.s, word: t(f.word), fake: t(f.fake), opts: [t(f.word), t(f.opts[1]), t(f.opts[2])] }))),
    };
  }

  async function save() {
    st.errors = {}; st.general = []; st.warnings = []; st.saveState = 'saving';
    try {
      const r = await deps.fetch(`${API}/${encodeURIComponent(st.sel)}/approve`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body()) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.ok) {
        st.saveState = 'ok'; st.status = 'approved'; st.chip = 'Đã duyệt ✓'; st.warnings = d.warnings || [];
        const row = st.stories.find((x: any) => x.key === st.sel);
        if (row) { row.status = 'approved'; row.approved_at = d.approved_at; }
        return true;
      }
      st.saveState = 'error';
      if (r.status === 400 && Array.isArray(d.errors)) {
        st.warnings = d.warnings || [];
        for (const e of d.errors) { if (/^(quiz\.\d+|fix\.\d+\.\d+)$/.test(e.item)) st.errors[e.item] = e.msg_vi; else st.general.push(e.msg_vi || 'Có lỗi, thầy kiểm tra lại.'); }
        if (!d.errors.length) st.general.push('Có lỗi, thầy kiểm tra lại.');
      } else st.general = ['Không lưu được. Thầy bấm Lưu & duyệt lại giúp em nhé.'];
    } catch (e) { st.saveState = 'error'; st.general = ['Mất kết nối, chưa lưu được. Thầy bấm Lưu & duyệt lại nhé.']; }
    return false;
  }

  function play(i: number) {
    const s = st.base && st.base.sentences[i];
    if (s && deps.play) deps.play(`${API}/${encodeURIComponent(st.sel)}/asset/a100.mp3`, s.s, s.e);
  }

  // ---------- rendering (pure string) ----------
  const chipFor = (s: any) => (s.status === 'approved' ? '<span class="st ok">✓ Đã duyệt</span>' : s.status === 'draft' ? '<span class="st dr">Nháp · chờ duyệt</span>' : '<span class="st no">Chưa có game</span>');
  function listHtml() {
    const rows = st.stories.map((s: any) => {
      const inner = `<div><span class="k">L${esc(s.level)} · ${esc(s.month)} ${String(s.num).padStart(2, '0')}</span><b>${esc(s.title)}</b></div>${chipFor(s)}`;
      return s.status === 'none' ? `<div class="row dis" aria-disabled="true">${inner}</div>` : `<button class="row${s.key === st.sel ? ' sel' : ''}" data-act="select" data-key="${esc(s.key)}">${inner}</button>`;
    }).join('');
    const body = st.listState === 'loading' ? '<p class="sub">Đang tải…</p>' : st.listState === 'error' ? '<p class="err">Không tải được danh sách. <button class="link" data-act="reload">Thử lại</button></p>' : rows || '<p class="sub">Không có truyện nào ở bộ lọc này.</p>';
    return `<div class="list"><div class="filters"><button class="f${st.level === 1 ? ' on' : ''}" data-act="level" data-v="1">Level 1</button><button class="f${st.level === 2 ? ' on' : ''}" data-act="level" data-v="2">Level 2</button>
      <select id="og-month" class="f" aria-label="Tháng"><option value="">Tất cả tháng</option>${MONTHS.map((m, i) => `<option value="${m}"${st.month === m ? ' selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select></div>
      <div class="rows">${body}</div><p class="sub foot">Game của cả tháng được Elon chuẩn bị một lần. Thầy duyệt lúc nào tiện, mỗi truyện khoảng 5 phút.</p></div>`;
  }
  const warnFor = (item: string) => st.checks.filter((c: any) => c.item === item && c.level === 'warn').map((c: any) => c.msg_vi);
  function quizHtml() {
    const flagged = new Set(st.checks.filter((c: any) => /^quiz\./.test(c.item)).map((c: any) => c.item));
    const okN = Math.max(0, st.quiz.length - flagged.size);
    const items = st.quiz.map((x: any, i: number) => {
      const err = st.errors['quiz.' + i];
      const warns = warnFor('quiz.' + x.src);
      return `<div class="q${warns.length || err ? ' warn' : ''}${err ? ' bad-box' : ''}${st.selQ === i ? ' picked' : ''}" data-act="selq" data-i="${i}"><div class="qt"><span class="n">${i + 1}</span><input data-f="q" data-i="${i}" value="${esc(x.q)}" aria-label="Câu hỏi ${i + 1}"><button class="meta" data-act="play" data-s="${x.s}" aria-label="Nghe câu ${x.s + 1}">câu ${x.s + 1} · 🔊</button></div>
        <div class="ops">${x.a.map((a: string, j: number) => `<input class="op${j === 0 ? ' r' : ''}" data-f="a" data-i="${i}" data-j="${j}" value="${esc(a)}" aria-label="${j === 0 ? 'Đáp án đúng' : 'Đáp án sai'}" size="${Math.max(6, a.length + 2)}">`).join('')}</div>
        ${err ? `<div class="w bad" role="alert">⚠ ${esc(err)}</div>` : ''}${warns.map((w: string) => `<div class="w">⚠ ${esc(w)}</div>`).join('')}</div>`;
    }).join('');
    return `<div class="sec">${st.quiz.length} câu hỏi về nghĩa (Mystery tiles + Boss Battle) <span class="chk">${flagged.size ? `✓ máy đã kiểm tra: ${okN} ổn, ${flagged.size} cần xem` : '✓ máy đã kiểm tra: đều ổn'}</span></div>${items}`;
  }
  function fixHtml() {
    const flagged = st.checks.filter((c: any) => /^fix\./.test(c.item)).length;
    const sets = st.fix.map((set: any[], si: number) => `<tr><th colspan="5" class="setname">Bộ ${si + 1}${si === 0 ? ' (nghe)' : ' (nhớ lại)'}</th></tr>` + set.map((f: any, j: number) => {
      const err = st.errors[`fix.${si}.${j}`];
      return `<tr><td>${f.s + 1}</td><td><input class="good" data-f="fix" data-set="${si}" data-j="${j}" data-k="word" value="${esc(f.word)}" aria-label="Chữ đúng"></td><td><input class="bad" data-f="fix" data-set="${si}" data-j="${j}" data-k="fake" value="${esc(f.fake)}" aria-label="Chữ sai trên màn hình"></td>
        <td><input data-f="fix" data-set="${si}" data-j="${j}" data-k="o1" value="${esc(f.opts[1])}" aria-label="Lựa chọn 2"> <input data-f="fix" data-set="${si}" data-j="${j}" data-k="o2" value="${esc(f.opts[2])}" aria-label="Lựa chọn 3"></td></tr>${err ? `<tr><td colspan="4" class="w bad" role="alert">⚠ ${esc(err)}</td></tr>` : ''}`;
    }).join('')).join('');
    return `<div class="sec">Stop! Fix it: 2 bộ × 3–5 chữ sai <span class="chk">${flagged ? `⚠ ${flagged} chỗ cần xem` : '✓ chữ đúng đều có trong câu'}</span></div>
      <table><tr><th>Câu</th><th>Chữ đúng</th><th>Chữ sai trên màn hình</th><th>2 lựa chọn còn lại</th></tr>${sets}</table>`;
  }
  function mainHtml() {
    if (!st.sel) return '<div class="main empty"><p class="sub">Chọn một truyện ở bên trái để xem và duyệt câu hỏi.</p></div>';
    if (st.loadState === 'loading') return '<div class="main empty"><p class="sub">Đang tải truyện…</p></div>';
    if (st.loadState === 'error') return '<div class="main empty"><p class="err">Không tải được truyện này. <button class="link" data-act="reselect">Thử lại</button></p></div>';
    const b = st.base, s = st.stories.find((x: any) => x.key === st.sel) || {};
    const pic = `${API}/${encodeURIComponent(st.sel)}/asset/pic.jpg`;
    const sents = b.sentences.map((x: any, i: number) => `<button class="sent" data-act="play-s" data-i="${i}"><i>${i + 1}</i>${esc(x.text)}</button>`).join(' ');
    const warnLines = st.warnings.map((w: any) => `<p class="w">⚠ ${esc(w.msg_vi)}</p>`).join('');
    return `<div class="main"><div class="scroll"><h1>${esc(b.title)} <span class="sub">· L${esc(b.level)} ${esc(b.month)} ${String(b.num).padStart(2, '0')} · ${st.status === 'approved' ? 'Đã duyệt' : 'Nháp'}</span></h1>${quizHtml()}${fixHtml()}</div>
      <div class="side"><img src="${pic}" alt="Tranh của truyện"><div class="sents">${sents}<p class="sub">(bấm câu để nghe)</p></div>
      <div class="bar"><button class="btn" data-act="delete">Xoá câu hỏi đang chọn</button><button class="btn" data-act="revert">Hoàn tác</button></div>
      ${st.general.map((g: string) => `<p class="err" role="alert">${esc(g)}</p>`).join('')}${warnLines}
      <div class="bar"><button class="btn sun" data-act="save" ${st.saveState === 'saving' ? 'disabled' : ''} style="flex:1">${st.saveState === 'saving' ? 'Đang lưu…' : 'Lưu &amp; duyệt ✓'}</button>${st.chip ? `<span class="st ok" id="og-chip">${st.chip}</span>` : ''}</div>
      <p class="sub small">Lưu = duyệt. Sau khi lưu, truyện hiện trong Live mode và (sau này) trong bài về nhà.${s.approved_at ? '' : ''}</p></div></div>`;
  }
  function render() {
    return `<div class="top"><b>Game truyện</b><span>Duyệt câu hỏi trước khi học sinh và màn hình lớp thấy · Kids and Live mode only see approved stories</span><a class="back" href="/admin">← Admin</a></div><div class="wrap">${listHtml()}${mainHtml()}</div>`;
  }

  return { st, loadList, setLevel, setMonth, select, selectQ, editQ, editA, editFix, deleteQ, revert, save, play, render, body };
}

// ---------- browser bootstrap (skipped under node tests) ----------
if (typeof document !== 'undefined' && document.getElementById('og-root')) {
  const root = document.getElementById('og-root') as HTMLElement;
  let audioEl: HTMLAudioElement | null = null, stopAt = 0;
  const admin = createAdmin({
    fetch: (u, i) => fetch(u, { credentials: 'same-origin', ...(i || {}) }),
    play: (url, s, e) => {
      try {
        if (!audioEl) { audioEl = new Audio(); audioEl.addEventListener('timeupdate', () => { if (audioEl && stopAt && audioEl.currentTime >= stopAt) audioEl.pause(); }); }
        if (!audioEl.src.endsWith(url)) audioEl.src = url;
        stopAt = e; audioEl.currentTime = s; void audioEl.play();
      } catch (err) { /* no sound: the text is still readable */ }
    },
  });
  const draw = () => {
    const sc = root.querySelector('.scroll'), top = sc ? sc.scrollTop : 0, lst = root.querySelector('.rows'), lt = lst ? lst.scrollTop : 0;
    root.innerHTML = admin.render();
    const sc2 = root.querySelector('.scroll'); if (sc2) sc2.scrollTop = top;
    const l2 = root.querySelector('.rows'); if (l2) l2.scrollTop = lt;
  };
  root.addEventListener('click', async e => {
    const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!t) return;
    const d = t.dataset, a = d.act;
    if (a === 'play') { e.stopPropagation(); admin.play(+(d.s as string)); return; }
    if (a === 'select') { draw(); await admin.select(d.key as string); }
    else if (a === 'reselect') { await admin.select(admin.st.sel); }
    else if (a === 'level') await admin.setLevel(+(d.v as string));
    else if (a === 'reload') await admin.loadList();
    else if (a === 'selq') { if ((e.target as HTMLElement).tagName === 'INPUT') { admin.selectQ(+(d.i as string)); root.querySelectorAll('.q').forEach(q => q.classList.toggle('picked', (q as HTMLElement).dataset.i === d.i)); return; } admin.selectQ(+(d.i as string)); }
    else if (a === 'play-s') { admin.play(+(d.i as string)); return; }
    else if (a === 'delete') admin.deleteQ();
    else if (a === 'revert') admin.revert();
    else if (a === 'save') { draw(); await admin.save(); }
    draw();
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement, d = t.dataset;
    if (d.f === 'q') admin.editQ(+(d.i as string), t.value);
    else if (d.f === 'a') admin.editA(+(d.i as string), +(d.j as string), t.value);
    else if (d.f === 'fix') admin.editFix(+(d.set as string), +(d.j as string), d.k as string, t.value);
  });
  root.addEventListener('change', async e => { const t = e.target as HTMLSelectElement; if (t.id === 'og-month') { await admin.setMonth(t.value); draw(); } });
  draw();
  // /admin/osad-games?story=<KEY> (from the class board's "Duyệt câu hỏi →"): open that story as if clicked; unknown or missing key = the normal page.
  const wantedLvl = storyLevelFromSearch(location.search);
  if (wantedLvl) admin.st.level = wantedLvl;
  void admin.loadList().then(async () => {
    const wanted = storyToOpen(location.search, admin.st.stories);
    if (wanted) { draw(); await admin.select(wanted); }
    draw();
  });
}
