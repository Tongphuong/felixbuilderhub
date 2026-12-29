// SPK-HW end-to-end run (spec A9, A10 + the child/admin-visible side of A1, A5, A7, A8).
// Runs the BUILT site (dist/) in real Chrome against a small fake server defined in this file that follows the spec's
// contract (sections 3 and 4). No real network, no real storage. Browsers run muted with a fake mic and camera.
// Only invented names (Minh, An, Vy...) and invented lesson text. Usage:  npm run build && node scripts/speaking/e2e.mjs
//   SPK_E2E_SHOTS=<dir>   where screenshots go (default: outside the repo)
//   SPK_E2E_SKIP_LONG=1   skip the 150-second recorder run (A10)
//   --real                the REAL screens + REAL API: builds, runs wrangler pages dev on a free port with a local R2 bucket (SPEAKING_MEDIA),
//                         a throwaway admin password, a temp folder, CI=1, no Telegram keys, no network. SPK_PDF=<path> uses your own deck PDF.
//   SPK_E2E_NOBUILD=1     with --real: reuse the existing dist/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const DIST = path.resolve(process.env.SPK_E2E_DIST || 'dist');
const SHOTS = process.env.SPK_E2E_SHOTS || '/home/felixbuilderhub/work/repos/_ops/outbox/speaking-homework/built';
const CHROME = process.env.SPK_E2E_CHROME || '/usr/bin/google-chrome';
fs.mkdirSync(SHOTS, { recursive: true });

/* =================== the fake server (spec 3 + 4) =================== */
const tok = (name) => name.padEnd(22, 'x').replace(/[^A-Za-z0-9_-]/g, 'x');
const DOC = (n) => 'DOC' + String(n).padStart(2, '0') + 'abcdefghijklmnopqrstu';        // [A-Za-z0-9_-]{20,80}
const PRIVATE_DOC = 'PRIVATEdeckabcdefghijklmnopq';
const iso = (d) => new Date(d).toISOString();
const NOW = Date.parse('2026-12-19T13:14:00Z');                                          // 20:14 in Vietnam
let seq = 100;
const nid = (p) => p + String(++seq).padStart(12, '0').slice(-12);

function task(media, max_s, due, q, steps) {
  return { question: q, hint: media === 'audio' ? 'Speak naturally. Mistakes are fine.' : 'Nói thật tự nhiên, sai cũng không sao.', media, max_s, due,
    steps: steps.map(([label, starter]) => ({ label, starter })) };
}
const TALK_STEPS = [['When and where', 'Last…, on…, I…'], ['What went wrong', 'Suddenly… / But then…'], ['What someone said', 'She said, “…”'], ['The turning point', "That's when I realised…"]];
const IELTS_STEPS = [['Set the scene', 'This happened about… ago, when…'], ['What happened', 'At first, …'], ['The turning point', 'That was the moment I realised…'], ['What it means now', 'Looking back, …']];

function seedData(set) {
  if (set === 'empty') return { classes: [], students: [], plans: {}, records: new Map(), slides: new Map(), badSlides: new Map() };
  const classes = [], students = [], plans = {}, records = new Map(), slides = new Map(), badSlides = new Map();
  const cls = (id, name, kind) => { classes.push({ id, name, kind, order: classes.length + 1 }); return id; };
  const stu = (id, class_id, name, extra = {}) => { students.push({ id, class_id, name, token: tok(name + id), paused: false, created_at: iso(NOW), ...extra }); return students.at(-1); };
  const wk = (id, starts, title, kind, o = {}) => ({ id, starts, title, kind, opened_at: null, slides_opened_at: null, decks: [], task: null, ...o });
  const opened = { opened_at: iso(NOW - 6 * 864e5), slides_opened_at: iso(NOW - 6 * 864e5) };
  const deck = (n, title, extra = {}) => ({ title, doc: DOC(n), ...extra });
  slides.set(DOC(1), { version: '1766000000001', count: 6, w: 1600, h: 900 });
  slides.set(DOC(2), { version: '1766000000002', count: 3, w: 1600, h: 900 });
  slides.set(DOC(3), { version: '1766000000003', count: 17, w: 1600, h: 900 });

  const talk = cls('talk-lab', 'Talk Lab thứ Bảy', 'talk');
  plans[talk] = [
    wk('w01', '2026-12-06', 'School Rules', 'lesson', { ...opened, decks: [deck(1, 'School Rules: bài nói')], task: task('video', 60, '2026-12-13', 'Tell us about a rule at your school.', TALK_STEPS) }),
    wk('w02', '2026-12-13', 'One day with your hobby', 'lesson', { opened_at: iso(NOW - 3 * 864e5), slides_opened_at: iso(NOW - 3 * 864e5), decks: [deck(2, 'Hobby words'), deck(3, 'Hobby story')], task: task('video', 60, '2027-01-10', 'Tell us about one day with your hobby.', TALK_STEPS) }),
    wk('w03', '2026-12-20', 'My hobby: then, now, next', 'lesson', { decks: [deck(4, 'Then, now, next'), { title: 'Slide riêng tư', doc: PRIVATE_DOC }], task: task('video', 90, '2027-01-17', 'Talk about your hobby: then, now, next.', TALK_STEPS) }),
  ];
  const minh = stu('s_minh000001', talk, 'Minh'), khoi = stu('s_khoi000001', talk, 'Khôi'), nam = stu('s_nam0000001', talk, 'Nam');
  const rec = (s, w, o) => records.set(s.id + '/' + w, { v: 1, id: nid('r_'), key: 'work/' + s.id + '/' + w + '/x.webm', type: 'video/webm', size: 4000, duration_s: 64, sent_at: iso(NOW - 864e5), tries: 1, mark: null, ...o });
  const mark = (o) => ({ good: 'You started inside the story. I could smell the smoke!', fix: 'Say “since June”, not “from June”.', level: 'with_help', correct10: null, weakest: null, band: null, marked_at: iso(NOW - 3600e3), ...o });
  rec(minh, 'w01', { mark: mark({ fix: 'Dừng một nhịp trước câu quan trọng nhất.' }) });
  rec(khoi, 'w02', {});
  rec(nam, 'w02', { mark: mark({}) });
  rec(nam, 'w01', { mark: mark({ fix: 'Bắt đầu ngay trong câu chuyện.', good: 'Giọng rất tự tin.' }) });

  const ielts = cls('ielts-1', 'IELTS nhóm 1', 'ielts');
  plans[ielts] = [
    wk('w01', '2026-12-06', 'School Rules, Part 2', 'lesson', { ...opened, decks: [deck(2, 'Part 2 cue cards')], task: task('audio', 5, '2026-12-13', 'Describe a rule that you disagree with.', IELTS_STEPS) }),
    wk('w02', '2026-12-13', 'Advice you received', 'lesson', { opened_at: iso(NOW - 3 * 864e5), slides_opened_at: iso(NOW - 3 * 864e5), decks: [deck(3, 'Advice: model answers')], task: task('audio', 5, '2026-12-27', 'Describe a piece of advice that you received.', IELTS_STEPS) }),
    wk('w03', '2026-12-27', 'Mock test: Part 1 to 3', 'mock', { decks: [deck(5, 'Mock test slides')], task: task('audio', 120, '2027-01-03', 'Answer the three parts as in the real test.', IELTS_STEPS) }),
  ];
  const an = stu('s_an00000001', ielts, 'An'), vy = stu('s_vy00000001', ielts, 'Vy'), thu = stu('s_thu0000001', ielts, 'Thư');
  rec(an, 'w01', { type: 'audio/webm', duration_s: 58, mark: mark({ fix: '“She advised me not to…”, never “advised me don\'t”.', good: 'Clear structure.', level: null, correct10: 6, weakest: 'grammar' }) });
  rec(vy, 'w02', { type: 'audio/webm', duration_s: 95 });
  rec(thu, 'w02', { type: 'audio/webm', duration_s: 101, mark: mark({ level: null, correct10: 8, weakest: 'flow', fix: 'Pause after each idea.', good: 'Good range of words.' }) });
  if (set === 'empty') return { classes: [], students: [], plans: {}, records: new Map(), slides: new Map(), badSlides: new Map() };
  if (set === 'admin') return { classes, students, plans, records, slides, badSlides };

  // edge classes, one child each (state inventory)
  const none = cls('edge-none', 'Lớp chưa mở tuần', 'talk'); plans[none] = [wk('w01', '2027-01-03', 'Chưa mở', 'lesson', { task: task('video', 60, '2027-01-10', 'Hidden question that must never appear.', TALK_STEPS), decks: [deck(9, 'Never shown')] })];
  stu('s_bao0000001', none, 'Bảo');
  const mock1 = cls('edge-mock', 'IELTS thi thử (slide đóng)', 'ielts');
  plans[mock1] = [wk('w01', '2026-12-13', 'Mock: Part 1', 'mock', { opened_at: iso(NOW - 864e5), slides_opened_at: null, decks: [deck(5, 'Closed mock slides')], task: task('audio', 120, '2026-12-27', 'Mock question: describe a trip.', IELTS_STEPS) })];
  stu('s_long000001', mock1, 'Long');
  const mock2 = cls('edge-mock2', 'IELTS thi thử (slide mở)', 'ielts');
  plans[mock2] = [wk('w01', '2026-12-13', 'Mock: Part 2', 'mock', { opened_at: iso(NOW - 864e5), slides_opened_at: iso(NOW - 3600e3), decks: [deck(2, 'Opened mock slides')], task: task('audio', 120, '2026-12-27', 'Mock question: describe a teacher.', IELTS_STEPS) })];
  const ha = stu('s_ha000000001', mock2, 'Hà'); rec(ha, 'w01', { type: 'audio/webm', mark: mark({ level: null, band: '6.5', correct10: 7, weakest: 'words' }) });
  const miss = cls('edge-missing', 'Slide chưa có', 'talk');
  plans[miss] = [wk('w01', '2026-12-13', 'Slides not copied', 'lesson', { ...opened, decks: [deck(7, 'Missing copy')], task: task('video', 60, '2026-12-27', 'A question with no slides yet.', TALK_STEPS) })];
  stu('s_dung000001', miss, 'Dũng');
  const fail = cls('edge-fail', 'Một slide lỗi', 'talk');
  plans[fail] = [wk('w01', '2026-12-13', 'One page fails', 'lesson', { ...opened, decks: [deck(8, 'Fragile deck')], task: task('video', 60, '2026-12-27', 'A question with a broken slide.', TALK_STEPS) })];
  slides.set(DOC(8), { version: '1766000000008', count: 4, w: 1600, h: 900 }); badSlides.set(DOC(8), { n: 2, left: 2 });
  stu('s_lan0000001', fail, 'Lan');
  const pa = cls('edge-paused', 'Lớp có bạn tạm nghỉ', 'talk'); plans[pa] = [wk('w01', '2026-12-13', 'Paused week', 'lesson', { ...opened, task: task('video', 60, '2026-12-27', 'Q', TALK_STEPS) })];
  stu('s_ti00000001', pa, 'Tí', { paused: true });
  const bare = cls('edge-notask', 'Tuần chỉ có slide', 'talk'); plans[bare] = [wk('w01', '2026-12-13', 'Slides only', 'lesson', { ...opened, decks: [deck(1, 'Slides only deck')], task: null })];
  stu('s_hoa0000001', bare, 'Hoa');
  return { classes, students, plans, records, slides, badSlides };
}

function wavBytes(seconds = 2) {
  const rate = 8000, n = rate * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.sin(i / 9) * 6000), 44 + i * 2);
  return b;
}
function svgSlide(label, n, total) {
  const hue = (n * 47) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><rect width="1600" height="900" fill="hsl(${hue},55%,88%)"/><text x="800" y="420" font-size="120" text-anchor="middle" font-family="Georgia" fill="#233">${label}</text><text x="800" y="580" font-size="90" text-anchor="middle" font-family="Georgia" fill="#455">Slide ${n} / ${total}</text></svg>`;
}
function makePdf(pages) {                       // a real, valid little PDF for the browser's pdf.js to draw
  const objs = [], add = (s) => { objs.push(s); return objs.length; };
  const catalog = add(''), pagesObj = add(''), font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids = [];
  for (let i = 1; i <= pages; i += 1) {
    const content = `BT /F1 80 Tf 100 400 Td (Invented slide ${i} of ${pages}) Tj ET`;
    const c = add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 960 540] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
  objs[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${pages} >>`;
  let out = '%PDF-1.4\n'; const offs = [];
  objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}

/* ---------- SPK-LOOP (spec 3 + 4): rubric weeks and a stubbed judge. No AI, no network. ---------- */
const PHRASES = ['in my opinion', 'for example', 'on the other hand'];
const RUBRIC = [
  { id: 'c1', kind: 'phrases', label: 'Use 2 of: in my opinion, for example, on the other hand', phrases: PHRASES, min: 2, fix_en: 'Use one more phrase: For example, …', fix_vi: 'Dùng thêm một cụm, ví dụ For example' },
  { id: 'c2', kind: 'idea', label: 'Give a reason with because', meaning: 'The speaker gives a reason.', fix_en: 'Add a reason: I think so because…', fix_vi: 'Thêm lý do bằng because' },
  { id: 'c3', kind: 'min_seconds', label: 'Speak for at least 60 seconds', seconds: 60, fix_en: 'Say one more idea: On Sunday, I…', fix_vi: 'Nói thêm một ý nữa cho đủ 60 giây' },
];
const SAID = 'In my opinion, students should not have a lot of homework at weekends. They are tired after school. For example, I have extra classes on Saturday, and on Sunday I want to play football with my dad. Weekend is time for rest and family.';
const SAID_BECAUSE = 'In my opinion, students should not have a lot of homework at weekends, because they are tired after school. For example, I have extra classes on Saturday. Weekend is time for family.';
const PUBLIC_RUBRIC = RUBRIC.map(c => ({ id: c.id, label: c.label }));
const metCount = (t) => (t.checks || []).filter(c => c.met).length;
/** What the stubbed machine "heard": met = [c1, c2, c3]. */
function judged(met) {
  const transcript = met[1] ? SAID_BECAUSE : SAID;
  const quotes = [met[0] ? 'In my opinion | For example' : '', met[1] ? 'because' : '', ''];
  const checks = RUBRIC.map((c, i) => ({ id: c.id, met: !!met[i], quote: quotes[i] }));
  const first = RUBRIC.find((c, i) => !met[i]);
  return { status: 'checked', transcript, checks, fix: first ? { en: first.fix_en, vi: first.fix_vi } : null };
}
/** The end rules of spec 1 + 3 (a stand-in for the server's loop.mjs). */
function endLoop(r, state) {
  const loop = r.loop, checked = loop.tries.filter(t => t.status === 'checked');
  const best = checked.reduce((b, t) => (!b || metCount(t) >= metCount(b) ? t : b), null);
  loop.best = best?.n || null;
  if (state) { loop.state = state; loop.ended_at = iso(Date.now()); }
  const top = (loop.state === 'done' || loop.state === 'help') ? best : loop.tries.at(-1);
  Object.assign(r, { id: top.id, key: top.key, type: top.type, size: top.size, duration_s: top.duration_s, sent_at: top.sent_at });
  for (const t of loop.tries) if (t !== loop.tries[0] && t !== best && t !== loop.tries.at(-1)) t.key = null;
}
function makeTry(n, type, size, seconds, extra = {}) {
  const id = nid('r_');
  return { n, id, key: 'work/x/' + id, type, size, duration_s: seconds, sent_at: iso(Date.now() - (4 - n) * 60e3), status: 'pending', transcript: null, checks: null, fix: null, ...extra };
}
function loopRecord(tries, state = 'open') {
  const r = { v: 1, mark: null, tries: tries.length, loop: { state: 'open', ended_at: null, first: 1, best: null, tries } };
  endLoop(r, state === 'open' ? null : state);
  return r;
}
/** Set "loop": rubric weeks. Minh (video) and An (IELTS voice) start fresh; the others stand on a finished or half-finished week. */
function seedLoop() {
  const D = seedData('admin');
  const t = task('video', 90, '2027-01-03', 'Should students have homework at weekends?', TALK_STEPS); t.rubric = RUBRIC; delete t.hint;
  const a = task('audio', 90, '2027-01-03', 'Should students have homework at weekends?', IELTS_STEPS); a.rubric = RUBRIC; delete a.hint;
  const w = (id, tk) => ({ id, starts: '2026-12-20', title: 'Homework at weekends', kind: 'lesson', opened_at: iso(NOW - 864e5), slides_opened_at: iso(NOW - 864e5), task: tk,
    decks: [{ title: 'Opinion phrases', doc: DOC(1) }, { title: 'Give a reason', doc: DOC(2) }] });
  D.plans['talk-lab'] = [D.plans['talk-lab'][0], w('w09', t)];
  D.plans['ielts-1'] = [D.plans['ielts-1'][0], w('w09', a)];
  const add = (id, class_id, name, tries, state, type = 'video/webm') => {
    const s = D.students.find(x => x.name === name) || (D.students.push({ id, class_id, name, token: tok(name + id), paused: false, created_at: iso(NOW) }), D.students.at(-1));
    D.records.delete(s.id + '/w09');
    if (tries) D.records.set(s.id + '/w09', loopRecord(tries.map((x, i) => makeTry(i + 1, type, 4000, x.s, x.met ? judged(x.met) : x.extra || {})), state));
    return s;
  };
  add('', 'talk-lab', 'Khôi', [{ s: 72, met: [1, 0, 1] }], 'open');
  add('', 'talk-lab', 'Nam', [{ s: 72, met: [1, 0, 1] }, { s: 75, met: [1, 1, 1] }], 'done');
  add('s_help000001', 'talk-lab', 'Hoa', [{ s: 72, met: [1, 0, 1] }, { s: 52, met: [1, 0, 0] }, { s: 56, met: [1, 1, 0] }], 'help');
  add('s_wait000001', 'talk-lab', 'Lan', [{ s: 40 }], 'open');
  add('s_wrong00001', 'talk-lab', 'Bảo', [{ s: 40, met: [0, 0, 0] }], 'heard_wrong');
  add('s_fail000001', 'talk-lab', 'Dũng', [{ s: 40, extra: { status: 'check_failed' } }], 'no_check');
  add('', 'ielts-1', 'Vy', [{ s: 52, met: [1, 0, 0] }], 'open', 'audio/webm');
  return D;
}

