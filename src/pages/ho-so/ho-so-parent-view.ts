import type { ProgressPayload } from './ho-so';
import { libraryStoryHref, weekdayVi } from '../../lib/r2l-xmas-home.mjs';
import { MODE_VI, logRows, logSummary, markedView } from '../../lib/r2l-homework-v2-view.mjs';
import { escapeHtml, firstName, qs } from './ho-so';
import { renderGiftGoalCard, type GiftGoalItem, type GiftGoalRedemption } from '../../lib/gift-goal-card';

type Lesson = { parent_note_vi?: string; next_suggestion_vi?: string; story?: { title?: string } };
type PortfolioEntry = { id: string; ts?: string; title?: string; note_vi?: string; parent_seen_at?: string | null; reactions?: { heart?: number; clap?: number; strong?: number }; video_url?: string };
type WeeklyTaskState = { completed_task_ids?: string[] };
type ParentTask = { id: 'current_pack' | 'weekly_goal' | 'maintain_streak' | 'next_suggestion'; label: string };

let cachedLesson: Lesson | null = null;
let cachedPortfolio: PortfolioEntry[] = [];
let cachedTasks = new Set<string>();
let cachedPortfolioFailed = false;
let cachedGiftItem: GiftGoalItem | null = null;
let lastFetchCode = '';

function formatDate(value: unknown, includeTime = false) {
  const date = new Date(String(value || ''));
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', includeTime ? { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' } : { day: '2-digit', month: '2-digit' }).format(date);
}

function formatLevel(value: unknown) {
  const text = String(value || "");
  const match = /^L(\d+)/i.exec(text);
  return match && match[0].length === text.length ? "Cấp " + match[1] : text;
}

function buildTasks(data: ProgressPayload, lesson: Lesson | null): ParentTask[] {
  const progress = (data.progress || {}) as Record<string, unknown>;
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  const growth = (data.weekly_growth || {}) as Record<string, unknown>;
  const pack = progress.current_pack as Record<string, unknown> | undefined;
  const thisWeek = Number(growth.this_week_packs || 0);
  return [
    { id: 'current_pack', label: pack && !String(pack.status || '').includes('reviewed_pass') ? `Cùng con hoàn thành “${String(pack.story_title || 'bài đang mở')}”` : 'Cùng con đọc lại một truyện con yêu thích' },
    { id: 'weekly_goal', label: thisWeek >= 3 ? `Giữ nhịp ${thisWeek} bài trong tuần này` : `Hoàn thành thêm ${Math.max(1, 3 - thisWeek)} bài ngắn trong tuần` },
    { id: 'maintain_streak', label: Number(state.streak_days || 0) ? `Giữ chuỗi ${Number(state.streak_days)} ngày bằng một bài ngày mai` : 'Bắt đầu chuỗi học đều bằng một bài hôm nay' },
    { id: 'next_suggestion', label: lesson?.next_suggestion_vi || 'Dành 10 phút để con kể lại truyện bằng lời của mình' },
  ];
}

function renderSession(name: string, code: string, lastActivity: unknown) {
  return `<div class="ho-so-session ho-so-p-session"><div class="ho-so-session__identity"><span class="fx-eyebrow">Phụ huynh xem</span><span class="ho-so-session__name" data-clarity-mask="true">${escapeHtml(firstName(name))}</span><span class="ho-so-session__code" data-clarity-mask="true">${escapeHtml(code)}</span></div><span class="ho-so-session__stamp">Cập nhật ${escapeHtml(formatDate(lastActivity, true) || 'gần đây')}</span><div class="ho-so-session__actions"><button class="fx-btn fx-btn--ghost fx-btn--sm" type="button" data-ho-so-switch-role>Xem như học sinh</button><button class="fx-btn fx-btn--secondary fx-btn--sm" type="button" data-ho-so-change-code>Đổi mã</button></div></div>`;
}

function renderStats(data: ProgressPayload) {
  const progress = (data.progress || {}) as Record<string, unknown>;
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  const growth = (data.weekly_growth || {}) as Record<string, unknown>;
  // R2L Rewards Redesign (founder decision #5): coins no longer exist, so
  // the separate coin-badge "Xu thuong" stat card is removed. Parent-facing
  // wording stays plain and truthful (no celebration copy) — the Kim cuong
  // caption now states both real sources (reading + coaching) and both uses
  // (decoration + real gifts), since diamonds now cover what coins used to.
  return `<article class="fx-card ho-so-p-stat"><div class="ho-so-p-stat__label"><span class="ho-so-p-stat__icon">📦</span>Bài đã hoàn thành</div><strong>${Number(progress.completed_packs || 0)}</strong><small>${Number(growth.this_week_packs || 0)} bài trong tuần này</small></article><article class="fx-card ho-so-p-stat"><div class="ho-so-p-stat__label"><span class="ho-so-p-stat__icon">🔥</span>Chuỗi ngày</div><strong>${Number(state.streak_days || 0)} <small>ngày liên tiếp</small></strong><small>${Number(state.streak_freeze_tokens || 0)} lượt giữ chuỗi</small></article><article class="fx-card ho-so-p-stat"><div class="ho-so-p-stat__label"><span class="ho-so-p-stat__icon">💎</span>Kim cương</div><strong>${Number(state.diamonds || 0)} <small>kim cương</small></strong><small>Kiếm khi đọc bài & buổi coaching, dùng để trang trí quái vật${giftsClosed(data) ? '' : ' & vào shop đổi quà'}</small></article>`;
}

