// R2L-OSAD-HOMEWORK-PATH lane UB: class homework board (/admin/osad-board?class=<id>) + the "Giao bài tuần" modal.
// Data: GET osad-board, GET/POST osad-week (spec 4.7), /api/admin/osad-catalogue, /api/admin/osad-games. Pure string rendering so
// tests drive createBoard() with stubbed fetch, like osad-games-admin.ts.
import {
  boardTitle, weekPickerOptions, assignWeekChoices, weekLongLabel, weekEnd, vnDate, mondayOf, weekInRange, stationDots, videoCell, listensClass, selfReadText,
  levelOf, slotCount, levelPill, saveLabel, gameStatus, owedBoxLines, OWED_BOX_TAIL, missedRows, missedStories, summaryTiles, markLabel,
  boardState, EMPTY_WEEK_VI, LEGEND, LISTEN_LEGEND, errorVi, keptMessage, MAX_SLOTS, weekRange,
} from '../lib/osad-board-view.mjs';
import { storyBoxHtml, classifyAnswer, T as RESULTS_T } from '../lib/osad-results-view.mjs';
import { copyStudentLink, LINK_TEXT } from '../lib/student-link.mjs';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const esc = (s: any) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const GENERIC_ERR = 'Chưa làm được, thầy bấm lại giúp em nhé.';
const LOST_ERR = 'Mất kết nối, thầy thử lại nhé.';