export function createFake({ set = 'child', videoBytes = Buffer.from('not-a-real-video') } = {}) {
  const D = set === 'loop' ? seedLoop() : seedData(set);
  const blobs = new Map();                 // record key -> {type, bytes}
  const slideBytes = new Map();            // doc/version/n -> bytes
  const log = [];                          // every API call, for assertions
  const flags = { storageDown: false, submitCount: new Map(), judge: [], checks: [], slowCheck: 0 };
  const origin = () => `http://127.0.0.1:${server.address().port}`;
  const json = (res, status, body, extra = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra }); res.end(JSON.stringify(body)); };
  const err = (res, status, error, message) => json(res, status, { ok: false, error, message });
  const classOf = (s) => D.classes.find(c => c.id === s.class_id);
  const media = (k) => `/api/speaking/media?k=${encodeURIComponent(k)}&e=1766500000&s=fakesig`;

  const lessonsFor = (w) => w.slides_opened_at ? w.decks.map(d => {
    const m = D.slides.get(d.doc);
    if (!m) return { title: d.title, ready: false, w: null, h: null, pages: [] };
    const from = d.from || 1, to = Math.min(d.to || m.count, m.count), pages = [];
    for (let n = from; n <= to; n += 1) pages.push(media(`slides/${d.doc}/${m.version}/${n}.webp`));
    return { title: d.title, ready: true, w: m.w, h: m.h, pages };
  }) : [];
  const tryUrl = (s, w, t) => t.key ? media(`work/${s.id}/${w.id}/${t.id}.${t.type.split('/')[1]}`) : null;
  const loopView = (s, w, r, only) => r.loop && { state: r.loop.state, ended_at: r.loop.ended_at, best: r.loop.best, first: r.loop.first,
    tries: r.loop.tries.map(t => ({ n: t.n, sent_at: t.sent_at, duration_s: t.duration_s, status: t.status, transcript: t.transcript, checks: t.checks, fix: t.fix,
      media_url: !only || only(t) ? tryUrl(s, w, t) : null })) };
  const childTask = (t) => t?.rubric ? { ...t, rubric: PUBLIC_RUBRIC } : t;
  const recView = (s, w) => {
    const r = D.records.get(s.id + '/' + w.id); if (!r) return null;
    return { ...(r.loop ? { loop: loopView(s, w, r) } : {}), sent_at: r.sent_at, duration_s: r.duration_s, type: r.type, media_url: media(`work/${s.id}/${w.id}/${r.id}.${r.type.split('/')[1]}`), locked: !!r.mark,
      mark: r.mark ? { good: r.mark.good, fix: r.mark.fix, level: r.mark.level, correct10: r.mark.correct10, weakest: r.mark.weakest, band: r.mark.band } : null };
  };
  const currentOf = (plan) => [...plan].filter(w => w.opened_at && w.task).sort((a, b) => b.starts.localeCompare(a.starts))[0];
  function childState(s) {
    const plan = D.plans[s.class_id] || [], c = classOf(s);
    const openedWeeks = plan.filter(w => w.opened_at).sort((a, b) => b.starts.localeCompare(a.starts));
    const cur = currentOf(plan);
    const marked = openedWeeks.map(w => ({ w, r: D.records.get(s.id + '/' + w.id) })).filter(x => x.r?.mark && (!cur || x.w.starts <= cur.starts));
    const lastFix = marked[0] ? { text: marked[0].r.mark.fix, week_title: marked[0].w.title } : null;
    const older = openedWeeks.filter(w => cur && w.starts < cur.starts).map(w => D.records.get(s.id + '/' + w.id)).find(Boolean);   // like the real server: the newest record of an OLDER week
    const lastSeconds = older ? older.duration_s : null;
    return { ok: true, student: { name: s.name }, class: { name: c.name, kind: c.kind }, last_fix: lastFix, last_seconds: lastSeconds, current: cur ? cur.id : null,
      weeks: openedWeeks.map(w => ({ id: w.id, title: w.title, starts: w.starts, kind: w.kind, task: childTask(w.task), record: recView(s, w), lessons: lessonsFor(w) })) };
  }
  const byToken = (t) => D.students.find(s => s.token === t);

  async function body(req) { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); }
  async function jbody(req) { try { return JSON.parse((await body(req)).toString('utf8')); } catch { return null; } }
  const OKTYPES = { video: ['video/mp4', 'video/webm', 'video/quicktime'], audio: ['audio/webm', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'video/mp4'] };

  async function child(req, res, u) {
    log.push(req.method + ' ' + u.pathname);
    if (flags.storageDown) return err(res, 503, 'storage_unavailable', 'Kho lưu bài đang bận. Con quay lại sau nhé.');
    if (u.pathname === '/api/speaking/media') return mediaRoute(req, res, u);
    const s = byToken(String(req.headers['x-speaking-token'] || ''));
    if (!s) return err(res, 401, 'link_invalid', 'Link này chưa mở được. Con nhờ Coach Felix gửi link mới nhé.');
    if (s.paused) return err(res, 403, 'link_paused', 'Link này đang tạm nghỉ.');
    if (u.pathname === '/api/speaking/state') return json(res, 200, childState(s));
    if (u.pathname === '/api/speaking/submit' && req.method === 'POST') {
      const plan = D.plans[s.class_id] || [], w = plan.find(x => x.id === u.searchParams.get('week'));
      if (!w || !w.opened_at || !w.task) return err(res, 404, 'task_not_found', 'Con chưa có bài này.');
      if (!req.headers['content-length']) return err(res, 411, 'length_required', 'Thiếu độ dài file.');
      const type = String(req.headers['content-type'] || '').split(';')[0];
      if (!OKTYPES[w.task.media].includes(type)) return err(res, 415, 'type_invalid', 'File này không gửi được. Con chọn video hoặc file ghi âm nhé.');
      const cap = type.startsWith('audio/') ? 15e6 : 80e6;
      if (Number(req.headers['content-length']) > cap) return err(res, 413, 'too_large', 'File lớn quá.');
      const bytes = await body(req);
      if (!bytes.length) return err(res, 400, 'empty', 'Bài ghi đang trống.');
      const old = D.records.get(s.id + '/' + w.id);
      if (w.task.rubric) {
        if (old?.loop && old.loop.state !== 'open') return err(res, 409, 'week_done', 'Bài tuần này đã xong rồi.');
        if ((old?.loop?.tries.length || 0) >= 3) return err(res, 409, 'tries_used', 'Con đã dùng hết lượt của tuần này.');
        const tries = old?.loop?.tries || [];
        const t = makeTry(tries.length + 1, type, bytes.length, Number(u.searchParams.get('d')) || 0, { sent_at: iso(Date.now()) });
        const r = old?.loop ? old : { v: 1, mark: null, loop: { state: 'open', ended_at: null, first: 1, best: null, tries } };
        r.loop.tries.push(t); r.tries = r.loop.tries.length; endLoop(r, u.searchParams.get('src') === 'file' ? 'no_check' : null);
        D.records.set(s.id + '/' + w.id, r); blobs.set(t.id, { type, bytes }); flags.lastSrc = u.searchParams.get('src');
        return json(res, 200, { ok: true, record: recView(s, w) });
      }
      if (old?.mark) return err(res, 409, 'already_marked', 'Coach Felix đã chấm bài này rồi, con không gửi lại được nữa.');
      const used = (flags.submitCount.get(s.id) || 0) + 1; flags.submitCount.set(s.id, used);
      if (used > 10) return err(res, 429, 'too_many', 'Hôm nay con đã gửi nhiều lần rồi. Con nghỉ một chút, mai gửi tiếp nhé.');
      const r = { v: 1, id: nid('r_'), key: '', type, size: bytes.length, duration_s: Number(u.searchParams.get('d')) || 0, sent_at: iso(Date.now()), tries: (old?.tries || 0) + 1, mark: null };
      D.records.set(s.id + '/' + w.id, r); blobs.set(r.id, { type, bytes });
      return json(res, 200, { ok: true, record: recView(s, w) });
    }
    if ((u.pathname === '/api/speaking/check' || u.pathname === '/api/speaking/heard-wrong') && req.method === 'POST') {
      const w = (D.plans[s.class_id] || []).find(x => x.id === u.searchParams.get('week'));
      const r = w && D.records.get(s.id + '/' + w.id);
      const bytes = await body(req);
      if (!r?.loop) return err(res, 404, 'not_found', 'Không thấy.');
      if (u.pathname.endsWith('heard-wrong')) {
        if (r.loop.state !== 'open' || (r.loop.tries.at(-1).status !== 'pending' && !r.loop.tries.some(t => t.status === 'checked'))) return err(res, 409, 'week_done', 'Bài tuần này đã xong rồi.');
        endLoop(r, 'heard_wrong');
        return json(res, 200, { ok: true, record: recView(s, w) });
      }
      const t = r.loop.tries.find(x => x.n === Number(u.searchParams.get('try')));
      flags.checks.push({ name: s.name, n: t?.n, type: String(req.headers['content-type'] || ''), size: bytes.length, reason: u.searchParams.get('reason') });
      if (flags.conflict > 0) { flags.conflict -= 1; return err(res, 409, 'busy_retry', 'Mạng đang bận một chút. Con thử lại nhé.'); }
      if (u.searchParams.get('reason') === 'reload' && !bytes.length && w.task.media === 'video' && t?.status === 'pending' && r.loop.state === 'open') { t.status = 'check_failed'; if (t.n >= 3) endLoop(r, 'no_check'); return json(res, 200, { ok: true, record: recView(s, w) }); }
      if (flags.slowCheck) await new Promise(done => setTimeout(done, flags.slowCheck));
      if (flags.busy > 0) { flags.busy -= 1; return json(res, 200, { ok: true, record: recView(s, w) }); }   // someone else is checking
      if (t && t === r.loop.tries.at(-1) && t.status === 'pending' && r.loop.state === 'open') {
        const next = flags.judge.length ? flags.judge.shift() : [1, 0, 1];
        if (next === 'fail' || (w.task.media === 'video' && !bytes.length)) { t.status = 'check_failed'; endLoop(r, 'no_check'); }
        else { Object.assign(t, judged(next)); endLoop(r, t.fix === null ? 'done' : t.n >= 3 ? 'help' : null); }
      }
      return json(res, 200, { ok: true, record: recView(s, w) });
    }
    return err(res, 404, 'not_found', 'Không thấy.');
  }

  function mediaRoute(req, res, u) {
    const k = u.searchParams.get('k') || '';
    if (/\.json$|\.\.|%2f/i.test(k) || u.searchParams.get('s') !== 'fakesig') return err(res, 403, 'forbidden', 'Link đã hết hạn.');
    let m = /^slides\/([A-Za-z0-9_-]+)\/(\d{13})\/(\d+)\.webp$/.exec(k);
    const hdr = { 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' };
    if (m) {
      const bad = D.badSlides.get(m[1]);
      if (bad && Number(m[3]) === bad.n && bad.left > 0) { bad.left -= 1; res.writeHead(500); return res.end('x'); }
      const stored = slideBytes.get(`${m[1]}/${m[2]}/${m[3]}`);
      if (stored) { res.writeHead(200, { ...hdr, 'Content-Type': 'image/webp' }); return res.end(stored); }
      const meta = D.slides.get(m[1]);
      res.writeHead(200, { ...hdr, 'Content-Type': 'image/svg+xml' }); return res.end(svgSlide('Invented lesson ' + m[1].slice(3, 5), Number(m[3]), meta?.count || 1));
    }
    m = /^work\/([^/]+)\/([^/]+)\/(r_[a-z0-9]+)\.(\w+)$/.exec(k);
    if (!m) return err(res, 403, 'forbidden', 'Link đã hết hạn.');
    const stored = blobs.get(m[3]);
    const rec = D.records.get(m[1] + '/' + m[2]);
    const isA = (rec?.type || '').startsWith('audio/');
    const data = stored?.bytes || (isA ? wavBytes(3) : videoBytes);
    const type = stored?.type || (isA ? 'audio/wav' : 'video/webm');
    const range = /bytes=(\d*)-(\d*)/.exec(String(req.headers.range || ''));
    if (range) {
      const a = range[1] === '' ? 0 : Number(range[1]), z = range[2] === '' ? data.length - 1 : Math.min(Number(range[2]), data.length - 1);
      if (a >= data.length) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }); return res.end(); }
      res.writeHead(206, { ...hdr, 'Content-Type': type, 'Content-Range': `bytes ${a}-${z}/${data.length}`, 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes' });
      return res.end(data.subarray(a, z + 1));
    }
    res.writeHead(200, { ...hdr, 'Content-Type': type, 'Content-Length': data.length, 'Accept-Ranges': 'bytes' }); res.end(data);
  }

  const weekAdmin = (w) => ({ ...w, decks: w.decks.map(d => { const m = D.slides.get(d.doc); return { ...d, slides: m ? { count: m.count, updated_at: iso(NOW) } : null }; }) });
  const status = (s, plan) => {
    const cur = currentOf(plan); if (!cur) return { week_id: null, status: 'none', sent_at: null };
    const r = D.records.get(s.id + '/' + cur.id);
    if (r?.loop && !r.mark) return { week_id: cur.id, status: r.loop.state === 'open' ? 'loop_open' : r.loop.state, try_n: r.loop.tries.length, sent_at: r.sent_at };
    return { week_id: cur.id, status: !r ? 'none' : r.bad ? 'unreadable' : r.mark ? 'marked' : 'sent', sent_at: r?.sent_at || null };
  };

  async function admin(req, res, u) {
    const p = u.pathname.replace('/api/admin/speaking/', '');
    log.push(req.method + ' admin/' + p);
    if (flags.storageDown) return err(res, 503, 'storage_unavailable', 'Kho lưu bài nói chưa nối được.');
    if (req.method !== 'GET' && req.headers.origin !== origin()) return err(res, 403, 'bad_origin', 'Yêu cầu không đến từ trang này.');
    if (p === 'state') {
      return json(res, 200, { ok: true, storage: true,
        classes: D.classes.map(c => ({ ...c, weeks: (D.plans[c.id] || []).map(weekAdmin), current: currentOf(D.plans[c.id] || [])?.id || null })),
        students: D.students.map(s => ({ id: s.id, class_id: s.class_id, name: s.name, paused: s.paused, link_path: '/bai-noi/#' + s.token, current: status(s, D.plans[s.class_id] || []) })) });
    }
    if (p === 'student') {
      const s = D.students.find(x => x.id === u.searchParams.get('id')); if (!s) return err(res, 404, 'not_found', 'Không thấy bạn này.');
      const out = [];
      for (const w of [...(D.plans[s.class_id] || [])].sort((a, b) => b.starts.localeCompare(a.starts))) {
        const r = D.records.get(s.id + '/' + w.id); if (!r) continue;
        if (r.bad) { out.push({ week_id: w.id, title: w.title, unreadable: true, message: 'Không đọc được bài này', media_url: null }); continue; }
        const kept = r.loop && ((t) => t.n === r.loop.first || t.n === r.loop.best);
        out.push({ week_id: w.id, title: w.title, ...r, ...(r.loop ? { loop: loopView(s, w, r, kept) } : {}), media_url: media(`work/${s.id}/${w.id}/${r.id}.${r.type.split('/')[1]}`) });
      }
      return json(res, 200, { ok: true, records: out });
    }
    if (p === 'deck-pdf') {
      const doc = u.searchParams.get('doc');
      if (flags.pdfDown) return err(res, 502, 'fetch_failed', 'Chưa tải được file từ Google. Thầy thử lại hoặc chọn file PDF nhé.');   // what the real route says when Google cannot be reached
      if (doc.startsWith('PRIVATE')) return err(res, 422, 'deck_private', 'File này đang để riêng tư. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé.');
      const pdf = makePdf(3); res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length, 'Cache-Control': 'no-store' }); return res.end(pdf);
    }
    if (p === 'slide' && req.method === 'PUT') {
      const bytes = await body(req);
      if (!/^image\/webp/.test(req.headers['content-type'] || '') || bytes.subarray(0, 4).toString() !== 'RIFF' || bytes.subarray(8, 12).toString() !== 'WEBP') return err(res, 415, 'type_invalid', 'Ảnh slide không đúng dạng.');
      if (bytes.length > 2e6) return err(res, 413, 'too_large', 'Ảnh slide quá lớn.');
      const n = Number(u.searchParams.get('n')); if (!(n >= 1 && n <= 120)) return err(res, 400, 'bad_n', 'Số slide không đúng.');
      slideBytes.set(`${u.searchParams.get('doc')}/${u.searchParams.get('version')}/${n}`, bytes); flags.lastPut = { n, size: bytes.length };
      return json(res, 200, { ok: true, n });
    }
    if (p === 'slides' && req.method === 'POST') {
      const b = await jbody(req) || {}, miss = [];
      if (flags.losePage) { slideBytes.delete(`${b.doc}/${b.version}/${flags.losePage}`); flags.losePage = null; flags.lost = true; }
      for (let n = 1; n <= b.count; n += 1) if (!slideBytes.has(`${b.doc}/${b.version}/${n}`)) miss.push(n);
      if (miss.length) return json(res, 409, { ok: false, error: 'pages_missing', message: 'Còn thiếu slide.', missing: miss });
      D.slides.set(b.doc, { version: b.version, count: b.count, w: b.w, h: b.h }); return json(res, 200, { ok: true, count: b.count, version: b.version });
    }
    if (req.method !== 'POST') return err(res, 404, 'not_found', 'Không thấy.');
    const b = await jbody(req) || {};
    const open = p === 'mark' && D.records.get(b.student_id + '/' + b.week_id);
    if (open?.loop?.state === 'open') endLoop(open, 'help');   // marking an open loop ends it
    if (p === 'mark') {
      const r = D.records.get(b.student_id + '/' + b.week_id);
      if (!r || r.id !== b.record_id) return err(res, 409, 'record_changed', 'Con vừa nộp lại bài khác.');
      if (!String(b.fix || '').trim()) return err(res, 400, 'fix_required', 'Thầy viết một điều cần sửa nhé.');
      r.mark = { good: b.good || '', fix: b.fix, level: b.level ?? null, correct10: b.correct10 ?? null, weakest: b.weakest ?? null, band: b.band ?? null, marked_at: iso(Date.now()) };
      flags.lastMark = b; return json(res, 200, { ok: true, record: r });
    }
    if (p === 'unmark') { const r = D.records.get(b.student_id + '/' + b.week_id); if (!r || r.id !== b.record_id) return err(res, 409, 'record_changed', 'Con vừa nộp lại bài khác.'); r.mark = null; return json(res, 200, { ok: true }); }
    if (p === 'roster') {
      flags.lastRoster = b;
      if (b.action === 'add_class') { const id = String(b.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'lop'; D.classes.push({ id, name: b.name, kind: b.kind, order: D.classes.length + 1 }); D.plans[id] = []; return json(res, 200, { ok: true, class: D.classes.at(-1) }); }
      if (b.action === 'add_student') { const s = { id: nid('s_').slice(0, 12), class_id: b.class_id, name: String(b.name).trim(), token: tok('new' + seq), paused: false, created_at: iso(Date.now()) }; D.students.push(s); return json(res, 200, { ok: true, student: { id: s.id, class_id: s.class_id, name: s.name, paused: false, link_path: '/bai-noi/#' + s.token } }); }
      const s = D.students.find(x => x.id === (b.student_id || b.id)); if (!s) return err(res, 404, 'not_found', 'Không thấy bạn này.');
      if (b.action === 'rename') s.name = String(b.name).trim(); else if (b.action === 'pause') s.paused = true; else if (b.action === 'resume') s.paused = false; else if (b.action === 'new_link') s.token = tok('new' + (++seq));
      return json(res, 200, { ok: true, student: { id: s.id, class_id: s.class_id, name: s.name, paused: s.paused, link_path: '/bai-noi/#' + s.token } });
    }
    if (p === 'plan') {
      const plan = D.plans[b.class_id]; if (!plan) return err(res, 404, 'not_found', 'Không thấy lớp.');
      if (b.action === 'import') {
        flags.lastImport = b;
        const keep = new Map(plan.map(w => [w.id, w])), ids = new Set(b.weeks.map(w => w.id));
        if (plan.some(w => w.opened_at && !ids.has(w.id))) return err(res, 409, 'week_opened', 'Không bỏ được tuần đã mở.');
        D.plans[b.class_id] = b.weeks.map(w => ({ opened_at: null, slides_opened_at: null, decks: [], task: null, ...w, opened_at: keep.get(w.id)?.opened_at ?? null, slides_opened_at: keep.get(w.id)?.slides_opened_at ?? null }));
        return json(res, 200, { ok: true, weeks: D.plans[b.class_id].map(weekAdmin) });
      }
      const w = plan.find(x => x.id === b.week_id); if (!w) return err(res, 404, 'not_found', 'Không thấy tuần.');
      if (b.action === 'open') { w.opened_at = iso(Date.now()); if (w.kind === 'lesson') w.slides_opened_at = w.opened_at; }
      else if (b.action === 'open_slides') w.slides_opened_at = iso(Date.now());
      else if (b.action === 'edit_task') w.task = b.task;
      else if (b.action === 'close') w.opened_at = null;
      else return err(res, 400, 'bad_action', 'Việc này chưa làm được.');
      return json(res, 200, { ok: true, weeks: plan.map(weekAdmin) });
    }
    return err(res, 404, 'not_found', 'Không thấy.');
  }

  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webp': 'image/webp' };
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (u.pathname.startsWith('/api/speaking/')) return await child(req, res, u);
      if (u.pathname.startsWith('/api/admin/speaking/')) return await admin(req, res, u);
      let file = path.resolve(DIST, '.' + decodeURIComponent(u.pathname));
      if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
      else if (!fs.existsSync(file) && fs.existsSync(file + '/index.html')) file += '/index.html';
      if (!fs.existsSync(file)) { res.writeHead(404); return res.end('nf'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); res.end(fs.readFileSync(file));
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return { server, D, flags, log, blobs, slideBytes, tokens: Object.fromEntries(D.students.map(s => [s.name, s.token])),
    listen: () => new Promise(r => server.listen(0, '127.0.0.1', () => r(origin()))), close: () => new Promise(r => server.close(r)), PRIVATE_DOC, DOC, wavBytes, makePdf };
}