/**
 * §5 — "Con đang tiết kiệm cho…". The highest-leverage surface in the whole
 * feature per the packet: warm, proud, and plain about where 💎 comes from
 * (Coach Felix awards it in live class), so a parent wants to bring their
 * child to class — never a sales pitch, and never cost_vnd/₫ (kid/parent
 * screens must not show real money). `item` is pre-fetched by
 * renderParentView (read2lead_state only carries the goal's id, not its
 * name/photo/price — see gift-goal-card.ts's own doc comment for why this
 * card doesn't fetch the catalogue itself).
 */
function renderGiftGoalSection(data: ProgressPayload, code: string, item: GiftGoalItem | null): string {
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  const diamonds = Number(state.diamonds || 0);
  const redemptions = (Array.isArray(state.redemptions) ? state.redemptions : []) as GiftGoalRedemption[];
  const cardHtml = renderGiftGoalCard(item, diamonds, redemptions, {
    variant: 'wide',
    audience: 'parent',
    code,
    noteVi: '',
  });
  return `<article class="fx-card ho-so-p-chart">
    <div class="ho-so-card-head"><h3>Con đang tiết kiệm cho</h3></div>
    <div class="mt-3">${cardHtml}</div>
    <div class="mt-4 flex items-start gap-3 rounded-2xl border p-4" style="border-color:var(--accent-border); background:color-mix(in srgb, var(--gold) 8%, transparent);">
      <span style="font-size:22px;" aria-hidden="true">💎</span>
      <p style="margin:0; color:var(--cream-muted); font-size:13.5px; line-height:1.6;">Kim cương là phần thưởng <strong style="color:var(--cream);">Coach Felix trao trong buổi học trực tiếp</strong> (300–1.000 💎 mỗi buổi). Anh chị đưa con đi học đều đặn là cách nhanh nhất giúp con chạm tới món quà mơ ước. 💛</p>
    </div>
  </article>`;
}

/** Creates (once) or reuses a host element right after `afterEl` for the
 * gift-goal section — there's no static slot for this in ho-so/index.astro
 * (outside this packet's owned file set), so this manages its own DOM node
 * idempotently instead of accumulating a new sibling on every re-render. */
function ensureGiftGoalHost(afterEl: Element): HTMLElement {
  const existing = document.getElementById('ho-so-parent-gift-goal');
  if (existing instanceof HTMLElement) return existing;
  const host = document.createElement('div');
  host.id = 'ho-so-parent-gift-goal';
  afterEl.insertAdjacentElement('afterend', host);
  return host;
}

function renderGrowth(data: ProgressPayload) {
  const growth = (data.weekly_growth || {}) as Record<string, unknown>;
  const weeks = Array.isArray(growth.weeks) ? growth.weeks as Array<Record<string, unknown>> : [];
  const maxXp = Math.max(1, ...weeks.map((week) => Number(week.xp || 0)));
  const bars = weeks.map((week) => {
    const xp = Number(week.xp || 0);
    const height = xp ? Math.max(12, Math.round((xp / maxXp) * 100)) : 0;
    return `<div class="ho-so-growth__week" data-current="${week.is_current === true}"><div class="ho-so-growth__track"><span class="ho-so-growth__bar" style="height:${height}%" title="${xp} XP"></span></div><small>${escapeHtml(week.is_current ? 'T này' : week.label_vi || '')}</small></div>`;
  }).join('');
  return `<article class="fx-card ho-so-p-chart"><div class="ho-so-card-head"><h3>Tăng trưởng 6 tuần</h3><small>XP / tuần</small></div>${weeks.length ? `<div class="ho-so-growth" role="img" aria-label="XP trong sáu tuần">${bars}</div>` : '<p class="ho-so-empty">Chưa đủ dữ liệu tuần.</p>'}<p class="ho-so-chart-note">📈 ${escapeHtml(growth.headline || 'Biểu đồ sẽ rõ hơn sau khi con hoàn thành thêm bài.')}</p></article>`;
}

