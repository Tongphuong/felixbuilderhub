import { requestLessonAssignment } from './read2lead-lesson-help.mjs';
import { buildHeroCta, statusMeta } from '../lib/r2l-hero';
import { renderMonster } from '../lib/monster-avatar';
import { renderBoards } from '../lib/r2l-ranks';
import { normalizeStudentCode, studentEntry } from '../lib/read2lead/student-entry.mjs';
// Homework v2 helpers load lazily too (only a marked homework card needs them), so a load failure can never block the home.
let v2: any = null;
let solo: any = null;
const loadSolo = async () => { try { solo ||= await import('../lib/osad-games/solo.mjs'); } catch { solo = null; } return solo; };
const loadV2 = async () => { try { v2 ||= await import('../lib/r2l-homework-v2-view.mjs'); } catch { v2 = null; } return v2; };

// The Christmas season switch and the Christmas helpers load lazily (dynamic import): the logged-out and plain
// home paths never need them, and a failure to load them can never block reading.
void import('./r2l-season').catch(() => { /* decoration only */ });
let xmasLib: any = null;
const loadXmas = async () => { try { xmasLib ||= await import('../lib/r2l-xmas-home.mjs'); } catch { xmasLib = null; } return xmasLib; };
const HOME_TARGETS = ['/read2lead/lesson', '/read2lead/homework'];   // the home may open the lesson page or the homework page
const prizeSeenKey = (code: string) => 'r2l_xmas_prize_seen:' + String(code || '').toUpperCase();
const root = document.querySelector<HTMLElement>('[data-child-home]');
if (root) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const button = el<HTMLButtonElement>('home-open');
  let accessCode = '', busy = false, loadId = 0;
  const number = (value: unknown) => new Intl.NumberFormat('vi-VN').format(Math.max(0, Number(value) || 0));
  const phase = (name: string) => {
    for (const key of ['loading', 'ready', 'error', 'entry']) el('home-' + key).hidden = key !== name;
    root.setAttribute('aria-busy', String(name === 'loading'));
    root.setAttribute('data-phase', name);
  };
  const setLabel = (text: string) => { el('home-open-label').textContent = text; };
  // The one yellow control per state: the story button, or "Mở thư viện" when there is no story.
  const setHomeState = (name: 'first-visit' | 'mid-story' | 'no-story' | 'public' | 'rest' | 'wait' | 'hw-todo' | 'hw-done') => {
    const home = el('home-ready');
    home.setAttribute('data-home-state', name);
    // 'public' = a child outside the class (gifts closed) with no homework and no lesson started: the library is the one button,
    // the companion stays awake and the rankings stay, but the old lesson map and the duplicate library link go.
    const pub = name === 'public';
    const empty = name === 'no-story' || pub;
    const hw = name === 'hw-todo' || name === 'hw-done';
    // Homework states replace the story card and the map; the library is a second button (or the primary when there is no homework).
    el('home-hw').hidden = !hw;
    el('home-more').hidden = !hw;
    el('home-lib').hidden = empty || hw; el('home-lib-b').hidden = el('home-lib').hidden;
    el('home-story-card').hidden = hw;
    el('home-library').hidden = !empty;
    button.hidden = empty || hw || name === 'rest';
    // Exactly one element carries the design id of the single sun-yellow primary.
    for (const node of [el('home-library'), button, el('hw-go'), el('home-more-go')]) node.removeAttribute('data-design');
    if (empty) el('home-library').setAttribute('data-design', 'home.primary');
    else if (name === 'hw-todo') el('hw-go').setAttribute('data-design', 'home.primary');
    else if (name !== 'rest') button.setAttribute('data-design', 'home.primary');
    document.querySelectorAll<HTMLElement>('.rh__new').forEach(tag => { tag.hidden = name !== 'first-visit'; });
    // The public state shows the normal landscape picture; the dashed book tile is for the real no-story state only.
    el('home-nostory-tile').hidden = !empty || pub;
    el('home-cover').hidden = empty && !pub;
    el('home-map').hidden = empty || hw || name === 'rest';
    el('home-rankings').closest('aside')!.hidden = empty && !pub;
    if (empty && !pub) el('home-rank-progress').hidden = true;
    el('home-personal-progress').hidden = empty && !pub;
    el('home-zz').hidden = !empty || pub;
    el('home-pet').classList.toggle('r2l-m-bob', !empty || pub);
    const kid = (el('home-name').textContent || 'con').trim();
    const bubble = name === 'hw-todo' ? 'Có bài tập mới!' : name === 'hw-done' ? 'Giỏi lắm, ' + kid + '!' : name === 'first-visit' ? 'Hôm nay có truyện mới!' : name === 'mid-story' ? 'Mình đọc tiếp nhé!' : pub ? 'Mình nghe truyện nhé!' : '';
    for (const id of ['home-bubble', 'home-bubble-phone']) { el(id).textContent = bubble; el(id).hidden = !bubble; }
  };
  // step: 0 = reading, 1 = Minny questions, 2 = picture retell, 3 = all done.
  const paintMap = (step: number, compact: boolean) => {
    el('home-map').classList.toggle('rh__map--compact', compact);
    [1, 2, 3].forEach(n => {
      const li = el('home-step-' + n);
      const state = step >= n ? 'done' : step === n - 1 ? 'now' : 'next';
      li.dataset.state = state;
      const node = li.querySelector('.r2l-node') as HTMLElement;
      node.classList.toggle('r2l-n-done', state === 'done');
      node.classList.toggle('r2l-n-now', state === 'now');
      node.classList.toggle('r2l-m-halo', state === 'now');
      node.classList.toggle('r2l-n-next', state === 'next');
      node.style.background = state === 'now' ? '#FFC83D' : '';
    });
    (el('home-step-1').querySelector('.rh__here') as HTMLElement).hidden = compact || step !== 0;
  };
  // ---- Christmas: the 24-door calendar (progress.christmas) and the homework card ----
  const DOOR_GIFT = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="12" rx="2" fill="#FFF8E7" stroke="#17324D" stroke-width="1.6"></rect><rect x="2" y="6" width="20" height="4" rx="1.5" fill="#D7263D" stroke="#17324D" stroke-width="1.6"></rect><path d="M12 6v15" stroke="#D7263D" stroke-width="3"></path></svg>';
  const paintCalendar = (xmas: any, justSubmitted: boolean, lib: any) => {
    const cal = el('home-cal');
    if (!xmas?.active || !lib) { cal.hidden = true; return; }
    const today = String(xmas.today_vn || ''), day = Number(today.slice(8, 10)) || 0, month = Number(today.slice(5, 7)) || 12;
    const doors = lib.doorStates(xmas);
    const opened = doors.filter(d => d.state === 'open').length;
    el('home-cal-today').textContent = 'Hôm nay: ' + day + '/' + month;
    el('home-cal-count').textContent = opened + ' / 24 cửa';
    el('home-cal-fill').style.width = Math.round((opened / 24) * 100) + '%';
    el('home-cal-today').dataset.count = ' · ' + opened + ' / 24 cửa';
    el('home-doors').replaceChildren(...doors.map(d => {
      const door = document.createElement('div');
      door.className = 'rh__door rh__door--' + d.state; door.setAttribute('role', 'img');
      door.setAttribute('aria-label', d.state === 'open' ? 'Cửa ' + d.n + ' đã mở' : d.state === 'today' ? 'Cửa ' + d.n + ', hôm nay mở được' : d.n > d.maxToday ? 'Cửa ' + d.n + ', chưa tới ngày' : 'Cửa ' + d.n + ', chưa mở');
      if (d.state === 'open') door.innerHTML = DOOR_GIFT; else door.textContent = String(d.n);
      return door;
    }));
    // "Đã mở cửa N" after a hand-in today, and when the next door is not yet due.
    const last = (xmas.doors_open || []).length ? Math.max(...xmas.doors_open) : 0;
    const next = xmas.next_door, waiting = Number.isInteger(next) && next > (month === 12 ? day : 24);
    const tag = el('home-cal-tag');
    tag.textContent = 'Đã mở cửa ' + last; tag.hidden = !(last && (justSubmitted || waiting));
    const note = el('home-cal-next');
    note.textContent = next === null ? 'Con đã mở đủ 24 cửa!' : waiting ? 'Cửa ' + next + (next === day + 1 ? ' mở được từ ngày mai (' + next + '/12).' : ' mở được từ ngày ' + next + '/12.') : '';
    note.hidden = !note.textContent;
    cal.hidden = false;
  };
  // Homework mode card (picture hp-kid-home): built from progress.homework_week. It replaces R1's "Bài tập về nhà" card.
  const hwEsc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
  const hwCheck = '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10" stroke="#fff" stroke-width="3.4" fill="none" stroke-linecap="round"></path></svg>';
  const paintHomework = (week: any, solo: any) => {
    const stories: any[] = week?.stories || [], owed: any[] = week?.owed || [];
    const due = solo.weekdayDmy(week?.due_date);
    el('hpc-due').textContent = due ? 'Hạn: ' + due : ''; el('hpc-due').hidden = !due || !stories.length;
    const total = Math.max(owed.length, Number(week?.owed_total) || 0);
    el('hpc-owe').hidden = !owed.length;
    el('hpc-owe-n').textContent = (owed.length === 1 ? 1 : total || owed.length) + ' bài nợ:';
    el('hpc-owe-title').textContent = owed.map(o => o.title).join(' · ');
    const cover = (id: string) => `<div class="hp-cover" data-cover="${hwEsc(id)}" style="background-size:500% auto;background-position:0% 28%" aria-hidden="true"></div>`;
    el('hpc-stories').innerHTML = stories.map(st => `<div class="hpc__st" data-task="${hwEsc(st.task_id)}">${cover(st.task_id)}<div style="flex:1;min-width:0"><div class="hp-d" lang="en">${hwEsc(st.title)}</div><div class="hp-mini">${solo.miniDots(st).map((d: any) => d.id === 'video' ? `<span class="${d.kind}" aria-hidden="true">${d.kind === 'okvid' ? hwCheck : '🎬'}</span>` : `<span class="${d.kind}" aria-hidden="true">${d.kind === 'ok' ? hwCheck : d.n}</span>`).join('')}<b>${solo.doneCount(st)}/5</b></div></div></div>`).join('');
    el('hpc-stories').querySelectorAll<HTMLElement>('[data-cover]').forEach(node => {
      const url = '/api/read2lead-homework-asset?code=' + encodeURIComponent(accessCode) + '&task=' + encodeURIComponent(node.dataset.cover || '') + '&name=pic.jpg', img = new Image();
      img.onload = () => { node.style.backgroundImage = `url("${url}")`; }; img.onerror = () => node.setAttribute('data-fallback', ''); img.src = url;
    });
    el('hpc-listen').hidden = !stories.length;
    const pct = solo.listenPct(week?.listens);
    el('hpc-fill').style.width = pct + '%'; el('hpc-bar').setAttribute('aria-valuenow', String(pct)); el('hpc-listen-n').textContent = solo.listenText(week?.listens) + ' lần nghe';
    el<HTMLAnchorElement>('hw-go').href = '/read2lead/homework?code=' + encodeURIComponent(accessCode);
    el('hw-go').textContent = stories.length ? 'Làm bài về nhà →' : 'Quay video bài nợ →';
  };
  // One-time "Thầy Felix đã chấm bài!" screen: once per sub_id + marked_at (localStorage r2l_hw_mark_seen; at most once per page load if storage throws).
  const seenThisPage = new Set<string>();
  const storage = () => { try { return window.localStorage; } catch { return null; } };
  const celebrateMark = (hw: any) => {
    const box = document.getElementById('hw-celebrate'); if (!box || !v2 || !v2.celebrationDue(hw, storage(), seenThisPage)) return;
    const { celebrationSeen, openCelebration, markedView, shortDate } = v2;
    const view = markedView(hw), stamp = shortDate(hw.assigned_at);
    el('hwc-week').textContent = (stamp ? 'Bài tuần ' + stamp + ' · ' : 'Bài về nhà · ') + (hw.title || '');
    el('hwc-gems').textContent = '+' + view.diamonds;
    el('hwc-note').textContent = view.note; el('hwc-note-row').hidden = !view.note;
    el<HTMLAnchorElement>('hwc-log').href = '/read2lead/homework?code=' + encodeURIComponent(accessCode);
    openCelebration({ box, closeBtn: el('hwc-close'), doc: document, hw, store: storage(), session: seenThisPage });
    el('hwc-log').onclick = () => { celebrationSeen(hw, storage(), seenThisPage); };   // navigates; the mark is already acknowledged
    el('hwc-close').focus({ preventScroll: true });
  };
  const rankChip = (ladder: any, fallback: string) => {
    // One rank notation everywhere: the ladder's own label ("Bạc III"), same as "Sắp lên {next_label_vi}".
    const name = String(ladder?.label_vi || ladder?.tier_name_vi || fallback || '').trim();
    if (!name) return;
    const stars = Math.max(0, Number(ladder?.stars) || 0);
    el('home-rank-text').textContent = name + (stars ? ' ' + '★'.repeat(stars) : '');
    // Design tiers: Đồng bronze, Bạc silver, Vàng gold; higher tiers reuse silver / diamond / Minny red.
    const fills = ['#E8A06B', '#C9D3DE', '#FFC83D', '#C9D3DE', '#3CC8F0', '#E0362C', '#E0362C', '#E0362C'];
    el('home-rank-shield').setAttribute('fill', fills[Math.max(0, Math.min(fills.length - 1, Number(ladder?.tier_index) || 0))]);
    el('home-rank-chip').hidden = false;
  };
  const error = (message: string, retry = true) => {
    el('home-error-message').textContent = message; el('home-retry').hidden = !retry; phase('error');
  };
  const entry = (message = '') => {
    accessCode = ''; el('home-wallet').hidden = true;
    el('home-entry-message').textContent = message;
    el<HTMLInputElement>('home-code').setAttribute('aria-invalid', String(Boolean(message)));
    phase('entry');
    void loadPublicRanks();
    void initSignup();
  };
  const readJson = async (response: Response) => {
    const data = await response.json();
    if (!response.ok || data.ok === false) throw Object.assign(new Error(data.message || 'Mình chưa mở được góc đọc sách. Con thử lại nhé.'), { status: response.status });
    return data;
  };
  // Rankings are decoration for the main flow: a failure here must never block reading.
  async function loadRanks(code: string) {
    try {
      const data = await readJson(await fetch('/api/read2lead-leaderboard?limit=3&code=' + code));
      const boards = data.boards || {};
      renderBoards(boards, el('home-rank-xp'), el('home-rank-diamonds'));
      const xp = boards.xp?.own, dia = boards.diamonds?.own, parts: string[] = [];
      if (xp?.rank) parts.push('XP #' + xp.rank);
      if (dia?.rank) parts.push('💎 #' + dia.rank);
      // One wrapped run with the footer text: "Con đang hạng XP #1 · 💎 #1 · Đọc truyện để lên bảng nhé! · Xem cả bảng".
      el('home-rank-own').textContent = parts.length ? 'Con đang hạng ' + parts.join(' · ') + ' · ' : '';
      el('home-rank-own').hidden = !parts.length;
    } catch { /* keep the card with its default text */ }
  }
  // Logged-out card: same renderer, no code. Empty or failed = card stays hidden; the page never blanks.
  let publicRanksLoaded = false;
  async function loadPublicRanks() {
    if (publicRanksLoaded) return;
    publicRanksLoaded = true;
    try {
      const data = await readJson(await fetch('/api/read2lead-leaderboard?limit=3'));
      const drawn = renderBoards(data.boards, el('entry-rank-xp'), el('entry-rank-diamonds'), null);
      // A board nobody is on yet is left out, so the other one fills the card.
      el('entry-col-xp').hidden = !(data.boards?.xp?.leaders || []).length;
      el('entry-col-diamonds').hidden = !(data.boards?.diamonds?.leaders || []).length;
      el('entry-rankings').hidden = drawn === 0;
    } catch { el('entry-rankings').hidden = true; publicRanksLoaded = false; }
  }
  async function load() {
    const id = ++loadId;
    let wasRemembered = false;
    phase('loading'); el('home-wallet').hidden = true;
    try {
      const params = new URLSearchParams(location.search);
      el('home-speaking-note').hidden = params.get('from') !== 'speaking';
      // Only the bare /read2lead address reopens the child THIS tab already signed in as;
      // /r2l/start and any explicit code or link never use a remembered identity.
      let remembered = '';
      try { remembered = sessionStorage.getItem('r2l_access_code') || ''; } catch { remembered = ''; }
      const requested = studentEntry(params, { allowRemembered: location.pathname.replace(/\/$/, '') === '/read2lead', remembered });
      wasRemembered = requested.kind === 'remembered';
      if (requested.kind === 'manual') {
        try { sessionStorage.removeItem('r2l_access_code'); } catch { /* Nothing stored to read. */ }
        entry(); return;
      }
      // Invalid explicit personal links never fall back to another stored identity.
      if (requested.kind === 'link') {
        if (!requested.token) { entry('Link này chưa đủ mã. Con nhập mã học sinh bên dưới nhé.'); return; }
        const identity = await readJson(await fetch('/api/r2l-link?token=' + encodeURIComponent(requested.token)));
        if (id !== loadId) return;
        accessCode = identity.access_code || '';
      } else accessCode = requested.code;
      if (!accessCode) { entry('Con kiểm tra lại mã học sinh nhé. Mã bắt đầu bằng R2L-.'); return; }
      const code = encodeURIComponent(accessCode);
      const data = await readJson(await fetch('/api/read2lead-progress?code=' + code));
      if (id !== loadId) return;
      try { sessionStorage.setItem('r2l_access_code', accessCode); } catch { /* Storage is optional. */ }
      const state = data.read2lead_state || {}, progress = data.progress || {};
      el('home-name').textContent = progress.student_name || data.student_name || 'con';
      el('home-diamonds').textContent = number(state.diamonds); el('home-wallet').hidden = false;
      rankChip(state.rank_ladder, state.rank_title);
      // "Sắp lên {next}" + a bar at stars / stars_per_division: the real ladder fields, never invented XP.
      const ladder = state.rank_ladder, per = Number(ladder?.stars_per_division) || 0;
      const showRank = per > 0 && !ladder?.is_apex && Boolean(ladder?.next_label_vi);
      el('home-rank-progress').hidden = !showRank;
      if (showRank) {
        const stars = Math.max(0, Math.min(per, Number(ladder.stars) || 0));
        el('home-rank-next').textContent = 'Sắp lên ' + ladder.next_label_vi;
        el('home-rank-stars').textContent = stars + ' / ' + per + ' ★';
        el('home-rank-fill').style.width = Math.round((stars / per) * 100) + '%';
      }
      const streak = Number(state.streak_days ?? progress.streak_days) || 0;
      el('home-streak-text').textContent = number(streak) + ' ngày'; el('home-streak').hidden = streak < 1;
      const xmas = data.christmas?.active ? data.christmas : null;
      const homeworkWeek = progress.homework_week ?? data.homework_week ?? null;
      const hasWork = Boolean(homeworkWeek && (((homeworkWeek.stories || []).length) || ((homeworkWeek.owed || []).length)));
      const retired = data.original_pack_retired === true;
      el('home-kicker').textContent = xmas ? 'Giáng sinh vui vẻ!' : 'Góc đọc sách của con';
      const pack = progress.current_pack, cta = buildHeroCta(pack, data, accessCode, params.get('done') === '1');
      const resting = cta.action === 'rest', waiting = cta.action === 'wait';
      const original = pack && pack.schema_version !== 'story-mission-v1';
      el('home-step-two').textContent = original ? 'Hiểu truyện' : 'Trả lời Minny';
      el('home-step-three').textContent = original ? 'Luyện nói' : 'Kể qua tranh';
      // A pack that is assigned but never opened is "first visit"; one with saved progress is "mid-story".
      const steps = (pack?.web_lesson_steps || {}) as Record<string, unknown>;
      const started = cta.action === 'lesson' && Boolean(pack?.story_session ? !pack.story_session.complete : steps.read_completed_at || steps.listen_completed_at);
      const homeState = resting ? 'rest' : waiting ? 'wait' : started ? 'mid-story' : 'first-visit';
      // Homework (this week's class video) is the main card; with none, the library is. An old unfinished book is retired:
      // home never says "Đọc tiếp" for it.
      const hwState = hasWork ? 'hw-todo' : null;
      const giftsClosed = data.gifts_open === false || state.gifts_open === false || progress.gifts_open === false;
      const publicHome = giftsClosed && !hwState && !started;
      const noWork = !hwState && !publicHome && retired;
      setHomeState(hwState || (publicHome ? 'public' : noWork ? 'no-story' : homeState));
      setLabel(started ? 'Đọc tiếp' : 'Mở truyện'); button.disabled = waiting;
      el('home-cal-lead').textContent = giftsClosed ? 'Nghe hết' : 'Nộp bài tập hoặc nghe hết';
      const lib = xmas ? await loadXmas() : null;
      if (id !== loadId) return;
      if (homeworkWeek?.latest_mark) await loadV2();
      if (hwState) await loadSolo();
      if (id !== loadId) return;
      if (hwState && solo) paintHomework(homeworkWeek, solo);
      else if (hwState) { el('home-hw').hidden = true; }
      // The celebration keys on homework_week.latest_mark (sub_id + marked_at, the same localStorage rule as R1).
      if (homeworkWeek?.latest_mark) { const m = homeworkWeek.latest_mark; celebrateMark({ status: 'marked', sub_id: m.sub_id, title: m.title, mark: { diamonds: m.diamonds, note: m.note, marked_at: m.marked_at } }); }
      paintCalendar(xmas, false, lib);
      const title = pack?.story_title || '';
      const hasTitle = cta.action === 'lesson' && Boolean(title);
      el('home-heading').textContent = resting ? 'Con đã xong hôm nay!' : hasTitle ? title : 'Hôm nay mình đọc nhé!';
      el('home-heading').toggleAttribute('lang', hasTitle); if (hasTitle) el('home-heading').setAttribute('lang', 'en');
      el('home-instruction').textContent = resting ? 'Kết quả đã được lưu. Con nghỉ nhé, hẹn gặp con lần sau!' : pack?.review_only ? 'Ôn lại truyện · Không cộng thêm thưởng' : cta.action === 'lesson' ? statusMeta(data.state, pack).label : waiting ? 'Truyện đang được chuẩn bị. Con quay lại sau một chút nhé.' : 'Một câu chuyện đang chờ con.';
      // First visit: the title is enough; the status line ("Đang đọc") is for a story that is already open.
      el('home-instruction').hidden = hasTitle && !started && !pack?.review_only;
      const level = String(pack?.level || progress.current_level || '');
      el('home-level-tag').textContent = level; el('home-level-tag').hidden = !level || !hasTitle || started;
      if (publicHome) {
        el('home-heading').textContent = 'Hôm nay mình nghe truyện nhé!'; el('home-heading').removeAttribute('lang');
        el('home-instruction').textContent = 'Nghe truyện, vượt thử thách và nhận kim cương.'; el('home-instruction').hidden = false;
        el('home-level-tag').hidden = true;
      } else if (noWork) {
        el('home-heading').textContent = 'Hôm nay chưa có bài tập'; el('home-heading').removeAttribute('lang');
        el('home-instruction').textContent = 'Con nghe một truyện One Story a Day nhé. Nghe hết 1 truyện: +10 kim cương.'; el('home-instruction').hidden = false;
        el('home-level-tag').hidden = true;
      }
      paintMap(started ? Math.min(2, statusMeta(data.state, pack).step) : 0, started);
      const count = Number(progress.completed_packs || state.completed_packs || 0);
      el('home-personal-progress').textContent = count > 0 ? `Con đã đọc ${number(count)} truyện.${resting || publicHome ? '' : ' Mình tiếp tục từng bước nhé!'}` : 'Bắt đầu câu chuyện đầu tiên của con nhé.';
      el<HTMLAnchorElement>('home-companion').href = '/read2lead/companion?code=' + code;
      el<HTMLAnchorElement>('home-board-link').href = '/read2lead/leaderboard?code=' + code;
      el<HTMLAnchorElement>('home-library').href = '/read2lead/library?code=' + code;
      el<HTMLAnchorElement>('home-lib').href = '/read2lead/library?code=' + code;
      el<HTMLAnchorElement>('home-lib-b').href = '/read2lead/library?code=' + code;
      el<HTMLAnchorElement>('home-more-go').href = '/read2lead/library?code=' + code;
      el<HTMLAnchorElement>('prize-wear').href = '/read2lead/companion?hat=santa&code=' + code;
      void loadRanks(code);
      el<HTMLAnchorElement>('home-parent').href = '/ho-so?code=' + code + '&role=parent';
      const monster = state.avatar?.monster;
      if (monster) {
        const child = document.createElement('div'); el('home-pet').replaceChildren(child);
        // The design's r2l-m-bob (on #home-pet) does the moving; the avatar renderer's own float stays off.
        renderMonster(child, monster, { size: 'large', animate: false, withCosmetics: true, equipped: state.equipped, equippedDisplay: state.equipped_display });
        const mini = document.createElement('div'); el('home-comp-avatar').replaceChildren(mini);
        renderMonster(mini, monster, { size: 'small', animate: false, withCosmetics: true, compactCosmetics: true, equipped: state.equipped, equippedDisplay: state.equipped_display });
      }
      // The prize: shown once, on the first home load after the 24th door (per child, remembered on this device).
      let seen = false;
      try { seen = localStorage.getItem(prizeSeenKey(accessCode)) === '1'; } catch { seen = false; }
      if (xmas?.hat_unlocked === true && !seen) {
        if (monster) {
          const big = document.createElement('div'); el('prize-pet').replaceChildren(big);
          renderMonster(big, monster, { size: 'large', animate: false, withCosmetics: true, equipped: state.equipped, equippedDisplay: state.equipped_display });
        }
        phase('ready'); el('home-ready').hidden = true; el('home-prize').hidden = false;
        root.setAttribute('data-phase', 'prize');
        return;
      }
      el('home-prize').hidden = true;
      phase('ready');
    } catch (cause: any) {
      if (id !== loadId) return;
      // A remembered child that the server no longer accepts: forget it, show the plain code form.
      if (wasRemembered && cause.status && cause.status < 500) { try { sessionStorage.removeItem('r2l_access_code'); } catch { /* ignore */ } entry(); return; }
      entry(cause instanceof TypeError ? 'Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.' : [400,401,403,404,410].includes(cause.status) ? 'Mình chưa mở được bằng mã hoặc link này. Con kiểm tra lại mã, hoặc nhờ ba mẹ giúp nhé.' : 'Chưa mở được góc đọc sách. Con thử lại sau một chút nhé.');
    }
  }
  el('home-entry-form').addEventListener('submit', async event => {
    event.preventDefault();
    const submit = el<HTMLButtonElement>('home-entry-submit');
    if (submit.disabled) return;
    const code = normalizeStudentCode(el<HTMLInputElement>('home-code').value);
    if (!code) { entry('Con kiểm tra lại mã học sinh nhé. Mã bắt đầu bằng R2L-.'); el('home-code').focus(); return; }
    el<HTMLInputElement>('home-code').value = code;
    submit.disabled = true;
    history.replaceState({}, '', '/read2lead?code=' + encodeURIComponent(code));
    try { await load(); } finally { submit.disabled = false; }
  });
  button.addEventListener('click', async () => {
    if (busy || !accessCode) return;
    busy = true; button.disabled = true; el('home-action-status').textContent = 'Đang mở truyện của con…';
    try {
      const data = await requestLessonAssignment({code:accessCode});
      if ((data.ok || data.error === 'previous_pack_needs_review') && data.lesson_link) {
        const target = new URL(data.lesson_link, location.origin);
        if (target.origin !== location.origin || !HOME_TARGETS.includes(target.pathname)) throw Error('Chưa mở được truyện. Con thử lại nhé.');
        location.assign(target.href); return;
      }
      throw Error(data.message || 'Chưa có truyện phù hợp. Con quay lại sau một chút nhé.');
    } catch (cause: any) {
      // The server answered "no story for you right now" (503 account_generation_job_not_integrated):
      // show the friendly empty state (sleepy companion + "Mở thư viện") instead of a bare error line.
      if (/^Chưa có truyện phù hợp/.test(String(cause?.message || ''))) {
        el('home-heading').textContent = 'Truyện mới đang trên đường tới!';
        el('home-heading').removeAttribute('lang');
        el('home-instruction').textContent = 'Hôm nay Coach Felix chưa gửi truyện mới. Trong lúc chờ, con đọc lại một truyện con thích nhé.';
        el('home-action-status').textContent = '';
        el('home-level-tag').hidden = true;
        setHomeState('no-story');
        busy = false; button.disabled = false;
        return;
      }
      el('home-action-status').textContent = cause instanceof TypeError ? 'Mất kết nối. Con thử lại nhé; bài đã lưu vẫn còn.' : cause.message;
      busy = false; button.disabled = false;
    }
  });
  // --- Free sign-up card (logged-out only). The card lives inside #home-entry, so it is hidden whenever
  // the child is signed in; Turnstile is only loaded when the logged-out state is actually shown.
  const TURNSTILE_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  let turnstileToken = '', turnstileWidget: unknown = null, turnstileLoading: Promise<void> | null = null, signupBusy = false, signupNavigating = false;
  const signupMessage = (text: string) => {
    el('signup-message').textContent = text;
  };
  const resetTurnstile = () => {
    turnstileToken = '';
    const t = (window as any).turnstile;
    try { if (t && turnstileWidget !== null) t.reset(turnstileWidget); } catch { /* widget gone; next render recreates it */ }
  };
  function loadTurnstile(): Promise<void> {
    if ((window as any).turnstile) return Promise.resolve();
    if (turnstileLoading) return turnstileLoading;
    turnstileLoading = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = TURNSTILE_SRC; script.async = true; script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => { turnstileLoading = null; reject(new Error('turnstile_load_failed')); };
      (document.head || document.body || root).appendChild(script);
    });
    return turnstileLoading;
  }
  const WATCHDOG_MESSAGE = 'Ô xác minh chưa hiện được. Ba mẹ tải lại trang hoặc nhắn Zalo Felix nhé.';
  let signupReady = false;
  async function initSignup() {
    if (signupReady || !document.getElementById('signup-card')) return;
    signupReady = true;
    try {
      await loadTurnstile();
      const t = (window as any).turnstile, siteKey = el('signup-card').getAttribute?.('data-turnstile-sitekey');
      if (!t || !siteKey) throw new Error('turnstile_missing');
      turnstileWidget = t.render(el('signup-turnstile'), {
        sitekey: siteKey, language: 'vi', theme: 'light',
        callback: (token: string) => { turnstileToken = token; if (el('signup-message').textContent === WATCHDOG_MESSAGE) signupMessage(''); },
        'expired-callback': () => { turnstileToken = ''; },
        // Turnstile's own failure signals: tell the family right away.
        'error-callback': () => { turnstileToken = ''; signupMessage(WATCHDOG_MESSAGE); },
        'unsupported-callback': () => { turnstileToken = ''; signupMessage(WATCHDOG_MESSAGE); },
      });
      // Fallback for a silent block: Turnstile keeps its iframe in a CLOSED shadow root, so it cannot be
      // looked up. Judge by size instead: a drawn widget (managed checkbox ~65px) gives its host element
      // height. A visible-but-unclicked widget is therefore never flagged.
      setTimeout(() => {
        const host = el('signup-turnstile').firstElementChild as HTMLElement | null;
        const drawn = host ? host.getBoundingClientRect().height > 40 : false;
        if (!turnstileToken && !drawn) signupMessage(WATCHDOG_MESSAGE);
      }, 10000);
    } catch { signupReady = false; signupMessage('Chưa tải được ô xác minh. Con tải lại trang hoặc nhờ ba mẹ giúp nhé.'); }
  }
  // Server messages are shown only when they are Vietnamese; anything else gets a kind fallback.
  const VIETNAMESE = /[àáảãạâầấẩẫậăằắẳẵặèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;
  const kindSignupMessage = (message: unknown) => typeof message === 'string' && VIETNAMESE.test(message) ? message : 'Mình chưa tạo được mã. Con thử lại sau một chút nhé.';
  const safeSignupTarget = (link: unknown) => {
    try {
      const target = new URL(String(link || ''), location.origin);
      return target.origin === location.origin ? target.href : '';
    } catch { return ''; }
  };
  // After a sign-up the family stays here until "Vào học", so they can keep the code and link.
  let savedLink = '', leftByEnter = false;
  const showSaved = (on: boolean) => {
    for (const id of ['signup-title', 'signup-intro', 'signup-form']) el(id).hidden = on;
    el('signup-saved').hidden = !on;
    el('signup-copy').textContent = 'Sao chép link';
    el('signup-copy-help').textContent = '';
  };
  el('signup-copy')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(savedLink);
      el('signup-copy').textContent = 'Đã chép ✓';
      el('signup-copy-help').textContent = '';
    } catch {
      // No clipboard, or the browser refused: select the link so it can be copied by hand.
      try {
        const range = document.createRange();
        range.selectNodeContents(el('signup-saved-link'));
        const selection = window.getSelection();
        selection?.removeAllRanges(); selection?.addRange(range);
      } catch { /* the link stays on screen and selectable */ }
      el('signup-copy-help').textContent = 'Ba mẹ nhấn giữ vào link để sao chép nhé.';
    }
  });
  el('signup-enter')?.addEventListener('click', () => { if (savedLink) { leftByEnter = true; location.assign(savedLink); } });
  el('signup-form')?.addEventListener('submit', async event => {
    event.preventDefault();
    if (signupBusy) return;
    const name = el<HTMLInputElement>('signup-name').value.trim().replace(/\s+/g, ' ');
    const age = Number(el<HTMLSelectElement>('signup-age').value);
    const gender = el<HTMLInputElement>('signup-gender-boy').checked ? 'boy' : el<HTMLInputElement>('signup-gender-girl').checked ? 'girl' : '';
    if (!name || name.length > 20) { signupMessage(name ? 'Tên của con dài quá. Con viết tối đa 20 chữ nhé.' : 'Con nhập tên của con nhé.'); el('signup-name').setAttribute('aria-invalid', 'true'); el('signup-name').focus(); return; }
    if (!Number.isInteger(age) || age < 5 || age > 14) { signupMessage('Con chọn tuổi của con nhé.'); el('signup-age').focus(); return; }
    if (!gender) { signupMessage('Con chọn bé trai hay bé gái nhé.'); return; }
    if (!turnstileToken) { signupMessage('Con bấm vào ô xác minh "Tôi là người thật" ở trên nhé.'); void initSignup(); return; }
    signupMessage(''); signupBusy = true;
    const submit = el<HTMLButtonElement>('signup-submit');
    submit.disabled = true;
    try {
      const response = await fetch('/api/signup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ student_name: name, student_age: age, child_gender: gender, turnstile_token: turnstileToken }),
      });
      let data: any = {};
      try { data = await response.json(); } catch { data = {}; }
      if (response.ok && data.ok === true) {
        const target = data.link ? safeSignupTarget(data.link) : '';
        const code = typeof data.code === 'string' ? data.code : '';
        // Success: stay disabled and busy, so a second tap cannot mint a second code.
        if (target && code) {
          signupNavigating = true; savedLink = target;
          el('signup-saved-code').textContent = code;
          el('signup-saved-link').textContent = target;
          showSaved(true);
          el('signup-card').scrollIntoView?.({ block: 'start' });
          el('signup-saved-title').focus({ preventScroll: true });
          return;
        }
        signupMessage('Mã đã tạo nhưng mình chưa mở được link. Con thử lại nhé.'); resetTurnstile(); return;
      }
      // 503 signup_disabled and every other refusal: show the message; the code box above stays usable.
      signupMessage(kindSignupMessage(data.message)); resetTurnstile();
    } catch {
      signupMessage('Chưa kết nối được. Con kiểm tra mạng rồi thử lại nhé.'); resetTurnstile();
    } finally { if (!signupNavigating) { signupBusy = false; submit.disabled = false; } }
  });
  // Prize: either button remembers that this child has seen it (a per-device convenience; storage may be blocked).
  const prizeSeen = () => { try { localStorage.setItem(prizeSeenKey(accessCode), '1'); } catch { /* optional */ } };
  el('prize-wear').addEventListener('click', prizeSeen);
  el('prize-home').addEventListener('click', () => { prizeSeen(); el('home-prize').hidden = true; el('home-ready').hidden = false; root.setAttribute('data-phase', 'ready'); window.scrollTo(0, 0); });
  el('home-retry').addEventListener('click', load);
  window.addEventListener('pageshow', event => {
    if (event.persisted) {
      // Back/forward cache: after "Vào học" the sign-up must be usable again (a fresh token is needed).
      // A family that left any other way keeps the code and link, and the form stays locked (no 2nd code).
      if (!savedLink || leftByEnter) {
        if (document.getElementById('signup-card')) { savedLink = ''; leftByEnter = false; showSaved(false); }
        signupNavigating = false; signupBusy = false;
        const signupButton = document.getElementById('signup-submit') as HTMLButtonElement | null;
        if (signupButton) signupButton.disabled = false;
      }
      resetTurnstile();
      busy = false; el('home-action-status').textContent = ''; void load(); }
  });
  void load();
}