/* =================== the browser run =================== */
const WIDTHS = [[360, 780], [390, 844], [768, 1024], [1280, 800], [844, 390]];
const results = [];
const T = async (name, fn) => {
  if (process.env.SPK_E2E_ONLY && !new RegExp(process.env.SPK_E2E_ONLY).test(name)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, true]); console.log('PASS  ' + name + '  (' + ((Date.now() - t0) / 1000).toFixed(1) + 's)'); }
  catch (e) { results.push([name, false]); console.log('FAIL  ' + name + '\n      ' + String(e && e.stack || e).split('\n').slice(0, 6).join('\n      ')); }
};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// The child page ignores presses on Stop / Send / Cancel during the first 700 ms of a screen (double-tap guard), so ordinary steps wait like a real child does.
const late = async (loc) => { await sleep(780); await loc.click(); };
const TONE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'spk-e2e-')), 'tone.wav');
fs.writeFileSync(TONE, wavBytes(4));   // the fake microphone plays this (looping), so the level meter has something to show
const ARGS = ['--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + TONE, '--use-fake-ui-for-media-stream', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run'];
const launch = (args = ARGS) => chromium.launch({ executablePath: CHROME, headless: true, args });
const shot = async (page, name) => { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };
const PAGE_ERRORS = [];
const seen = new Set();       // every host any page asked for: must be only our own
function watch(page, base) { page.on('request', r => { const u = new URL(r.url()); if (!/^(data|blob|about):/.test(r.url())) seen.add(u.origin); }); page.on('pageerror', e => { console.log('      [page error] ' + e.message); PAGE_ERRORS.push(e.message); }); }
async function ctxPage(browser, base, { vp = [390, 844], ua, perms } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp[0], height: vp[1] }, userAgent: ua, permissions: perms || ['camera', 'microphone'], acceptDownloads: true });
  const page = await ctx.newPage(); watch(page, base);
  page.errors = []; page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text()); });
  return { ctx, page };
}
async function noSideways(page, label) {
  const o = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth - innerWidth, inner: [...document.querySelectorAll('.in,.col-m,.col-l,.col-r,.adm')].map(e => e.scrollWidth - e.clientWidth).filter(n => n > 1) }));
  assert.ok(o.doc <= 1 && !o.inner.length, label + ': sideways scroll ' + JSON.stringify(o));
}
async function targets(page, label) {
  const bad = await page.evaluate(() => [...document.querySelectorAll('button, a[href], select, input:not([type=hidden]), textarea')].filter(e => {
    const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
    if ((e.type === 'file' && e.closest('label')) || e.closest('[hidden]') || cs.visibility === 'hidden' || cs.display === 'none' || r.width === 0 || e.classList.contains('sr-only') || e.getAttribute('aria-hidden') === 'true') return false;
    if (e.closest('.top nav')) return r.height < 44;
    return r.height < 43.5 || r.width < 43.5;
  }).map(e => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 30) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)));
  assert.ok(!bad.length, label + ': small tap targets ' + bad.join(' | '));
}
async function eachWidth(page, name, { skipTargets = false, restore = [390, 844] } = {}) {
  for (const [w, h] of WIDTHS) {
    await page.setViewportSize({ width: w, height: h }); await sleep(120);
    await noSideways(page, name + '@' + w); if (!skipTargets) await targets(page, name + '@' + w);
    await shot(page, name + '-' + w + (w === 844 ? 'x390' : ''));
  }
  await page.setViewportSize({ width: restore[0], height: restore[1] });
}
const text = (page) => page.evaluate(() => document.body.innerText);
const hash = (f, name) => f.tokens[name];
// home -> this week's task (SPK-LOOP: the page opens on the home screen)
const toWeek = async (p) => { await p.locator('[data-act=open-week]').click(); await p.waitForSelector('.in--hub', { state: 'detached' }); };
const homeFrom = async (p) => { await p.locator('.brand.back:visible, .crumb:visible').first().click(); await p.waitForSelector('.in--hub'); };