function renderQuality(data: ProgressPayload) {
  const skills = Array.isArray(data.skill_quality?.skills) ? data.skill_quality!.skills! : [];
  const rows = skills.map((skill) => {
    const score = skill.score_percent;
    return `<div><div class="ho-so-quality__head"><strong>${escapeHtml(skill.emoji)} ${escapeHtml(skill.label_vi)}</strong><strong>${score == null ? '—' : `${score}%`}</strong></div><span class="fx-progress" role="progressbar" aria-label="${escapeHtml(skill.label_vi)}" aria-valuenow="${score ?? 0}" aria-valuemin="0" aria-valuemax="100"><span class="fx-progress__fill" style="width:${score ?? 0}%"></span></span></div>`;
  }).join('');
  const available = skills.filter((skill) => skill.score_percent != null);
  const weakest = [...available].sort((a, b) => Number(a.score_percent) - Number(b.score_percent))[0];
  const note = weakest ? `Felix gợi ý: tuần sau ưu tiên ${String(weakest.label_vi).toLowerCase()} để cân bằng kĩ năng.` : 'Chưa đủ dữ liệu — hoàn thành thêm bài để xem từng kĩ năng.';
  return `<article class="fx-card ho-so-p-chart"><div class="ho-so-card-head"><h3>Chất lượng theo kĩ năng</h3><small>% đúng 30 ngày</small></div><div class="ho-so-quality">${rows || '<p class="ho-so-empty">Chưa đủ dữ liệu kĩ năng.</p>'}</div><p class="ho-so-chart-note">💡 ${escapeHtml(note)}</p></article>`;
}

function renderStories(data: ProgressPayload) {
  const storyProgress = (data.story_progress || {}) as Record<string, unknown>;
  const stories = Array.isArray(storyProgress.stories) ? storyProgress.stories as Array<Record<string, unknown>> : [];
  const body = stories.slice(0, 6).map((story) => `<a class="ho-so-story" href="${escapeHtml(libraryStoryHref(story) || story.lesson_path || '#')}"><span class="ho-so-story__icon" aria-hidden="true">${escapeHtml(story.emoji || '📖')}</span><span class="ho-so-story__copy"><strong>${escapeHtml(story.title || 'Truyện')}</strong><small>${escapeHtml([story.topic, formatLevel(story.level), formatDate(story.completed_at)].filter(Boolean).join(' · '))}</small></span>${story.score_percent != null ? `<span class="ho-so-story__score">${Number(story.score_percent)}%</span>` : ''}</a>`).join('');
  return `<div class="ho-so-card-head"><h3>Truyện đã đọc</h3><small>${Number(storyProgress.total_completed || 0)} bài</small></div>${body || `<div class="ho-so-empty">Chưa có truyện nào — bắt đầu bằng cách tạo bài đầu tiên.<div class="mt-3"><a class="fx-btn fx-btn--primary" href="/read2lead#form">Tạo bài đầu tiên →</a></div></div>`}`;
}

function renderMinnyPractice(data: ProgressPayload) {
  const progress = (data.progress || {}) as Record<string, unknown>;
  const minny = (progress as any)?.minny_practice;
  const history = Array.isArray(minny?.history) ? minny.history.slice(0, 5) : [];
  const MODE_LABEL_VI: Record<string, string> = {
    homework: 'Bài tập',
    free_talk: 'Trò chuyện tự do',
    retell: 'Kể lại truyện',
    questions: 'Trả lời câu hỏi',
  };
  const rows = history.map((entry: any) => {
    const modeLabel = MODE_LABEL_VI[entry.summary?.mode] || MODE_LABEL_VI[entry.mode_id] || 'Luyện nói';
    const statText = (() => {
      const match = entry.summary?.match_percent;
      if (typeof match === 'number' && Number.isFinite(match)) return `${Math.round(match)}%`;
      const score = entry.score_percent;
      if (typeof score === 'number' && Number.isFinite(score)) return `${Math.round(score)}%`;
      return '—';
    })();
    const dateText = formatDate(entry.at);
    return `<div class="ho-so-story"><span class="ho-so-story__icon" aria-hidden="true">🎤</span><span class="ho-so-story__copy"><strong>${escapeHtml(modeLabel)}</strong><small>${escapeHtml(dateText)}</small></span><span class="ho-so-story__score">${escapeHtml(statText)}</span></div>`;
  }).join('');
  const body = rows || `<div class="ho-so-empty">Con chưa luyện nói tuần này — <a class="fx-btn fx-btn--primary" href="/read2lead?code=${encodeURIComponent(String((data.read2lead_state || {}).access_code || ''))}">mở truyện để luyện nói cùng Minny →</a></div>`;
  return `<div class="ho-so-card-head"><h3>🎤 Luyện nói cùng Minny</h3></div>${body}`;
}