export function createBoard(deps: { fetch: (u: string, i?: any) => Promise<any>; classId: string; now?: () => Date; copyLink?: (code: string) => Promise<{ copied: boolean; link: string }> | null; setTimer?: (fn: () => void, ms: number) => any; clearTimer?: (t: any) => void; onChange?: () => void; resultsTimeoutMs?: number }) {
  const api = `/api/admin/classes/${encodeURIComponent(deps.classId)}`;
  const today = () => vnDate(deps.now ? deps.now() : new Date());
  const st: any = {
    className: '', loadState: 'loading', board: null, week: '', error: '',
    link: null as any,
    kid: { open: false, i: -1, name: '', week: '', due: '', state: 'idle', stories: [] as any[], pending: '' },   // the "Kết quả game" dialog of one kid
    m: { open: false, loadState: 'idle', week: '', slots: [{ key: '', mode: 'retell' }, { key: '', mode: 'retell' }], catalogue: [], games: [], saving: false, error: '', notice: '' },
  };

  async function getJson(url: string, init?: any) {
    const r = await deps.fetch(url, init);
    const d = await r.json().catch(() => ({}));
    return { r, d };
  }

  async function loadClassName() {
    try {
      const { r, d } = await getJson('/api/admin/classes');
      if (r.ok && d.ok) st.className = ((d.classes || []).find((c: any) => c.id === deps.classId) || {}).name || '';
    } catch { /* the header falls back to "Lớp" */ }
  }
  async function loadBoard(week?: string) {
    st.loadState = 'loading'; st.error = ''; st.link = null;
    try {
      const { r, d } = await getJson(`${api}/osad-board${week ? `?week=${encodeURIComponent(week)}` : ''}`);
      if (!r.ok || !d.ok) { st.loadState = 'error'; st.error = errorVi(d, r.status); return; }
      st.board = d; st.week = d.week_start; st.loadState = 'ok';
    } catch { st.loadState = 'error'; st.error = LOST_ERR; }
  }
  async function init() { await Promise.all([loadClassName(), loadBoard()]); }

  // ---------- assign modal ----------
  const m = () => st.m;
  function applyWeek(d: any) {
    const mm = m();
    mm.week = d.week_start;
    const slots = [{ key: '', mode: 'retell' }, { key: '', mode: 'retell' }];
    (d.stories || []).slice(0, MAX_SLOTS).forEach((s: any, i: number) => { slots[i] = { key: s.story_key, mode: s.mode === 'dub' ? 'dub' : 'retell' }; });
    mm.slots = slots;
  }
  async function openAssign() {
    const mm = m();
    st.link = null;
    Object.assign(mm, { open: true, loadState: 'loading', error: '', notice: '', saving: false });
    try {
      const [wk, cat, games] = await Promise.all([
        getJson(`${api}/osad-week`), getJson('/api/admin/osad-catalogue'), getJson('/api/admin/osad-games'),
      ]);
      if (!wk.r.ok || !wk.d.ok) throw new Error(errorVi(wk.d, wk.r.status));
      if (!cat.r.ok || !cat.d.ok) throw new Error(errorVi(cat.d, cat.r.status));
      mm.catalogue = (cat.d.stories || []).slice().sort((a: any, b: any) => a.level - b.level || MONTHS.indexOf(a.month) - MONTHS.indexOf(b.month) || a.num - b.num);
      mm.games = games.r.ok && games.d.ok ? games.d.stories || [] : [];   // no game list: stories read as "Game chưa duyệt"
      applyWeek(wk.d);
      mm.loadState = 'ok';
    } catch (e: any) { mm.loadState = 'error'; mm.error = e && e.message ? e.message : LOST_ERR; }
  }
  async function pickWeek(week: string) {
    const mm = m();
    mm.error = ''; mm.notice = '';
    try {
      const { r, d } = await getJson(`${api}/osad-week?week=${encodeURIComponent(week)}`);
      if (!r.ok || !d.ok) { mm.error = errorVi(d, r.status); return; }
      applyWeek(d);
    } catch { mm.error = LOST_ERR; }
  }
  const closeAssign = () => { m().open = false; };
  function setStory(i: number, key: string) {
    const mm = m();
    mm.slots[i].key = key;
    if (i === 0 && slotCount(key) < 2) mm.slots[1] = { key: '', mode: 'retell' };
  }
  const setMode = (i: number, mode: string) => { m().slots[i].mode = mode === 'dub' ? 'dub' : 'retell'; };
  const chosen = () => {
    const mm = m();
    return mm.slots.slice(0, slotCount(mm.slots[0].key)).filter((s: any) => s.key);
  };
  async function save() {
    const mm = m();
    const list = chosen();
    mm.error = ''; mm.notice = '';
    if (!list.length) { mm.error = 'Thầy chọn ít nhất một truyện nhé.'; return false; }
    if (list.length === 2 && list[0].key === list[1].key) { mm.error = 'Hai truyện phải khác nhau nhé.'; return false; }
    mm.saving = true;
    try {
      const { r, d } = await getJson(`${api}/osad-week`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ week_start: mm.week, stories: list.map((s: any) => ({ story_key: s.key, mode: s.mode })) }),
      });
      mm.saving = false;
      if (!r.ok || !d.ok) { mm.error = errorVi(d, r.status); return false; }
      const kept = keptMessage(d.kept, mm.catalogue);
      if (kept) mm.notice = kept; else mm.open = false;
      await loadBoard(d.week_start || mm.week);
      return true;
    } catch { mm.saving = false; mm.error = LOST_ERR; return false; }
  }

  // ---------- copy a kid's link ----------
  // The caller starts this from inside the tap: deps.copyLink is called before the first await (Safari only copies there).
  async function copyLink(i: number) {
    const row = st.board && st.board.rows && st.board.rows[i];
    if (!row || !deps.copyLink || (st.link && st.link.state === 'busy')) return;
    const p = deps.copyLink(row.code);   // still inside the tap; null = another copy is running, so this tap changes nothing
    if (!p) return;
    const mine: any = { i, state: 'busy', name: row.student_name || '', link: '' };
    st.link = mine;
    try {
      const out = await p;
      if (st.link !== mine) return;
      mine.state = out.copied ? 'done' : 'manual'; mine.link = out.copied ? '' : out.link;
    } catch { if (st.link === mine) mine.state = 'error'; }
  }
  const hideLink = () => { st.link = null; };

  // ---------- a kid's game results (dialog) ----------
  // Opens at once ("Đang tải…"); the answer of an older tap, or one that lands after the dialog was closed, is dropped (kidSeq).
  let kidSeq = 0;
  async function openKid(i: number) {
    const row = st.board && st.board.rows && st.board.rows[i];
    if (!row) return;
    const mine = ++kidSeq;
    const week = st.board.week_start;
    st.kid = { open: true, i, name: row.student_name || '', week, due: st.board.due_date || '', state: 'loading', stories: [], pending: 'in' };
    const k = st.kid;
    // a call that hangs ends in the failure line + "Thử lại" after the same 20 s as the marking box (timer injected, so tests can drive it)
    clearKidTimer();
    if (deps.setTimer) kidTimer = deps.setTimer(() => {
      kidTimer = null;
      if (kidSeq !== mine || st.kid !== k || k.state !== 'loading') return;
      k.state = 'error';
      if (deps.onChange) deps.onChange();
    }, deps.resultsTimeoutMs || 20000);
    try {
      const { r, d } = await getJson(`${api}/osad-results?code=${encodeURIComponent(row.code)}&week=${encodeURIComponent(week)}`);
      if (kidSeq !== mine || st.kid !== k || k.state !== 'loading') return;   // closed, replaced by a newer tap, or already timed out
      clearKidTimer();
      const c: any = classifyAnswer(!!r.ok, d);
      if (c.status === 'ok') { k.state = 'ok'; k.stories = c.stories; } else k.state = 'error';
    } catch { if (kidSeq === mine && st.kid === k && k.state === 'loading') { clearKidTimer(); k.state = 'error'; } }
  }
  let kidTimer: any = null;
  function clearKidTimer() { if (kidTimer !== null && deps.clearTimer) deps.clearTimer(kidTimer); kidTimer = null; }
  function closeKid() {
    if (!st.kid.open) return;
    clearKidTimer();
    kidSeq++;
    st.kid.open = false; st.kid.pending = 'back';
  }
  const retryKid = () => openKid(st.kid.i);

  // ---------- rendering ----------
  function kidHtml() {
    const k = st.kid;
    if (!k.open) return '';
    let body: string;
    if (k.state === 'loading') body = `<p class="status" role="status">${RESULTS_T.boardLoading}</p>`;
    else if (k.state === 'error') body = `<div class="note-err" role="alert">${RESULTS_T.boardFailed} <button type="button" class="btn btn-sm" data-act="kidretry">${RESULTS_T.retry}</button></div>`;
    else {
      let boxes = '';
      try { boxes = k.stories.map((s: any) => storyBoxHtml(s, { heading: 'story', open: true, video: true })).join(''); } catch { boxes = ''; }
      body = boxes ? `<div class="kv-g" data-n="${k.stories.length}">${boxes}</div>`
        : `<div class="note-err" role="alert">${RESULTS_T.boardFailed} <button type="button" class="btn btn-sm" data-act="kidretry">${RESULTS_T.retry}</button></div>`;
    }
    const range = weekRange(k.week, k.due);
    return `<div class="kv" data-act="kidbg"><div class="kv-c" role="dialog" aria-modal="true" aria-label="${esc('Kết quả game của ' + k.name)}" tabindex="-1">
      <div class="kv-h"><div><h2 class="d">${esc(k.name)}</h2>${range ? `<p class="kv-s">Tuần ${esc(range)}</p>` : ''}</div><button type="button" class="kv-x" data-act="kidclose" aria-label="Đóng">✕</button></div>${body}</div></div>`;
  }
  function linkHtml(i: number) {
    const l = st.link && st.link.i === i ? st.link : null;
    const msg = !l ? '' : l.state === 'busy' ? LINK_TEXT.busy() : l.state === 'done' ? LINK_TEXT.done(l.name) : l.state === 'error' ? LINK_TEXT.error(l.name) : LINK_TEXT.manual(l.name);
    const box = l && l.state === 'manual' ? `<div class="linkbox"><input class="linkin" readonly value="${esc(l.link)}" aria-label="Link của học sinh"><button class="btn-link" data-act="linkhide">${LINK_TEXT.hide()}</button></div>` : '';
    return `<div><button class="btn-link" data-act="link" data-i="${i}"${l && l.state === 'busy' ? ' disabled' : ''}>${LINK_TEXT.button()}</button></div><p class="linkmsg" role="status">${esc(msg)}</p>${box}`;
  }
  const dots = (cell: any) => stationDots(cell).map((d) => `<span class="dt ${d.cls}" title="${esc(d.label)}" role="img" aria-label="${esc(d.label)}"></span>`).join('');
  function videoHtml(v: any) {
    const c = videoCell(v);
    if (c.kind === 'marked') return `<span class="pill">${esc(c.text)}</span>`;
    if (c.kind === 'submitted') return '<span class="pill pill-sand">Chờ chấm</span>';
    return '<span class="dash">—</span>';
  }
  function tableHtml(b: any) {
    const stories = b.stories;
    const head1 = stories.map((s: any, i: number) => `<th class="st2${i ? ' sep' : ''}" colspan="2" lang="en">${esc(s.title)}</th>`).join('');
    const head2 = stories.map((_: any, i: number) => `<th class="nums${i ? ' sep' : ''}"><span>1</span><span>2</span><span>3</span><span>4</span></th><th>🎬 Video</th>`).join('');
    const rows = b.rows.map((r: any, ri: number) => {
      const cells = stories.map((s: any, i: number) => {
        const c = (r.stories || {})[s.task_id] || {};
        return `<td class="gs${i ? ' sep' : ''}">${dots(c)}</td><td>${videoHtml(c.video)}</td>`;
      }).join('');
      const owed = (r.owed || []).map((o: any) => `<span class="pill pill-red" lang="en">${esc(o.title || o.story_key)}</span>`).join(' ');
      return `<tr><td class="nm"><button type="button" class="kid" data-act="kid" data-i="${ri}" aria-haspopup="dialog">${esc(r.student_name || 'Bạn')}</button>${linkHtml(ri)}<span class="selfread">${esc(selfReadText(r.self_read))}</span></td>${cells}<td class="sep listen ${listensClass(r.listens)}">${esc(r.listens)}</td><td>${owed}</td></tr>`;
    }).join('');
    const legend = LEGEND.map((l) => `<span><span class="dt ${l.cls}"></span> ${esc(l.text)}</span>`).join('') + `<span>${esc(LISTEN_LEGEND)}</span>`;
    return `<div class="card card-w tablecard"><div class="scrollx"><table><tr><th></th>${head1}<th class="sep"></th><th></th></tr>
      <tr><th>Học sinh</th>${head2}<th class="sep">🎧 Nghe</th><th>Bài nợ</th></tr>${rows}</table></div><div class="legend">${legend}</div></div>`;
  }
  function sideHtml(b: any) {
    const rows = missedRows(b.missed, b.stories);
    const titles = missedStories(rows);
    const multi = titles.length > 1;
    const list = rows.length ? `<p class="subline">Giảng lại ở buổi học tới${titles.length ? ' · <span lang="en">' + esc(titles.join(' · ')) + '</span>' : ''}</p>` +
      rows.map((x) => `<div class="miss"><div class="missrow"><span class="misst" lang="en">${esc(x.text)}</span><span class="pill pill-red">${esc(x.ratio)}</span></div>
        <div class="missa">Đáp án: <span lang="en">${esc(x.answer)}</span>${multi ? ` · <span lang="en">${esc(x.title)}</span>` : ''}</div></div>`).join('') : '';
    const tiles = summaryTiles(b.summary).map((t) => `<div class="tile ${t.cls}"><span class="d big">${esc(t.big)}</span><br><span class="tl">${esc(t.label)}</span></div>`).join('');
    return `<div class="card card-w side"><span class="d h2">Cả lớp hay sai</span>${list}<div class="tiles">${tiles}</div></div>`;
  }
  function boardHtml() {
    const b = st.board;
    if (st.loadState === 'loading') return '<p class="status">Đang tải…</p>';
    if (st.loadState === 'error') return `<div class="note-err" role="alert">${esc(st.error)} <button class="btn btn-sm" data-act="reload">Thử lại</button></div>`;
    const bs = boardState(b);
    if (bs === 'empty') return `<div class="card card-w emptycard"><p class="d h2">${EMPTY_WEEK_VI}</p><p class="subline">Thầy bấm nút bên dưới để chọn truyện cho tuần này.</p><button class="btn btn-sun" data-act="assign">📚 Giao bài tuần</button></div>`;
    if (bs === 'norows') return `<div class="card card-w emptycard"><p class="d h2">Lớp này chưa có học sinh</p><p class="subline">Thêm mã Read2Lead ở trang lớp rồi quay lại nhé.</p></div>`;
    return `<div class="grid">${tableHtml(b)}${sideHtml(b)}</div>`;
  }
  function modalHtml() {
    const mm = m();
    if (!mm.open) return '';
    const head = `<div class="mhead"><h1 class="d">Giao bài tuần · ${esc(st.className ? 'Lớp ' + st.className.replace(/^Lớp\s+/i, '') : 'Lớp')}</h1>${levelPill(mm.slots[0].key) ? `<span class="pill pill-ink big">${esc(levelPill(mm.slots[0].key))}</span>` : ''}</div>`;
    if (mm.loadState === 'loading') return `<div class="overlay"><div class="card modal" role="dialog" aria-modal="true">${head}<p class="status">Đang tải…</p></div></div>`;
    if (mm.loadState === 'error') return `<div class="overlay"><div class="card modal" role="dialog" aria-modal="true">${head}<p class="note-err" role="alert">${esc(mm.error)}</p><div class="actions"><button class="btn btn-sm" data-act="close">Đóng</button><button class="btn btn-sm btn-sun" data-act="assign">Thử lại</button></div></div></div>`;
    const choices = assignWeekChoices(today(), mm.week);
    const weekSel = `<select id="ob-week" class="in weeksel" aria-label="Tuần">${(choices.some((c) => c.value === mm.week) ? choices : [{ value: mm.week, label: weekLongLabel(mm.week), selected: true }, ...choices])
      .map((c) => `<option value="${esc(c.value)}"${c.value === mm.week ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>`;
    const slots = mm.slots.slice(0, slotCount(mm.slots[0].key)).map((s: any, i: number) => {
      const opts = ['<option value="">Chọn truyện…</option>', ...mm.catalogue.map((c: any) => `<option value="${esc(c.key)}"${c.key === s.key ? ' selected' : ''}>L${esc(c.level)} · Tháng ${MONTHS.indexOf(c.month) + 1} · ${esc(c.title)}</option>`)].join('');
      const g = s.key ? gameStatus(s.key, mm.games) : null;
      const gameHtml = !g ? '' : g.approved ? `<span class="pill">${esc(g.label)}</span>` : `<span class="pill pill-sand">${esc(g.label)}</span><a class="link" href="${esc(g.link)}">Duyệt câu hỏi →</a>`;
      const cover = s.key ? `<img class="cover" src="/api/admin/osad-games/${encodeURIComponent(s.key)}/asset/pic.jpg" alt="" data-cover>` : '<div class="cover blank"></div>';
      return `<div class="slot"><div class="slotrow"><span class="d num">${i + 1}</span>${cover}
        <select class="in storysel" data-act-change="story" data-i="${i}" aria-label="Truyện ${i + 1}">${opts}</select>
        <div class="seg" role="group" aria-label="Cách làm bài"><button type="button" class="${s.mode === 'retell' ? 'on' : ''}" data-act="mode" data-i="${i}" data-v="retell" aria-pressed="${s.mode === 'retell'}">Kể lại</button><button type="button" class="${s.mode === 'dub' ? 'on' : ''}" data-act="mode" data-i="${i}" data-v="dub" aria-pressed="${s.mode === 'dub'}">Lồng tiếng</button></div>
        <div class="gamecol">${gameHtml}</div></div>${g && !g.approved ? `<p class="warn">${esc(g.warning)}</p>` : ''}</div>`;
    }).join('');
    const owed = owedBoxLines(st.board && st.board.rows);
    const owedHtml = owed.length ? `<div class="owedbox">${owed.map((o) => `Bài nợ đang có: <b>${esc(o.names)}</b> chưa quay <span lang="en">${esc(o.title)}</span>${o.week ? ` (tuần ${esc(o.week)})` : ''}. `).join('')}${esc(OWED_BOX_TAIL)}</div>` : '';
    const n = chosen().length;
    return `<div class="overlay"><div class="card modal" role="dialog" aria-modal="true" aria-labelledby="ob-mt">${head.replace('<h1 ', '<h1 id="ob-mt" ')}
      <div class="weekrow"><label class="lbl" for="ob-week">Tuần</label>${weekSel}<span class="hint">Mở thứ Hai, đóng Chủ nhật. Video chưa nộp tự thành <b>Bài nợ</b>.</span></div>
      ${slots}${owedHtml}
      ${mm.error ? `<p class="note-err" role="alert">${esc(mm.error)}</p>` : ''}${mm.notice ? `<p class="note-ok" role="status">${esc(mm.notice)}</p>` : ''}
      <div class="actions"><button class="btn btn-sm" data-act="close">${mm.notice ? 'Đóng' : 'Huỷ'}</button>${mm.notice ? '' : `<button class="btn btn-sm btn-sun" data-act="save"${mm.saving || !n ? ' disabled' : ''}>${mm.saving ? 'Đang lưu…' : esc(saveLabel(n || 1))}</button>`}</div></div></div>`;
  }
  function render() {
    const b = st.board;
    const wk = b ? b.week_start : st.week;
    const level = b && b.stories && b.stories[0] ? levelOf(b.stories[0].story_key) : null;
    const opts = b ? weekPickerOptions(b.weeks, b.week_start) : [];
    const picker = opts.length ? `<select id="ob-board-week" class="in weeksel small" aria-label="Chọn tuần">${opts.map((o: any) => `<option value="${esc(o.value)}"${o.selected ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>` : '';
    const unmarked = b && b.summary ? b.summary.unmarked : 0;
    const markHref = `/admin/classes?class=${encodeURIComponent(deps.classId)}&mark=1`;
    return `<div class="ob"><div class="bar"><div><a class="back" href="/admin/classes">← ${esc(st.className ? 'Lớp ' + st.className.replace(/^Lớp\s+/i, '') : 'Lớp')}${level ? ' · Level ' + level : ''}</a>
      <h1 class="d title">${esc(b ? boardTitle(b.week_start, b.due_date) : 'Bài về nhà tuần')}</h1></div>
      <div class="barside">${picker}<button class="btn btn-sm" data-act="assign">📚 Giao bài tuần</button><a class="btn btn-sm btn-sun" href="${markHref}">${esc(markLabel(unmarked))}</a></div></div>
      ${boardHtml()}</div>${modalHtml()}${kidHtml()}`;
  }

  return { st, init, openKid, closeKid, retryKid, loadBoard, openAssign, closeAssign, pickWeek, setStory, setMode, save, chosen, render, copyLink, hideLink, weekEnd, mondayOf, weekInRange, today };
}

// ---------- browser bootstrap (skipped under node tests) ----------
if (typeof document !== 'undefined' && document.getElementById('ob-root')) {
  const root = document.getElementById('ob-root') as HTMLElement;
  const classId = new URLSearchParams(location.search).get('class') || '';
  if (!classId) {
    root.innerHTML = '<p class="status">Thiếu mã lớp. <a href="/admin/classes">← Về trang lớp</a></p>';
  } else {
    const app = createBoard({ fetch: (u, i) => fetch(u, { credentials: 'same-origin', ...(i || {}) }), classId,
      setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (t) => clearTimeout(t), onChange: () => draw(),
      copyLink: (code) => copyStudentLink({ fetch: (u: string, i?: any) => fetch(u, { credentials: 'same-origin', ...(i || {}) }), code, origin: location.origin, clipboard: navigator.clipboard, ClipboardItem: (window as any).ClipboardItem, Blob }) });
    const draw = () => {
      const y = window.scrollY;
      const ae = document.activeElement as HTMLElement | null;
      const keep = ae && root.contains(ae) && ae.closest('.kv-c') ? ae.dataset.act || '' : null;   // a redraw must not drop focus inside the open dialog
      root.innerHTML = app.render(); window.scrollTo(0, y);
      const k = app.st.kid;
      document.body.style.overflow = k.open ? 'hidden' : '';   // the page behind the dialog does not scroll
      if (k.open) {
        const c = root.querySelector('.kv-c') as HTMLElement | null;
        const target = (keep && c?.querySelector(`[data-act="${keep}"]`)) as HTMLElement | null;
        if (k.pending === 'in' || keep !== null) (target || c)?.focus({ preventScroll: true });
        k.pending = '';
      } else if (k.pending === 'back') {
        k.pending = '';
        (root.querySelector(`[data-act="kid"][data-i="${k.i}"]`) as HTMLElement | null)?.focus({ preventScroll: true });
      }
    };
    root.addEventListener('click', async (e) => {
      const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!t) return;
      const a = t.dataset.act;
      if (a === 'kidbg') { if (e.target === t) { app.closeKid(); draw(); } return; }   // a tap on the dark area, not inside the dialog
      if (a === 'kid') { const p = app.openKid(+(t.dataset.i as string)); draw(); await p; }
      else if (a === 'kidretry') { const p = app.retryKid(); draw(); await p; }
      else if (a === 'kidclose') app.closeKid();
      else if (a === 'assign') { const p = app.openAssign(); draw(); await p; }
      else if (a === 'link') { const p = app.copyLink(+(t.dataset.i as string)); draw(); await p; }
      else if (a === 'linkhide') app.hideLink();
      else if (a === 'close') app.closeAssign();
      else if (a === 'mode') app.setMode(+(t.dataset.i as string), t.dataset.v as string);
      else if (a === 'save') { const p = app.save(); draw(); await p; }
      else if (a === 'reload') { const p = app.loadBoard(app.st.week || undefined); draw(); await p; }
      else return;
      draw();
    });
    root.addEventListener('focusin', (e) => { const t = e.target as HTMLInputElement; if (t && t.classList && t.classList.contains('linkin')) t.select(); });
    root.addEventListener('change', async (e) => {
      const t = e.target as HTMLSelectElement;
      if (t.id === 'ob-board-week') { const p = app.loadBoard(t.value); draw(); await p; }
      else if (t.id === 'ob-week') await app.pickWeek(t.value);
      else if (t.dataset.actChange === 'story') app.setStory(+(t.dataset.i as string), t.value);
      else return;
      draw();
    });
    root.addEventListener('error', (e) => { const img = e.target as HTMLElement; if (img && img.hasAttribute && img.hasAttribute('data-cover')) { img.outerHTML = '<div class="cover blank"></div>'; } }, true);
    document.addEventListener('keydown', (e) => {
      if (app.st.kid.open) {
        if (e.key === 'Escape') { app.closeKid(); draw(); return; }
        if (e.key === 'Tab') {   // keep Tab inside the dialog
          const c = root.querySelector('.kv-c') as HTMLElement | null; if (!c) return;
          const f = [...c.querySelectorAll<HTMLElement>('button, summary, a[href], [tabindex="0"]')].filter((n) => !(n as HTMLButtonElement).disabled);
          if (!f.length) return;
          const first = f[0], last = f[f.length - 1], cur = document.activeElement;
          if (e.shiftKey && (cur === first || cur === c)) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
          else if (!c.contains(cur)) { e.preventDefault(); first.focus(); }
        }
        return;
      }
      if (e.key === 'Escape' && app.st.m.open) { app.closeAssign(); draw(); }
    });
    draw();
    void app.init().then(draw);
  }
}