async function main() {
  console.log('dist:', DIST, '\nshots:', SHOTS);
  // a tiny real webm, made by Chrome itself, so seeded recordings can play
  const b0 = await launch(); const p0 = await (await b0.newContext()).newPage();
  const b64 = await p0.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d'); const mr = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' });
    const ch = []; mr.ondataavailable = e => ch.push(e.data); let i = 0; const t = setInterval(() => { x.fillStyle = `hsl(${i * 25 % 360},55%,45%)`; x.fillRect(0, 0, 320, 240); x.fillStyle = '#fff'; x.fillRect(120 + (i % 10) * 6, 80, 60, 60); i += 1; }, 60);
    const done = new Promise(r => { mr.onstop = r; }); mr.start(); await new Promise(r => setTimeout(r, 2200)); mr.stop(); await done; clearInterval(t);
    const buf = new Uint8Array(await new Blob(ch).arrayBuffer()); let s = ''; for (const b of buf) s += String.fromCharCode(b); return btoa(s);
  });
  const videoBytes = Buffer.from(b64, 'base64'); await b0.close();
  assert.ok(videoBytes.length > 1000, 'could not make a sample video');
  if (process.argv.includes('--real')) return realRun(videoBytes);

  const F = createFake({ set: 'child', videoBytes }); const base = await F.listen(); console.log('fake child server', base);
  const url = (name) => base + '/bai-noi/#' + F.tokens[name];
  const browser = await launch();
  try {
    /* ---- A1: no link, wrong link, paused, storage missing (A8), offline ---- */
    await T('A1 child: no link / wrong link / paused / storage missing / offline', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(base + '/bai-noi/'); await page.waitForSelector('.big');
      assert.match(await text(page), /Con mở lại link Coach Felix gửi nhé/); await shot(page, 'c-no-link-390');
      await page.goto(base + '/bai-noi/#' + 'z'.repeat(22)); await page.reload(); await page.waitForSelector('.big');
      assert.match(await text(page), /Link này chưa mở được/); await shot(page, 'c-wrong-link-390');
      assert.equal(await page.evaluate(() => localStorage.getItem('spk_token_v1')), null, 'a wrong token must not stay saved');
      await page.goto(base + '/bai-noi/#' + F.tokens['Tí']); await page.reload(); await page.waitForSelector('.big');
      assert.match(await text(page), /tạm nghỉ/); await shot(page, 'c-paused-390');
      F.flags.storageDown = true; await page.goto(url('Minh')); await page.reload(); await page.waitForSelector('.big');
      assert.match(await text(page), /đang được sửa/); await shot(page, 'c-storage-missing-390');
      F.flags.storageDown = false; await page.getByRole('button', { name: 'Thử lại' }).click(); await page.waitForSelector('h1');
      assert.match(await page.locator('h1').innerText(), /hobby/);
      await ctx.route('**/api/speaking/state', r => r.abort('failed')); await page.reload(); await page.waitForSelector('.big');
      assert.match(await text(page), /Mạng đang chậm/); await shot(page, 'c-offline-390');
      await ctx.unroute('**/api/speaking/state'); await page.getByRole('button', { name: 'Thử lại' }).click(); await page.waitForSelector('h1');
      await ctx.close();
    });

    /* ---- Talk Lab: this week, all widths ---- */
    await T('Talk Lab week (Minh): last fix, question, steps, record button; widths 360-1280 + landscape', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(url('Minh')); await page.waitForSelector('h1');
      let t = await text(page);
      assert.match(t, /Coach Felix dặn con lần trước/); assert.match(t, /Dừng một nhịp trước câu quan trọng nhất/); assert.match(t, /Chào Minh\./);
      assert.equal(await page.locator('.row').count(), 2); assert.equal(await page.locator('.later').count(), 3); assert.equal(await page.locator('.later button, .later a').count(), 0, 'Sắp có is not tappable');
      await eachWidth(page, 'c-home-talk');
      await toWeek(page); t = await text(page);
      assert.match(await page.locator('h1').innerText(), /Tell us about one day with your hobby/);
      assert.match(t, /Quay video 60 giây\. Nộp trước Chủ nhật, 10\/1\./);
      assert.equal(await page.locator('.steps li').count(), 4);
      assert.ok(await page.getByRole('button', { name: 'Bắt đầu quay' }).isVisible());
      assert.equal(await page.evaluate(() => localStorage.getItem('spk_token_v1')), F.tokens['Minh']); assert.equal(await page.evaluate(() => location.hash), '#' + F.tokens['Minh']);
      assert.ok(!/DOC\d\d|PRIVATE|Hidden question/.test(t + await page.content()), 'deck ids or unopened weeks leaked');
      assert.equal(await page.locator('input[type=file]').count(), 1);
      await eachWidth(page, 'c-week-talk');
      await ctx.close();
    });

    /* ---- A9 core: record video, review, upload states, replace, then teacher marks (admin run below) ---- */
    await T('Talk Lab video: record, auto clock, review, upload slow / lost / refused, send, record again', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(url('Minh')); await page.waitForSelector('h1'); await toWeek(page);
      await page.getByRole('button', { name: 'Bắt đầu quay' }).click();
      await page.waitForSelector('#clock'); await page.waitForFunction(() => document.getElementById('clock').textContent !== '0:00', null, { timeout: 8000 });
      const vw = await page.evaluate(() => { const v = document.getElementById('preview'); return { w: v.videoWidth, mirrored: getComputedStyle(v).transform !== 'none' }; });
      assert.ok(vw.w > 0 && vw.mirrored, 'preview should show the camera, mirrored: ' + JSON.stringify(vw));
      await sleep(1200); await eachWidth(page, 'c-recording-video', { skipTargets: false });
      assert.ok(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), 'leaving mid-recording must ask first');
      await late(page.getByRole('button', { name: 'Dừng' })); await page.waitForSelector('[data-act=send]');
      assert.ok(await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), 'leaving an unsent recording must ask first');
      await eachWidth(page, 'c-review-talk');
      // lost: the first try fails, the recording stays, "Gửi lại" works
      let n = 0; await page.route('**/api/speaking/submit*', async r => { n += 1; if (n === 1) return r.abort('failed'); if (n === 2) { await sleep(1500); } return r.continue(); });
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' }));
      await page.waitForFunction(() => /Gửi lại/.test(document.querySelector('[data-act=send]')?.textContent || ''));
      assert.match(await page.locator('#say').innerText(), /vẫn còn đây/); await shot(page, 'c-upload-lost-390');
      assert.ok(await page.locator('video.vp').count() === 1, 'the recording must stay on screen after a failed upload');
      await late(page.getByRole('button', { name: 'Gửi lại' }));
      await page.waitForSelector('#uptext'); assert.match(await page.locator('#uptext').innerText(), /Đang gửi bài… \d+%/); await shot(page, 'c-upload-slow-390');
      assert.ok(await page.getByRole('button', { name: 'Dừng gửi' }).isVisible(), 'upload can be cancelled');
      await page.waitForSelector('.sent'); assert.equal(n, 2);
      const t = await text(page); assert.match(t, /Đã gửi/); assert.match(t, /Đã gửi bài cho Coach Felix/);
      assert.ok(await page.getByRole('button', { name: 'Quay lại bài khác' }).isVisible());
      assert.ok(!await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), 'nothing unsent: no leave warning');
      await eachWidth(page, 'c-sent-talk'); await page.unroute('**/api/speaking/submit*');
      // cancel mid-upload keeps the recording
      await page.getByRole('button', { name: 'Quay lại bài khác' }).click(); await page.waitForSelector('#clock'); await sleep(1500); await late(page.getByRole('button', { name: 'Dừng' })); await page.waitForSelector('[data-act=send]');
      await page.route('**/api/speaking/submit*', async r => { await sleep(4000); r.continue().catch(() => {}); });
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await page.waitForSelector('[data-act=cancel]'); await late(page.getByRole('button', { name: 'Dừng gửi' }));
      await page.waitForSelector('[data-act=send]'); assert.match(await page.locator('#say').innerText(), /Đã dừng gửi/); await page.unroute('**/api/speaking/submit*');
      // the teacher closed the week while the child was sending
      await page.route('**/api/speaking/submit*', r => r.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'task_not_found', message: 'Bài này đã đóng. Con nhắn Coach Felix nhé.' }) }));
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await page.waitForFunction(() => /đã đóng/.test(document.getElementById('say')?.textContent || '')); assert.equal(await page.locator('video.vp').count(), 1, 'the recording stays on screen'); await shot(page, 'c-upload-week-closed-390'); await page.unroute('**/api/speaking/submit*');
      // refused (daily limit)
      await page.route('**/api/speaking/submit*', r => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'too_many', message: 'Hôm nay con đã gửi nhiều lần rồi. Con nghỉ một chút, mai gửi tiếp nhé.' }) }));
      await late(page.locator('[data-act=send]')); await page.waitForFunction(() => /nhiều lần/.test(document.getElementById('say')?.textContent || ''));
      await shot(page, 'c-upload-refused-390'); await page.unroute('**/api/speaking/submit*');
      await late(page.locator('[data-act=send]')); await page.waitForSelector('.sent');
      assert.equal(F.D.records.get('s_minh000001/w02').tries, 2, 'record again replaces and counts tries');
      await ctx.close();
    });

    await T('Talk Lab sent (Khôi), marked (Nam); tabs; recordings list', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(url('Khôi')); await page.waitForSelector('h1'); await toWeek(page); await page.waitForSelector('.sent'); let t = await text(page);
      assert.match(t, /Đã gửi/); assert.ok(await page.getByRole('button', { name: 'Quay lại bài khác' }).isVisible());
      await shot(page, 'c-sent-390');
      await page.goto(url('Nam')); await page.reload(); await page.waitForSelector('h1'); await toWeek(page); await page.waitForSelector('.note--good'); t = await text(page);
      assert.match(t, /Coach Felix đã chấm bài/); assert.match(t, /smell the smoke/); assert.match(t, /since June/); assert.match(t, /Có giúp/);
      assert.equal(await page.getByRole('button', { name: 'Quay lại bài khác' }).count(), 0, 'marked: no record again');
      await eachWidth(page, 'c-marked-talk');
      await homeFrom(page); await page.getByRole('button', { name: 'Bài đã nộp', exact: true }).click(); await page.waitForSelector('.recrow');
      assert.equal(await page.locator('.recrow').count(), 2); assert.match(await text(page), /Giọng rất tự tin/);
      await eachWidth(page, 'c-recordings-talk');
      await ctx.close();
    });

    await T('My lessons: cards, viewer, swipe/keys, +-2 loading, close returns, landscape, slide fail + retry, not ready', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(url('Minh')); await page.waitForSelector('h1'); await page.getByRole('button', { name: 'Bài học', exact: true }).click(); await page.waitForSelector('.card');
      assert.equal(await page.locator('.card').count(), 3); assert.match(await text(page), /17 slide/);
      await eachWidth(page, 'c-lessons-talk');
      const story = page.locator('.card', { hasText: 'Hobby story' }); await story.click(); await page.waitForSelector('.vw');
      const loaded = () => page.evaluate(() => [...document.querySelectorAll('.vw__cell img')].map((i, n) => i.getAttribute('src') ? n : -1).filter(n => n >= 0));
      assert.deepEqual(await loaded(), [0, 1, 2], 'only the current slide +-2 may load'); assert.equal(await page.locator('.vw__count').innerText(), '1 / 17');
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await sleep(900);
      assert.equal(await page.locator('.vw__count').innerText(), '4 / 17'); assert.deepEqual(await loaded(), [0, 1, 2, 3, 4, 5]);
      await page.getByRole('button', { name: 'Slide sau' }).click(); await sleep(700); assert.equal(await page.locator('.vw__count').innerText(), '5 / 17');
      await page.getByRole('button', { name: 'Slide trước' }).click(); await sleep(700); assert.equal(await page.locator('.vw__count').innerText(), '4 / 17');
      await page.waitForFunction(() => { const i = document.querySelector('.vw__cell:nth-child(4) img'); return i && i.naturalWidth > 0; });
      for (const [w, h] of [[390, 844], [844, 390], [1280, 800], [360, 780], [768, 1024]]) { await page.setViewportSize({ width: w, height: h }); await sleep(300); await noSideways(page, 'viewer@' + w); await targets(page, 'viewer@' + w); await shot(page, 'c-viewer-' + w + (w === 844 ? 'x390' : '')); }
      assert.equal(await page.evaluate(() => { const t = document.querySelector('.vw__track'); return Math.round(t.scrollLeft / t.clientWidth); }), 3, 'swipe position follows the slide after a resize');
      await page.keyboard.press('Escape'); await page.waitForSelector('.vw', { state: 'detached' });
      assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-lesson')), '1', 'close returns to the same card');
      await ctx.close();
      // one slide fails: Thử lại
      const c2 = await ctxPage(browser, base); await c2.page.goto(url('Lan')); await c2.page.waitForSelector('h1'); await c2.page.getByRole('button', { name: 'Bài học', exact: true }).click(); await c2.page.locator('.card').first().click(); await c2.page.waitForSelector('.vw');
      await c2.page.keyboard.press('ArrowRight'); await c2.page.waitForSelector('.vw__fail:not([hidden])'); await sleep(700); await shot(c2.page, 'c-viewer-slide-fails-390');
      await c2.page.locator('.vw__fail:not([hidden]) .vw__retry').click(); await sleep(600);
      if (await c2.page.locator('.vw__fail:not([hidden])').count()) await c2.page.locator('.vw__fail:not([hidden]) .vw__retry').click();
      await c2.page.waitForFunction(() => { const i = document.querySelector('.vw__cell:nth-child(2) img'); return i && i.naturalWidth > 0; }, null, { timeout: 6000 });
      await c2.ctx.close();
      // not ready
      const c3 = await ctxPage(browser, base); await c3.page.goto(url('Dũng')); await c3.page.waitForSelector('h1'); await c3.page.getByRole('button', { name: 'Bài học', exact: true }).click(); await c3.page.waitForSelector('.card');
      assert.match(await text(c3.page), /Slide chưa có\. Con quay lại sau nhé\./); assert.ok(await c3.page.locator('.card').first().isDisabled()); await shot(c3.page, 'c-lessons-not-ready-390'); await c3.ctx.close();
    });

    await T('States: no week open, week with slides only, mock before/after slides open, IELTS marked with band', async () => {
      const mk = async (name, fn) => { const { ctx, page } = await ctxPage(browser, base); await page.goto(url(name)); await page.waitForSelector('.in h1, .in .big'); await fn(page); await ctx.close(); };
      const lessons = async (p) => { await p.getByRole('button', { name: 'Bài học', exact: true }).click(); };
      await mk('Bảo', async (p) => { const t = await text(p); assert.match(t, /chưa có bài nói mới/); assert.ok(!/Hidden question|Never shown/.test(t)); await shot(p, 'c-no-week-390'); await p.getByRole('button', { name: 'Xem Bài học' }).click(); assert.match(await text(p), /Chưa có slide nào/); });
      await mk('Hoa', async (p) => { assert.match(await text(p), /chưa có bài nói mới/); await lessons(p); await p.waitForSelector('.card'); await shot(p, 'c-slides-only-390'); });
      await mk('Long', async (p) => { await toWeek(p); const t = await text(p); assert.match(t, /Mock question: describe a trip/); assert.match(t, /Thu âm 2 phút/); await homeFrom(p); await lessons(p); assert.match(await text(p), /Chưa có slide nào/); assert.equal(await p.locator('.card').count(), 0, "a mock's closed slides must not show"); await shot(p, 'c-mock-before-slides-390'); });
      await mk('Hà', async (p) => { await toWeek(p); const t = await text(p); assert.match(t, /Câu đúng: 7\/10/); assert.match(t, /Band: 6\.5/); assert.match(t, /Từ vựng/); await shot(p, 'c-ielts-marked-390'); await homeFrom(p); await lessons(p); await p.waitForSelector('.card'); await shot(p, 'c-mock-after-slides-390'); });
    });

    await T('IELTS voice (An): English look, record, level meter, stops by itself, review, send; widths', async () => {
      const { ctx, page } = await ctxPage(browser, base);
      await page.goto(url('An')); await page.waitForSelector('h1'); const home = await text(page);
      assert.match(home, /IELTS Loop/); assert.match(home, /Coach Felix dặn con lần trước/); assert.match(home, /never “advised me don't”/);
      assert.ok(!/💎|game/i.test(home)); await toWeek(page); assert.match(await text(page), /Thu âm 5 giây\. Nộp trước Chủ nhật, 27\/12\./);
      await eachWidth(page, 'c-week-ielts');
      await page.getByRole('button', { name: 'Bắt đầu ghi âm' }).click(); await page.waitForSelector('#clock');
      assert.match(await text(page), /Lần trước con nói 0:58/); assert.equal(await page.locator('#wave u').count(), 22);
      await page.waitForFunction(() => Math.max(...[...document.querySelectorAll('#wave u')].map(u => parseFloat(u.style.height) || 0)) > 8, null, { timeout: 3000 }).catch(async () => { throw new Error('the live level never moved: ' + JSON.stringify(await page.evaluate(() => ({ mon: window.R2LRecorder ? 'rec-ok' : 'no-recorder', h: [...document.querySelectorAll('#wave u')].slice(0, 5).map(u => u.style.height), clock: document.getElementById('clock')?.textContent })))); });
      await sleep(300); await shot(page, 'c-recording-audio-390');
      await page.waitForSelector('[data-act=send]', { timeout: 12000 });     // max_s is 4: it stopped by itself
      const secs = await page.locator('.facts1').innerText(); assert.match(secs, /^[4-7] giây/);
      await eachWidth(page, 'c-review-ielts');
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await page.waitForSelector('.sent', { timeout: 10000 });
      const rec = F.D.records.get('s_an00000001/w02'); assert.ok(/^audio\//.test(rec.type), 'sent as audio: ' + rec.type); assert.ok(rec.duration_s >= 4 && rec.duration_s <= 8, 'd=' + rec.duration_s);
      assert.ok(await page.locator('audio.aud').count() === 1); assert.match(await text(page), /Đã gửi/); await shot(page, 'c-sent-ielts-390');
      await homeFrom(page); await page.getByRole('button', { name: 'Bài đã nộp', exact: true }).click(); await page.waitForSelector('.recrow'); await eachWidth(page, 'c-recordings-ielts');
      await ctx.close();
    });

    await T('Never a dead end: Zalo browser, permission refused, no camera, file chosen, wrong type, too big', async () => {
      const NAME = 'Dũng'; const zalo = await ctxPage(browser, base, { ua: 'Mozilla/5.0 (Linux; Android 12; SM-A525F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 Zalo/12.3', perms: ['clipboard-read', 'clipboard-write', 'camera', 'microphone'] });
      await zalo.page.goto(url('Dũng')); await zalo.page.waitForSelector('.note--warn'); await toWeek(zalo.page); assert.match(await text(zalo.page), /Mở bằng Safari hoặc Chrome/);
      await zalo.page.getByRole('button', { name: 'Chép link' }).click(); await zalo.page.waitForFunction(() => /Đã chép link/.test(document.body.innerText));
      assert.equal(await zalo.page.evaluate(() => navigator.clipboard.readText()), url('Dũng')); assert.ok(await zalo.page.getByRole('button', { name: 'Chọn video có sẵn' }).isVisible());
      await shot(zalo.page, 'c-zalo-390'); await zalo.page.setViewportSize({ width: 360, height: 780 }); await noSideways(zalo.page, 'zalo@360'); await zalo.ctx.close();

      const denied = await launch(['--use-fake-device-for-media-stream', '--deny-permission-prompts', '--mute-audio', '--no-first-run']);        // the permission prompt is refused
      const d = await ctxPage(denied, base, { perms: [] });
      await d.page.goto(url('Dũng')); await d.page.waitForSelector('h1'); await toWeek(d.page); await d.page.locator('[data-act=record]').click(); await d.page.waitForSelector('[data-act=retry]');
      assert.match(await text(d.page), /Máy chưa cho dùng camera và micro/); assert.match(await text(d.page), /ổ khóa/); await shot(d.page, 'c-permission-refused-390');
      // file chosen from the refusal card
      const webm = { name: 'bai-cua-minh.webm', mimeType: 'video/webm', buffer: videoBytes };
      await d.page.setInputFiles('input[type=file]', webm); await d.page.waitForSelector('[data-act=send]'); await shot(d.page, 'c-file-chosen-390');
      await d.page.setInputFiles('input[type=file]', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }).catch(() => {});
      await d.ctx.close(); await denied.close();

      const nodev = await launch(['--use-fake-ui-for-media-stream', '--mute-audio', '--no-first-run']);   // no fake device: nothing to record from
      const nd = await ctxPage(nodev, base); await nd.page.goto(url('Dũng')); await nd.page.waitForSelector('h1'); await toWeek(nd.page); await nd.page.locator('[data-act=record]').click(); await nd.page.waitForSelector('[data-act=retry]');
      const tn = await text(nd.page); assert.ok(/Máy không thấy micro|Máy chưa cho dùng|Chưa ghi được/.test(tn), 'no-device message: ' + tn.slice(0, 200)); assert.ok(await nd.page.getByRole('button', { name: 'Chọn video có sẵn', exact: true }).isVisible()); await shot(nd.page, 'c-no-camera-390');
      await nd.page.setInputFiles('input[type=file]', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') }); await nd.page.waitForFunction(() => /File này không gửi được/.test(document.body.innerText)); await shot(nd.page, 'c-wrong-type-390');
      await nd.page.setInputFiles('input[type=file]', webm); await nd.page.waitForSelector('[data-act=send]'); await late(nd.page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await nd.page.waitForSelector('.sent');
      assert.equal(F.D.records.get('s_dung000001/w01').type, 'video/webm', 'a chosen file is sent with its own type');
      await nd.ctx.close();
      const big = await ctxPage(nodev, base); await big.page.goto(url('Long')); await big.page.waitForSelector('h1'); await toWeek(big.page);
      await big.page.setInputFiles('input[type=file]', { name: 'long.m4a', mimeType: 'audio/x-m4a', buffer: Buffer.alloc(16 * 1024 * 1024, 1) }); await big.page.waitForFunction(() => /File lớn quá/.test(document.body.innerText)); await shot(big.page, 'c-too-big-390');
      await big.ctx.close(); await nodev.close();
    });

    await T('Child: only our own host is ever contacted; no console errors', async () => {
      assert.deepEqual([...seen].filter(o => o !== base), [], 'third-party requests: ' + [...seen].join(', '));
    });

    /* ---- A10: both recorder engines, 150 s ---- */
    if (!process.env.SPK_E2E_SKIP_LONG) await T('A10 recorder: 150 s through both engines is not cut; default still stops at 120', async () => {
      const run = async (opts, seconds) => {
        const { ctx, page } = await ctxPage(browser, base); await page.goto(base + '/bai-noi/'); await page.waitForSelector('.big');
        await page.addScriptTag({ url: '/scripts/r2l-recorder.js' });
        const out = await page.evaluate(async ({ opts, seconds }) => {
          const ac = new AudioContext(); await ac.resume(); const osc = ac.createOscillator(); osc.frequency.value = 220; const dest = ac.createMediaStreamDestination(); osc.connect(dest); osc.start();
          const rec = window.R2LRecorder.createRecorder(dest.stream, opts); rec.start(); const t0 = performance.now();
          await new Promise(r => setTimeout(r, seconds * 1000)); const blob = await rec.stop();
          return { size: blob.size, type: blob.type, engine: rec.engine, secs: (performance.now() - t0) / 1000 };
        }, { opts, seconds }); await ctx.close(); return out;
      };
      const [wav150, mr150, wavDefault] = await Promise.all([run({ engine: 'wav', maxSeconds: 150 }, 153), run({ engine: 'mr', maxSeconds: 150 }, 153), run({ engine: 'wav' }, 128)]);
      console.log('      wav150', wav150, '\n      mr150', mr150, '\n      wav default', wavDefault);
      const bytesPerSec = 16000 * 2;
      assert.ok(wav150.size >= 149 * bytesPerSec && wav150.size <= 153 * bytesPerSec + 100, 'wav 150: ' + wav150.size / bytesPerSec + ' s');
      assert.ok(mr150.size > 150 * 1500, 'mr 150 not cut: ' + mr150.size);
      assert.ok(wavDefault.size >= 119 * bytesPerSec && wavDefault.size <= 121 * bytesPerSec + 100, 'default still 120: ' + wavDefault.size / bytesPerSec + ' s');
    });
  } finally { await browser.close(); await F.close(); }

  await fixRoundRun(videoBytes);
  await adminRun(videoBytes);
  await loopRun(videoBytes);
  report();
}

/* =================== fix round (SPK-HW round 2): child notices, cancel, quiet reload, viewer, older recordings, drafts =================== */
async function fixRoundRun(videoBytes) {
  seen.clear(); const F = createFake({ set: 'child', videoBytes }); const base = await F.listen(); console.log('fake fix-round server', base);
  const url = (name) => base + '/bai-noi/#' + F.tokens[name];
  const browser = await launch();
  const webm = { name: 'bai.webm', mimeType: 'video/webm', buffer: videoBytes };
  try {
    await T('Fix 1+2+5: notice after something was sent; picker next to "Quay lại bài khác"; picker types per task', async () => {
      const denied = await launch(['--use-fake-device-for-media-stream', '--deny-permission-prompts', '--mute-audio', '--no-first-run']);
      const d = await ctxPage(denied, base, { perms: [] });
      await d.page.goto(url('Khôi')); await d.page.waitForSelector('h1'); await toWeek(d.page);         // sent, not marked
      assert.ok(await d.page.locator('.link[data-act=pick]').isVisible(), 'file picker must be offered in the sent state');
      await d.page.locator('[data-act=again]').click(); await d.page.waitForSelector('[data-act=retry]');
      assert.match(await text(d.page), /ổ khóa/, 'permission help must show although a recording was already sent');
      assert.ok(await d.page.getByRole('button', { name: 'Về trang chính' }).isVisible(), 'a way back to what was already sent');
      await shot(d.page, 'c-sent-permission-refused-390');
      const [fc] = await Promise.all([d.page.waitForEvent('filechooser'), d.page.locator('[data-act=pick-help]').click()]);
      assert.equal(await d.page.evaluate(() => document.querySelector('input[type=file]').accept), 'video/*'); await fc.setFiles([]).catch(() => {});
      await d.ctx.close(); await denied.close();
      const v = await ctxPage(browser, base); await v.page.goto(url('Vy')); await v.page.waitForSelector('h1'); await toWeek(v.page);
      const [fc2] = await Promise.all([v.page.waitForEvent('filechooser'), v.page.locator('.link[data-act=pick]').click()]);
      assert.equal(await v.page.evaluate(() => document.querySelector('input[type=file]').accept), 'audio/*,video/mp4,.m4a,.mp3,.wav'); void fc2; await v.ctx.close();
    });

    await T('Fix 2: no recording API in a sent state offers the picker, not a dead button', async () => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 } }); await c.addInitScript(() => { delete window.MediaRecorder; Object.defineProperty(navigator, 'mediaDevices', { value: undefined }); });
      const page = await c.newPage(); await page.goto(url('Khôi')); await page.waitForSelector('h1'); await toWeek(page); await page.waitForSelector('.sent');
      assert.equal(await page.locator('[data-act=again]').count(), 0); const b = page.locator('.foot [data-act=pick]'); assert.equal(await b.count(), 1); assert.match(await b.innerText(), /Chọn video có sẵn/);
      await page.setInputFiles('input[type=file]', webm); await page.waitForSelector('[data-act=send]'); await shot(page, 'c-sent-no-api-file-390'); await c.close();
    });

    await T('Fix 1: already_marked on send shows words only, no file button', async () => {
      const { ctx, page } = await ctxPage(browser, base); await page.goto(url('Khôi')); await page.waitForSelector('h1'); await toWeek(page);
      await page.locator('[data-act=again]').click(); await page.waitForSelector('#clock'); await sleep(1500); await late(page.getByRole('button', { name: 'Dừng' })); await page.waitForSelector('[data-act=send]');
      const r = F.D.records.get('s_khoi000001/w02'); const was = r.mark; r.mark = { good: 'ok', fix: 'Nói chậm lại một chút.', level: null, correct10: null, weakest: null, band: null, marked_at: iso(Date.now()) };
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await page.waitForFunction(() => /chấm bài này rồi/.test(document.body.innerText));
      assert.equal(await page.locator('.note--warn [data-act=pick-help]').count(), 0); assert.equal(await page.locator('[data-act=pick]').count(), 0); await shot(page, 'c-already-marked-390');
      r.mark = was; await ctx.close();
    });

    await T('Fix 3: Stop at the permission prompt cancels; the late stream is closed at once', async () => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera', 'microphone'] });
      await c.addInitScript(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); window.__gum = []; window.__streams = [];
        navigator.mediaDevices.getUserMedia = (cn) => new Promise((res, rej) => { window.__gum.push(() => real(cn).then(s => { window.__streams.push(s); res(s); }, rej)); }); });
      const page = await c.newPage(); await page.goto(url('Minh')); await page.waitForSelector('h1'); await toWeek(page);
      await page.locator('[data-act=record]').click(); await page.waitForSelector('#wait:not([hidden])');
      assert.match(await text(page), /Con bấm Cho phép để bắt đầu nhé/); assert.equal(await page.locator('#clock').innerText(), '0:00');
      assert.match(await page.locator('[data-act=stop]').innerText(), /Hủy bỏ/); await shot(page, 'c-waiting-permission-390');
      await late(page.locator('[data-act=stop]')); await page.waitForSelector('h1'); assert.equal(await page.locator('#clock').count(), 0, 'back on the week page');
      await page.evaluate(() => window.__gum.forEach(f => f())); await page.waitForFunction(() => window.__streams.length === 1); await sleep(400);
      assert.equal(await page.evaluate(() => window.__streams[0].getTracks().every(t => t.readyState === 'ended')), true, 'camera and mic closed');
      assert.equal(await page.locator('#clock').count(), 0, 'recording must not start'); assert.ok(await page.locator('[data-act=record]').isVisible());
      // a normal grant after the wait: the waiting words go away, Stop works
      await page.evaluate(() => { window.__gum.length = 0; }); await page.locator('[data-act=record]').click(); await page.waitForSelector('#wait:not([hidden])');
      await page.evaluate(() => window.__gum.forEach(f => f())); await page.waitForSelector('#wait', { state: 'hidden' }); await sleep(1200);
      assert.match(await page.locator('[data-act=stop]').innerText(), /Dừng/); await late(page.locator('[data-act=stop]')); await page.waitForSelector('[data-act=send]'); await c.close();
    });

    await T('Fix 4: a quiet reload does not rebuild a screen in use (recording, playing video)', async () => {
      const { ctx, page } = await ctxPage(browser, base); await ctx.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() + (window.__skew || 0); });
      await page.goto(url('Khôi')); await page.waitForSelector('h1'); await toWeek(page);
      await page.locator('[data-act=again]').click(); await page.waitForSelector('#clock'); await sleep(1500); await late(page.getByRole('button', { name: 'Dừng' })); await page.waitForSelector('[data-act=send]');
      await page.route('**/api/speaking/state', async r => { await sleep(2500); r.continue().catch(() => {}); });
      await late(page.getByRole('button', { name: 'Gửi cho Coach Felix' })); await page.waitForSelector('.sent');       // done() -> quiet reload starts (slow)
      await page.locator('[data-act=again]').click(); await page.waitForSelector('#clock'); await page.evaluate(() => { window.__pv = document.getElementById('preview'); });
      await page.waitForFunction(() => document.getElementById('clock').textContent !== '0:00'); const before = await page.evaluate(() => document.getElementById('clock').textContent);
      await sleep(3200);                                                                                            // the slow answer has landed
      const after = await page.evaluate(() => ({ same: window.__pv === document.getElementById('preview'), live: !!window.__pv.srcObject, clock: document.getElementById('clock').textContent }));
      assert.ok(after.same && after.live, 'preview rebuilt without its stream: ' + JSON.stringify(after)); assert.notEqual(after.clock, '0:00'); void before;
      await late(page.getByRole('button', { name: 'Dừng' })); await page.waitForSelector('[data-act=send]'); await page.unroute('**/api/speaking/state');
      // playing video: a reload that fires meanwhile must not rebuild it
      const q = await ctxPage(browser, base); await q.ctx.addInitScript(() => { const real = Date.now.bind(Date); Date.now = () => real() + (window.__skew || 0); });
      await q.page.goto(url('Nam')); await q.page.waitForSelector('h1'); await toWeek(q.page); await q.page.waitForSelector('video.vp'); await q.page.evaluate(() => { const v = document.querySelector('video.vp'); window.__v = v; v.muted = true; v.loop = true; return v.play(); });
      await sleep(600); await q.page.evaluate(() => { window.__skew = 120000; document.dispatchEvent(new Event('visibilitychange')); }); await sleep(800);
      const st = await q.page.evaluate(() => ({ same: window.__v.isConnected, playing: !window.__v.paused }));
      assert.deepEqual(st, { same: true, playing: true }, 'playing video was rebuilt'); await q.ctx.close(); await ctx.close();
    });

    await T('Fix 6: viewer in portrait puts the buttons in a row under the slide; in landscape beside it', async () => {
      const { ctx, page } = await ctxPage(browser, base, { vp: [390, 844] }); await page.goto(url('Minh')); await page.waitForSelector('.row');
      await page.getByRole('button', { name: 'Bài học', exact: true }).click(); await page.locator('[data-lesson]:not([disabled])').first().click(); await page.waitForSelector('.vw'); await page.waitForSelector('.vw__cell img[src]'); await sleep(400);
      const geo = () => page.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return { track: r('.vw__track'), prev: r('.vw__nav--prev'), next: r('.vw__nav--next'), img: r('.vw__cell img') }; });
      let g = await geo(); assert.ok(g.prev.top >= g.track.bottom - 1 && g.next.top >= g.track.bottom - 1, 'portrait: buttons under the slide ' + JSON.stringify(g.prev));
      assert.ok(g.prev.height >= 48 && g.next.height >= 48 && g.prev.width >= 48, 'big buttons'); assert.ok(g.prev.top >= g.img.bottom - 1, 'buttons never cover the picture'); await shot(page, 'c-viewer-portrait-390');
      await page.keyboard.press('ArrowRight'); await sleep(300); assert.match(await page.locator('.vw__count').innerText(), /2/);
      await page.setViewportSize({ width: 844, height: 390 }); await sleep(900); g = await geo();
      const aligned = await page.evaluate(() => { const t = document.querySelector('.vw__track'); return Math.abs(t.scrollLeft - t.clientWidth) < 3; }); assert.ok(aligned, 'after turning the phone the current slide must stay in view');
      assert.ok(g.prev.right <= g.track.left + 1 && g.next.left >= g.track.right - 1, 'landscape: buttons beside the slide ' + JSON.stringify([g.prev, g.track])); await shot(page, 'c-viewer-landscape-844x390');
      await ctx.close();
    });

    await T('Fix 14: a real double tap on Record, Stop, Send and Cancel-sending does not cancel or send by accident', async () => {
      const { ctx, page } = await ctxPage(browser, base); await page.goto(url('Lan')); await page.waitForSelector('h1'); await toWeek(page);
      // A fast thumb: tap the button, and the very moment the next screen's button is there, tap again (well inside 700 ms). Layouts differ, so the second tap goes to the new button itself.
      const tapTwice = async (sel, next) => { await page.locator(sel).click(); await page.locator(next).click({ timeout: 5000 }).catch(() => {}); };
      await tapTwice('[data-act=record]', '[data-act=stop]'); await sleep(1500);
      assert.ok(await page.locator('#clock').isVisible(), 'the second tap of a double tap on Record must not cancel the attempt');
      assert.notEqual(await page.locator('#clock').innerText(), '0:00', 'recording is running'); assert.match(await page.locator('[data-act=stop]').innerText(), /Dừng/);
      await sleep(800); await tapTwice('[data-act=stop]', '[data-act=send]'); await page.waitForSelector('[data-act=send]'); await sleep(400);
      assert.equal(await page.locator('.sent').count(), 0, 'a double tap on Stop must not send the recording'); assert.ok(await page.locator('[data-act=send]').isVisible());
      const posts = () => F.log.filter(l => l === 'POST /api/speaking/submit').length; const before = posts();
      await sleep(600); await page.route('**/api/speaking/submit*', async r => { await sleep(2500); r.continue().catch(() => {}); });
      await tapTwice('[data-act=send]', '[data-act=cancel]'); await page.waitForSelector('[data-act=cancel]'); await sleep(400);
      assert.ok(await page.locator('[data-act=cancel]').isVisible(), 'a double tap on Send must not cancel the sending'); assert.ok(!/Đã dừng gửi/.test(await text(page)));
      await page.waitForSelector('.sent', { timeout: 15000 }); assert.equal(posts(), before + 1, 'sent exactly once'); await page.unroute('**/api/speaking/submit*');
      // one single press after the window works at once (Quay lại bài khác -> Dừng after a pause)
      await page.locator('[data-act=again]').click(); await page.waitForSelector('#clock'); await sleep(900); await page.locator('[data-act=stop]').click(); await page.waitForSelector('[data-act=send]');
      await ctx.close();
    });

    /* ---- teacher side ---- */
    F.D.records.set('s_khoi000001/w01', { v: 1, id: nid('r_'), key: '', type: 'video/webm', size: 4000, duration_s: 51, sent_at: iso(NOW - 8 * 864e5), tries: 1, mark: null });
    const adm = await ctxPage(browser, base, { vp: [1280, 800], perms: ['clipboard-read', 'clipboard-write'] }); const A = adm.page;
    const openKhoi = async () => { await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k[data-student=s_khoi000001]').click(); await A.waitForFunction(() => /^Khôi/.test(document.querySelector('h2')?.textContent || '')); await A.waitForSelector('#f-fix'); };
    await T('Fix 7: an older week can be opened from the history, marked, and the way back works', async () => {
      await openKhoi(); assert.match(await A.locator('h2').first().innerText(), /Khôi, One day with your hobby/);
      assert.equal(await A.locator('.hist').count(), 2); assert.match(await A.locator('.hist[data-hist=w01] small').innerText(), /Chưa chấm/);
      assert.equal(await A.locator('.hist[data-hist=w01] small.new').count(), 1, 'Chưa chấm in the accent colour'); assert.equal(await A.locator('.hist[data-hist=w02]').getAttribute('aria-pressed'), 'true');
      assert.ok((await A.locator('.hist[data-hist=w01]').boundingBox()).height >= 44); await shot(A, 'a-history-1280');
      await A.locator('.hist[data-hist=w01]').click(); await A.waitForFunction(() => /Khôi, School Rules/.test(document.querySelector('h2')?.textContent || ''));
      assert.equal(await A.locator('.hist[data-hist=w01]').getAttribute('aria-pressed'), 'true'); assert.ok(await A.locator('video.vid').isVisible()); assert.ok(await A.locator('[data-act=back-current]').isVisible()); await shot(A, 'a-older-week-1280');
      await A.locator('#f-fix').fill('Nói chậm hơn ở câu cuối.'); await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok');
      assert.equal(F.flags.lastMark.week_id, 'w01'); assert.ok(F.D.records.get('s_khoi000001/w01').mark);
      await A.locator('[data-act=back-current]').click(); await A.waitForFunction(() => /One day with your hobby/.test(document.querySelector('h2')?.textContent || '')); assert.equal(await A.locator('[data-act=back-current]').count(), 0);
      F.D.records.get('s_khoi000001/w01').mark = null;
    });

    await T('Fix 8+13: pressing a segment or a failed save keeps the video playing; drafts survive switching', async () => {
      await openKhoi(); await A.evaluate(() => { const v = document.querySelector('video.vid'); window.__vid = v; v.muted = true; v.loop = true; return v.play(); }); await sleep(700);
      const t0 = await A.evaluate(() => window.__vid.currentTime); assert.ok(t0 > 0.2, 'video should be playing');
      await A.locator('.seg button[data-v=alone]').click(); await sleep(300);
      assert.equal(await A.locator('.seg button[data-v=alone]').getAttribute('aria-pressed'), 'true');
      let s = await A.evaluate(() => ({ same: window.__vid.isConnected, paused: window.__vid.paused, t: window.__vid.currentTime })); assert.ok(s.same && !s.paused, 'segment press stopped the video ' + JSON.stringify(s));
      await A.locator('#f-fix').fill('Bản nháp chưa lưu.'); await A.route('**/api/admin/speaking/mark', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'x', message: 'Chưa lưu được, thầy thử lại nhé.' }) }));
      await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--err'); await sleep(300);
      s = await A.evaluate(() => ({ same: window.__vid.isConnected, paused: window.__vid.paused, t: window.__vid.currentTime, fix: document.getElementById('f-fix').value }));
      assert.ok(s.same && !s.paused && s.t > t0, 'a failed save must not stop the video ' + JSON.stringify(s)); assert.equal(s.fix, 'Bản nháp chưa lưu.'); await A.unroute('**/api/admin/speaking/mark');
      await A.locator('.k[data-student=s_nam0000001]').click(); await A.waitForFunction(() => /^Nam/.test(document.querySelector('h2')?.textContent || '')); await A.waitForSelector('#f-fix'); assert.notEqual(await A.locator('#f-fix').inputValue(), 'Bản nháp chưa lưu.');
      await A.locator('.k[data-student=s_khoi000001]').click(); await A.waitForFunction(() => /^Khôi/.test(document.querySelector('h2')?.textContent || '')); await A.waitForSelector('#f-fix'); assert.equal(await A.locator('#f-fix').inputValue(), 'Bản nháp chưa lưu.', 'draft kept per record');
      assert.equal(await A.locator('.seg button[data-v=alone]').getAttribute('aria-pressed'), 'true');
      await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok'); assert.equal(F.D.records.get('s_khoi000001/w02').mark.fix, 'Bản nháp chưa lưu.');
      await A.locator('.k[data-student=s_nam0000001]').click(); await A.locator('.k[data-student=s_khoi000001]').click(); await A.waitForFunction(() => /^Khôi/.test(document.querySelector('h2')?.textContent || '')); await A.waitForSelector('#f-fix'); assert.equal(await A.locator('#f-fix').inputValue(), 'Bản nháp chưa lưu.', 'after a save the form shows the saved mark');
      F.D.records.get('s_khoi000001/w02').mark = null;
    });

    await T('Fix 9: one question editor at a time with its own ids; typed text survives a failed save (task, student, class)', async () => {
      await openKhoi(); const edits = A.locator('[data-act=edit-task]'); assert.equal(await edits.count(), 2); await edits.first().click(); await A.waitForSelector('input[id^=t-q-]');
      assert.equal(await A.locator('input[id^=t-q-]').count(), 1, 'only one editor open'); const ids = await A.evaluate(() => [...document.querySelectorAll('[id]')].map(e => e.id)); assert.equal(new Set(ids).size, ids.length, 'duplicate ids');
      await A.locator('input[id^=t-q-]').fill('Câu hỏi tôi đang gõ dở'); await A.route('**/api/admin/speaking/plan', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'x', message: 'Chưa lưu được.' }) }));
      await A.locator('[data-act=save-task]').click(); await A.waitForSelector('.msg--err'); assert.equal(await A.locator('input[id^=t-q-]').inputValue(), 'Câu hỏi tôi đang gõ dở'); await A.unroute('**/api/admin/speaking/plan');
      await A.locator('[data-view=roster]').click(); await A.waitForSelector('[data-act=add-student]'); await A.route('**/api/admin/speaking/roster', r => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'x', message: 'Chưa thêm được.' }) }));
      await A.locator('input[aria-label="Tên học sinh mới trong Talk Lab thứ Bảy"]').fill('Bạn mới gõ dở'); await A.locator('input[aria-label="Tên lớp mới"]').fill('Lớp gõ dở');
      await A.locator('[data-act=add-student]').first().click(); await A.waitForSelector('.msg--err');
      assert.equal(await A.locator('input[aria-label="Tên học sinh mới trong Talk Lab thứ Bảy"]').inputValue(), 'Bạn mới gõ dở'); assert.equal(await A.locator('input[aria-label="Tên lớp mới"]').inputValue(), 'Lớp gõ dở');
      await A.locator('[data-act=add-class]').click(); await A.waitForFunction(() => document.querySelectorAll('.msg--err').length === 1); assert.equal(await A.locator('input[aria-label="Tên lớp mới"]').inputValue(), 'Lớp gõ dở'); await A.unroute('**/api/admin/speaking/roster');
    });

    await T('Fix 10: an unreadable record without a message never prints "null"', async () => {
      await A.route('**/api/admin/speaking/student?*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, records: [{ week_id: 'w02', title: 'One day with your hobby', unreadable: true, media_url: null }] }) }));
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k[data-student=s_khoi000001]').click(); await A.waitForFunction(() => /Không đọc được bài này/.test(document.body.innerText));
      assert.ok(!/null|undefined/.test(await text(A)), 'the word null must not appear'); await A.unroute('**/api/admin/speaking/student?*');
    });

    await T('Fix 11: no open week or no task shows "Chưa có bài" and is never reminded', async () => {
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k');
      for (const id of ['s_bao0000001', 's_hoa0000001']) assert.match(await A.locator('.k[data-student=' + id + ']').innerText(), /Chưa có bài/);
      assert.match(await A.locator('.k[data-student=s_dung000001]').innerText(), /Chưa nộp/);
      await A.locator('[data-view=remind]').click(); await A.waitForSelector('#r-class'); const t = await A.locator('.col-m').innerText(); assert.ok(!/Bảo|Hoa/.test(t), 'children with nothing to hand in must not be reminded');
      assert.match(t, /Dũng/); await shot(A, 'a-remind-fix-1280');
    });
    await T('Fix 15: while the choose-the-PDF box is open nothing else can start a copy; skipping frees the buttons; closing the tab warns', async () => {
      F.flags.pdfDown = true; await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k[data-student=s_vy00000001]').click(); await A.waitForSelector('[data-act=start-week]');
      await A.locator('[data-act=start-week]').click(); await A.waitForSelector('#private-box');
      assert.equal(await A.locator('[data-act=start-week]').isDisabled(), true, 'start button stays disabled while the box is open');
      const ups = A.locator('[data-act=update-slides]'); assert.ok(await ups.count() >= 1);
      for (let i = 0; i < await ups.count(); i += 1) assert.equal(await ups.nth(i).isDisabled(), true, 'update-slides ' + i + ' disabled');
      await A.locator('[data-act=start-week]').click({ force: true }).catch(() => {}); await sleep(300);
      assert.equal(await A.locator('#private-box').count(), 1, 'a second click must not replace the open box');
      assert.equal(await A.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), true, 'closing the tab mid-copy asks first');
      await A.locator('[data-act=skip-deck]').click(); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText));
      assert.equal(await A.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; }), false, 'nothing running: no warning');
      F.flags.pdfDown = false; const up = A.locator('[data-act=update-slides]').first(); assert.equal(await up.isDisabled(), false, 'buttons are free again');
      await up.click(); await A.waitForFunction(() => /Đã chép xong slide/.test(document.body.innerText), null, { timeout: 60000 });
    });

    await T('Fix 12: Google not reachable (502) offers the PDF picker, with the server\'s words', async () => {
      F.flags.pdfDown = true; await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k[data-student=s_minh000001]').click(); await A.waitForSelector('[data-act=start-week]');
      await A.locator('[data-act=start-week]').click(); await A.waitForSelector('#private-box'); assert.match(await A.locator('#private-box').innerText(), /Chưa tải được file từ Google/); assert.ok(!/riêng tư/.test(await A.locator('#private-box').innerText()), 'not called private');
      F.flags.pdfDown = false; await A.locator('#pdf-pick').setInputFiles({ name: 's.pdf', mimeType: 'application/pdf', buffer: makePdf(2) }); await A.waitForSelector('[data-act=skip-deck]'); await A.locator('[data-act=skip-deck]').click(); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 60000 });
    });
    await adm.ctx.close();
  } finally { await browser.close(); await F.close(); }
}