function renderTasks(tasks: ParentTask[], completed: Set<string>) {
  const done = tasks.filter((task) => completed.has(task.id)).length;
  return `<div class="ho-so-card-head"><h3>Việc tuần này</h3><span class="fx-badge fx-badge--gold" data-task-count>${done} / ${tasks.length}</span></div><div class="ho-so-task-list">${tasks.map((task) => { const checked = completed.has(task.id); return `<label class="ho-so-task" data-task-id="${task.id}" data-completed="${checked}"><input type="checkbox" ${checked ? 'checked' : ''}/><span class="ho-so-task__check">${checked ? '✓' : ''}</span><span class="ho-so-task__text">${escapeHtml(task.label)}</span></label>`; }).join('')}</div><p class="ho-so-chart-note hidden" data-task-status aria-live="polite"></p>`;
}

function reactionCount(item: PortfolioEntry, kind: 'heart' | 'clap' | 'strong') { return Math.min(99, Math.max(0, Number(item.reactions?.[kind]) || 0)); }

function renderPortfolio(items: PortfolioEntry[], failed: boolean) {
  const unseen = items.filter((item) => !item.parent_seen_at).length;
  const body = failed ? '<p class="ho-so-empty">Chưa tải được video. Vui lòng thử lại sau.</p>' : !items.length ? '<p class="ho-so-empty">Chưa có video — bố mẹ có thể quay 30 giây con kể lại truyện.</p>' : `<div class="ho-so-p-portfolio">${items.map((item) => `<article id="video-${escapeHtml(item.id)}" class="ho-so-video"><video controls playsinline preload="metadata" src="${escapeHtml(item.video_url || '')}" data-portfolio-id="${escapeHtml(item.id)}"></video><div class="ho-so-video__meta"><strong>${escapeHtml(item.title || 'Video buổi học')}</strong><small>${escapeHtml(formatDate(item.ts))}${item.note_vi ? ` · ${escapeHtml(item.note_vi)}` : ''}</small><div class="ho-so-reactions"><button class="ho-so-reaction" type="button" data-reaction-kind="clap" data-portfolio-id="${escapeHtml(item.id)}">👏 <span data-reaction-count="clap">${reactionCount(item, 'clap')}</span></button><button class="ho-so-reaction" type="button" data-reaction-kind="heart" data-portfolio-id="${escapeHtml(item.id)}">❤️ <span data-reaction-count="heart">${reactionCount(item, 'heart')}</span></button><button class="ho-so-reaction" type="button" data-reaction-kind="strong" data-portfolio-id="${escapeHtml(item.id)}">💪 <span data-reaction-count="strong">${reactionCount(item, 'strong')}</span></button></div></div></article>`).join('')}</div>`;
  return `<div class="ho-so-card-head"><h3>Sổ tay video</h3><small>${items.length} video · ${unseen} mới</small></div>${body}<p class="ho-so-chart-note hidden" data-portfolio-status aria-live="polite"></p>`;
}

// ---- Homework v2: the "Bài về nhà" card (design hw2-parent-390): this week, totals, one row per week with the kid's video, 💎 and note ----
type HomeworkLog = { weeks: any[]; totals?: any } | null;
let cachedHomework: HomeworkLog = null;
const GEM_SVG = (size: number) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12l4 6-10 12L2 9z" fill="#3CC8F0" stroke="#17324D" stroke-width="1.6" stroke-linejoin="round"></path></svg>`;

function ensureHomeworkHost(afterEl: Element): HTMLElement {
  const existing = document.getElementById('ho-so-parent-homework');
  if (existing instanceof HTMLElement) return existing;
  const host = document.createElement('section');
  host.id = 'ho-so-parent-homework'; host.className = 'ho-so-hw2';
  afterEl.insertAdjacentElement('afterend', host);
  return host;
}

// Built with DOM nodes and textContent only: the teacher's note and the story titles are never parsed as HTML.
const hn = (tag: string, cls = '', text?: string) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const gemIcon = (size: number) => { const w = document.createElement('span'); w.innerHTML = GEM_SVG(size); return w.firstElementChild as Element; };   // static markup, no data
const withLang = (n: HTMLElement, lang: string) => { n.lang = lang; return n; };