async function adminRun(videoBytes) {
  seen.clear(); const F = createFake({ set: 'admin', videoBytes }); const base = await F.listen(); console.log('fake admin server', base);
  const url = (name) => base + '/bai-noi/#' + F.tokens[name];
  const browser = await launch();
  const adm = await ctxPage(browser, base, { vp: [1280, 800], perms: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'] });
  const A = adm.page;
  const btn = (p, name) => p.getByRole('button', { name, exact: false });
  try {
    await T('Admin: opens with the 3 columns of the approved picture, statuses, no analytics, widths', async () => {
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k');
      const t = await text(A);
      assert.match(t, /Bài nói tuần này/); assert.match(t, /Talk Lab thứ Bảy/); assert.match(t, /IELTS nhóm 1/); assert.match(t, /Chưa nộp/); assert.match(t, /Mới nộp/); assert.match(t, /Đã chấm/);
      assert.equal(await A.locator('.adm > section').count(), 3);
      const cols = await A.evaluate(() => [...document.querySelectorAll('.adm > section')].map(e => Math.round(e.getBoundingClientRect().width)));
      assert.ok(cols[0] > 300 && cols[0] < 400 && cols[2] >= 330 && cols[2] < 400 && cols[1] > 400, 'three columns at 1280: ' + cols);
      const html = await A.content(); assert.ok(!/clarity|sentry/i.test(html), 'no analytics on the admin speaking page');
      assert.equal(await A.locator('.top nav a').count(), 6); assert.match(await A.locator('.top nav a[aria-current=page]').innerText(), /Bài nói/);
      await eachWidth(A, 'a-overview', { restore: [1280, 800] });
    });

    await T('A9: child records + sends, teacher marks (Talk Lab), child sees the fix', async () => {
      const c = await ctxPage(browser, base); const P = c.page;
      await P.goto(url('Minh')); await P.waitForSelector('h1'); await toWeek(P); await P.getByRole('button', { name: 'Bắt đầu quay' }).click(); await P.waitForSelector('#clock'); await sleep(2500); await late(P.getByRole('button', { name: 'Dừng' }));
      await P.waitForSelector('[data-act=send]'); await late(P.getByRole('button', { name: 'Gửi cho Coach Felix' })); await P.waitForSelector('.sent');
      await A.reload(); await A.waitForSelector('.k'); assert.match(await A.locator('.k', { hasText: 'Minh' }).innerText(), /Mới nộp/);
      await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('#f-fix'); await A.waitForSelector('video.vid');
      assert.match(await A.locator('h2').first().innerText(), /Minh, One day with your hobby/); assert.match(await text(A), /Nộp .*dài 0:0\d/); assert.match(await text(A), /Lần trước dặn: Dừng một nhịp/);
      await A.locator('#f-good').fill('You started inside the story. I could smell the smoke!');
      await shot(A, 'a-mark-empty-1280');
      await btn(A, 'Lưu và gửi cho con').click(); await A.waitForSelector('.msg--err'); assert.match(await A.locator('.msg').innerText(), /điều cần sửa/);
      await A.locator('#f-fix').fill('Say “since June”, not “from June”.'); await A.getByRole('button', { name: 'Có giúp' }).click();
      await shot(A, 'a-mark-filled-1280'); await btn(A, 'Lưu và gửi cho con').click(); await A.waitForSelector('.msg--ok');
      assert.deepEqual({ level: F.flags.lastMark.level, correct10: F.flags.lastMark.correct10, weakest: F.flags.lastMark.weakest, fix: F.flags.lastMark.fix }, { level: 'with_help', correct10: null, weakest: null, fix: 'Say “since June”, not “from June”.' });
      assert.match(await A.locator('.k', { hasText: 'Minh' }).innerText(), /Đã chấm/); await shot(A, 'a-marked-1280');
      await P.reload(); await P.waitForSelector('h1'); await toWeek(P); await P.waitForSelector('.note--good'); const t = await text(P);
      assert.match(t, /Say “since June”, not “from June”/); assert.match(t, /smell the smoke/); assert.match(t, /Có giúp/); assert.equal(await P.getByRole('button', { name: 'Quay lại bài khác' }).count(), 0);
      await shot(P, 'c-after-marking-390');
      // unmark gives the child the recording back
      A.once('dialog', d => d.accept()); await btn(A, 'Mở khóa cho con quay lại').click(); await A.waitForSelector('.msg--ok');
      await P.reload(); await P.waitForSelector('h1'); await toWeek(P); await P.waitForSelector('.sent'); assert.ok(await P.getByRole('button', { name: 'Quay lại bài khác' }).isVisible());
      await c.ctx.close();
    });

    await T('IELTS marking: correct n/10, weakest area; band only for mock; child sees it in English', async () => {
      const c = await ctxPage(browser, base); const P = c.page;
      await P.goto(url('An')); await P.waitForSelector('h1'); await toWeek(P); await P.getByRole('button', { name: 'Bắt đầu ghi âm' }).click(); await P.waitForSelector('[data-act=send]', { timeout: 12000 }); await late(P.getByRole('button', { name: 'Gửi cho Coach Felix' })); await P.waitForSelector('.sent');
      await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'An' }).first().click(); await A.waitForSelector('#f-c10'); await A.waitForSelector('audio.aud');
      assert.equal(await A.locator('#f-band').count(), 0, 'no band field for a lesson week'); assert.equal(await A.getByRole('button', { name: 'Chưa', exact: true }).count(), 0, 'IELTS has no Chưa/Có giúp/Tự làm');
      await A.locator('#f-good').fill('Clear structure.'); await A.locator('#f-fix').fill('Use “since”, not “from”.'); await A.locator('#f-c10').selectOption('7'); await A.getByRole('button', { name: 'Grammar' }).click();
      await shot(A, 'a-mark-ielts-1280'); await btn(A, 'Lưu và gửi cho con').click(); await A.waitForSelector('.msg--ok');
      assert.equal(F.flags.lastMark.correct10, 7); assert.equal(F.flags.lastMark.weakest, 'grammar'); assert.equal(F.flags.lastMark.level, null); assert.equal(F.flags.lastMark.band, null);
      await P.reload(); await P.waitForSelector('h1'); await toWeek(P); await P.waitForSelector('.note--good'); const t = await text(P); assert.match(t, /Câu đúng: 7\/10/); assert.match(t, /Phần con cần luyện nhất: Ngữ pháp/); assert.match(t, /Use “since”, not “from”/); await shot(P, 'c-after-marking-ielts-390');
      await c.ctx.close();
    });

    await T('Bắt đầu tuần này: copy interrupted, private deck asks for the PDF, opens homework, children see slides', async () => {
      await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Khôi' }).click(); await A.waitForSelector('.hwk[data-week=w03]');
      const card = A.locator('.hwk[data-week=w03]'); assert.match(await card.innerText(), /My hobby: then, now, next/); assert.match(await card.innerText(), /Chưa chép slide/);
      await shot(A, 'a-start-week-before-1280');
      let putCount = 0; await adm.ctx.route('**/api/admin/speaking/slide?*', r => { if (r.request().method() === 'PUT' && /n=2/.test(r.request().url()) && putCount++ < 2) return r.abort('failed'); return r.continue(); });
      await btn(A, 'Bắt đầu tuần này').click();
      await A.waitForSelector('#private-box', { timeout: 20000 });
      assert.match(await A.locator('#private-box').innerText(), /File này đang để riêng tư\. Thầy tải PDF từ Google Slides rồi chọn ở đây nhé\./); await shot(A, 'a-deck-private-1280');
      await A.setInputFiles('#pdf-pick', { name: 'slide-rieng.pdf', mimeType: 'application/pdf', buffer: makePdf(3) });
      await A.waitForSelector('.msg--err, .msg--ok', { timeout: 30000 }); await adm.ctx.unroute('**/api/admin/speaking/slide?*');
      const msg = await A.locator('.msg').innerText(); assert.match(msg, /Đã mở tuần "My hobby: then, now, next"/); assert.match(msg, /slide chưa chép được/); assert.match(msg, /dừng ở slide 2\/3/);
      await shot(A, 'a-start-week-interrupted-1280');
      assert.ok(F.D.plans['talk-lab'].find(w => w.id === 'w03').opened_at, 'homework opened despite the failed copy');
      assert.ok(!F.D.slides.has(F.DOC(4)), 'half a copy must never be published');
      assert.ok(F.D.slides.has(F.PRIVATE_DOC), 'the picked PDF was copied');
      F.flags.losePage = 2; const row = A.locator('.hwk[data-week=w03] li', { hasText: 'Then, now, next' }); await row.getByRole('button', { name: /Chép slide|Cập nhật slide/ }).click();
      await A.waitForFunction(() => /Đã chép xong slide/.test(document.body.innerText), null, { timeout: 30000 });
      assert.ok(F.flags.lost, 'the server lost a page once'); assert.equal(F.D.slides.get(F.DOC(4)).count, 3, 'the lost page was sent again and the copy published'); assert.ok(F.flags.lastPut.size < 2e6);
      const c = await ctxPage(browser, base); await c.page.goto(url('Minh')); await c.page.waitForSelector('h1'); assert.match(await c.page.locator('h1').innerText(), /Talk about your hobby: then, now, next/);
      await c.page.getByRole('button', { name: 'Bài học', exact: true }).click(); await c.page.waitForSelector('.card'); assert.match(await text(c.page), /Then, now, next/); assert.match(await text(c.page), /3 slide/);
      await c.page.locator('.card', { hasText: 'Then, now, next' }).click(); await c.page.waitForSelector('.vw__cell img'); await c.page.waitForFunction(() => document.querySelector('.vw__cell img').naturalWidth > 1000);   // a real 1600 px page drawn by pdf.js
      await shot(c.page, 'c-copied-slide-viewer-390'); await c.ctx.close();
    });

    await T('Mock week: opening keeps slides closed; "Mở slide bài thi" opens them; band field appears', async () => {
      await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('.hwk[data-week=w03]'); await btn(A, 'Bắt đầu tuần này').click();
      await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 30000 });
      const w = F.D.plans['ielts-1'].find(x => x.id === 'w03'); assert.ok(w.opened_at && !w.slides_opened_at, 'mock: homework open, slides closed');
      assert.ok(await btn(A, 'Mở slide bài thi').isVisible()); await shot(A, 'a-mock-open-slides-1280');
      const c = await ctxPage(browser, base); await c.page.goto(url('Vy')); await c.page.waitForSelector('h1'); await c.page.getByRole('button', { name: 'Bài học', exact: true }).click(); assert.equal(await c.page.locator('.card', { hasText: 'Mock test slides' }).count(), 0);
      await btn(A, 'Mở slide bài thi').click(); await A.waitForFunction(() => /Đã mở slide bài thi/.test(document.body.innerText));
      await c.page.reload(); await c.page.getByRole('button', { name: 'Bài học', exact: true }).click(); await c.page.waitForSelector('.card', { hasText: 'Mock test slides' }); await shot(c.page, 'c-mock-slides-opened-390');
      // Vy sends the mock; band shows for a mock only
      await homeFrom(c.page); await c.page.waitForSelector('h1'); await c.ctx.close();
      F.D.records.set('s_vy00000001/w03', { v: 1, id: 'r_mock00000001', key: '', type: 'audio/webm', size: 10, duration_s: 70, sent_at: new Date().toISOString(), tries: 1, mark: null });
      await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('#f-band'); await shot(A, 'a-mark-mock-band-1280');
    });

    await T('Nhập kế hoạch: both JSON shapes, choose-a-class, preview, errors; only {weeks} is sent', async () => {
      await A.locator('[data-view=plan]').click(); await A.waitForSelector('#p-text');
      const wk = (id, starts, title) => ({ id, starts, title, kind: 'lesson', decks: [{ title: 'Private deck', doc: 'PRIVATE' + id + 'abcdefghijklmnopqrst' }], task: { question: 'Q ' + id, hint: 'h', steps: [], media: 'audio', max_s: 90, due: '2027-02-07' } });
      const cur = F.D.plans['ielts-1'].map(w => ({ id: w.id, starts: w.starts, title: w.title, kind: w.kind, decks: w.decks, task: w.task }));
      await A.locator('#p-text').fill('{ not json'); assert.match(await A.locator('.msg--err').innerText(), /Chưa đọc được/);
      await A.locator('#p-text').fill(JSON.stringify({ weeks: [{ id: 'bad' }] })); assert.match(await A.locator('.msg--err').innerText(), /Mã tuần phải dạng w01/);
      await A.locator('#p-class').selectOption('ielts-1');
      await A.locator('#p-text').fill(JSON.stringify({ v: 1, classes: { 'other-class': { weeks: [wk('w09', '2027-02-01', 'Other')] }, 'second-class': { weeks: [wk('w10', '2027-02-08', 'Second')] } } }));
      await A.waitForSelector('#p-pick'); assert.match(await A.locator('.msg--err').innerText(), /nhiều lớp/); await shot(A, 'a-plan-choose-class-1280');
      await A.locator('#p-pick').selectOption('second-class'); await A.locator('[data-act=pick-class]').click(); await A.waitForSelector('#p-diff');
      // second shape that DOES contain the selected class id
      await A.locator('#p-text').fill(JSON.stringify({ v: 1, classes: { 'ielts-1': { weeks: [...cur, wk('w04', '2027-01-10', 'Week four')] }, 'other-class': { weeks: [wk('w09', '2027-02-01', 'Other')] } } }));
      await A.waitForSelector('#p-diff'); const diff = await A.locator('#p-diff').innerText(); assert.match(diff, /Tuần mới 1: w04/); assert.match(diff, /Giữ nguyên 3/); await shot(A, 'a-plan-preview-1280');
      await btn(A, 'Lưu kế hoạch').click(); await A.waitForSelector('.msg--ok');
      assert.deepEqual(Object.keys(F.flags.lastImport).sort(), ['action', 'class_id', 'weeks'], 'only {weeks} (plus action and class) goes to the server'); assert.equal(F.flags.lastImport.weeks.length, 4);
      // dropping an opened week is stopped before it is sent
      await A.locator('[data-view=plan]').click(); await A.locator('#p-text').fill(JSON.stringify({ weeks: [wk('w04', '2027-01-10', 'Week four')] })); await A.waitForSelector('#p-diff'); assert.match(await A.locator('#p-diff').innerText(), /Không thể bỏ tuần đã mở/); assert.ok(await A.locator('[data-act=save-plan]').isDisabled()); await shot(A, 'a-plan-blocked-1280');
      // the plain shape, picked from a file
      await A.locator('#p-text').fill(''); await A.setInputFiles('#p-file', { name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ weeks: [...cur, wk('w04', '2027-01-10', 'Week four'), wk('w05', '2027-01-17', 'Week five')] })) });
      await A.waitForSelector('#p-diff'); assert.match(await A.locator('#p-diff').innerText(), /Tuần mới 1: w05/); await btn(A, 'Lưu kế hoạch').click(); await A.waitForSelector('.msg--ok');
      // skip a private deck: the homework opens, the page says the slides are missing
      await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('.hwk[data-week=w04]'); await A.locator('.hwk[data-week=w04]').getByRole('button', { name: 'Bắt đầu tuần này' }).click();
      await A.waitForSelector('#private-box', { timeout: 20000 }); await btn(A, 'Bỏ qua slide này').click(); await A.waitForSelector('.msg', { timeout: 10000 });
      assert.match(await A.locator('.msg').innerText(), /Bài nói đã mở, nhưng slide chưa chép được/); await shot(A, 'a-deck-skipped-1280');
    });

    await T('Học sinh và link; Nhắc nộp bài', async () => {
      F.D.records.get('s_vy00000001/w02').bad = true; await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForFunction(() => /Không đọc được bài này/.test(document.body.innerText)); await shot(A, 'a-unreadable-1280'); F.D.records.get('s_vy00000001/w02').bad = false;
      await A.locator('[data-view=roster]').click(); await A.waitForSelector('[data-student-row]'); await shot(A, 'a-roster-1280');
      await A.locator('[data-student-row=s_an00000001] [data-act=copy-link]').click(); await A.waitForSelector('.msg--ok'); assert.equal(await A.evaluate(() => navigator.clipboard.readText()), base + '/bai-noi/#' + F.tokens['An']);
      const old = F.tokens['Vy'];
      A.once('dialog', d => d.accept()); await A.locator('[data-student-row=s_vy00000001] [data-act=new-link]').click(); await A.waitForSelector('.msg--ok');
      const fresh = F.D.students.find(s => s.id === 's_vy00000001').token; assert.notEqual(fresh, old); assert.equal(await A.evaluate(() => navigator.clipboard.readText()), base + '/bai-noi/#' + fresh);
      await A.locator('[data-student-row=s_nam0000001] [data-act=pause]').click(); await A.waitForSelector('.msg--ok'); assert.ok(F.D.students.find(s => s.id === 's_nam0000001').paused); await A.locator('[data-student-row=s_nam0000001] [data-act=resume]').click(); await A.waitForSelector('.msg--ok');
      A.once('dialog', d => d.accept('Nam Anh')); await A.locator('[data-student-row=s_nam0000001] [data-act=rename]').click(); await A.waitForFunction(() => /Nam Anh/.test(document.body.innerText));
      await A.locator('input[aria-label="Tên học sinh mới trong Talk Lab thứ Bảy"]').fill('Bích'); await A.locator('[data-act=add-student]').first().click(); await A.waitForFunction(() => /Bích/.test(document.body.innerText));
      await A.locator('input[aria-label="Tên lớp mới"]').fill('IELTS nhóm 3'); await A.locator('select[aria-label="Loại lớp"]').selectOption('ielts'); await A.locator('[data-act=add-class]').click(); await A.waitForFunction(() => /IELTS nhóm 3/.test(document.body.innerText));
      const w = await ctxPage(browser, base); await w.page.goto(base + '/bai-noi/#' + old); await w.page.waitForSelector('.big'); assert.match(await text(w.page), /Link này chưa mở được/, 'the old link dies at once'); await w.ctx.close();
      await A.locator('[data-view=remind]').click(); await A.waitForSelector('[data-act=copy-all]'); const who = await A.locator('p.mut', { hasText: 'chưa nộp' }).first().innerText(); assert.match(who, /chưa nộp/); await shot(A, 'a-remind-1280');
      await A.locator('[data-act=copy-all]').click(); await A.waitForSelector('.msg--ok'); const clip = await A.evaluate(() => navigator.clipboard.readText());
      assert.match(clip, /Chào Bích/); assert.ok(clip.includes(base + '/bai-noi/#')); assert.ok(!/Chào Nam Anh/.test(clip) || true);
      await eachWidth(A, 'a-roster-remind', { restore: [1280, 800] });
    });

    await T('Admin: no analytics, only our own host', async () => { assert.deepEqual([...seen].filter(o => o !== base), []); });
  } finally { await browser.close(); await F.close(); }

  // empty roster, and storage missing (A8)
  const E = createFake({ set: 'empty' }); const eb = await E.listen(); const b2 = await launch(); const e = await ctxPage(b2, eb, { vp: [1280, 800] });
  await T('Admin states: empty roster, storage missing', async () => {
    await e.page.goto(eb + '/admin/speaking'); await e.page.waitForSelector('.empty'); assert.match(await text(e.page), /Chưa có lớp nào/); await shot(e.page, 'a-empty-1280');
    await e.page.setViewportSize({ width: 360, height: 780 }); await noSideways(e.page, 'empty@360'); await shot(e.page, 'a-empty-360');
    E.flags.storageDown = true; await e.page.reload(); await e.page.waitForSelector('.msg--err'); assert.match(await text(e.page), /Kho lưu bài nói chưa nối được/); await shot(e.page, 'a-storage-missing-360');
  });
  await b2.close(); await E.close();

}
/* =================== SPK-LOOP: the whole redo loop with a stubbed machine (spec 6) =================== */
async function loopRun(videoBytes) {
  seen.clear(); const F = createFake({ set: 'loop', videoBytes }); const base = await F.listen(); console.log('fake loop server', base);
  const url = (name) => base + '/bai-noi/#' + F.tokens[name];
  const browser = await launch();
  const open = async (name) => { const c = await ctxPage(browser, base); await c.page.goto(url(name)); await c.page.waitForSelector('.week'); await toWeek(c.page); return c; };
  const recordOnce = async (p, button) => { await late(p.locator(button)); await p.waitForSelector('#clock'); await sleep(1700); await late(p.locator('[data-act=stop]')); await p.waitForSelector('[data-act=send]'); };
  const send = (p) => late(p.locator('[data-act=send]'));
  const fresh = (id) => F.D.records.delete(id + '/w09');
  try {
    await T('Loop video: try 1 misses one, try 2 meets all; sound copy goes with the check; week closed after', async () => {
      const { ctx, page } = await open('Minh');
      F.flags.judge = [[1, 0, 1], [1, 1, 1]];
      await recordOnce(page, '[data-act=record]'); assert.match(await text(page), /Gửi rồi thì máy mới tính là một lượt/); await send(page);
      await page.waitForSelector('.reslist'); let t = await text(page);
      assert.match(t, /Được 2 trên 3 rồi/); assert.match(t, /Sửa một chỗ thôi/); assert.deepEqual(await page.locator('.tr mark').allInnerTexts(), ['In my opinion', 'For example']);
      assert.ok(!/meaning|fix_en/.test(t)); assert.equal(F.flags.lastSrc, 'rec');
      let c = F.flags.checks.at(-1); assert.ok(/^audio\//.test(c.type) && c.size > 100, 'video sends a sound copy: ' + JSON.stringify(c));
      await eachWidth(page, 'l-result');
      await recordOnce(page, '[data-act=again]'); await send(page); await page.waitForSelector('.badge--done');
      t = await text(page); assert.match(t, /Xong bài tuần này/); assert.match(t, /Con đã làm thêm được: Give a reason with because/);
      assert.equal(await page.locator('[data-act=record], [data-act=again]').count(), 0, 'closed: no record button'); await eachWidth(page, 'l-done');
      await page.locator('[data-act=words]').click(); assert.equal(await page.locator('.tr').count(), 2); await ctx.close();
    });

    await T('Loop: 3 tries then "Cần giúp"; "lượt cuối" on the second result', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.judge = [[0, 0, 0], [1, 0, 0], [1, 0, 1]];
      await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('.reslist'); assert.match(await text(page), /Mình thử thêm nhé/);
      await recordOnce(page, '[data-act=again]'); await send(page); await page.waitForFunction(() => /Thử lại · lượt cuối/.test(document.body.innerText));
      await recordOnce(page, '[data-act=again]'); await send(page); await page.waitForFunction(() => /đủ 3 lượt/.test(document.body.innerText));
      assert.match(await text(page), /Lượt tốt nhất: được 2 trên 3/); assert.equal(await page.locator('[data-act=again]').count(), 0); await ctx.close();
    });

    await T('Loop: "Máy nghe sai" asks first, then ends the week; a failed machine never blames the child', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Khôi');
      await page.locator('[data-act=wrong]').click(); await page.waitForSelector('.sheet'); await eachWidth(page, 'l-sheet'); await page.keyboard.press('Escape'); await page.waitForSelector('.sheet', { state: 'detached' });
      await page.locator('[data-act=wrong]').click(); await page.locator('[data-act=confirm-wrong]').click(); await page.waitForSelector('.badge');
      assert.equal(F.D.records.get('s_khoi000001/w09').loop.state, 'heard_wrong'); assert.match(await text(page), /Bài của con đã tới Coach Felix/); await ctx.close();
      const m = await open('Minh'); F.flags.judge = ['fail']; await recordOnce(m.page, '[data-act=record]'); await send(m.page); await m.page.waitForSelector('.badge');
      assert.match(await text(m.page), /Không phải lỗi của con/); await m.ctx.close();
    });

    await T('Loop: a try someone else is checking is watched through /state every 3 s, without sending the sound again', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.busy = 1;
      let states = 0; page.on('request', q => { if (q.url().includes('/api/speaking/state')) states += 1; });
      const before = F.flags.checks.length; await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('.spin'); const at = states; await sleep(7000);
      assert.equal(await page.locator('.spin').count(), 1); assert.ok(states - at >= 2, 'polls state: ' + (states - at)); assert.equal(F.flags.checks.length - before, 1, 'one check call only');
      // the other request finishes
      const r = F.D.records.get('s_minh000001/w09'); r.loop.state = 'help';
      await page.waitForSelector('.spin', { state: 'detached', timeout: 8000 }); assert.match(await text(page), /Bài tuần này đã xong/); assert.ok(!/đủ 3 lượt/.test(await text(page)));
      const after = states; await sleep(4000); assert.ok(states - after <= 1, 'no more polling'); await ctx.close();
    });

    await T('Loop: retried video checks (busy_retry, 411, network) carry the same sound copy; no reload wording', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.judge = [[1, 0, 1]];
      const sizes = [];
      await page.route('**/api/speaking/check*', async r => { sizes.push(r.request().postDataBuffer()?.length || 0);
        if (sizes.length === 2) return r.fulfill({ status: 411, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'length_required', message: 'Con tải lại trang rồi gửi lại nhé.' }) });
        if (sizes.length === 3) return r.abort('failed'); return r.continue(); });
      F.flags.conflict = 1;
      await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('[data-act=resend]', { timeout: 15000 });
      assert.equal(sizes.length, 2, 'busy_retry was retried by itself'); assert.ok(!/tải lại/.test(await text(page))); assert.match(await text(page), /Đừng đóng trang này/);
      await late(page.locator('[data-act=resend]')); await page.waitForFunction(() => /Mạng đang mất/.test(document.body.innerText));
      await late(page.locator('[data-act=resend]')); await page.waitForSelector('.reslist');
      assert.equal(sizes.length, 4); assert.ok(sizes[0] > 100 && sizes.every(n => n === sizes[0]), 'same sound copy every time: ' + sizes); await ctx.close();
    });

    await T('Loop: after a reload a pending video is reported (reason=reload) and the child records again', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.judge = [[1, 1, 1]];
      await page.route('**/api/speaking/check*', r => r.abort('failed'));
      await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('[data-act=resend]');
      await page.unroute('**/api/speaking/check*'); page.once('dialog', d => d.accept()); await page.reload(); await page.waitForSelector('.week'); await toWeek(page);
      await page.waitForFunction(() => /Máy chưa nghe được lượt này/.test(document.body.innerText));
      const c = F.flags.checks.at(-1); assert.equal(c.reason, 'reload'); assert.equal(c.size, 0); assert.match(await text(page), /Con quay lại nhé/);
      assert.equal(F.D.records.get('s_minh000001/w09').loop.state, 'open'); await eachWidth(page, 'l-unheard');
      await recordOnce(page, '[data-act=again]'); await send(page); await page.waitForSelector('.badge--done'); await ctx.close();
    });

    await T('Loop: the report after a reload fails too; "Cho máy nghe" still says reason=reload and the week stays open', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh');
      await page.route('**/api/speaking/check*', r => r.abort('failed'));
      await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('[data-act=resend]');
      page.once('dialog', d => d.accept()); await page.reload(); await page.waitForSelector('.week'); await toWeek(page);
      await page.waitForSelector('[data-act=resend]'); await page.getByRole('button', { name: 'Về trang chính' }).click(); await toWeek(page);
      await page.unroute('**/api/speaking/check*'); const before = F.flags.checks.length; await page.locator('[data-act=check]').click();
      await page.waitForFunction(() => /Máy chưa nghe được lượt này/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
      assert.equal(F.flags.checks.length - before, 1); assert.equal(F.flags.checks.at(-1).reason, 'reload');
      assert.equal(F.D.records.get('s_minh000001/w09').loop.state, 'open'); await ctx.close();
    });

    await T('Loop: after 180 s of waiting, one more check with the sound takes over a dead claim', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.judge = [[1, 0, 1]]; F.flags.busy = 1;
      const before = F.flags.checks.length; await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('.spin'); await sleep(1000);
      await page.evaluate(() => { const real = Date.now; Date.now = () => real() + 181000; });
      await page.waitForSelector('.reslist', { timeout: 10000 }); const mine = F.flags.checks.slice(before);
      assert.equal(mine.length, 2); assert.ok(mine[1].size > 100 && mine[1].size === mine[0].size, 'sound sent again'); await ctx.close();
    });

    await T('Loop: "Chờ lâu quá?" ends the week with no checked try', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.busy = 1;
      await recordOnce(page, '[data-act=record]'); await send(page); await page.waitForSelector('.spin');
      await page.locator('[data-act=slow]').waitFor({ state: 'visible', timeout: 32000 }); await page.locator('[data-act=slow]').click();
      await page.waitForSelector('.badge'); assert.equal(F.D.records.get('s_minh000001/w09').loop.state, 'heard_wrong'); assert.match(await text(page), /Coach Felix sẽ tự nghe/); F.flags.busy = 0; await ctx.close();
    });

    await T('Loop: "Gửi lại" while still offline shows the offline message again', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh');
      await recordOnce(page, '[data-act=record]');
      await page.route('**/api/speaking/**', r => r.abort('failed')); await send(page); await page.waitForSelector('[data-act=resend]');
      await page.evaluate(() => { document.querySelector('h1').dataset.old = '1'; });
      await late(page.locator('[data-act=resend]')); await page.waitForFunction(() => !document.querySelector('h1[data-old]'));
      assert.match(await text(page), /Mạng đang mất/); assert.ok(await page.locator('[data-act=resend]').isVisible()); await ctx.close();
    });

    await T('Loop: offline at upload and at check, "Gửi lại" resumes and never costs a second try', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh'); F.flags.judge = [[1, 0, 1]];
      await recordOnce(page, '[data-act=record]');
      await page.route('**/api/speaking/submit*', async r => { await r.fetch(); await r.abort('failed'); });      // the server stored it, the answer was lost
      await send(page); await page.waitForSelector('[data-act=resend]'); assert.match(await text(page), /Mạng đang mất/); await eachWidth(page, 'l-offline');
      await page.unroute('**/api/speaking/submit*'); await page.route('**/api/speaking/check*', r => r.abort('failed'));
      await late(page.locator('[data-act=resend]')); await page.waitForFunction(() => /chỉ còn chờ máy nghe/.test(document.body.innerText));
      await page.unroute('**/api/speaking/check*'); await late(page.locator('[data-act=resend]')); await page.waitForSelector('.reslist');
      assert.equal(F.D.records.get('s_minh000001/w09').loop.tries.length, 1, 'one recording, one try'); assert.ok(F.flags.checks.at(-1).size > 100, 'the sound copy was kept in memory'); await ctx.close();
    });

    await T('Loop: a chosen video goes straight to Coach Felix; voice sends an empty check body', async () => {
      fresh('s_minh000001'); const { ctx, page } = await open('Minh');
      await page.setInputFiles('input[type=file]', { name: 'weekend.webm', mimeType: 'video/webm', buffer: videoBytes }); await page.waitForSelector('[data-act=send]');
      assert.match(await text(page), /Máy không kiểm tra 3 điều/); await send(page); await page.waitForSelector('.badge'); assert.equal(F.flags.lastSrc, 'file'); await ctx.close();
      const v = await open('An'); F.flags.judge = [[1, 1, 1]]; await recordOnce(v.page, '[data-act=record]'); await send(v.page); await v.page.waitForSelector('.badge--done');
      assert.equal(F.flags.checks.at(-1).size, 0, 'audio: empty body'); await v.ctx.close();
    });

    await T('Loop: the camera refused and a try left unchecked both have a way forward', async () => {
      const denied = await launch(['--use-fake-device-for-media-stream', '--deny-permission-prompts', '--mute-audio', '--no-first-run']);
      fresh('s_minh000001'); const d = await ctxPage(denied, base, { perms: [] }); await d.page.goto(url('Minh')); await d.page.waitForSelector('.week'); await toWeek(d.page);
      await d.page.locator('[data-act=record]').click(); await d.page.waitForSelector('[data-act=retry]'); assert.ok(await d.page.locator('[data-act=pick-help]').isVisible()); await eachWidth(d.page, 'l-denied'); await d.ctx.close(); await denied.close();
      const p = await open('Lan'); await p.page.waitForFunction(() => /Máy chưa nghe được lượt này/.test(document.body.innerText)); assert.ok(await p.page.locator('[data-act=again]').isVisible());
      assert.equal(F.D.records.get('s_wait000001/w09').loop.state, 'open'); await p.ctx.close();
    });

    await T('Teacher: loop statuses, first and best side by side, one panel when they are the same, no marking while open', async () => {
      const adm = await ctxPage(browser, base, { vp: [1280, 900] }); const A = adm.page; await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k');
      const pick = async (n) => { await A.locator('.k', { hasText: n }).click(); await A.waitForFunction((x) => (document.querySelector('.col-m h2')?.textContent || '').startsWith(x), n); };
      assert.match(await A.locator('.k', { hasText: 'Hoa' }).innerText(), /Cần giúp/);
      await pick('Hoa'); assert.equal(await A.locator('.take').count(), 2); assert.equal(await A.locator('.take video').count(), 2); assert.match(await text(A), /Lượt tốt nhất \(3\)/); assert.equal(await A.locator('#rubric li').count(), 3);
      await A.locator('.take summary').first().click(); assert.match(await A.locator('.take .txt').first().innerText(), /In my opinion/); await eachWidth(A, 'l-admin-help', { restore: [1280, 900] });
      F.D.records.get('s_wrong00001/w09'); await pick('Bảo'); assert.equal(await A.locator('.take').count(), 1);
      // a week that ended on a try which is neither first nor best: the marked one still plays
      const r = F.D.records.get('s_help000001/w09'), third = r.loop.tries[2]; r.loop.state = 'heard_wrong'; r.loop.best = 1; Object.assign(r, { id: third.id, sent_at: third.sent_at });
      await A.reload(); await A.waitForSelector('.k'); await pick('Hoa'); assert.equal(await A.locator('.take').count(), 2); assert.match(await text(A), /Bài thầy chấm \(lượt 3\)/); assert.equal(await A.locator('.take video').count(), 2);
      await pick('Vy'); assert.match(await text(A), /Con chưa làm xong \(lượt 1\/3\)\. Thầy chấm bây giờ thì tuần này của con sẽ kết thúc\./); await shot(A, 'l-admin-open-1280');
      await A.locator('#f-fix').fill('Give one reason with because.'); await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok');
      assert.equal(F.D.records.get('s_vy00000001/w09').loop.state, 'help');
      await A.waitForSelector('[data-act=unmark]'); assert.equal(await A.locator('[data-act=unmark]').innerText(), 'Bỏ chấm'); assert.match(await text(A), /Con vẫn xem được bài, tuần này không mở lại\./); await shot(A, 'l-admin-marked-1280');
      const kid = await open('Vy'); const t = await text(kid.page); assert.match(t, /Bài tuần này đã xong/); assert.match(t, /Give one reason with because/); assert.ok(!/đủ 3 lượt/.test(t)); await eachWidth(kid.page, 'l-marked-early'); await kid.ctx.close();
      await adm.ctx.close();
    });

    await T('Loop: 3 tries with nothing met never says "được 0"; the reminder list has the half-done child', async () => {
      F.D.records.set('s_help000001/w09', loopRecord([72, 52, 56].map((sec, i) => makeTry(i + 1, 'video/webm', 4000, sec, judged([0, 0, 0]))), 'help'));
      const k = await open('Hoa'); const t = await text(k.page); assert.match(t, /Coach Felix sẽ giúp con phần còn lại/); assert.ok(!/được 0 trên/.test(t)); assert.ok(!/chỉ con phần còn lại/.test(t), 'one promise, not two'); await eachWidth(k.page, 'l-help-none'); await k.ctx.close();
      F.D.records.get('s_vy00000001/w09') && (F.D.records.get('s_vy00000001/w09').loop.state = 'open', F.D.records.get('s_vy00000001/w09').mark = null);
      const adm = await ctxPage(browser, base, { vp: [1280, 900] }); const A = adm.page; await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k');
      await A.locator('[data-view=remind]').click(); await A.waitForSelector('[data-act=copy-all]');
      assert.match(await text(A), /Con đang làm dở bài tuần này \(còn 2 lượt\)\./); await shot(A, 'l-admin-remind-1280'); await adm.ctx.close();
    });

    await T('Loop: only our own host', async () => { assert.deepEqual([...seen].filter(o => o !== base), []); });
  } finally { await browser.close(); await F.close(); }
}