function paintHomework(host: HTMLElement, log: HomeworkLog, code: string) {
  const head = hn('div', 'ho-so-hw2__head'); head.append(hn('h3', '', 'Bài về nhà'), hn('span', 'ho-so-hw2__lbl', 'Thầy Felix giao mỗi tuần'));
  const weeks = log?.weeks || [];
  if (!log || !weeks.length) {
    const msg = hn('p', 'ho-so-hw2__empty', log ? 'Chưa có bài về nhà nào. Khi thầy giao bài, các tuần sẽ hiện ở đây.' : 'Chưa mở được phần Bài về nhà. Ba mẹ tải lại trang để thử lại nhé.');
    if (!log) msg.setAttribute('role', 'alert');
    host.replaceChildren(head, msg); return;
  }
  const current = weeks[0], sum = logSummary(weeks, log.totals), rows = logRows(weeks, current.task_id), view = markedView(current);
  const mode = MODE_VI[current.mode as 'dub' | 'retell'] || MODE_VI.retell;
  const due = current.due_date ? ' · hạn ' + weekdayVi(current.due_date) + ' ' + Number(String(current.due_date).slice(8, 10)) + '/' + Number(String(current.due_date).slice(5, 7)) : '';
  const nowPill = current.status === 'marked' ? `✓ Thầy đã chấm · +${view.diamonds} kim cương` : current.status === 'submitted' ? '✓ Con đã nộp · chờ thầy chấm' : 'Con chưa nộp bài tuần này';
  const now = hn('div', 'ho-so-hw2__now');
  const nowTitle = hn('span', 'ho-so-hw2__nowtitle'); nowTitle.append(withLang(hn('span', '', String(current.title || current.story_key || '')), 'en'), ' · ' + mode);
  const pill = hn('span', 'ho-so-hw2__pill', nowPill); pill.dataset.status = String(current.status);
  now.append(hn('span', 'ho-so-hw2__nowlbl', 'TUẦN NÀY' + due), nowTitle, pill);
  if (current.status === 'marked' && view.note) { const note = hn('span', 'ho-so-hw2__note'); note.append(hn('b', '', 'Thầy Felix:'), ' ' + view.note); now.append(note); }
  const strong = (cls: string, label: string, text: string, icon?: Element) => { const box = hn('div'); const s = hn('strong', cls); if (icon) s.append(icon); s.append(text); box.append(s, hn('span', '', label)); return box; };
  const summary = hn('div', 'ho-so-hw2__sum'); summary.append(strong('', 'tuần đã nộp', `${sum.submitted}/${sum.weeks}`), strong('ho-so-hw2__gems', 'kim cương thầy tặng', String(sum.diamonds), gemIcon(20)));
  const rowNodes = rows.map((row: any) => {
    const item = hn('div', 'ho-so-hw2__row'); item.dataset.status = row.status;
    let thumb: HTMLElement;
    if (row.hasVideo) {
      const button = hn('button', 'ho-so-hw2__thumb') as HTMLButtonElement; button.type = 'button'; button.setAttribute('aria-label', 'Xem video của con, tuần ' + row.date);
      const play = hn('span', 'ho-so-hw2__play'); play.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="#17324D"></path></svg>'; button.append(play);
      button.addEventListener('click', () => {
        const video = document.createElement('video');
        video.controls = true; video.autoplay = true; video.playsInline = true; video.className = 'ho-so-hw2__video';
        video.src = `/api/read2lead-homework-video?code=${encodeURIComponent(code)}&task=${encodeURIComponent(row.taskId)}`;
        video.addEventListener('error', () => { video.replaceWith(hn('p', 'ho-so-hw2__note ho-so-hw2__note--soft', 'Chưa mở được video. Ba mẹ thử lại sau nhé.')); });
        button.replaceWith(video);
      });
      thumb = button;
    } else { thumb = hn('div', 'ho-so-hw2__thumb ho-so-hw2__thumb--none'); thumb.append(hn('span', '', 'Chưa nộp')); }
    const body = hn('div', 'ho-so-hw2__rowbody'), top = hn('div', 'ho-so-hw2__rowhead'), title = hn('span', 'ho-so-hw2__rowtitle', 'Tuần ' + row.date + ' · ');
    title.append(withLang(hn('span', '', row.title), 'en')); top.append(title);
    if (row.diamonds !== null) { const g = hn('span', 'ho-so-hw2__gems'); g.append(gemIcon(18), String(row.diamonds)); top.append(g); }
    body.append(top);
    if (row.note) { const note = hn('span', 'ho-so-hw2__note'); note.append(hn('b', '', 'Thầy Felix:'), ' ' + row.note); body.append(note); }
    else if (row.status === 'missed') body.append(hn('span', 'ho-so-hw2__note ho-so-hw2__note--soft', 'Con chưa nộp bài tuần này.'));
    item.append(thumb, body); return item;
  });
  host.replaceChildren(head, now, summary, ...rowNodes, hn('p', 'ho-so-hw2__foot', 'Bấm vào video để xem con làm bài. Chỉ ba mẹ có mã/link của con mới xem được.'));
}