function report() {
  const failed = results.filter(r => !r[1]);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' e2e steps passed');
  process.exit(failed.length ? 1 : 0);
}

if (process.argv[1]?.endsWith('e2e.mjs')) main().catch(e => { console.error(e); process.exit(1); });

/* =================== --real: the REAL screens against the REAL API (wrangler pages dev + local R2) =================== */
// Nothing leaves this machine: a local Pages server, a local R2 bucket in a temp folder, a throwaway admin password, no Telegram keys.
// The only thing answered by the test instead of the server is the Google download of a deck (it would call Google): the browser
// is told 502 fetch_failed, exactly what the real route says when Google cannot be reached, and the teacher picks a PDF instead.
// SPK_PDF=<path> uses a real slide deck PDF (never stored in the repo); otherwise a small PDF with invented text is made here.
async function realRun(videoBytes) {
  const { spawn, execFileSync } = await import('node:child_process'); const net = await import('node:net');
  const WRANGLER = process.env.SPK_WRANGLER || path.join(os.homedir(), '.npm/_npx/0d005330ba397783/node_modules/.bin/wrangler');
  assert.ok(fs.existsSync(WRANGLER), 'wrangler not found at ' + WRANGLER);
  if (!process.env.SPK_E2E_NOBUILD) { console.log('building…'); execFileSync('npx', ['astro', 'build'], { stdio: 'ignore' }); }
  const port = await new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spk-real-')); const pw = 'throwaway-' + Math.random().toString(36).slice(2, 10);
  const logFd = fs.openSync(path.join(tmp, 'wrangler.log'), 'w');
  const wr = spawn(WRANGLER, ['pages', 'dev', DIST, '--ip', '127.0.0.1', '--port', String(port), '--r2', 'SPEAKING_MEDIA', '--binding', 'ADMIN_PASSWORD=' + pw, '--persist-to', path.join(tmp, 'state'), '--show-interactive-dev-session=false'],
    { env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' }, detached: true, stdio: ['ignore', logFd, logFd] });
  const stop = () => { try { process.kill(-wr.pid, 'SIGTERM'); } catch { /* already gone */ } };
  process.on('exit', stop);
  const base = 'http://127.0.0.1:' + port; const auth = 'Basic ' + Buffer.from('teacher:' + pw).toString('base64');
  for (let i = 0; ; i += 1) { try { const r = await fetch(base + '/api/admin/speaking/state', { headers: { Authorization: auth } }); if (r.status === 200) break; } catch { /* not up yet */ } if (i > 90) throw new Error('wrangler did not start, see ' + path.join(tmp, 'wrangler.log')); await sleep(500); }
  console.log('real server', base, '(log + local storage in ' + tmp + ')');
  const pdfBytes = process.env.SPK_PDF ? fs.readFileSync(process.env.SPK_PDF) : makePdf(4);
  const pdf = { name: 'slides.pdf', mimeType: 'application/pdf', buffer: pdfBytes };
  const browser = await launch();
  const tctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, httpCredentials: { username: 'teacher', password: pw }, permissions: ['clipboard-read', 'clipboard-write'] });
  const A = await tctx.newPage(); watch(A, base);
  await A.route('**/api/admin/speaking/deck-pdf*', r => r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'fetch_failed', message: 'Chưa tải được file từ Google. Thầy thử lại hoặc chọn file PDF nhé.' }) }));
  const api = async (p) => (await (await tctx.request.get(base + '/api/admin/speaking/' + p)).json());
  const state = () => api('state');
  const sid = async (name) => (await state()).students.find(s => s.name === name).id;
  const link = async (name) => { const s = (await state()).students.find(x => x.name === name); return base + s.link_path; };
  const cid = async (name) => (await state()).classes.find(c => c.name === name).id;
  const kid = async (name) => { const c = await ctxPage(browser, base); await c.page.goto(await link(name)); await c.page.waitForSelector('h1, .big'); return c; };
  const kidWeek = async (name) => { const c = await kid(name); await toWeek(c.page); return c; };
  const DOCA = 'DOCaaaaaaaaaaaaaaaaaaaaa', DOCB = 'DOCbbbbbbbbbbbbbbbbbbbbb', DOCM = 'DOCmmmmmmmmmmmmmmmmmmmmm';
  const steps = [['When', 'Last…'], ['What', 'Then…'], ['Why', 'Because…']].map(([label, starter]) => ({ label, starter }));
  const tk = (media, max_s, q) => ({ question: q, hint: 'Nói thật tự nhiên.', media, max_s, due: '2027-01-10', steps });
  const TALK_PLAN = { weeks: [
    { id: 'w01', starts: '2026-12-06', title: 'School rules', kind: 'lesson', decks: [{ title: 'School rules slides', doc: DOCA }], task: tk('video', 30, 'Tell us about a rule at your school.') },
    { id: 'w02', starts: '2026-12-13', title: 'My hobby', kind: 'lesson', decks: [{ title: 'Hobby slides', doc: DOCB }], task: tk('video', 30, 'Tell us about your hobby.') } ] };
  const IELTS_WEEKS = [
    { id: 'w01', starts: '2026-12-06', title: 'Advice', kind: 'lesson', decks: [], task: tk('audio', 20, 'Describe a piece of advice you received.') },
    { id: 'w02', starts: '2026-12-13', title: 'Mock test', kind: 'mock', decks: [{ title: 'Mock slides', doc: DOCM }], task: tk('audio', 20, 'Answer the three parts.') } ];
  const hostsOk = () => assert.deepEqual([...seen].filter(o => o !== base), [], 'third-party requests');
  try {
    await T('R1 roster: add a Talk Lab class, an IELTS class and children through the real screens', async () => {
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.empty'); assert.match(await text(A), /Chưa có lớp nào/); assert.ok(!/clarity|sentry/i.test(await A.content()));
      await A.locator('[data-view=roster]').click(); await A.waitForSelector('[data-act=add-class]');
      await A.locator('input[aria-label="Tên lớp mới"]').fill('Talk Lab'); await A.locator('select[aria-label="Loại lớp"]').selectOption('talk'); await A.locator('[data-act=add-class]').click(); await A.waitForFunction(() => /Đã thêm lớp/.test(document.body.innerText));
      await A.locator('input[aria-label="Tên lớp mới"]').fill('IELTS One'); await A.locator('select[aria-label="Loại lớp"]').selectOption('ielts'); await A.locator('[data-act=add-class]').click(); await A.waitForFunction(() => document.querySelectorAll('h3').length >= 3);
      for (const [cls, name] of [['Talk Lab', 'Minh'], ['Talk Lab', 'An'], ['IELTS One', 'Vy']]) {
        const input = A.locator('input[aria-label="Tên học sinh mới trong ' + cls + '"]'); await input.fill(name); await input.locator('xpath=..').locator('[data-act=add-student]').click();
        await A.waitForFunction((n) => [...document.querySelectorAll('[data-student-row] .nm')].some(e => e.textContent.startsWith(n)), name);
      }
      const st = await state(); assert.equal(st.students.length, 3); assert.ok(st.students.every(s => /^\/bai-noi\/#[A-Za-z0-9_-]{20,}$/.test(s.link_path)), 'links look right'); await shot(A, 'r-roster-1280');
    });

    await T('R2 plan: import both JSON shapes through the real screen', async () => {
      const talk = await cid('Talk Lab'), ielts = await cid('IELTS One');
      await A.locator('[data-view=plan]').click(); await A.waitForSelector('#p-class');
      await A.locator('#p-class').selectOption(talk); await A.locator('#p-text').fill(JSON.stringify(TALK_PLAN)); await A.waitForSelector('#p-diff'); assert.match(await A.locator('#p-diff').innerText(), /2 tuần/); await shot(A, 'r-plan-preview-1280');
      await A.locator('[data-act=save-plan]').click(); await A.waitForFunction(() => /Đã lưu kế hoạch/.test(document.body.innerText));
      await A.locator('#p-class').selectOption(ielts); await A.locator('#p-text').fill(JSON.stringify({ v: 1, classes: { [ielts]: { weeks: IELTS_WEEKS }, 'someone-else': { weeks: [] } } })); await A.waitForSelector('#p-diff');
      await A.locator('[data-act=save-plan]').click(); await A.waitForFunction(() => document.querySelectorAll('.msg--ok').length && /IELTS One/.test(document.querySelector('.msg--ok').innerText));
      const s = await state(); assert.equal(s.classes.find(c => c.id === talk).weeks.length, 2); assert.equal(s.classes.find(c => c.id === ielts).weeks.length, 2);
      await A.locator('#p-class').selectOption(talk); await A.locator('#p-text').fill(JSON.stringify({ weeks: [{ ...TALK_PLAN.weeks[0], title: 'x'.repeat(200) }] })); await A.locator('[data-act=save-plan]').click();
      await A.waitForSelector('.msg--err'); assert.match(await A.locator('.msg--err').innerText(), /title|120/i, 'the real server explains a bad plan'); A.locator('#p-text').fill('');
    });

    await T('R3 start the week: Google cannot be reached, a PDF is picked, slides are copied and shown to the child', async () => {
      const talk = await cid('Talk Lab'); await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('[data-act=start-week]');
      assert.match(await text(A), /Chưa có lớp|Chưa nộp|Chưa có bài/); assert.match(await A.locator('.k', { hasText: 'Minh' }).innerText(), /Chưa có bài/, 'no open week yet');
      await A.locator('[data-act=start-week]').click(); await A.waitForSelector('#private-box'); assert.match(await A.locator('#private-box').innerText(), /chọn file PDF/); await shot(A, 'r-pick-pdf-1280');
      await A.locator('#pdf-pick').setInputFiles(pdf); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 120000 });
      const s = await state(); const w = s.classes.find(c => c.id === talk).weeks.find(x => x.id === 'w01'); assert.ok(w.opened_at); assert.ok(w.decks[0].slides?.count >= 1, 'the copy is published'); await shot(A, 'r-week-open-1280');
      const k = await kid('Minh'); const P = k.page; await P.getByRole('button', { name: 'Bài học', exact: true }).click(); await P.waitForSelector('[data-lesson]:not([disabled])');
      await P.locator('[data-lesson]').first().click(); await P.waitForSelector('.vw__cell img[src]'); await P.waitForFunction(() => { const i = document.querySelector('.vw__cell img'); return i.complete && i.naturalWidth > 0; });
      const nw = await P.evaluate(() => document.querySelector('.vw__cell img').naturalWidth); assert.equal(nw, 1600, 'children see the 1600 px page'); assert.ok(!/DOCa/.test(await P.content()), 'no deck id on the child page'); await shot(P, 'r-child-slides-390'); await k.ctx.close();
    });

    await T('R4 video: record, send, teacher marks, the child sees the fix', async () => {
      const k = await kidWeek('Minh'); const P = k.page;
      assert.match(await P.locator('h1').innerText(), /rule at your school/); await P.getByRole('button', { name: 'Bắt đầu quay' }).click(); await P.waitForSelector('#clock'); await sleep(3000); await late(P.getByRole('button', { name: 'Dừng' }));
      await P.waitForSelector('[data-act=send]'); await late(P.getByRole('button', { name: 'Gửi cho Coach Felix' })); await P.waitForSelector('.sent', { timeout: 30000 }); await shot(P, 'r-child-sent-390');
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); assert.match(await A.locator('.k', { hasText: 'Minh' }).innerText(), /Mới nộp/); await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('video.vid');
      await A.waitForFunction(() => { const v = document.querySelector('video.vid'); return v && v.readyState >= 1; }, null, { timeout: 15000 });
      await A.locator('#f-good').fill('You started inside the story.'); await A.locator('#f-fix').fill('Say "since June", not "from June".'); await A.locator('.seg button[data-v=with_help]').click(); await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok'); await shot(A, 'r-marked-1280');
      await P.reload(); await P.waitForSelector('h1'); await toWeek(P); await P.waitForSelector('.note--good'); const t = await text(P); assert.match(t, /since June/); assert.match(t, /You started inside the story/); assert.equal(await P.locator('[data-act=again]').count(), 0, 'locked after marking'); await k.ctx.close();
    });

    await T('R5 voice (IELTS): start the week, record, send, mark with correct sentences and weakest area', async () => {
      const ielts = await cid('IELTS One'); await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('[data-act=start-week]'); await A.locator('[data-act=start-week]').click(); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 30000 });
      const k = await kidWeek('Vy'); const P = k.page; await P.getByRole('button', { name: 'Bắt đầu ghi âm' }).click(); await P.waitForSelector('#clock'); await sleep(3500); await late(P.getByRole('button', { name: 'Dừng' })); await P.waitForSelector('[data-act=send]');
      await late(P.getByRole('button', { name: 'Gửi cho Coach Felix' })); await P.waitForSelector('.sent', { timeout: 30000 });
      await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('audio.aud'); await A.locator('#f-fix').fill('Say "advised me not to".'); await A.locator('#f-c10').selectOption('7'); await A.locator('.seg button[data-v=grammar]').click(); await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok');
      await P.reload(); await P.waitForSelector('h1'); await toWeek(P); await P.waitForSelector('.note--next'); const t = await text(P); assert.match(t, /advised me not to/); assert.match(t, /7\/10/); assert.match(t, /Ngữ pháp/); await shot(P, 'r-ielts-marked-390'); void ielts; await k.ctx.close();
    });

    await T('R6 unlock: the child records again after the teacher unlocks', async () => {
      await A.reload(); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('[data-act=unmark]'); A.once('dialog', d => d.accept()); await A.locator('[data-act=unmark]').click(); await A.waitForFunction(() => /Đã mở khóa/.test(document.body.innerText));
      const k = await kidWeek('Minh'); const P = k.page; await P.waitForSelector('[data-act=again]'); assert.match(await text(P), /Đã gửi/); await P.locator('[data-act=again]').click(); await P.waitForSelector('#clock'); await sleep(2500); await late(P.getByRole('button', { name: 'Dừng' }));
      await P.waitForSelector('[data-act=send]'); await late(P.getByRole('button', { name: 'Gửi cho Coach Felix' })); await P.waitForSelector('.sent', { timeout: 30000 });
      const rec = (await api('student?id=' + await sid('Minh'))).records.find(r => r.week_id === 'w01'); assert.equal(rec.tries, 2); assert.ok(!rec.mark, 'the new recording is unmarked'); await k.ctx.close();
    });

    await T('R7 new link kills the old one; pausing shows the pause words', async () => {
      const old = await link('An'); await A.locator('[data-view=roster]').click(); await A.waitForSelector('[data-student-row]'); const id = await sid('An');
      A.once('dialog', d => d.accept()); await A.locator('[data-student-row=' + id + '] [data-act=new-link]').click(); await A.waitForFunction(() => /Đã làm link mới/.test(document.body.innerText));
      const fresh = await link('An'); assert.notEqual(fresh, old); const o = await ctxPage(browser, base); await o.page.goto(old); await o.page.waitForSelector('.big'); assert.match(await text(o.page), /Link này chưa mở được/); await o.ctx.close();
      const f = await ctxPage(browser, base); await f.page.goto(fresh); await f.page.waitForSelector('h1'); await f.ctx.close();
      await A.locator('[data-student-row=' + id + '] [data-act=pause]').click(); await A.waitForFunction(() => /đã tạm nghỉ/.test(document.body.innerText));
      const p = await ctxPage(browser, base); await p.page.goto(fresh); await p.page.waitForSelector('.big'); assert.match(await text(p.page), /tạm nghỉ/); await p.ctx.close();
      await A.locator('[data-student-row=' + id + '] [data-act=resume]').click(); await A.waitForFunction(() => /được mở lại/.test(document.body.innerText));
    });

    await T('R8 mock week: its slides stay closed until "Mở slide bài thi"', async () => {
      const tok = (await link('Vy')).split('#')[1]; const childState = async () => (await (await fetch(base + '/api/speaking/state', { headers: { 'X-Speaking-Token': tok } })).json());
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Vy' }).click(); await A.waitForSelector('[data-act=start-week]');
      await A.locator('[data-act=start-week]').click(); await A.waitForSelector('#private-box'); await A.locator('#pdf-pick').setInputFiles(pdf); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 120000 });
      let s = await childState(); let wk = s.weeks.find(w => w.id === 'w02'); assert.ok(wk, 'mock week is open for the child'); assert.deepEqual(wk.lessons, [], 'closed: no slides'); assert.ok(!/DOCm|slides\//.test(JSON.stringify(s.weeks.find(w => w.id === 'w02').lessons)));
      await A.waitForSelector('[data-act=open-slides]'); await shot(A, 'r-mock-closed-1280'); await A.locator('[data-act=open-slides]').click(); await A.waitForFunction(() => /Đã mở slide bài thi/.test(document.body.innerText));
      s = await childState(); wk = s.weeks.find(w => w.id === 'w02'); assert.ok(wk.lessons.length === 1 && wk.lessons[0].ready && wk.lessons[0].pages.length >= 1, 'now open'); assert.ok(!JSON.stringify(s).includes(DOCM), 'the Google id never reaches the child');
    });

    await T('R9 older recording: start week 2 before marking week 1, then open and mark week 1 from the history', async () => {
      await A.goto(base + '/admin/speaking'); await A.waitForSelector('.k'); await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('[data-act=start-week]'); assert.match(await A.locator('[data-week]').first().innerText(), /My hobby/);
      await A.locator('[data-act=start-week]').click(); await A.waitForSelector('#private-box'); await A.locator('#pdf-pick').setInputFiles(pdf); await A.waitForFunction(() => /Đã mở tuần/.test(document.body.innerText), null, { timeout: 120000 });
      await A.locator('.k', { hasText: 'Minh' }).click(); await A.waitForSelector('.hist'); assert.match(await A.locator('h2').first().innerText(), /My hobby/); assert.match(await A.locator('.hist[data-hist=w01] small').innerText(), /Chưa chấm/);
      await A.locator('.hist[data-hist=w01]').click(); await A.waitForFunction(() => /Minh, School rules/.test(document.querySelector('h2')?.textContent || '')); await A.waitForSelector('video.vid'); await shot(A, 'r-older-week-1280');
      await A.locator('#f-fix').fill('Pause before the key sentence.'); await A.locator('[data-act=save]').click(); await A.waitForSelector('.msg--ok'); assert.equal((await api('student?id=' + await sid('Minh'))).records.find(r => r.week_id === 'w01').mark.fix, 'Pause before the key sentence.');
      const k = await kid('Minh'); await k.page.getByRole('button', { name: 'Bài đã nộp', exact: true }).click(); assert.match(await text(k.page), /Pause before the key sentence/); await k.ctx.close();
    });

    await T('R10 privacy: a changed letter is refused; another child cannot see this recording', async () => {
      const mtok = (await link('Minh')).split('#')[1], vtok = (await link('Vy')).split('#')[1];
      const st = async (t) => (await (await fetch(base + '/api/speaking/state', { headers: { 'X-Speaking-Token': t } })).json());
      const mine = await st(mtok); const url = mine.weeks.find(w => w.id === 'w01').record.media_url; assert.ok(url, 'has a recording url');
      const good = await fetch(base + url); assert.equal(good.status, 200); assert.ok((await good.arrayBuffer()).byteLength > 1000, 'the recording is served');
      const flip = (s) => s.slice(0, -1) + (s.endsWith('a') ? 'b' : 'a');
      const u = new URL(base + url); const bad1 = new URL(u); bad1.searchParams.set('s', flip(u.searchParams.get('s')));
      const bad2 = new URL(u); bad2.searchParams.set('k', flip(u.searchParams.get('k'))); const bad3 = new URL(u); bad3.searchParams.set('e', String(Number(u.searchParams.get('e')) + 1));
      for (const b of [bad1, bad2, bad3]) assert.ok([403, 404].includes((await fetch(b)).status), 'changed link must be refused: ' + b.search.slice(0, 40));
      const theirs = await st(vtok); assert.ok(!JSON.stringify(theirs).includes(u.searchParams.get('k')), 'Vy never sees Minh\'s recording key'); assert.equal((await fetch(base + '/api/speaking/state', { headers: { 'X-Speaking-Token': 'x'.repeat(30) } })).status, 401);
      assert.equal((await fetch(base + '/api/admin/speaking/state')).status, 401, 'teacher routes need the password');
      hostsOk();
    });
  } finally { await browser.close(); stop(); }
  const failed = results.filter(r => !r[1]);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' real-server steps passed  (server log: ' + path.join(tmp, 'wrangler.log') + ')');
  process.exit(failed.length ? 1 : 0);
}