function attachPortfolioInteractions(root: Element, code: string) {
  root.querySelectorAll<HTMLVideoElement>('video[data-portfolio-id]').forEach((video) => video.addEventListener('play', () => { const id = video.dataset.portfolioId; if (id) void fetch('/api/parent/portfolio-seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, id }), keepalive: true }); }, { once: true }));
  root.querySelectorAll<HTMLButtonElement>('[data-reaction-kind]').forEach((button) => button.addEventListener('click', async () => {
    const id = button.dataset.portfolioId || '';
    const kind = button.dataset.reactionKind as 'heart' | 'clap' | 'strong';
    const count = button.querySelector<HTMLElement>(`[data-reaction-count="${kind}"]`);
    if (!id || !kind || !count || button.disabled) return;
    const previous = Number(count.textContent) || 0;
    count.textContent = String(Math.min(99, previous + 1)); button.disabled = true;
    try { const response = await fetch('/api/parent/portfolio-react', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, id, kind }) }); const payload = await response.json(); if (!response.ok || !payload.ok) throw new Error(); count.textContent = String(payload.reactions?.[kind] ?? previous); }
    catch { count.textContent = String(previous); const status = qs<HTMLElement>('[data-portfolio-status]', root); if (status) { status.textContent = 'Chưa gửi được cảm xúc. Vui lòng thử lại.'; status.classList.remove('hidden'); } }
    finally { button.disabled = false; }
  }));
  if (window.location.hash.startsWith('#video-')) requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}

function attachTaskInteractions(root: Element, code: string, tasks: ParentTask[], completed: Set<string>) {
  root.querySelectorAll<HTMLInputElement>('.ho-so-task input').forEach((input) => input.addEventListener('change', async () => {
    const label = input.closest<HTMLElement>('[data-task-id]');
    const id = label?.dataset.taskId as ParentTask['id'] | undefined;
    if (!label || !id) return;
    const previous = !input.checked;
    const apply = (value: boolean) => { input.checked = value; label.dataset.completed = String(value); label.querySelector('.ho-so-task__check')!.textContent = value ? '✓' : ''; if (value) completed.add(id); else completed.delete(id); const count = qs<HTMLElement>('[data-task-count]', root); if (count) count.textContent = `${completed.size} / ${tasks.length}`; };
    apply(input.checked);
    try { const response = await fetch('/api/parent/weekly-tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, task_id: id, completed: input.checked }) }); if (!response.ok) throw new Error(); }
    catch { apply(previous); const status = qs<HTMLElement>('[data-task-status]', root); if (status) { status.textContent = 'Chưa lưu được. Vui lòng thử lại.'; status.classList.remove('hidden'); } }
  }));
}

/** Real gifts are for the class only: false means no gift goal, no shop link. A missing gifts_open means open (old server). */
function giftsClosed(data: ProgressPayload): boolean {
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  const progress = (data.progress || {}) as Record<string, unknown>;
  return (data as any).gifts_open === false || state.gifts_open === false || progress.gifts_open === false;
}

function renderAll(data: ProgressPayload, code: string, lesson: Lesson | null, portfolio: PortfolioEntry[], taskState: Set<string>, failed: boolean, giftItem: GiftGoalItem | null) {
  const progress = (data.progress || {}) as Record<string, unknown>;
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  const name = String(progress.student_name || state.student_name || 'Bé yêu');
  const growth = (data.weekly_growth || {}) as Record<string, unknown>;
  const session = qs<HTMLElement>('#ho-so-parent-session'); const header = qs<HTMLElement>('#ho-so-parent-header'); const stats = qs<HTMLElement>('#ho-so-parent-stats'); const charts = qs<HTMLElement>('#ho-so-parent-charts'); const stories = qs<HTMLElement>('#ho-so-parent-stories'); const tasksHost = qs<HTMLElement>('#ho-so-parent-tasks'); const portfolioHost = qs<HTMLElement>('#ho-so-parent-portfolio'); const minnyHost = qs<HTMLElement>('#ho-so-parent-minny');
  if (!session || !header || !stats || !charts || !stories || !tasksHost || !portfolioHost || !minnyHost) return;
  session.innerHTML = renderSession(name, code, state.last_activity_at || progress.last_activity_at);
  header.innerHTML = `<div><p class="fx-eyebrow ho-so-accent-eyebrow">Báo cáo tuần</p><h1>${escapeHtml(firstName(name))} ${Number(growth.this_week_packs || 0) ? 'đang giữ nhịp học đều trong tuần này.' : 'chưa học tuần này — bắt đầu lại bằng một buổi ngắn nhé.'}</h1>${lesson?.parent_note_vi ? `<p class="ho-so-chart-note">${escapeHtml(lesson.parent_note_vi)}</p>` : ''}</div><button class="fx-btn fx-btn--ghost" type="button" data-ho-so-print>Tải báo cáo PDF →</button>`;
  stats.innerHTML = renderStats(data);
  if (giftsClosed(data)) document.getElementById('ho-so-parent-gift-goal')?.remove();
  else ensureGiftGoalHost(stats).innerHTML = renderGiftGoalSection(data, code, giftItem);
  charts.innerHTML = renderGrowth(data) + renderQuality(data);
  stories.innerHTML = renderStories(data);
  minnyHost.innerHTML = renderMinnyPractice(data);
  const taskRows = buildTasks(data, lesson); tasksHost.innerHTML = renderTasks(taskRows, taskState);
  portfolioHost.innerHTML = renderPortfolio(portfolio, failed);
  const homeworkHost = ensureHomeworkHost(portfolioHost); paintHomework(homeworkHost, cachedHomework, code); homeworkHost.hidden = Boolean(cachedHomework && !cachedHomework.weeks.length);
  // (hidden when no homework was ever assigned: no empty card)
  attachTaskInteractions(tasksHost, code, taskRows, taskState);
  attachPortfolioInteractions(portfolioHost, code);
}

function renderSavedParentSummary(container: Element, data: ProgressPayload, code: string) {
  const summary = data.parent_summary!;
  const progress = data.progress || {}, state = data.read2lead_state || {};
  const number = (value: unknown) => new Intl.NumberFormat('vi-VN').format(Math.max(0, Number(value) || 0));
  const home = '/read2lead?code=' + encodeURIComponent(code);
  const stages: Record<string, string> = { opened: 'Đã mở truyện', questions_in_progress: 'Đang trả lời câu hỏi', questions_completed: 'Đã hoàn thành câu hỏi', retelling_completed: 'Đã hoàn thành kể qua tranh', lesson_completed: 'Đã hoàn thành bài đọc' };
  const retelling: Record<string, string> = { complete: 'Đã hoàn thành', needs_practice: 'Còn ý cần luyện thêm', unassessed: 'Chưa đánh giá được', pending: 'Chưa hoàn thành', unknown: 'Chưa có kết quả được lưu', not_applicable: 'Không có mục kể qua tranh trong bài này' };
  const cards = summary.entries.map(entry => {
    const points = Array.isArray(entry.content_points) ? entry.content_points : [];
    const questionText = entry.kind === 'original'
      ? entry.stage === 'lesson_completed' ? 'Đã hoàn thành các hoạt động của bài.' : 'Chưa có kết quả hoàn thành được lưu.'
      : entry.question_count != null ? `Đã lưu ${number(entry.question_count)}${entry.question_total != null ? '/' + number(entry.question_total) : ''} câu trả lời.` : 'Chưa có số câu trả lời được lưu.';
    return `<article class="parent-reading-card">
      <div class="parent-reading-card-head"><div><p class="parent-eyebrow">${entry.current ? 'TRUYỆN GẦN NHẤT' : 'ĐÃ LƯU'}${entry.review_only ? ' · ÔN LẠI' : ''}</p><h3>${escapeHtml(entry.title)}</h3></div><time>${escapeHtml(formatDate(entry.date, true) || 'Chưa có ngày được lưu')}</time></div>
      <p class="parent-stage" data-stage="${escapeHtml(entry.stage)}">${escapeHtml(stages[entry.stage] || 'Chưa đánh giá')}</p>
      <dl><div><dt>${entry.kind === 'story' ? 'Câu hỏi' : 'Hoạt động đọc'}</dt><dd>${escapeHtml(questionText)}${entry.question_score != null ? ` Kết quả đã lưu: ${number(entry.question_score)}%.` : ' Chưa có điểm đánh giá được lưu.'}</dd></div>
      <div><dt>Kể qua tranh</dt><dd>${escapeHtml(retelling[entry.retell] || retelling.unknown)}</dd></div>
      <div><dt>Phát âm</dt><dd>${entry.pronunciation ? `Độ chính xác đã được đánh giá: ${number(entry.pronunciation.accuracy_percent)}%.` : 'Chưa được đánh giá. Bản chép lời không phải điểm phát âm.'}</dd></div></dl>
      ${points.length ? `<details class="parent-feedback"><summary>Nội dung kể lại đã được đánh giá</summary><ul>${points.map((p: any) => `<li>${p.met ? '✓ Đã nhắc đến' : 'Cần luyện thêm'}: ${escapeHtml(p.label)}</li>`).join('')}</ul></details>` : ''}
    </article>`;
  }).join('');
  container.classList.add('parent-summary-shell');
  container.innerHTML = `<div class="parent-summary-page">
    <a class="parent-back" href="${home}">← Về góc đọc sách của con</a>
    <header><p class="parent-eyebrow">DÀNH CHO BA MẸ</p><h1>Con đã học gì?</h1><p data-clarity-mask="true">Kết quả đã lưu của <strong>${escapeHtml(progress.student_name || state.student_name || 'con')}</strong>.</p></header>
    <div class="parent-saved-stats"><p><strong>${number(summary.completed_count)}</strong> bài đã hoàn thành</p><p><strong>◆ ${number(state.diamonds)}</strong> kim cương đang có</p></div>
    <section class="parent-next"><h2>Bước tiếp theo</h2><p>${escapeHtml(summary.next_step.text)}</p><a href="${home}">Cùng con tiếp tục →</a></section>
    <section class="parent-recent"><h2>Những truyện gần đây</h2>${cards || '<p class="parent-empty">Chưa có truyện được mở. Sau khi con bắt đầu, kết quả đã lưu sẽ hiện ở đây.</p>'}</section>
    <p class="parent-evidence-note">Mở truyện hoặc ghi âm chưa có nghĩa là con đã hiểu bài. Báo cáo chỉ hiển thị kết quả đã được lưu.</p>
    <nav class="parent-secondary" aria-label="Thông tin khác">${giftsClosed(data) ? '' : `<a href="/read2lead/gifts?code=${encodeURIComponent(code)}">Shop đổi quà của con</a>`}<button type="button" data-ho-so-change-code>Đổi mã học sinh</button></nav>
  </div>`;

}

export async function renderParentView(_container: Element, data: ProgressPayload, accessCode: string) {
  if (data.parent_summary?.version === 1) { renderSavedParentSummary(_container, data, accessCode); return; }
  if (lastFetchCode === accessCode) { renderAll(data, accessCode, cachedLesson, cachedPortfolio, new Set(cachedTasks), cachedPortfolioFailed, cachedGiftItem); return; }
  const progress = (data.progress || {}) as Record<string, unknown>;
  const pack = progress.current_pack as Record<string, unknown> | undefined;
  const state = (data.read2lead_state || {}) as Record<string, unknown>;
  // read2lead_state only carries the goal's id (see gift-goal-card.ts's doc
  // comment) — fetch the same catalogue endpoint the shop uses to get its
  // name/photo/price, only when a goal is actually set.
  const giftGoalId = !giftsClosed(data) && typeof state.gift_goal === 'string' && state.gift_goal ? state.gift_goal : null;
  const [lessonResult, portfolioResult, tasksResult, giftItemResult, homeworkResult] = await Promise.all([
    pack?.pack_id && pack.status !== 'generation_in_progress' ? fetch(`/api/read2lead-lesson?code=${encodeURIComponent(accessCode)}&pack_id=${encodeURIComponent(String(pack.pack_id))}`).then((response) => response.ok ? response.json() : null).then((payload) => payload?.lesson || null).catch(() => null) : Promise.resolve(null),
    fetch(`/api/parent/portfolio?code=${encodeURIComponent(accessCode)}`).then(async (response) => { const payload = await response.json(); return response.ok && payload.ok ? { items: payload.items || [], failed: false } : { items: [], failed: true }; }).catch(() => ({ items: [], failed: true })),
    fetch(`/api/parent/weekly-tasks?code=${encodeURIComponent(accessCode)}`).then<WeeklyTaskState>(async (response) => response.ok ? response.json() as Promise<WeeklyTaskState> : {}).catch((): WeeklyTaskState => ({})),
    giftGoalId
      ? fetch('/api/read2lead-gifts-list', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: accessCode }) })
          .then((response) => response.json())
          .then((payload: { ok?: boolean; items?: GiftGoalItem[] }) => (payload?.ok ? (payload.items || []).find((entry) => entry.id === giftGoalId) || null : null))
          .catch((): GiftGoalItem | null => null)
      : Promise.resolve<GiftGoalItem | null>(null),
    fetch(`/api/read2lead-homework-log?code=${encodeURIComponent(accessCode)}`).then(async (response): Promise<HomeworkLog> => { const payload = await response.json(); return response.ok && payload && payload.ok !== false && Array.isArray(payload.weeks) ? { weeks: payload.weeks, totals: payload.totals } : null; }).catch((): HomeworkLog => null),
  ]);
  cachedHomework = homeworkResult;
  lastFetchCode = accessCode; cachedLesson = lessonResult; cachedPortfolio = portfolioResult.items; cachedPortfolioFailed = portfolioResult.failed; cachedTasks = new Set(tasksResult.completed_task_ids || []); cachedGiftItem = giftItemResult;
  renderAll(data, accessCode, cachedLesson, cachedPortfolio, new Set(cachedTasks), cachedPortfolioFailed, cachedGiftItem);
}

export function invalidateParentCache() { lastFetchCode = ''; cachedLesson = null; cachedPortfolio = []; cachedTasks = new Set(); cachedPortfolioFailed = false; cachedGiftItem = null; cachedHomework = null; }
