# Control — Read2Lead (Claude company, resumed 2026-10-16)

- Product: Read2Lead (SpeakUp now lives inside it)
- Current goal: Phương 2026-10-19 — FINAL VERSION.
  - One check-up and one last release (v104).
  - Free for everyone via self sign-up.
  - Cheapest possible running cost.
  - Then FROZEN: fixes only, no features.
- **MODE: FEATURE WORK — the freeze is lifted for R2L-XMAS-OSAD and homework v2 (R2L-HOMEWORK-V2, Phương 2026-12-05).** Phương, 2026-11-27/28: hide the old books, put One Story a Day homework first, Christmas look. Maintenance-only resumes after it. Runbook: _ops/outbox/R2L_MAINTENANCE.md.
- Active workers: 1 (R2L-SPEAK-FAIR: Mark, lane mark-fair, 2026-12-22). Before that: 0 (R2L-HOMEWORK-V2-R1 lanes S and U merged into local main e28d9f1 2026-12-05 and closed via `company done`; not pushed). Earlier: R2L-CODEX-P2 closed 2026-12-05; the stale `mark-bookqa` worktree was removed on Phương's OK (branch claude-bg/bookqa kept, QA results in ~/work/_vault/old-small-folders/bookqa-results-2026-08/).
- Last updated: 2026-12-17 (R2L-SHOP-PULL: see Current task).
  - Homework v2 is now 3 releases (plan approved 2026-12-05, ~/.claude/plans/synchronous-questing-puffin-of-2754f42f-05cc-428b-878a-f36c5465ce07.md):
    - R1, the weekly video Phương marks: BUILT and REVIEWED (local main e28d9f1, not pushed). It waits on Phương's first stories (USB), his "Deploy to production" and his phone test;
    - R2, the "story week" practice steps (ticks, not 💎): pictures next;
    - R3, B1/IELTS: its own plan later.
  - R1 pictures APPROVED 2026-12-05 ("yes, all 5 are right; keep the 3 quick notes; use my homepage photo"). Spec: _ops/specs/SPEC_R2L_HOMEWORK_V2.md.
  - R2L-CODEX-P2 COMPLETE (local main a0308f1, rides with the next release).
  - Website restructure ("two clear doors") comes after homework. 2026-12-04: **Christmas (v111) LIVE; homework shipped DORMANT** pending the homework-v2 plan (Phương's 2026-12-04 decisions: homework diamonds granted only by him by quality — remove the automatic 20💎 before switching homework on; kid page homework-first; site keeps 4 purposes; he picks story videos and brings them by USB). Memory: project_homework_v2_decisions.md.
- Operating model: Phương → Elon (plan/dispatch/review/integrate) → Mark/Steve build → Buffet reviews → Phương sees result before release. Codex retired 2026-10-16.
- Start here: _ops/outbox/R2L_MAINTENANCE.md, then _ops/outbox/CLAUDE_TAKEOVER_MAP_2026-10-16.md (architecture, Worker deploy recipe, landmines).
  - SQL in the Worker is authoritative; never restore KV.
  - Worker releases: docs/R2L_WORKER_RELEASE.md. The base is now **~/work/r2l-candidates/admin-tidy-rc1** (2026-12-29 R2L-ADMIN-TIDY, Worker 44948dc8); before it **~/work/r2l-candidates/signup-save-rc1** (2026-12-26 R2L-SIGNUP-SAVE, code 1a881c8e, live Worker e55e8e4f + Pages 4f2a3dd4; before it make-rc1 = Worker f94f3670, R2L-LIVE-MAKE). Older: **~/work/r2l-candidates/live-mix-rc1** (2026-12-22 R2L-LIVE-MIX, code dd885372, live Worker 87d1eff3; before it: ~/work/r2l-candidates/speak-fair-rc1, R2L-SPEAK-FAIR, code 30e3ccf0, Worker da890029; before that: ~/work/r2l-candidates/self-path-rc2) (2026-12-17 story path, code 9c800ef8, manifest 6f61cc36…; its wrangler.release.json holds absolute paths — do not move it); live Worker **563626c3** + Pages **14a865b1** (rollback Worker a9dbc1ac + Pages f07eb74f, candidate self-read-rc1; never 36dc714f, it breaks the homework games; before Homework mode: 4244f9ec + Pages f9aa62a).
  - Release checks must load a homework page through the real Worker headers (the 2026-12-10 P0: header-free local tests missed a CSP block). Follow-up: add a header-aware smoke check.

## Parallel task — R2L-ADMIN-TIDY (Part A released 2026-12-29) then R2L-UNDERSTAND-LOOP (Part B, the other session's; make it the current card again for its build/release)

- Task: R2L-ADMIN-TIDY (Part A, builds now) then R2L-UNDERSTAND-LOOP (Part B, drawings first). A: clean-up button + full-record delete of codes (test / expired / public never opened after 30 days, never a code in a class), per-link delete, delete a class (kids keep codes, 💎, history), live-class story picker with search + Level/Month chips + "Bài tiếp theo", admin columns last active / stories done / active days + "Quay lại học" filter, server records days_seen from now on. B: public self-reading becomes Hiểu truyện (tap word = sound + Vietnamese, hidden "Nghĩa" per sentence, Which picture? as the check) → Nghe & đọc 3 lần (watch / read along / say after) → one game → own-words retell judged by a small Workers AI model on the 4 main ideas (map.json), key-word fallback; 180 gloss.json written by Elon.
- Phương's OK: 2026-12-29 — asked "redo the admin page as well" (no delete for dead/test links, can't delete a class, live story list too long to scroll, public reading: kids can't tap words, no help, games before understanding, "they must be able to retell the story with their own language"); chose clean-up button, kids keep codes on class delete, word + sentence meaning, AI checks main ideas; approved the plan 2026-12-29 (plan mode, ~/.claude/plans/happy-churning-goblet-of-4d94a096-6561-4376-9cd5-d219c70d8f25.md), incl. Part B Workers AI spend capped at USD 5/month (1,000 judged retells a day).
- Files: Part A lanes mark-admin-tidy (server) + steve-admin-tidy (admin screens + live picker), briefs in ~/work/repos/_ops/outbox/r2l-admin-tidy/. Part B: Steve drawings in _ops/outbox/r2l-understand/shots/, then spec _ops/specs/SPEC_R2L_UNDERSTAND_LOOP.md.
- Done when: plan Verification passes; Buffet approves; merged on local main; each part released only on Phương's "deploy to production".
- Token budget: Part A Mark ~120k, Steve ~120k, Buffet ~100k; Part B ~2× (Max plan, not metered). Runtime cost: A none; B ≤ USD 5/month capped.
- Addendum 2026-12-29: Phương, told that deleting a code left homework/portfolio videos in R2: "delete the videos too when a code is deleted" → full delete also removes R2 `osad/subs/<CODE>/` + `portfolio/<CODE>/` (single delete and clean-up). Class files under `homework/<classId>/` unchanged.
- Review 2026-12-29: Buffet REJECT r1 on mark-admin-tidy 9a30d2cd (full delete left story_* SQL rows incl. spoken transcripts, links past index 20; no Vietnamese 409; untested ordering). Elon widened Mark's lane to account-service/account-transactions/story-store for the purge only; founder/Testbot codes protected from delete. Steve round 2: full-screen story picker (1280x720 showed ~1.5 rows), class-delete warns about unmarked videos.
- Review 2026-12-29: mark-admin-tidy APPROVED r2 (9d1d6ee0), merged local main, lane closed. steve-admin-tidy REJECT r2 (e8e4e26d): src/lib/admin-shared.mjs escapeHtml is a no-op (on main since ac515a13, LIVE) → a public sign-up's parent_zalo can run script in the admin page; Steve round 3 fixes it + summary wording (đã mở link / đã học truyện) + 5 LOWs. Release must include the fix.
- Review 2026-12-29: steve-admin-tidy APPROVED r3 (b574ff5a; XSS attack re-run fails, no other unescaped admin sink reachable from sign-up). Merged local main b268ba7f, both lanes closed. npm test 5097 / 0 fail, build, live-e2e 44+20 on the merge. Open LOWs: row labels 'Chưa học truyện' ignores class homework, 'Học gần nhất' set by a link open alone; stale comment admin-gifts.ts:9-11.
- Release OK: Phương 2026-12-29, asked "Do you want me to deploy Part A … to production?": "go ahead".
- Released 2026-12-29: main 2494fcc7 → Pages; Worker 44948dc8 @100% (admin-tidy-rc1). Rollback Worker e55e8e4f + Pages 4f2a3dd4. New Worker release base: ~/work/r2l-candidates/admin-tidy-rc1.
- Part B proof plan (Phương 2026-12-29: "how exactly do you prove that this journey work?" → "save this for later"; ask him to adopt it as Part B's pass conditions when Part B starts): (1) runs — robot child full journey on real-Worker copy, bad conditions, 50 at once with homework, screens vs drawings, his phone check; (2) judge fair — ~30 retells of 3 stories hand-marked by him on the 4 main ideas, AI agrees ≥ 9/10, never fails a good own-words retell, never passes off-topic, else key-word check; (3) learning — reach per step, first-try Which picture?, word taps, main ideas, copy rate, first-try retell of a NEW story week 1 vs week 4, come-back days; 5 of his students recorded before and after 4 weeks.
- Left open 2026-12-29 (session ended on his word): Phương to run the read-only XSS check (`r2l-xss-check.mjs`, scratchpad; rewrite if gone) to see if anyone tried the old hole; LOWs: row label "Chưa học truyện" ignores class homework, "Học gần nhất" set by a link open alone, stale comment src/lib/admin-gifts.ts:9-11, a public child named "Testbot" gets an undeletable R2L-TESTBOT- code, link last_used_at is a UTC date; weekly review was due (last 2026-12-22).
- Status: Part A RELEASED 2026-12-29. Part B (R2L-UNDERSTAND-LOOP): NOT started — next session: Steve's phone drawings first, build only after Phương's OK. Part B: drawings next.

## Previous task — R2L-SIGNUP-SAVE (released 2026-12-26)

- Task: R2L-SIGNUP-SAVE — after a public sign-up, stop jumping straight into the child page: show a "Lưu mã của con" screen with the child's code, the personal link + "Sao chép link" button, a note to copy the link and save the code (screenshot OK), then a "Vào học →" button. No new fields, nothing stored on the phone, server unchanged.
- Phương's OK: 2026-12-26 — "let them know that they need to copy the link and save the code for future sign in. No need to complicate this" + "no personal information"; plan approved 2026-12-26 (plan mode, ~/.claude/plans/curried-launching-bubble-of-8681cad1-2073-4af2-8232-5111f037f6d2.md).
- Files: src/components/Read2LeadChildHome.astro (save block inside #signup-card), src/scripts/read2lead-child-home.ts (sign-up success branch ~l.466), src/styles/read2lead-home-island.css, tests/read2lead-final-ui.test.mjs. Lane steve-signup-save (Steve); brief _ops/outbox/r2l-signup-save/BRIEF-steve-signup-save.md.
- Done when: a successful sign-up shows code + link and does NOT navigate until "Vào học" is pressed; copy works or falls back to selecting the link; second tap can't mint a second code; npm test 0 fail; phone-size screenshot taken; Buffet approves; merged on local main (no push until Phương says deploy).
- Addendum 2026-12-26: self-serve code + link expiry 90 → 365 days. Phương, asked "keep 90 days or change to one year?": "change to 1 year". Files: functions/api/signup.js (SIGNUP_EXPIRY_DAYS + comment), tests/signup.test.mjs (the two 90-day checks). Lane intern-signup-year. Ships in the same release (Phương said "deploy" 2026-12-26). Existing self-serve codes are NOT changed (production data; ask him separately).
- Token budget: Steve ~60k, Buffet ~60k (Max plan, not metered). Runtime cost: none. Actual: Steve ~283k, Buffet ~425k (3 rounds), Intern ~49k; USD 0.
- Released 2026-12-26: main 518b42ed → Pages 4f2a3dd4; Worker e55e8e4f @100% (signup-save-rc1). Probes: / and /read2lead/ 200; live /read2lead/ holds the save block; its child-home chunk (200) holds "Đã chép"; start css (200) holds the save styles; /r2l/start/ 200; /api/signup GET 405. Not verified live: a real sign-up's 365-day expiry (would create a real record; the candidate source holds 365, Buffet minted 2027-12-26 locally); phone clipboard / iPhone Safari / Zalo browser.
- Status: complete

## Previous task — R2L-TEST-ROBOTS-2 (stopped 2026-12-26)

- Task: R2L-TEST-ROBOTS-2 — the last two self-reading robot problems (test file only, app unchanged): listenAll sets 4x speed before the tap that loads the sound (speed resets to 1x → 30 s wait can time out); the B10 screenshot sampler loops never stop when the game step fails, so a failed run freezes instead of exiting.
- Phương's OK: 2026-12-26 — "fix the two remaining robot problems too"; plan approved 2026-12-26 (plan mode).
- Files: scripts/osad/self-read-e2e.mjs only (listenAll ~l.276; sampler blocks ~l.1038 and ~l.1088; final finally ~l.1166). Lane mark-robots2 (Mark); brief _ops/outbox/r2l-test-robots/BRIEF-mark-robots2.md.
- Done when: cause of the listen timeout confirmed (playbackRate after tap); forced B10 failure ends with FAIL + non-zero exit (no hang); self-read-e2e 3 full runs PASS in a row (1800 s limit each); npm test 0 fail; Buffet approves; merged on local main (no push).
- Token budget: Mark ~80k, Buffet ~80k (Max plan, not metered). Runtime cost: none.
- Status: stopped 2026-12-26 before any work — Phương: "log and end this session, no need to test anymore". No lane created, no code changed. Pick up only if he asks.

## Previous task — R2L-TEST-ROBOTS (done 2026-12-26)

- Task: R2L-TEST-ROBOTS — make two flaky browser test robots reliable (test files only, app unchanged): live-e2e whole-lesson walk taps every 60 ms vs the 350 ms step-7 tap lock; self-read-e2e checks the "Dừng" label before it updates.
- Phương's OK: 2026-12-25 — "ok, fix the test robots"; plan approved 2026-12-25 (plan mode).
- Files: scripts/osad/live-e2e.mjs (advance ~l.1247: 450 ms gap, pin step 7 = seat via window.__lineup; any other step-7 60 ms tap loop), scripts/osad/self-read-e2e.mjs (l.511, l.584: wait for "Dừng" then check). Lane mark-robots (Mark); brief _ops/outbox/r2l-test-robots/BRIEF-mark-robots.md.
- Done when: live-e2e 3 full runs PASS in a row; self-read-e2e 3 full runs PASS in a row; npm test 0 fail; Buffet approves; merged on local main (no push: goes out with the next release).
- Token budget: Mark ~60k, Buffet ~80k (Max plan, not metered). Runtime cost: none.
- Status: done 2026-12-26 — merged on local main 4db2c396 (Buffet approve 8f80d806; live-e2e 3/3, self-read-e2e 3/3 ~1100 s each, npm 5057/0 fail). Not pushed: goes out with the next release. Follow-ups noted (not started): self-read listenAll timeout seen once (l.279 from l.899); B10 sampler loop can hang a failed run (stop it in a finally); self-read needs a time limit above 1100 s.

## Previous task — R2L-LIVE-MAKE (released 2026-12-25)

- Task: R2L-LIVE-MAKE — step 7 "Make it yours" (Tự nói) on the live lesson (/admin/live), after Tell: kids make their own English, not only retell. Pool of 5 (dice picks one, "⇄ Đổi" swaps): Me too! · What if? · Question maker · New ending · Hot seat; every game shows an English sentence starter. Lesson 49 min (45 first lesson, 57 with the extra Understand game). Plan: `~/.claude/plans/async-scribbling-spark-of-1029c931-912a-4e38-8a35-5ed0f4acf045.md`.
- Phương's OK: 2026-12-24 — "I also want the kids to be able to produce language, not just memorize the story, how can we do that?" → "finish the ladder first, then all 4 games plus Hot seat"; 2026-12-25 "yes, write the step-7 plan"; plan approved 2026-12-25; on pictures M0–M6 (2026-12-25): "ok, go ahead and build".
- Files: step 1 pictures only in `_ops/outbox/osad-live-make/` (Steve, no product code). Build later: Lane M (Mark) src/lib/osad-games/talk.mjs new, functions/lib/read2lead/osad-games.mjs GAME_ASSETS += talk.json, scripts/osad/prep-talk.mjs new, tests/osad-talk.test.mjs new; Lane S (Steve) src/lib/osad-games/live-mix.mjs (step 7), src/scripts/live-games/{metoo,whatif,qmaker,ending,seat}.ts new, src/scripts/osad-live.ts, src/styles/osad-live.css, tests/osad-live-mix.test.mjs, scripts/osad/live-e2e.mjs (+ last English labels on end screen / old Listen round to Vietnamese); content (Elon) ~/work/onestory-data/games/content/talk/ (180 stories, by hand).
- Done when: pictures OK'd by him; ladder tests (500 rolls, step 7 last), every new game e2e with 4 teams + solo, old 6-step saved game resumes, talk checker 180/180, screens match pictures at 1280/1366, Buffet approves each lane, release only on his "deploy to production".
- Token budget: Steve drawings ~150k; build Steve ~300k, Mark ~100k, Buffet ~150k (Max plan, not metered). Runtime cost: none (talk.json upload = free R2 write, no voice).
- Status: released 2026-12-25 on his "deploy to production" (Worker f94f3670, Pages 6cb920c7, 180 talk.json). Open: robot-test fixes (live-e2e click gap, self-read listen flake) — test-only. Next: Phương tries step 7 in a real class.

## Previous task — R2L-LIVE-LADDER (released 2026-12-25)

- Task: R2L-LIVE-LADDER — the live lesson (/admin/live) helps kids REMEMBER the story: a fixed 6-step ladder (last time → guess → listen → understand → remember → tell; the game inside each step still changes every lesson) + 9 new meaning games (Yesterday's story, Picture walk, Listen with stops, Stand up if true, Before or after?, Disappearing story, Story map, What's missing?, Silent pictures). Plan: `~/.claude/plans/async-scribbling-spark-of-1029c931-912a-4e38-8a35-5ed0f4acf045.md`.
- Phương's OK: 2026-12-24 — "kids do not remember the story at all, I want them to remember the content, not word by word"; then "ladder order, all 9 games, English only, draw pictures first"; "class is 60 minutes max"; plan approved 2026-12-24; on drawings A0–A11: "ok, keep What's missing as is, go ahead and build" (2026-12-24).
- Files: spec `_ops/specs/SPEC_R2L_LIVE_LADDER.md` §7 — Lane M first (Mark, `mark-storymap`: src/lib/osad-games/storymap.mjs new, functions/lib/read2lead/osad-games.mjs GAME_ASSETS += map.json, scripts/osad/prep-map.mjs new, tests/osad-storymap.test.mjs new); then Lane S cut from that main (Steve, `steve-ladder`: osad-live.ts, live-mix.mjs, src/scripts/live-games/{recall,walk,stops,truefalse,beforeafter,disappear,map,missing,silent}.ts new, osad-live.css, live.astro if needed, tests/osad-live-mix.test.mjs (+osad-live-ladder.test.mjs), scripts/osad/live-e2e.mjs). Elon writes 180 story maps in ~/work/onestory-data/games/content/map/. Drawings: _ops/outbox/osad-live-ladder/shots/.
- Done when: spec §8 L1–L7; ladder tests (500 rolls), every new game e2e with 4 teams + solo, screens match pictures at 1280/1366, Buffet approves each lane, release only on his "deploy to production".
- Token budget: Steve drawings ~150k; build Steve ~350k, Mark ~120k, Buffet ~150k (Max plan, not metered). Runtime cost: none (map upload = free R2 write, no new voice).
- Status: released 2026-12-25 on Phương's "deploy to production": Pages main f4bfb086 (deployment a8cecd88) + Worker 3306d857 @100% (new release base ~/work/r2l-candidates/ladder-rc2); 180 map.json uploaded to R2 osad/games/<KEY>/; cost USD 0. Rollback in RELEASE.md. NEXT: step 7 "Make it yours" (Me too!, What if?, Question maker, New ending, Hot seat): plan first.
- Status notes:
  - 2026-12-24 pictures approved ("ok, keep What's missing as is, go ahead and build"); spec written; Lane M (Mark) started. Review page (private): https://claude.ai/artifact/DtyiL9srTuP5hVNxNvMB48.
  - 2026-12-24 Lane M merged to local main ecd50c37 (Buffet approve, no MUST/SHOULD; npm test 5011/0 fail). 180 story maps written by Elon (~/work/onestory-data/games/content/map, check_maps.py 0 problems; prep-map 180/180). Lane S (Steve, steve-ladder) started from ecd50c37.
  - 2026-12-24 evening: Phương "I want you to do this to the end, test it, i will go to sleep now. DO as you wish, I need the final version when i wake up" (release still waits for his "deploy to production"). Lane S: Buffet round 1 approve ef0d444f + 3 SHOULD → Steve fix round 1 → Buffet round 2 approve ddee28c3, no findings; merged to local main ddee28c3; lane closed. On main: npm test 5038/5034 pass/0 fail; live-e2e 34 team + 20 solo checks passed.
  - 2026-12-24 late: fix round 2 (stops counts as a listen; "Vòng tiếp ▶") Buffet approved 48f2662e, merged. Buffet release check approved (main 370d45cd; carries over). Candidate ~/work/r2l-candidates/ladder-rc2 (code 48f2662e) rehearsal PASS; npm test 5038/5034/0 fail; live-e2e 34+20 PASS; 180 map.json prepared in ~/work/r2l-candidates/ladder-maps (dry run only). READY — waits for his "deploy to production" (steps in RELEASE.md). Morning page published for him.
  - 2026-12-24 NEXT (queued, his words): "I also want the kids to be able to produce language, not just memorize the story" → "finish the ladder first, then all 4 games plus Hot seat": step 7 "Make it yours" (Me too!, What if?, Question maker, New ending, Hot seat — Hot seat un-parked). Plan + pictures after this release.

## Previous task — R2L-RETELL-LADDER (released 2026-12-23)

- Task: R2L-RETELL-LADDER — help on the film screen (station 5) so kids can retell: per picture 2–3 key words + a "First… / Then… / In the end…" starter while filming, and a "🔊 Nghe mẫu" example retell (one easy sentence per picture, written by Elon by hand, computer voice) before filming. Part 2 of the 2026-12-22 plan (Wake for every class already done in R2L-SPEAK-FAIR).
- Phương's OK: 2026-12-22 — plan approved (Part 2: pictures first; key words visible while filming; computer voice for the example); "OK it works go ahead" after the live-mix release; on drawings R1–R6: "ok, go ahead and build".
- Files: spec `_ops/specs/SPEC_R2L_RETELL_LADDER.md` §4 (Mark, lane `mark-retell`: src/lib/osad-games/retell.mjs, functions/lib/read2lead/osad-games.mjs GAME_ASSETS, scripts/osad/prep-retell.mjs, tests/osad-retell.test.mjs) then §5 (Steve, lane `steve-retell` after M merges: read2lead-homework.ts, osad-homework-wake.ts if needed, osad-wake.css, UI tests, homework-e2e.mjs).
- Done when: D1–D6 (spec §6): tests, drawings matched at 390/360, no-retell = today, e2e film path, Buffet approves each lane, release on his "deploy to production".
- Token budget: Mark ~150k, Steve ~250k, Buffet ~120k (Max plan, not metered). Runtime: one-time voice ~USD 1.5 for 180 stories (Workers AI Aura-2), made at release with his deploy word.
- Status: released 2026-12-23 on Phương's "deploy to production": Pages main 0d6a5a82 + Worker 76c626a4 @100% (new release base ~/work/r2l-candidates/retell-rc1); example voice 900 clips, about USD 1.19, uploaded to R2 osad/games/<KEY>/ (retell.json + r1..r5.mp3). Rollback in RELEASE.md. Open: wake_tries look ~2026-12-30; every new story month needs its example retell written before it is assigned.

## Previous task — R2L-LIVE-MIX (released 2026-12-22; Phương: "OK it works go ahead")

- Task: R2L-LIVE-MIX — a different live lesson every time: 5 new rounds (Xếp tranh, Đấu quái vật, Từ bóng ma, Giọng ngộ nghĩnh, Ai nói dối?), a new line-up every lesson, Listen first + speaking last. Spec `_ops/specs/SPEC_R2L_LIVE_MIX.md`; pictures `_ops/outbox/osad-live-mix/shots/`.
- Phương's OK: 2026-12-22 — plan approved (Part 3); then "the approved 5", "every lesson", "Listen first, speaking last"; on the pictures: "ok, keep Vietnamese names, go ahead and build".
- Files: spec §5 — Steve, lane `steve-livemix` (osad-live.ts, src/scripts/live-games/*, live-mix.mjs, engine.mjs additions, osad-live.css, live.astro, tests/osad-live-mix.test.mjs, scripts/osad/live-e2e.mjs).
- Done when: M1–M7 (spec §6), then Buffet review, then a release on Phương's "deploy to production" (Pages + Worker; live screen only, no data change).
- Token budget: Steve ~300k, Buffet ~80k (Max plan, not metered; no runtime cost).
- Status: released 2026-12-22 — Phương 2026-12-22: "OK it works go ahead" (asked about his class check)
- Status notes:
  - 2026-12-22 RELEASED on Phương's "deploy to production": Pages main 4925622f (code dd885372) → Worker 87d1eff3-c8e6-48e9-b177-6354f1f32d96 @100% (candidate ~/work/r2l-candidates/live-mix-rc1 = NEW BASE). Probes: new live script served 200 with the new round names; /admin/live 401 unauth; /api/speaking/state fake 401. Rollback: Worker da890029-cc5f-4945-a5b3-f93948d639f9 + Pages main 5d021e8e.

## Previous task — R2L-SPEAK-FAIR (released 2026-12-22; Phương 2026-12-22 after his phone re-try: "OK it works go ahead"; wake_tries look ~2026-12-30 still open)

- Task ID: R2L-SPEAK-FAIR (fair speaking scores: pause bug, numbers, contractions, hyphens, names, short words, names hint for the server listener; then Wake the Story switched on for every class. Part 1 of the 2026-12-22 plan)
- Status: released 2026-12-22 (his phone re-try open; wake_tries look ~2026-12-30)
- Status notes:
  - 2026-12-22 RELEASED on Phương's "deploy to production": Pages main 5d021e8e (code 30e3ccf0, SPK-HW code rides along) → Worker da890029 @100% (candidate ~/work/r2l-candidates/speak-fair-rc1 = NEW BASE) → R2 osad/config/wake.json = {"classes":"all", 180 stories}. Live probes: /api/speaking/state fake token 401, new homework scripts 200. Logged-in live check not done (no test-child link on file): his phone check covers it. Rollback: Worker 563626c3, Pages 14a865b1, old wake.json in RELEASE.md.
  - 2026-12-22: Phương: "kids still cannot retell the story", "the grading for the Listen and repeat … not really accurate" (he tried it: "it got low scores when I said it right"), "Live lesson: too boring, same games every day". Plan approved (3 parts) `~/.claude/plans/memoized-doodling-cake-of-03f8aef0-aea9-41bd-9596-0783b0a28c54.md`. Then he chose "switch Wake the Story on for all" and "pause the link, start Mark now" (SPK-HW moved to Paused below; its session agreed).
- Owner: Elon (spec, review, integration, release). Builder: Mark. Reviewer: Buffet (deep tier).
- Source: `_ops/specs/SPEC_R2L_SPEAK_FAIR.md`.
- Lane: Mark, worktree `.claude/worktrees/mark-fair`, branch claude-bg/mark-fair, cut from local main 4072e94b.
- Starting commit: local main 4072e94b (contains SPK-HW, reviewed, unreleased); live Pages 14a865b1 (main 56cb0988).
- Files owned: spec §3 (shadowing-speech.mjs, shadowing-score.mjs, osad-homework-say.ts, homework-say.mjs, read2lead-homework-say.js + their tests).
- Acceptance criteria: F1–F7 (spec §4).
- Stop condition: a committed branch + targeted tests green, then a report. No push, merge, deploy or R2 write by the worker. Stop and ask if a pass mark, a response shape or a protected file would have to change.
- Cost ceiling: Claude Sonnet background worker — Max plan usage, not metered. Runtime: Whisper on Workers AI, already used; Wake for all adds well under USD 1 a month.
- Reuse survey:
  - Our own Whisper scorer (Wake the Story, homework-say.mjs): ADOPTED, every class gets it by the switch, no second server path built.
  - Azure Pronunciation Assessment: rejected again, a new paid account holding children's voices; the complaint is words marked wrong, not accent marks.
  - SpeechAce / ELSA: rejected again, monthly fees and children's voices in a new outside company.
- Tradeoff watch:
  - SIGNAL: Wake `wake_tries` low/said per class after the switch. QUERY: class board totals about 2026-12-30. THRESHOLD: over 1 in 5 low → PASS_PERCENT 50 → 40; under 1 in 50 with mostly 3★ → sample takes with Phương for over-kind scoring.
- Runtime bindings/secrets: no new one (AI, R2L_MEDIA as before; SPEAKING_MEDIA from SPK-HW already in Production and Preview).
- State inventory: speech {phone engine / server engine / engine fails / slow} x take {one breath / one pause (auto-restart) / silence / mumble / other language} x text {plain / numbers / contractions / hyphens / names / 3-letter words} x game {station 4 / Wake rounds 1-2 / Wake round 3 / self-reading / SpeakUp shadowing} x story {with names / without}.
- Operational reality: Pages first (push main, ships SPK-HW code too), then the Worker if it serves these files (docs/R2L_WORKER_RELEASE.md), then R2 `osad/config/wake.json` → classes "all" + every approved story; only on Phương's "deploy to production". Rollback: Pages 14a865b1 / previous Worker, and wake.json back to {"stories":["L1_Jan_29"],"classes":["class-mrktknqh-wfisct"]}.
- Design self-verification: N/A — no screen changes (scores and word lights only).
- Founder handoff: pending (after release: he says the same sentences again on his phone).

## Current task

- Task: SPK-LOOP — the weekly speaking homework becomes a redo loop: record → machine transcript → ticks against 3–4 weekly checks → one fix → record again, until all checks pass or 3 tries (then the best try goes to Coach Felix marked "needs help"); new grown-up look for every student page, designed with the loop in ONE picture round. Roadmap: `_ops/specs/ROADMAP_LEARNING_HUB.md` (the one roadmap file).
- Phương's OK: 2026-12-29 — plan approved in plan mode (~/.claude/plans/noble-singing-quasar-of-8ee68a84-7a35-463f-b0aa-b250b8cdd096.md). His words: "Let's focus on speaking first, I want this loop: Kids do homework - transcribe - fix - kids do again until some rubik are met"; choices: loop on the weekly homework itself, rubric per week from the lesson (he approves), stop at rubric met or 3 tries, look + loop in one picture round, one grown-up look for all.
- Files: spec `_ops/specs/SPEC_SPEAKING_LOOP.md` §7 (Mark: functions/lib/speaking/*, functions/api/speaking/*, functions/api/admin/speaking/{state,student,mark}.js; Steve: src/pages/bai-noi, src/scripts/speaking*, src/lib/speaking/*, admin speaking page/script, e2e, font package). Lanes mark-loop, steve-loop (closed). Step 1 = Steve pictures only (lane steve-loop-pics, output `_ops/outbox/speaking-loop/`). Build files (after pictures + spec): plan §"How it's built".
- Done when: step 1 — style choices + the full journey drawn and approved by Phương; build — loop live after Buffet, a pretend-child check on the real site (then deleted) and his "deploy".
- Weekly checks (rubrics): APPROVED by Phương 2026-12-29 ("approved, the weekly checks look good"). File is kept off the repo at `~/talklab-build-tmp/next/rubrics-13w-APPROVED-2026-12-29.json`. Load them into the live plan only AFTER the new screens are live, and on his word that day.
- Token budget: Steve pictures ~120k; build estimated in the spec. Runtime cost: Workers AI (Whisper + gpt-oss-120b) well under USD 1/month.
- Status: active — step 3 (BUILT + REVIEWED). Phương 2026-12-29: "deploy, i'll test later" → release (Pages, push main). His tests (iPhone video week) come later; Elon's live pretend-child check waits for the admin password from him.
  - Merged on local main: Mark 44312ae0 (Buffet approve on 1e1484fb) and Steve aea32331 (Buffet approve on f34ed535). Reports are in ~/.claude/company-os/reviews/felixbuilderhub/.
  - Local main: build OK, npm test 5141 pass / 0 fail, e2e 48/48. Both lanes are closed.
  - Spec: `_ops/specs/SPEC_SPEAKING_LOOP.md`, with the §4 amendments.
  - Release: Pages only (push main).
  - After release: (1) Elon's live check with a pretend class and child, then remove only those entries; (2) Phương tests one video rubric week on a real iPhone; (3) load the 13-week plan + approved rubrics, on his word.
  - Not verifiable here: real Workers AI reply shapes and the Whisper size limit, real Telegram, an iPhone running two MediaRecorders.
- Step 2 history: pictures APPROVED by Phương 2026-12-29: "yes, approved, start building". Step 1 history: round A: Phương picked style A "Phòng tối" (dark, calm) 2026-12-29 ("go with the dark calm style"); round B drawn 2026-12-29 (`_ops/outbox/speaking-loop/journey.png`, `screens-390.png`, `screens-1280.png`). Phương's choices 2026-12-29: marking page = first try + best try (most checks passed, tie → later); after Done or 3 tries the week is closed; Vietnamese buttons/messages for all students incl. IELTS.

## Live task — SPK-HW (live since 2026-12-22; Part 0 of the learning hub)

- Task ID: SPK-HW (speaking homework link for Talk Lab + IELTS Loop: one private link per child, the week's slides + one recording a week; Coach Felix marks it on /admin/speaking)
- Status: live (code live 2026-12-22; Elon live check 7/7; test data deleted). 2026-12-29: Phương adds the real classes + students himself ("i will add the student to the felixbuilderhub, and the link work the same way"). NEXT: on his word, Elon loads the 13-week plan + writes the Zalo message; first real child recording = the real phone test.
- Status notes:
  - 2026-12-22: resumed on Phương's word ("resume the homework link"). Buffet round 3 APPROVED claude-bg/steve-spk 4072e94b (contains claude-bg/mark-spk 9c4f66f6, approved 2026-12-17); `company merge` fast-forwarded local main to 4072e94b; both lanes closed with `company done`. At his request ("you do the Cloudflare setting") Elon added the Pages binding SPEAKING_MEDIA via the API.
  - 2026-12-17: plan approved ("renew everything with the new curriculum, and homework link"); after a plain explanation he confirmed ("Ok, go ahead") that the link goes live once it passes review. Order agreed: release → Elon's live check with one made-up child → his phone test → only then the ten real links + the Zalo message.
- Owner: Elon (spec, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_SPEAKING_HOMEWORK.md`; plan `~/.claude/plans/harmonic-tinkering-pascal-of-efb28f2d-b1fa-47c3-a03a-6fb76aaf2f9c.md`; pictures `_ops/outbox/speaking-homework/screens.png`, built screens `_ops/outbox/speaking-homework/built/`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-spk`, branch claude-bg/mark-spk (closed 2026-12-22).
  - Steve: worktree `.claude/worktrees/steve-spk`, branch claude-bg/steve-spk (closed 2026-12-22). Integration order: Mark, then Steve.
- Starting commit: local main bd0f9892; live Pages 14a865b1 (main 56cb0988). No Worker release.
- Files owned: spec §9.
- Acceptance criteria: A1–A10 (spec §8).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy or R2 write by workers. Real names, lessons, Google ids, links and recordings never enter the repo (it is public).
- Cost ceiling: Claude team (Max plan, not metered). Runtime: no new subscription; about 0.5 GB of R2 storage over the 13 weeks (inside the free 10 GB).
- Reuse survey:
  - pdf.js (`pdfjs-dist`): ADOPTED, shows the copied slides as pages on the child's phone.
  - Our own recorder, upload and Telegram alert from Read2Lead homework: reused (spec plan §reuse).
  - Zalo voice/video messages: rejected, recordings scatter across parents' chats, no slides beside them, no per-child marking or history.
  - Google Classroom: rejected, every child would need a Google account, and these are under-13 children.
  - Padlet / Flip: rejected, Padlet's private boards are paid and hold the children's voices with an outside company; Microsoft Flip closed in 2024.
- Tradeoff watch:
  - SIGNAL: the private bucket grows past plan. QUERY: `npx wrangler r2 bucket info felixbuilderhub-speaking-private`, weekly at the first four marking sessions. THRESHOLD: over 3 GB → tell Phương and agree a clean-up of old weeks.
  - SIGNAL: duplicate slide copies from two admin tabs (Buffet r3 SHOULD, admin-speaking.ts:422). QUERY: the admin week view shows the copy history. THRESHOLD: any second copy of the same deck in the same week → small server lock packet.
- Runtime bindings/secrets: SPEAKING_MEDIA (new) → bucket felixbuilderhub-speaking-private. Added by Elon via the Cloudflare API on 2026-12-22 to Production AND Preview; confirmed by reading the Pages project config back (production r2 = R2L_MEDIA + SPEAKING_MEDIA, preview r2 = R2L_MEDIA + SPEAKING_MEDIA; no other setting changed). ADMIN_PASSWORD, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID reused as before. Live probe after deploy: `/api/speaking/state` with a fake token must answer 401/403, never 503 `storage_unavailable`.
- State inventory: child page {no link / wrong, replaced, paused token / no open week / week open, not sent / recording audio, video / permission refused / no camera / inside Zalo / file chosen, wrong type, too big / offline / sent / marked / mock before and after slides open} x admin {empty / roster / plan import / start week, interrupted / copy slides, private deck, skipped / mark, unmark / remind / storage missing} x widths 360, 390, 768, 1280, 844x390.
- Operational reality: Pages only (push main → Cloudflare Pages builds). Real children get links only after Elon's live check with one made-up child and Phương's own phone test. Rollback = Pages deployment 14a865b1 (main 56cb0988) via the Cloudflare dashboard, or revert to bd0f9892 and push; the new routes then vanish and nothing else changes. The bucket and binding can stay.
- Design self-verification: match. Built screens at 360, 390, 768, 1280 and 844x390 in `_ops/outbox/speaking-homework/built/` compared with `_ops/outbox/speaking-homework/screens.png`; Elon looked again on 2026-12-22 at child lessons 390, child marked 768 and admin overview 1280.
- Founder handoff: pending (after the live check: one plain message with pictures, and the ask "try your test link on your phone").
- Verified commit: 4072e94b (local main; checked live right after the push).
- Founder-operated surface check: pending (Phương opens /admin/speaking, starts a test week and marks the made-up child's recording on his phone or laptop).

## Paused task — R2L-SHOP-PULL (paused by Phương 2026-12-17; restart only on his word)

- Task ID: R2L-SHOP-PULL (the shop pulls again: goal card on the home page, class powers, dream gifts, one class goal)
- Status: blocked
- Status notes:
  - 2026-12-17 evening: PAUSED by Phương ("stop this", then "pause for now"). Both builders were stopped before any code; their empty lanes are closed. Restart only on his word: set Status to active, run the build gate, create the lanes again, dispatch from the spec.
  - 2026-12-17: Phương, after the pictures and the story release: "things look good / continue", taken as the OK on the 8 shop pictures.
  - 2026-12-16: plan approved (class powers + one class goal, equal share; a normal child has over 10,000 💎 and gets 1,000 to 3,000 a week; a dream gift costs him at most 1.500.000đ).
- Owner: Elon (spec, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_SHOP_PULL.md`; plan `~/.claude/plans/idempotent-jingling-mango-of-05bc7a89-bd61-4f23-9b41-4302c5081ec0.md` (top part); pictures `_ops/outbox/osad-shop/shots/`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-shop`, branch claude-bg/mark-shop.
  - Steve: worktree `.claude/worktrees/steve-shop`, branch claude-bg/steve-shop.
  - Two packets in parallel: disjoint files, contracts fixed in spec §2. Integration order: Mark, then Steve.
  - Another session works on speaking homework in this repo (lanes mark-spk, steve-spk): no shared files; never clear its lanes; agree the release order before any push.
- Starting commit: local main at dispatch (this CONTROL commit); live Pages 14a865b1, live Worker 563626c3.
- Files owned: spec §4.
- Acceptance criteria: S1–S12 (spec §5).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy or R2 write by workers. Stop and ask if a protected file, a live price or the way 💎 are earned would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime USD 0 new.
- Reuse survey:
  - Our own gift shop, 💎 ledger and refund flow: ADOPTED and extended.
  - Telegram Bot API: ADOPTED, the same bot and sender as the homework message.
  - Classcraft powers: idea ADOPTED (rights in class instead of things), tool rejected: outside child accounts and its own points.
  - ClassDojo rewards: rejected, outside child accounts and no link to our 💎.
- Tradeoff watch: spec §6.
  - SIGNAL: the shop still doesn't pull. QUERY: children with a purchase or a goal, 3 weeks after he adds the powers. THRESHOLD: fewer than half → change what is on sale, not the prices.
  - SIGNAL: powers eat class time. QUERY: open powers per class. THRESHOLD: more than 3 waiting in one class → suggest switching off the 5-minute ones.
- Runtime bindings/secrets: no new one. READ2LEAD_CODES, TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID as before.
- State inventory: {class child / child without class / public child} x {no goal / goal far / goal reached / goal gone} x {no powers / powers / power held / power of another week held} x {no class goal / open / paid / unlocked / cancelled / child not in it} x {gift free / requested / preparing} x {enough 💎 / not enough} x {answer ok / lost / 409 / 503} x {Telegram ok / down} x {old Worker / old page} x 360, 390, 768, 1280.
- Operational reality: Pages first, then the Worker, same commit, only on Phương's new "Deploy to production". After it he adds the powers, photos and prices and presses save; until then children see only the new look with today's gifts. Rollback = Worker 563626c3 + Pages 14a865b1.

## Previous task — R2L-SELF-PATH (released 2026-12-17; his phone check still open)

- Task ID: R2L-SELF-PATH (self-reading works like homework: picture first, listen and read, then 5 challenges with a scored retell)
- Status: released (open: his phone check, then he opens sign-up)
- Status notes:
  - 2026-12-17 afternoon: RELEASED on Phương's "deploy to production": 56cb0988 = Pages 14a865b1, then Worker 563626c3 @100%. Public page checked live at 390 and 1280; new and old routes answer correctly; 7 minutes of Worker log without errors (only test visits). NOT checked live: a logged-in child, a real voice, Safari (no Testbot link on file).
  - 2026-12-16: Phương, after the release: "the public story didn't have the retell? … no picture were introduce … the reading must be like homework, where people read, then go through each challenge". Retell: "The computer scores it". Plan approved. Public sign-up stays OFF until this is live and his phone check is done. The gift shop waits.
- Owner: Elon (spec, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_SELF_READ.md` §9; plan `~/.claude/plans/twinkling-booping-axolotl-of-2bfa65f8-be77-4bea-884a-abf9cb000074.md`; drawing `_ops/outbox/osad-self-read/mocks/path.png`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-self-path`, branch claude-bg/mark-self-path.
  - Steve: worktree `.claude/worktrees/steve-self-path`, branch claude-bg/steve-self-path.
  - Two packets in parallel: disjoint files, contracts fixed in spec §9.3. Integration order: Mark, then Steve.
- Starting commit: local main with R2L-XMAS-STORY-TITLE merged; live Pages f07eb74f, live Worker a9dbc1ac.
- Files owned: spec §9.6.
- Acceptance criteria: B1–B9 (spec §9.5), B10 (§9.8), B11 (§9.9).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy or R2 write by workers. Stop and ask if a homework rule, a protected file or the pack schema would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: speech scoring on Workers AI, free up to about 210 minutes a day, hard stop at 5,000 takes a day for self-reading (under about USD 10 a month).
- Reuse survey:
  - Our homework path, games and Wake the Story with its server scorer: ADOPTED, a second way in.
  - Whisper large v3 turbo on Workers AI: ADOPTED, already used for homework speaking.
  - Azure Pronunciation Assessment: rejected, a new paid account, and the retell needs words heard, not sound-by-sound marks.
  - SpeechAce / ELSA: rejected, monthly fees and children's voices in a new outside company.
- Tradeoff watch: spec §9.7.
  - SIGNAL: Workers AI use. QUERY: aiInferenceAdaptiveGroups sum(totalNeurons) by day, weekly in the first month. THRESHOLD: over 40,000 neurons in a day or USD 10 in a month → lower the daily stop.
  - SIGNAL: steps ended by "Đi tiếp". QUERY: osad_self wake.tries totals, two weeks after sign-up opens. THRESHOLD: more than 1 in 4 → soften the pass mark.
- Runtime bindings/secrets: no new one. AI, R2L_MEDIA and READ2LEAD_CODES as before.
- State inventory: {class child / public child / expired} x {path story / plain story} x {new / listened before / played before / half-done retell / finished} x {microphone ok / refused / missing / inside Zalo} x {scorer ok / low / 503 / slow} x {audio, picture, state call ok / failed} x {under / at the daily limit} x 360, 390, 768, 1280 x {normal, Christmas}.
- Operational reality: Pages first, then the Worker, same commit, only on Phương's new "Deploy to production", sign-up still off. Rollback = Worker a9dbc1ac + Pages f07eb74f.
- Scope added 2026-12-17: Phương, "ok, fix the homework one too" = spec §9.9, homework's Wake the Story hides the words while recording, same as self-reading (claude-bg/steve-hw-wake, 9c800ef8).
- Acceptance criteria reconciliation (2026-12-17, release candidate `~/work/r2l-candidates/self-path-rc2`, code 9c800ef8, manifest 6f61cc36…; checked on a local copy of the real Worker, nothing uploaded):
  - B1: PASS. Pure tests of the unlock rule, old records keep their progress.
  - B2: PASS. 10 💎 once per finished run, a skipped picture pays only after it is said again, 195 gives +5, 200 gives 0 and the game still plays.
  - B3: PASS. Same scorer as homework, per-child and total limits, refused calls write nothing, no voice stored.
  - B4: PASS. Homework e2e 45, results with Wake off and on 21 + 21, say 19, live 15 team + 20 solo. The recording screens changed on purpose (§9.9).
  - B5: PASS at 360, 390, 768, 1280, normal and Christmas.
  - B6: PASS. Microphone refused, scorer down, lost saves, picture missing: each leaves a way forward.
  - B7: PASS. Journey 68 of 68, 65 💎.
  - B8: PASS. 50 players, 4427 requests, 0 errors, 0 wrong pay, 255 spoken answers, 17 retells.
  - B9: PASS. Old page with the new Worker 34 of 34, twice. New page with the old Worker: listening and games pay, the retell ends without a score or 💎 (allowed by the spec).
  - B10, B11: PASS in self-reading and in homework (self-read-e2e 66, wake-e2e 53, long sentences 16 of 16 sizes).
  - Full `npm test`: 4900 tests, 4896 passed, 0 failed, 4 skipped.
  - Two checks failed once on this candidate and passed on every repeat (listen button 5 of 5 + full set; old page 2 of 2). Cause: the tests read before the `play` event and before the script had noted the answer. `scripts/osad/self-read-e2e.mjs:512` should wait for the label: small follow-up.
  - SKIPPED: a real phone, a real microphone, Safari, the real speech engine (no way to test them on this PC; his phone check covers them). The public page with the sign-up card (its key exists on live Pages only; live check after the release).
- Design self-verification: match. Every step rendered from the candidate and compared with `_ops/outbox/osad-self-read/mocks/path.png`; pictures in `_ops/outbox/osad-self-read/final/` and `built/`.
- Founder handoff: five picture sheets shown on 2026-12-17 (`_ops/outbox/osad-self-read/final/1…5`). Asked of him: "Deploy to production" (sign-up still off); then one full story with the retell on his phone; then "Bật đăng ký".
- Verified commit: 9c800ef8 (local main, not pushed; the live pages are checked again right after the release).
- Founder-operated surface check: pending (one full story with the retell on his phone, then "Bật đăng ký").

## Previous task — R2L-SELF-READ (released 2026-12-16; founder phone check moved to R2L-SELF-PATH)

- Task ID: R2L-SELF-READ (self-reading with the three homework games, replays that pay, and the opening to the public)
- Status: released
- Status notes:
  - 2026-12-16 evening: RELEASED on Phương's "deploy to production": 02ed486 = Pages f07eb74f, then Worker a9dbc1ac @100%. Public page checked live at 390 and 1280. NOT checked live: a logged-in child and the story speed (no Testbot link on file). Open: his phone check, then he opens sign-up himself.
  - 2026-12-16: Phương: "I want to release the full read2lead page to the public as soon as possible, so this is the utmost priority. Plan and build now". Plan approved the same day. It goes ahead of the new shop and the weekly game mix, which are paused.
  - 2026-12-16: his answers: the publisher agreed in writing that anyone may use the books (his statement, the letter was not seen here); public sign-up is OFF; replays pay 💎 again, up to 200 a day.
- Owner: Elon (spec, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_SELF_READ.md`; plan `~/.claude/plans/twinkling-booping-axolotl-of-2bfa65f8-be77-4bea-884a-abf9cb000074.md`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-self-read`, branch claude-bg/mark-self-read.
  - Steve: worktree `.claude/worktrees/steve-self-read`, branch claude-bg/steve-self-read.
  - Two packets in parallel: disjoint files, contracts fixed in spec §3. Integration order: Mark, then Steve.
- Starting commit: local main at dispatch (this CONTROL commit); live Pages 8858ddea, live Worker bf676502.
- Files owned: spec §6.
- Acceptance criteria: A1–A10 (spec §5).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy or R2 write by workers. Stop and ask if a homework rule, a protected file or the pack schema would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime USD 0 new: the games use no AI.
- Reuse survey:
  - Our own homework games, pack checks and R2 streaming: ADOPTED, same code with a second way in.
  - H5P (open-source learning games): rejected. It needs its own player and content format, and our 180 story packs already run in our games.
  - Wordwall / Quizlet: rejected. Outside accounts for children and monthly fees.
- Tradeoff watch: spec §7.
  - SIGNAL: 💎 at the daily limit with one story in the week list. QUERY: class board "Tự đọc" next to the 💎 balance, two weeks after release. THRESHOLD: more than a third of active kids → fewer 💎 for same-day repeats.
  - SIGNAL: public children slow the single account object. QUERY: Cloudflare observability, daily in the first week. THRESHOLD: any 503 account_host_unavailable or p95 above 2 s → lower the daily sign-up cap.
- Runtime bindings/secrets: no new one. R2L_MEDIA and READ2LEAD_CODES as before.
- State inventory: {class code / admin code without class / public code / expired} x {games ready / draft only / none} x {first / replay / limit reached / new day} x {self-stories ok / down} x {audio ok / failed} x 360, 390, 768, 1280.
- Operational reality: Pages first, then the Worker, same commit, only on Phương's "Deploy to production", with sign-up still off. He opens sign-up himself after his phone check. Rollback = Worker bf676502 + Pages 8858ddea.
- Release candidate: `~/work/r2l-candidates/self-read-rc1`, built from 54f507e, base say-solo-results-rc1, manifest bc20fcc7…; NOT uploaded.
- Acceptance (spec §5 and §8), checked 2026-12-16 on 54f507e:
  - A1, A2, A3, A5, A6, A7: PASS (unit tests in tests/read2lead-self-read.test.mjs; Buffet approved the server part).
  - A4: PASS (unit tests; on the real-Worker copy a class child's homework answer is identical before and after playing the same story alone).
  - A8: PASS (self-read-e2e 25 checks: self-stories down, pack 404, failed send, limit). PARTIAL: audio failure uses the existing library fallback and has no new browser check.
  - A9: PASS on the real-Worker copy with real headers, public and class child, 360, 390, 768, 1280; nothing blocked by the security headers (`~/work/r2l-workshop/real-worker-check/run-journey-self.sh`, `run-slider.sh`).
  - A10: PASS. 50 players at once, 0 errors, every 💎 total exact, homework p95 25 ms on this PC.
  - Older checks on the same candidate: full `npm test` 4856 passed, 0 failed, 4 skipped; homework-e2e 45; live-e2e 15 team + 20 solo; run-results Wake off and on 21 + 21; run-say 19.
  - SKIPPED: Buffet's mutation run (the write guard refused his script). Steve ran the new tests against the old commits: 8 and 4 of them fail there.
- Known and left for a small follow-up: in the Christmas look at 768 and 1280 the story title on the library page is dark on navy. It is already live and does not come from this task.
- Design self-verification: match. Rendered from the release candidate at 360, 390, 768, 1280 against the approved homework screens (`_ops/outbox/osad-homework/shots/`); shots in `~/work/r2l-workshop/self-read-shots/rc1/` and `_ops/outbox/osad-self-read/built/`.
- Founder handoff: Phương got two picture sheets on 2026-12-16 (`~/work/r2l-workshop/self-read-shots/sheet-games.png`, `sheet-pages.png`) and said to keep going. Asked of him: "Deploy to production"; after the release, one story on his phone, then "Bật đăng ký" on the admin home.
- Verified commit: 54f507e (local main, not pushed; the live pages are checked again right after the release).
- Founder-operated surface check: pending (one story on his phone, then "Bật đăng ký"). The "Tự đọc" line on the class board is checked at 390 and 1280 in self-read-e2e.

## Previous task — R2L-GAME-RESULTS (released 2026-12-16; founder surface check still open)

- Task ID: R2L-GAME-RESULTS (the teacher sees how each kid did in the games: Telegram message, marking screen, homework board)
- Status: released
- Status notes:
  - 2026-12-16: Phương answered "Ok" to the message that said the game-results pictures were waiting for his OK. Elon took it as the go-ahead to BUILD and told him so. The release needs his own "Deploy to production".
  - 2026-12-16: on LOCAL main 9c6e8c9, not pushed: server (Buffet approved 0ba9922) and screens (Buffet approved ea92db3). Full `npm test` on 9c6e8c9: 4783 passed, 0 failed, 4 skipped.
  - 2026-12-16: trial candidate `~/work/r2l-candidates/game-results-trial1` (built from 9c6e8c9, NOT the release) in a local copy of the real Worker, `~/work/r2l-workshop/real-worker-check/run-results.sh`: the message, the results route, the marking box and the board pop-up pass at 390 and 1280, with Wake the Story off and on. The real release candidate must be checked again.
  - Found by that run, older than this task: one damaged kid row makes osad-submissions and osad-board answer 503 for the whole class. Offered to Phương as a separate session; not fixed here.
  - 2026-12-16: RELEASED together with step C on Phương's "deploy to production": 5084855 = Pages 8858ddea, then Worker bf676502 @100%. Candidate `~/work/r2l-candidates/say-solo-results-rc1` = NEW BASE. Before: `npm test` 4807 passed, 0 failed, 4 skipped; run-say, run-results (Wake off and on) and live-e2e pass; release gate PASS. After: the routes answer as expected; the live files equal the build except 5 that differ by the known V3 flag. NOT seen live yet: a real kid's voice, a real message with games.
- Owner: Elon (spec, pictures, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_GAME_RESULTS.md`; pictures `_ops/outbox/osad-game-results/shots/g1..g5.png`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-game-results`, branch claude-bg/mark-game-results.
  - Steve: worktree `.claude/worktrees/steve-game-results`, branch claude-bg/steve-game-results.
  - Two packets in parallel: disjoint files, the answer shape is fixed in spec 2.1 and 2.2. Integration order: Mark, then Steve.
- Starting commit: local main at dispatch (this CONTROL commit); live Pages = c219e6a, live Worker = 1a1bd914.
- Files owned: spec §4.
- Acceptance criteria: R1–R9 (spec §5).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy, real Telegram call or R2 write by workers. Stop and ask if a protected file, a 💎 rule or what a kid sees would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime USD 0 (a few more reads per video).
- Reuse survey:
  - Telegram Bot API message entities: adopted (already used by the alert).
  - Google Classroom / ClassDojo reports: rejected. They can't read our game results, and parents and kids would need another account.
  - Chart libraries (Chart.js): rejected. Four rows of stars need no chart.
- Tradeoff watch:
  - SIGNAL: the message is too long to read. QUERY: Phương's reply after the first 10 messages. THRESHOLD: one complaint → one line per story.
- Runtime bindings/secrets: no new one. TELEGRAM keys on Pages Production, R2L_MEDIA and READ2LEAD_CODES as before.
- State inventory: {not played / locked / 0–3 stars} × {Wake on / off} × {1 / 2 stories} × {game ready / not} × {video todo / submitted / marked / replaced / owed} × {results ok / slow / failing / older Worker / damaged row or pack} × 360, 390, 768, 1280.
- Operational reality: released together with step C or after it, Pages first, then the Worker, same commit. Seen by Phương only.
- Design self-verification: g2–g5 compared side by side with the built screens by Elon on 2026-12-16: match. Looked at again in the local copy of the real Worker (marking 390 and 1280, board 390): match.
- Founder handoff: told in chat 2026-12-16 before and after the release, in plain words.
- Verified commit: 5084855 (live Pages 8858ddea and Worker bf676502; rollback Pages c219e6a, Worker 1a1bd914).
- Founder-operated surface check: pending (Phương gets one message with games, opens one box on the marking screen and one kid on the board).

## Previous task — R2L-OSAD-SAY-SOLO (step C, released 2026-12-16; Phương's own check still open)

- Task ID: R2L-OSAD-SAY-SOLO (step C of the 2026-12-15 homework upgrade: C1 the machine scores the speaking in Wake the Story, C2 a Live class with 1 kid against a monster)
- Status: active
- Status notes:
  - 2026-12-15: Phương approved the 12 pictures (step B): "all the screens are right, go ahead with step C". That is the go-ahead to build, not to release: the release needs his own "Deploy to production".
  - Step A (R2L-HW-ALERT, below) was released on its own on 2026-12-15; live Pages = c219e6a, live Worker = 1a1bd914.
  - 2026-12-16: on LOCAL main, not pushed: C1 server (Buffet approved ecde17f, merge 0701594) and C2 1-player Live (Buffet approved 04aee33, merge 1bf0363). C1 screens at dde8dc6, in Buffet's review.
  - One reading of the plan, kept from today's game: a blocked or missing microphone lets the kid move on, but a picture without a voice pays no 💎 until it is said. Only a failure of our scoring or of the internet counts as spoken.
  - 2026-12-16: C1 screens approved by Buffet at f6e745f after two rejects (low tries that survived a pass; one stale e2e line), merge 5084855.
  - 2026-12-16: RELEASED on Phương's "deploy to production", together with R2L-GAME-RESULTS (details in that block).
- Owner: Elon (specs, pictures, integration, release). Builders: Mark (C1 server), Steve (C1 screens), Steve (C2 Live). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_OSAD_SAY_SCORE.md` (C1), `_ops/specs/SPEC_R2L_OSAD_LIVE_SOLO.md` (C2); plan sections 2 and 3; pictures `_ops/outbox/osad-upgrade/shots/k1..k7.png`, `l1..l5.png`.
- Lane:
  - Mark: worktree `.claude/worktrees/mark-say-score`, branch claude-bg/mark-say-score.
  - Steve 1: worktree `.claude/worktrees/steve-say-score`, branch claude-bg/steve-say-score.
  - Steve 2: worktree `.claude/worktrees/steve-live-solo`, branch claude-bg/steve-live-solo.
  - Three packets in parallel: disjoint files, C1 contract fixed in spec 3.1 and 3.5. Integration order: Mark, Steve 1, then Steve 2.
- Starting commit: local main at dispatch (this CONTROL commit); live Pages = 139a2d9, live Worker = 593a3415.
- Files owned: C1 spec §5, C2 spec §4.
- Acceptance criteria: S1–S11 (C1 spec §6) and V1–V10 (C2 spec §5).
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy, live speech call or R2 write by workers. Stop and ask if a protected file, a 💎 amount, or the Live game for 2–4 teams would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: USD 2 a month for the speech engine (Cloudflare Workers AI; the free daily allowance covers about 200 minutes of speaking a day, expected USD 0).
- Reuse survey:
  - Whisper large v3 turbo on Cloudflare Workers AI (open model, already used by the old speaking score): adopted, with our own word matcher that the kids already know.
  - Azure Pronunciation Assessment: rejected. Paid per hour of audio, and it judges accent finely; the pass mark here is "said the words".
  - Speechace API: rejected. Paid per call and sends kids' voices to one more company.
  - Browser Web Speech API: rejected. Missing in iPhone in-app browsers and different on every phone.
  - Baamboozle / Wayground one-player modes: rejected. The kids leave the class page and they can't use our stories' audio and pictures.
- Tradeoff watch:
  - SIGNAL: kids give up on sentences they said well enough. QUERY: `wake_tries` (said, low, off) in the class board JSON after the first week with the test class. THRESHOLD: low ÷ said above 0.2 → pass mark 50 → 40; off ÷ (said + off) above 0.1 → look at the engine and the 8 s limit.
  - SIGNAL: the monster fight is one-sided. QUERY: final scores of Phương's first three 1-kid classes. THRESHOLD: the same side wins all three by more than 50 → change `SOLO_POINTS`.
- Runtime bindings/secrets: no new one. `AI` is on the live Worker already (`wrangler.release.json` of osad-wake-rc1); R2L_MEDIA and READ2LEAD_CODES as before.
- State inventory:
  - C1: {pass / low 1 / low 2 / low 3+ / nothing heard / not scored} × {round 1, 2, 3} × {scorer ok / slow / hanging / refusing / missing, offline} × {mic ok / blocked / missing} × {first time / redo / already paid / week closed} × {left the screen while waiting} × 360, 390, 768, 1024.
  - C2: {1 / 2 / 3 / 4 players} × {right / wrong / too slow / skipped} per round × {surprises on / off} × {timer on / off} × {kid wins / Monster wins / draw} × {reload, rematch, offline} × 1024×768, 1280×720, 1920×1080.
- Operational reality: release = Pages first, then the Worker, same commit. C1 is seen only by the class where Wake the Story is switched on (today: the test class). Rollback = the Pages and Worker versions live before the release.
- Design self-verification: C1 k1–k7 compared with the built screens by Elon on 2026-12-16: match; the five result screens looked at again in the local copy of the real Worker. C2: live-e2e on the final build, 15 team + 20 solo checks at 1024×768, 1280×720 and 1920×1080.
- Founder handoff: told in chat 2026-12-16, with one picture of the five speaking screens and what could not be tested (real voices, real devices).
- Verified commit: 5084855 (live Pages 8858ddea and Worker bf676502; rollback Pages c219e6a, Worker 1a1bd914).
- Founder-operated surface check: pending (Phương plays one story on an iPhone or iPad and one Android, and one 1-player round in Live).

## Previous task — R2L-HW-ALERT (step A, released 2026-12-15; Phương's own check still open)

- Task ID: R2L-HW-ALERT (step A of the 2026-12-15 homework upgrade: a Telegram message for each homework video, plus one "Chờ chấm" list for all classes)
- Status: active
- Status notes:
  - **2026-12-15: RELEASED on Phương's "Deploy to production".** Pages 44930146 and Worker 1a1bd914 @100%, both from main c219e6a (candidate ~/work/r2l-candidates/hw-alert-rc1). Rollback = Worker 593a3415 + Pages 139a2d9. npm test 4671/4667/0 fail; both lanes Buffet-approved; local copy of the real Worker with a fake Telegram: PASS (`~/work/r2l-workshop/real-worker-check/run-alert.sh`).
  - Live check the same evening: one test video saved as the test kid (201 in 2.9 s), no `homework-alert` error in the Pages log.
  - Small follow-up: a typed comment is lost without a warning when another video is opened in the marking list (`src/pages/admin/classes.astro`, `selectRow`; same before this work).
  - 2026-12-15, Phương asked for 4 things: an alert when homework arrives, machine scoring instead of self-judging, a 1-player Live class, more games. Plan APPROVED the same day: `~/.claude/plans/idempotent-jingling-mango-of-05bc7a89-bd61-4f23-9b41-4302c5081ec0.md`. Steps: A alert (this task) → B pictures → C speaking score + 1-player Live → D homework mix → E Live mix. Each release needs his own "Deploy to production".
  - His 4 choices: Telegram for each video; after 3 low tries the kid moves on without 💎 yet; 1 player fights a monster; a new mix every week by itself.
- Owner: Elon (spec, pictures, integration, release). Builders: Mark (lane S, server) and Steve (lane U, admin screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_HW_ALERT.md`; plan section 1.
- Lane:
  - Mark (lane S): worktree `.claude/worktrees/mark-hw-alert`, branch claude-bg/mark-hw-alert.
  - Steve (lane U): worktree `.claude/worktrees/steve-hw-inbox`, branch claude-bg/steve-hw-inbox.
  - Two in parallel: disjoint files, contract fixed in spec 3.2 and 4. Integration order: S, then U.
- Starting commit: local main (669b637 + this CONTROL commit); live Pages = 139a2d9, live Worker = 593a3415.
- Files owned: exactly as spec §5.
- Acceptance criteria: A1–A9 in spec §6.
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy, Telegram call or R2 write by workers. Stop and ask if a protected file, a 💎 rule or a kid screen would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: USD 0 (Telegram bots are free).
- Reuse survey:
  - Telegram Bot API: adopted. Free, and the site already sends coaching requests through it.
  - grammY / node-telegram-bot-api (open-source bot libraries): rejected. One message needs one request; a package adds weight to every page request.
  - Zalo OA notifications: rejected. Paid per message, needs a verified business account and approved templates.
  - ntfy / Pushover (push services): rejected. Another app for Phương, and kids' names on another service.
- Tradeoff watch:
  - SIGNAL: a video waits in "Chờ chấm" but no message came. QUERY: in the first week after release, compare the list with the Telegram chat twice. THRESHOLD: any missing message → read the Pages log (`homework-alert` lines) and fix before step C.
- Runtime bindings/secrets: TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, confirmed present in Pages Production 2026-12-15 (names only; delivery not tested yet). R2L_MEDIA and READ2LEAD_CODES as before.
- State inventory: {first video / filmed again / already marked / double tap} × {Telegram ok / down / slow / refusing / no keys} × {kid with name / without} × {class found / not} × {0 / 1 / over 200 waiting} × {list loads / fails} × {link to a live video / replaced video / marked video} × 390, 1280.
- Operational reality: release = Pages first, then the Worker, same commit (base ~/work/r2l-candidates/osad-wake-rc1). Rollback = Pages 139a2d9 + Worker 593a3415.
- Design self-verification: the list, the admin-home card, the marking screen opened from a link and the "unreadable" line, looked at in real Chrome at 390 and 1280 with made-up kids (Steve's and Buffet's runs); Elon looked at the 390 pictures. No separate drawing existed for these admin screens.
- Founder handoff: told in chat 2026-12-15 what the message looks like, what could not be tested, and that Telegram may open a blank page instead of the password box.
- Verified commit: c219e6a (live Pages and Worker 1a1bd914).
- Founder-operated surface check: Phương confirmed on 2026-12-16 that the Telegram message for the test video arrived ("the telegram message arrived, but only the video, not other story"). He did not say whether the button opened the marking screen. The missing part is the game-results request, drawn in `_ops/outbox/osad-game-results/`.

## Previous task — R2L-CLASS-LINK (released 2026-12-11; Phương's own check still open)

- Task ID: R2L-CLASS-LINK (a "🔗 Chép link" button beside each kid's name on the class page and the homework board: it copies the kid's personal link, so Phương stops searching for names and generating links)
- Status: active
- Status notes:
  - 2026-12-11, Phương: "i'm tired of finding names and generate link everytime i need to send the link, can we add the link to the class monitor as well?" Plan given in chat (both pages, reuse the newest working link, link hidden on screen, build → check → live site); he answered "go ahead". That covers the live release of this button only.
  - **2026-12-11: LIVE.** Pages = main 139a2d9 (no Worker release; Worker stays 593a3415). Rollback = Pages 8199533. Buffet round 1 caught a wrong-kid copy (fast taps on two kids); fixed with one shared lock on both pages; round 2 approve. npm test 4620/4616/0 fail.
  - Small follow-ups: `escapeHtml` in `src/lib/admin-shared.mjs` does nothing (sign-up names are letters and spaces only, so kids can't reach it); a request that never answers keeps the copy lock until a reload.
- Owner: Elon (plan, integration, release). Builder: Steve. Reviewer: Buffet.
- Source: his message and the plan in chat, 2026-12-11. No new design: existing button styles of each page.
- Lane: Steve, worktree `.claude/worktrees/steve-class-link`, branch claude-bg/steve-class-link.
- Starting commit: local main (c6bec76 + this CONTROL commit); live Pages = 8199533.
- Files owned: `src/lib/student-link.mjs` (new), `src/pages/admin/classes.astro`, `src/scripts/osad-board.ts`, `src/styles/osad-board.css`, `tests/student-link.test.mjs` (new), `tests/osad-board-ui.test.mjs`, `tests/admin-classes.test.mjs`. No server file.
- Acceptance criteria:
  - C1: every kid card on /admin/classes shows "🔗 Chép link" by the name, at least 44px tall; the link itself is not on the page.
  - C2: every kid row on /admin/osad-board shows the same button.
  - C3: a tap reuses the kid's newest unexpired link; a new one is made only when the list loaded fine and has none. A failed list never makes a link. A double tap never makes two.
  - C4: the copied text is exactly the kid's link, and the page says "Đã chép link của {name}".
  - C5: if the browser refuses to copy, the link shows in a box to copy by hand, with "Ẩn" to hide it.
  - C6: a load failure says so in Vietnamese and the button works again.
  - C7: a kid's name with special characters shows as plain text.
  - C8: nothing else on the two pages changes; both look right at 390 and 1280.
- Stop condition: committed branch + targeted tests green + screenshots, then a report. No push, merge or deploy by the worker. Stop and ask if a server file would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: USD 0 new.
- Reuse survey:
  - clipboard.js (open-source copy library): rejected. The browser's own clipboard does the same with no new package.
  - Dub / Bitly (short-link services): rejected. A kid's sign-in link would go through a third party.
  - Verdict: reuse our existing links endpoint and the browser clipboard.
- Tradeoff watch:
  - SIGNAL: the button copies a dead link, or makes a new link on every tap. QUERY: after release, Phương pastes one kid's link and opens it; tap twice and compare the two links. THRESHOLD: any dead link or two different links in a row → fix before he uses it with parents.
- Runtime bindings/secrets: none new (existing admin password; existing links endpoint).
- State inventory: {has a working link / only expired / none} × {copy allowed / refused} × {list loads / fails} × {tap / double tap} × {normal name / special characters / no name} × class page and homework board × 390, 1280.
- Operational reality: admin pages are served by Pages, so the release is a push to main (no Worker release). Rollback = Pages 8199533.
- Design self-verification: built pages in real Chrome with made-up kids at 390 and 1280 (class page, homework board, refused-copy box): buttons 44px, "Gỡ"/"📚" don't move, the board no longer overflows sideways on a phone. Live: the 4 changed files answer 200 and both admin pages still ask for the password.
- Founder handoff: told in chat 2026-12-11 that it is live, where the button is, and to try it once.
- Verified commit: 139a2d9 (live Pages).
- Founder-operated surface check: pending (Phương copies one kid's link and opens it).

## Previous task — R2L-OSAD-WAKE (released 2026-12-11, switch on for one test class; founder phone test still open)

- Task ID: R2L-OSAD-WAKE ("Wake the Story", the mimic game: 5 grey pictures wake up as the child copies, says with missing words, then tells each one; it replaces station 4 where switched on; a one-week trial on Birds)
- Status: active
- Status notes:
  - **2026-12-11: RELEASED on Phương's "deploy to production", switch OFF.** Pages 640be34f and Worker 593a3415 @100%, both from main 8199533. Rollback = Worker bb18d1a1 + Pages 0999379. Both lanes Buffet-approved, merged and closed; npm test 4601/4597/0 fail; browser e2e 23/23; full play on a local copy of the real Worker, on and off, PASS (harness `~/work/r2l-workshop/real-worker-check/`). Next: his test class address → Elon writes osad/config/wake.json → his phone test → trial class.
  - Small follow-ups: mic fully off on the last screen; film strip should count pictures like the game (only matters if a pack skips a picture); tests for the tap lock and for "best 3 needs every picture voiced"; GitHub unit tests stay red because 2 old tests read a file that is only on this PC.
  - 2026-12-11: Phương approved the 9 drawings and 10💎 once per story ("all OK, yes to 10💎, go ahead").
  - 2026-12-11, Phương: "log this, i'll do it tomorrow". His list: the trial class's and the test-kid class's board addresses; a 10-minute try on one iPhone/iPad and one Android before any class; wake one picture together in Live class; a Zalo message to parents (Elon writes it); the board's 4th dot on day 2; decide on day 7.
  - Other work is PAUSED on his order (2026-12-11 "before we do anything further"): opening more stories.
- Owner: Elon (spec, pictures, integration, release). Builders: Mark (lane S, server) and Steve (lane U, kid screens). Reviewer: Buffet.
- Source: `_ops/specs/SPEC_R2L_OSAD_WAKE.md`; drawings `_ops/outbox/osad-mimic/` (shots/s1..s9.png, mocks/screens.html).
- Lane:
  - Mark (lane S): worktree `.claude/worktrees/mark-osad-wake`, branch claude-bg/mark-osad-wake.
  - Steve (lane U): worktree `.claude/worktrees/steve-osad-wake`, branch claude-bg/steve-osad-wake.
  - Two in parallel: the files are disjoint and spec §4 fixes the contract. Integration order: S, then U.
- Starting commit: local main 3af13f4 (origin/main 0999379 = live Pages; +1 CONTROL commit).
- Files owned: exactly as spec §6.
- Acceptance criteria: W1–W12 in spec §7.
- Stop condition: per lane, a committed branch + targeted tests + one full `npm test` green, then a report. No push, merge, deploy or R2 write by workers. Stop and ask if a protected file (r2l-recorder.js, r2l-mic-check.js) would need to change, if Live mode would change, or if book content would be needed in the repo.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: USD 0 new (no new service, no audio upload, one small R2 read per homework request).
- Reuse survey:
  - ELSA Speak / Speechace (pronunciation apps and APIs): rejected. Paid per child, the voice goes to a third party, kids leave their link, and no tie to the book's voice or 💎.
  - RecordRTC (open-source recorder): rejected. Our R2LRecorder (unchanged) already handles the iPad, Realtek and permission problems on these kids' devices.
  - wavesurfer.js (waveform compare): rejected. The drawing needs a few simple bars, not a player.
  - Verdict: reuse R2LRecorder, the homework game loader/audio and the film screen; build only the mimic steps.
- Tradeoff watch:
  - SIGNAL: kids start Wake the Story but don't finish, or the mic step fails. QUERY: on day 2 and day 7 of the trial, the class board's 4th dot for Birds plus each kid's `games.L1_Jan_29.wake` (awake vs voiced, secs). THRESHOLD: fewer than half of the kids who opened it have every picture awake by day 7, or any kid has awake pictures but none voiced → stop and fix before any other story.
- Runtime bindings/secrets: no new env.X. Uses R2L_MEDIA and READ2LEAD_CODES, both confirmed in Production and Preview (2026-12-04; Production re-confirmed 2026-12-10). New R2 object osad/config/wake.json = the on/off switch; absent = off.
- State inventory: {switch off / on} × {pack approved / draft / none} × {0 / some / all pictures awake} × {all voiced / some skipped} × {week open / closed} × {paid / not} × {mic ok / denied / none / silent} × {normal browser / inside Zalo} × 360, 390, 768, 1024.
- Operational reality: release = Pages first, then the Worker, on his "Deploy to production" (base osad-homework-rc3), with the switch off. Elon then writes wake.json for L1_Jan_29. Off again = remove it (seconds, no release). Real iPhone/iPad and Android check by Phương before the class.
- Design self-verification: the 9 built screens vs the 9 approved drawings at 390 (s8 also at 360), plus s2/s5/s8 at 768 and 1024: match after the fix round (sky and ticks on s6/s7, side button on s4/s5, film buttons on s8). Pairs: `_ops/outbox/osad-mimic/review.html`.
- Founder handoff: review page + plain-language result given 2026-12-11; Phương: "deploy to production". Asked of him: the test class's board address, Birds given to that class, the phone test.
- Verified commit: 8199533 (live Pages and Worker 593a3415).
- Founder-operated surface check: pending. A real phone run on production (iPhone/iPad + Android), after the switch is on for the test class.

## Previous task — R2L-OSAD-HOMEWORK-PATH (released 2026-12-10; used in a live class the same night; founder surface check still open)

- Task ID: R2L-OSAD-HOMEWORK-PATH (One Story a Day Homework mode: the kid's weekly story path at home. Its 5 stations are Which picture?, Boss Battle, Fix the Story from memory, Say it like the book, and the R1 video. It adds bonus games, Bài nợ, the listen meter, 💎 once per game per story, a class board and a weekly assign window. Step 2 of the 2026-12-09 plan; it absorbs the paused R1)
- Status: active
- Status notes:
  - **2026-12-10: RELEASED on Phương's "deploy to production".** Pages @ fb10136 (origin/main f9aa62a..fb10136) + Worker 36dc714f @100% (candidate ~/work/r2l-candidates/osad-homework-rc1, manifest ded00930…) = same commit. Rollback = Worker 4244f9ec + Pages f9aa62a.
    - Phương: no homework given since 09/12, so no old-style task turns into Bài nợ.
    - **First week's stories (Phương 2026-12-10): L1 = L1_Jan_29 Birds + L1_Jan_30 A Proud Father; L2 = L2_Jan_05 Do Fish Breathe Water?** Their 3 videos + 2 new HARD game drafts are in R2 (sha-checked). Waiting: Phương approves the 2 drafts; his OK to swap Birds' approved questions for the hard set (`~/work/onestory-data/games/content/games-hard/L1_Jan_29.json`; approved copy backed up in `~/work/onestory-data/backup-approved/`).
    - **RULE for every other story:** R2 holds only those 3 story videos (osad/stories/*.mp4). Station 5's film flow needs the story video (prepareWatch → "Chưa có video cho bài này" = dead end), and an unapproved story has no listening either. Before he assigns a story: upload its video (USB `Videos/`, ~11 MB each, R2 write needs his OK). The assign window does not warn about a missing video (follow-up).
    - Pending: founder-operated check (test class + test kid, then iPad + Android).
  - 2026-12-10: built, reviewed, merged (local main ea70111).
    - Lanes: S c4348e6, UA 0f0c4d4, UB (merge cf248f6), and polish UA-2 ea70111. All are Buffet-approved and all lanes are closed via `company done`.
    - Full `npm test` 4538/4534/0 fail.
  - Pictures APPROVED 2026-12-09 ("all OK, go ahead"): `_ops/outbox/osad-homework/` (8 screens).
  - Spec: `_ops/specs/SPEC_R2L_OSAD_HOMEWORK_PATH.md`. §4 holds the contracts, §6 the lanes, §7 AC1–AC12, §9 the tradeoff watch.
  - Phương's answers (2026-12-09):
    - the listening goal is 20 a week for L1 and 10 for L2 (10 per story);
    - the kid sees at most the 2 latest Bài nợ;
    - games pay only while the week is open;
    - with unapproved questions, the kid gets the video and listening only.
- Owner: Elon (spec, pictures, integration, release). Builders: Mark (lane S, server) and Steve (lane UA kid screens, lane UB admin screens; two separate worktrees, disjoint files). Reviewer: Buffet.
- Source: the approved plan (`~/.claude/plans/sorted-petting-wreath-of-4651fa2e-6d1a-4145-9077-d72a19630b68.md`, Step 2); Phương's `story_games.html` (reference, outside the repo, no book content).
- Lane:
  - Mark (lane S): worktree `.claude/worktrees/mark-osad-hp`, branch claude-bg/mark-osad-hp.
  - Steve (lane UA): worktree `.claude/worktrees/steve-osad-hp-kid`, branch claude-bg/steve-osad-hp-kid.
  - Steve (lane UB): worktree `.claude/worktrees/steve-osad-hp-admin`, branch claude-bg/steve-osad-hp-admin.
  - All three are cut from local main via `company dispatch register … --create`. The UI lanes code against spec §4 with stubs. Integration order: S, then UA, then UB.
  - Why three in parallel: the files are disjoint and the contracts are fixed in the spec. UA, the game port, is the largest piece, and the admin screens don't wait on it.
- Starting commit: local main 57d5697 (origin/main f9aa62a = live Pages; +2 non-source CONTROL commits).
- Files owned: exactly as spec §6.
  - Mark (lane S):
    - New:
      - functions/lib/read2lead/osad-homework-play.mjs;
      - functions/api/read2lead-homework-week.js, read2lead-homework-pack.js, read2lead-homework-asset.js, read2lead-homework-play.js;
      - functions/api/admin/classes/[id]/osad-week.js, osad-board.js;
      - tests/read2lead-osad-homework-path.test.mjs, tests/read2lead-osad-homework-play.test.mjs, tests/admin-osad-week-board.test.mjs.
    - Edit:
      - functions/lib/read2lead/osad-homework.mjs;
      - functions/api/read2lead-osad-video.js, read2lead-homework-submit.js, read2lead-progress.js, read2lead-homework-log.js, _homework.js (export only);
      - functions/lib/read2lead/account-routes.mjs, account-service.mjs;
      - functions/api/admin/osad-games/[key]/asset/[name].js;
      - scripts/osad/prep-osad-games.mjs;
      - schemas/SCHEMA.md;
      - the existing tests tied to these.
  - Steve (lane UA):
    - New:
      - src/lib/osad-games/solo.mjs;
      - src/scripts/osad-homework-games.ts, src/scripts/osad-homework-say.ts;
      - src/styles/osad-homework.css;
      - tests/osad-homework-solo.test.mjs, tests/osad-homework-ui.test.mjs;
      - scripts/osad/homework-e2e.mjs.
    - Edit:
      - src/pages/read2lead/homework.astro, src/scripts/read2lead-homework.ts;
      - src/components/Read2LeadChildHome.astro, src/scripts/read2lead-child-home.ts;
      - the UI tests asserting homework_today;
      - additive exports only in src/lib/osad-games/engine.mjs and audio.mjs.
  - Steve (lane UB):
    - New: src/pages/admin/osad-board.astro, src/scripts/osad-board.ts, src/lib/osad-board-view.mjs, src/styles/osad-board.css, tests/osad-board-ui.test.mjs.
    - Edit: src/pages/admin/classes.astro (spec §5.2 only); tests/admin-classes.test.mjs if needed.
- Acceptance criteria: AC1–AC12 in spec §7.
  - AC1: week model.
  - AC2: Bài nợ.
  - AC3: pay once / week window (cross product, real progress state).
  - AC4: kid pack and assets (data.json only).
  - AC5: osad-week.
  - AC6: board.
  - AC7: surfaces (progress, log, celebration, parent).
  - AC8: kid UI with no dead ends (mic denied, game not ready, load failure).
  - AC9: games (template star rules, fair shuffles, e2e every game on NP=5 and NP≠5).
  - AC10: screens vs the approved pictures.
  - AC11: no protected or Live change, no book content, full npm test green.
  - AC12: S-2 follow-ups 1–3.
- Stop condition:
  - Per lane: a committed branch, targeted tests green, and one report.
  - No push, merge, deploy or R2/KV write by workers.
  - Stop and ask if:
    - a protected file would need to change;
    - Live mode behaviour would change;
    - the account gateway can't host a route as specified;
    - book content would be needed in the repo.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: USD 0 new.
  - Station 4 uses the browser's own speech recognition: no Whisper, no audio upload.
  - No new service.
  - A few KV writes per game event.
- Reuse survey:
  - Wayground / Quizizz homework mode (self-paced quizzes, power-ups): rejected. The book's voice and pictures would go to a third party, kids would need separate accounts and would leave their link, and there is no tie to 💎 or the filmed retell.
  - Blooket homework mode: rejected for the same reasons, and its game modes don't use the story audio.
  - H5P (open-source interactive content): rejected. It needs a separate host (WordPress, Moodle or Lumi), with no link to kid codes or 💎.
  - Web Speech API (built into Chrome/Safari) for station 4: adopted. It is free, on-device, and already wrapped by src/lib/shadowing-speech.mjs.
  - Google Classroom / Seesaw for the class board: rejected (see R1's survey: accounts, paid seats, no 💎).
  - Verdict: reuse Phương's own story_games.html (the solo games), our R1 video flow and records, and the Live-mode engine.
- Tradeoff watch:
  - 1) **Game 💎 crowd out his marks.** Signal: game pay exceeds his video marks. Query: per week, the sum of games `paid` for the week's stories vs the sum of video `mark.diamonds` (board data), read by Elon each Monday for the first 4 weeks. Threshold: the class's game 💎 more than 2× his video 💎 for 2 weeks running → tell Phương.
  - 2) **On-device speech is weak on kids' voices.** Signal: station 4 is mostly skipped. Query: `games[story].say.tap` vs the sentence count. Threshold: over half of the kids skip at least half the sentences for 2 weeks → review station 4.
  - 3) **Too little listening.** Signal: low listen counts. Query: the board's 🎧 column (median per class per week). Threshold: median under 5 for 2 weeks → tell Phương.
  - 4) **Ghost Words word timing** (difflib not ported). Signal: the highlight is visibly off a word. Query: Steve's e2e PNGs on the 3 real packs, plus Phương's reports. Threshold: any visible miss on a real pack → port the alignment.
- Runtime bindings/secrets: no new env.X. Uses R2L_MEDIA (confirmed in Production AND Preview on 2026-12-04) and READ2LEAD_CODES (the same).
- State inventory:
  - Kid: {no class / week with 1 or 2 stories / no stories this week} × {Bài nợ 0 / 1 / 2 / 3+} × {pack approved / draft only / none} × {station locked / open / tried / passed} × {week open / closed} × {mic ok / denied / unsupported} × {network ok / load fails} × {localStorage ok / throws} × 390 / 768 / 1024 × {December night / daytime}.
  - Admin: {week with 1 / 2 stories / none} × {past / current / next week} × {story with / without submissions on re-save} × 1280.
- Operational reality:
  - Games exist only for stories with an approved pack. Only 3 packs exist today (L1_Jan_29 approved; L1_Jan_28 and L1_Feb_04 drafts).
  - Each future homework story needs a prep run (an LLM draft, his OK for upload) and his approval, or kids get the video and listening only.
  - The release is Pages + Worker from the same commit, on his "Deploy to production" (base ~/work/r2l-candidates/osad-games-rc1). It also switches on R1's video flow.
  - Rollback: Worker 4244f9ec + Pages f9aa62a.
- Design self-verification:
  - **What was rendered:** Steve rendered the built dist in real Chrome (`scripts/osad/homework-e2e.mjs --shots`, APIs route-intercepted, the real NP=5 pack read at run time) against `_ops/outbox/osad-homework/shots/`. The PNGs are in `_ops/outbox/osad-homework/built/`:
    - kid home 390 (+ December night);
    - week 390 / 768 / 1024;
    - path 390 / 768 / 1024, plus the game-not-ready state;
    - every game's start card and in-play screen at 390;
    - win 390;
    - say 390, plus microphone denied;
    - admin board 1280 / 1024 / empty, assign 1280, classes 1280.
  - **What Elon checked by eye:**
    - home, path, game, win, board and assign against the pictures;
    - fix, ghost-start and boss at 390 after the UA-2 clipping fix.
  - **What Buffet spot-checked:** path, say-micdenied, path-notready, board and assign.
  - **Verdict:** match, with these accepted differences (Addendum UA-1/UA-2):
    - the path shows the week's listen count, not a per-story count;
    - a timer bar in timed games;
    - "Đã lưu điểm" on the 💎 popup;
    - "Câu tiếp" disabled before the first try;
    - the boss and fix counters sit on a second HUD row at 390;
    - native week selects;
    - the mock annotations are not built.
  - **Still pending:** a re-check on the deployed release (rule 20; Phương drives it, because Elon has no admin password).
- Founder handoff:
  - **Review page:** `_ops/outbox/osad-homework/review.html` (approved vs built side by side, every game at 390, the no-dead-end states).
  - **The asks:**
    1. "Deploy to production".
    2. Has any class been given an old-style "Truyện video" homework since 09/12? Those kids would see it as Bài nợ.
    3. Which stories go in the first homework week (for pack prep)?
  - **What only he can check after the release:** assign a real week, the QA code plays and films, and the iPad + Android test.
- Verified commit: fb10136 (origin/main = Pages). Worker version 36dc714f @100% is built from the same commit. Production probes 2026-12-10: public pages 200, admin pages and APIs 401 without login, kid APIs answer code_missing JSON, every changed _astro asset 200. NOT yet checked: a logged-in kid page on production.
- Founder-operated surface check: pending. Phương assigns a real week on /admin/osad-board, and the QA kid code plays and films (spec §8.3). Needs the story video in R2 first.

## Previous task — R2L-OSAD-GAMES (complete)

- Task ID: R2L-OSAD-GAMES (One Story a Day story games. Step 0: story game packs, prepared on this PC and approved by Phương in admin. Step 1: Live mode, a team game on the class TV behind the admin password. Step 2, Homework mode, is task R2L-OSAD-HOMEWORK-PATH: planned alongside, built after Live mode is in use)
- Status: complete
- Status notes:
  - **COMPLETE 2026-12-09.** Released (Pages f9aa62a + Worker 4244f9ec). Phương taught "What Do Birds Eat?" with Live mode in a real class: "class went fine, no freeze, sound worked".
  - Plan APPROVED by Phương 2026-12-09 (~/.claude/plans/sorted-petting-wreath-of-4651fa2e-6d1a-4145-9077-d72a19630b68.md).
  - Pictures APPROVED 2026-12-09 ("yes all 4 are right, go ahead"): `_ops/outbox/osad-games/`.
  - Spec: `_ops/specs/SPEC_R2L_OSAD_GAMES.md`. §3 holds the contracts, §4 the lanes and files, §6 the acceptance criteria.
  - Dispatched 2026-12-09.
  - BOTH LANES MERGED into local main 7bd15b9 (not pushed); 0 lanes open.
    - Lane S: Buffet approve; addenda S-1 and S-2.
    - Lane U: Buffet reject, fix U-1, approve.
  - Packs: the 3 ready stories are in R2 (L1_Jan_29 approved; L1_Jan_28 and L1_Feb_04 are drafts waiting for his approval whenever he likes).
  - Next big step (not started; needs its own pictures and plan approval): Homework mode, task R2L-OSAD-HOMEWORK-PATH. Carry the addendum S-2 follow-ups.
- Owner: Elon (spec, pictures, prep-tool runs, integration). Builders: Mark (prep script, pack storage, approval API) and Steve (Live screens, approval page). Reviewer: Buffet.
- Source:
  - the handoffs `HANDOFF_ONESTORY_HOMEWORK_2026-11-27.md` and `HANDOFF_ONESTORY_HOMEWORK_ADDENDUM_GAMES_2026-12-08.md` (repo root, listed in .git/info/exclude);
  - the games pack in `~/work/onestory-data/games/`. Its `code/` is the template and builder. Its `content/` holds book text and never goes in the repo.
- Phương's decisions (2026-12-09):
  - Two separate modes, Live (class) and Homework (home), with one goal: hear the story many times, understand it, and produce the language later.
  - Level 1 gets 2 stories a week, Level 2 gets 1. A story opens Monday and closes Sunday. One video per story.
  - A missed video comes back as "Bài nợ" until it is filmed. The video is open from the start.
  - Homework games pay once per game per story: 10💎 at the first 2★, +5💎 at the first 3★, at most 45💎 per story from the 3 main games.
  - Live mode pays nothing; he gives 💎 by hand.
  - Packs are prepared on this PC. He approves the questions before kids see them.
  - Build Live mode first. R1 (the video) does NOT launch alone: it launches inside Homework mode.
- Supersedes: the R2 "story week" addendum in SPEC_R2L_HOMEWORK_V2.md. Minny's spoken questions and the retell ×3 are dropped for now.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: LLM drafts of at most USD 0.05 per story (≈ USD 0.65/month); storage ≈ 1.3 MB per story; no new service.
- Reuse survey:
  - Baamboozle (a live team quiz on one shared screen): rejected as a base. The free plan is limited to one mode, the book's voice and pictures would have to go to a third party, and it has no story-audio rounds. Phương may keep using it in class as it is.
  - Blooket (solo and homework game modes): rejected. Kids would leave their link, the book content would be uploaded to a third party, there is no filmed retell, and there is no 💎 tie-in.
  - Wayground / Quizizz (self-paced homework, power-ups, audio questions): rejected for the same reasons, plus separate accounts and reports.
  - H5P (open-source interactive content: sequencing, quizzes): rejected. It needs a separate host (WordPress, Moodle or Lumi), has no team scoreboard, and has no tie to kid links or 💎.
  - Verdict: reuse Phương's own `story_games.html` (played in class 08/12) as the shared engine.
- Waiting on Phương: nothing for this task. Optional: approve the L1_Jan_28 and L1_Feb_04 drafts on /admin/osad-games; name the next stories to prepare.
- Lane:
  - Mark (lane S, server and prep tool): worktree `.claude/worktrees/mark-osad-games`, branch claude-bg/mark-osad-games.
  - Steve (lane U, Live and approval screens): worktree `.claude/worktrees/steve-osad-live`, branch claude-bg/steve-osad-live.
  - Both are cut from local main via `company dispatch register … --create`, with disjoint files.
  - Steve codes against the §3.3 contract with stubs. Integration order: S first, then U.
  - Why two workers in parallel: the files are disjoint and the contract is fixed in the spec, so the lanes don't wait on each other. The same shape as R1's lanes S/U.
- Starting commit: local main e28d9f1 (not pushed; origin/main aad2a63 = live v111 Pages).
- Files owned: exactly as spec §4.
  - Mark (lane S):
    - functions/lib/read2lead/osad-games.mjs;
    - functions/api/admin/osad-games.js;
    - functions/api/admin/osad-games/[key].js;
    - functions/api/admin/osad-games/[key]/approve.js;
    - functions/api/admin/osad-games/[key]/asset/[name].js;
    - scripts/osad/prep-osad-games.mjs;
    - tests/osad-games-pack.test.mjs, tests/osad-games-admin-api.test.mjs, tests/osad-games-prep.test.mjs, tests/fixtures/osad-games/*;
    - EDIT functions/lib/read2lead/account-routes.mjs, schemas/SCHEMA.md, and tests/read2lead-account-host-routes.test.mjs (only if the route tests require it).
    - Addendum S-1: EDIT functions/lib/read2lead/account-service.mjs (the media-read wrapper gets list(), read-only) plus its covering test.
  - Steve (lane U):
    - src/pages/admin/live.astro, src/pages/admin/osad-games.astro;
    - src/lib/osad-games/engine.mjs, src/lib/osad-games/audio.mjs;
    - src/scripts/osad-live.ts, src/scripts/osad-games-admin.ts;
    - src/styles/osad-live.css, src/styles/osad-games-admin.css;
    - tests/osad-games-engine.test.mjs, tests/osad-games-ui.test.mjs;
    - scripts/osad/live-e2e.mjs (the AC6 run, launched by hand);
    - EDIT src/pages/admin/index.astro.
- Acceptance criteria: AC1–AC10 in spec §6.
  - AC1: validator rules.
  - AC2: admin API.
  - AC3: route table registered.
  - AC4: prep tool pure parts and dry-run safety.
  - AC5: engine maths.
  - AC6: Live end-to-end with MUTE, offline after Start, reload restore.
  - AC7: approval page.
  - AC8: screens vs approved pictures at 1280×720 / 1920×1080 / 1024×768 and admin 1280 / 768.
  - AC9: nothing kid-facing changed, protected files untouched, full npm test green.
  - AC10: no book content in the repo.
- Stop condition:
  - Per lane: a committed branch, targeted tests green, and one report.
  - No push, merge, deploy or R2 write by workers (`--apply` is Elon-only after Phương's OK, rule 32).
  - Stop and ask if:
    - a protected or kid-facing file would need to change;
    - the gateway media-write contract doesn't fit (spec §3.3);
    - book content would be needed in the repo.
- Runtime bindings/secrets:
  - No new env.X in functions/. Uses R2L_MEDIA (confirmed in Production AND Preview on 2026-12-04).
  - The prep tool (a local script, not a function) reads OPENROUTER_API_KEY from Elon's shell at run time.
  - At release: update the route-table pin R2L_ACCOUNT_ROLLOUT_SHA256 per docs/R2L_WORKER_RELEASE.md.
- State inventory:
  - Live: {story with NP=5 / NP≠5} × {surprises on / off} × {timer on / off} × {2 / 3 / 4 teams} × {network ok / lost after Start} × {reload mid-round} × {sessionStorage ok / throws} × 1280×720 / 1920×1080 / 1024×768.
  - Approval: {none / draft / approved} × {valid / invalid edit} × {8–12 questions} × 1280 / 768.
- Operational reality:
  - Packs exist only after Phương's USB copy and an Elon-run prep with his OK.
  - The admin pages need a Pages + Worker release on his "Deploy to production". That release also carries R1 (dormant) and CODEX-P2.
  - Rollback (after the 2026-12-09 release): Worker 1e7dd7d6 + Pages 89102d40 (= v111).
- Tradeoff watch:
  - 1) **Draft quality.** Signal: Phương rewrites many drafted questions. Query: changed quiz/fix items between draft.json and data.json per story, counted by Elon after each approval batch. Threshold: more than 4 of 12 questions changed on 3 stories in a row → revise the prompt before the next batch.
  - 2) **Storage.** Signal: the R2 bucket growing. Query: Cloudflare R2 bucket size (`wrangler r2 bucket info` or the dashboard) at each pack upload. Threshold: 6 GB → tell Phương.
  - 3) **Class reliability.** Signal: a freeze or silent round in a real class. Query: Elon asks Phương after each of the first 3 Live classes. Threshold: any freeze or silent round → a fix before the next class.
     - Class 1 (2026-12-09, "What Do Birds Eat?"): OK — "class went fine, no freeze, sound worked". Still ask after classes 2 and 3.
- Design self-verification:
  - **What Steve rendered:** the built dist in real Chrome via `scripts/osad/live-e2e.mjs --shots`, against the approved pictures `_ops/outbox/osad-games/shots/`. That is 27 PNGs in `_ops/outbox/osad-games/built/`:
    - Live setup, listen, tiles, fix, echo, retell and end at 1280×720, 1920×1080 and 1024×768;
    - admin at 1280×800 and 768;
    - rounds 2 and 6 at NP 4 and NP 6, 1280×720.
  - **What Elon checked by eye:** the whole screen for listen 1920, tiles 1920, echo 1280 and retell 1280. Buffet spot-checked r2-np6 and r6-np4.
  - **Verdict:** match, with these accepted differences:
    - an "← Admin" link;
    - real form controls instead of the mock's pills;
    - "Hoàn tác" instead of "Soạn lại câu này" (spec deviation);
    - surprise tiles reveal their label only when used;
    - the Echo, and round 2 at NP 6, control rows wrap to 2 lines at 1280 (cosmetic);
    - Fredoka was blocked in the test run (fallback font in the PNGs).
  - **Deployed check (rule 20):** Elon cannot open /admin on production (no admin password, 401). Instead Phương drove both deployed screens on felixbuilderhub.com: the approval page (approved L1_Jan_29) and Live mode in a real class on 2026-12-09, with no layout, freeze or sound problem reported.
- Founder handoff:
  - **Release.** RELEASED 2026-12-09 on Phương's "I need that live site now" (teaching What Do Birds Eat? today).
  - **What he was given:**
    - 2-step instructions: approve Birds on /admin/osad-games, then run /admin/live (F11, keys);
    - the claude.ai Jan 29 page as backup;
    - a note that R1 is live but dormant, and that the library-default change is visible.
  - **After-class report (class 1, 2026-12-09):** "class went fine, no freeze, sound worked". The same question is asked after classes 2 and 3 (tradeoff watch 3).
- Verified commit: f9aa62a (origin/main = Pages deployment of f9aa62a). Worker version 4244f9ec @100% is built from the same commit (candidate ~/work/r2l-candidates/osad-games-rc1, manifest 764231c2…).
- Founder-operated surface check: PASS on production, 2026-12-09.
  - Phương: "approved, live mode works".
  - The approve round-trip (POST approve → data.json) and Live mode with the real "What Do Birds Eat?" pack were driven by Phương on felixbuilderhub.com.
  - Real class 2026-12-09: "class went fine, no freeze, sound worked".

## Paused task — R2L-HOMEWORK-V2-R1 (built and reviewed; launches inside Homework mode, R2L-OSAD-HOMEWORK-PATH)

- Task ID: R2L-HOMEWORK-V2-R1 (homework v2 release 1: no automatic 20💎; redo until marked; Phương marks each video with 💎 and a note; per-class assignment history and a weekly log for kid, parent and admin; one-time "Thầy Felix đã chấm bài!" celebration; library opens on today's story plus one book)
- Status: active
- Owner: Elon (Lead; spec, contracts, integration, picture check). Builders: Mark (lane S, server) and Steve (lane U, screens). Reviewer: Buffet. Approved by Phương 2026-12-05 (plan via plan mode; pictures: "yes, all 5 are right", keep the 3 quick notes, use his homepage photo).
- Lane:
  - Mark: worktree `.claude/worktrees/mark-hw2-server`, branch claude-bg/mark-hw2-server.
  - Steve: worktree `.claude/worktrees/steve-hw2-ui`, branch claude-bg/steve-hw2-ui.
  - Both are cut from local main via `company dispatch register … --create`, with disjoint files. Integration order: S first, then U on top.
- Starting commit: local main a0308f1 (not pushed; origin/main aad2a63 = live v111 Pages).
- Spec: _ops/specs/SPEC_R2L_HOMEWORK_V2.md. §3 holds the contracts, §4 the lanes and files, §5 the screens, §6 the acceptance criteria. Design of record: _ops/outbox/homework-v2/mocks/*.html (approved 2026-12-05).
- Files owned: exactly as spec §4.
  - Mark (lane S): functions/lib/read2lead/osad-homework.mjs; functions/api/read2lead-homework-submit.js; functions/api/read2lead-progress.js (homework card fields only); functions/api/admin/classes/[id]/homework.js; functions/api/admin/classes/[id]/osad-submissions.js; new functions/api/admin/classes/[id]/osad-grade.js; new functions/api/read2lead-homework-log.js; functions/lib/read2lead/account-routes.mjs; tests/read2lead-osad-homework.test.mjs; new tests/read2lead-homework-v2.test.mjs; any existing test that asserted the 20💎.
  - Steve (lane U): src/pages/read2lead/homework.astro; src/scripts/read2lead-homework.ts; src/components/Read2LeadChildHome.astro; src/scripts/read2lead-child-home.ts; src/pages/ho-so/ho-so-parent-view.ts (+ ho-so.css); src/pages/admin/classes.astro; src/pages/read2lead/library.html; src/scripts/read2lead-book-library.mjs; new tests/read2lead-homework-v2-ui.test.mjs; updates to tests/read2lead-book-library.test.mjs, tests/admin-classes.test.mjs and tests/r2l-homework.test.mjs.
- Acceptance criteria: AC1–AC10 in spec §6.
  - AC1: no auto pay.
  - AC2: replace before or after a mark.
  - AC3: grade pays only the delta, idempotent, with limits and class checks.
  - AC4: assignment history, missed weeks, late joiners.
  - AC5: surface (rule 31).
  - AC6: cross product (rule 30).
  - AC7: screens vs mocks at 390/1280.
  - AC8: celebration once, no dead end.
  - AC9: library default.
  - AC10: full npm test green, no protected file changed.
- Stop condition: per lane, a committed branch plus targeted tests plus one full `npm test` green, then a report. No push, merge or deploy without Elon. Production needs Phương's "Deploy to production". R2 catalogue/video uploads need his OK.
- Cost ceiling: Claude team (Max plan, not metered); runtime USD 0 new (no new service; storage stays under the free tier, watched below).
- Reuse survey:
  - Google Classroom (assignments + grading + private comments): rejected. 6–12-year-olds have no Google accounts; kids already have permanent magic links; marks must pay Read2Lead diamonds.
  - Seesaw (kid video portfolios + teacher feedback): rejected. Paid per class, a separate login and app for parents, no diamond tie-in.
  - Moodle assignment module (open source): rejected. A separate PHP server plus accounts, far heavier than 2 endpoints, no fit with the Worker/SQL account store.
  - Flip (Microsoft video responses): no fit, the service was shut down in 2024.
  - Verdict: custom, built on our own live pieces (osad-homework records, `rewardStudent`, the parent portfolio pattern).
- State inventory:
  - Kid: {no class / todo / submitted / replaced / marked / re-marked lower / missed weeks / joined the class late} × {1–24 Dec door day / after season} × {localStorage ok / throws} × 390/768/1024/1280.
  - Admin marking: {phone / computer} × {unmarked / marked / not submitted} × {quick button / Số khác / chip note}.
  - Library: {first visit / returning}.
- Operational reality:
  - Ships only with the next Worker release (base ~/work/r2l-candidates/xmas-rc6; the library page is a Worker asset). Pages and Worker stay on the same commit.
  - Homework stays effectively off until Phương's chosen stories are uploaded (`build-osad-catalogue.mjs --apply`, his OK) and he sets a week.
  - Rollback: Worker fb53cb18 + Pages 44c1b9ee (= v111).
- Tradeoff watch:
  - 1) **Storage** (keep every video). Signal: R2 bucket felixbuilderhub-read2lead nearing the free 10 GB. Query: Cloudflare R2 bucket size (dashboard or `wrangler r2 bucket info`), checked at every release and monthly. Threshold: 6 GB → tell Phương.
  - 2) **Marking backlog** (diamonds wait for Phương). Signal: videos waiting. Query: osad-submissions rows with `mark` null and `submitted_at` older than 7 days. Threshold: more than 10 → remind Phương.
  - 3) **Kids stop submitting** without the instant 20💎. Signal: falling submissions. Query: submitted ÷ codes per assignment (`osad_assign:{CLASS}` vs `osad_hw:*`). Threshold: under 50% for 2 weeks running → report to Phương.
- Runtime bindings/secrets: no new env.X. Uses R2L_MEDIA and READ2LEAD_CODES, already confirmed in Production AND Preview on 2026-12-04 (see the XMAS block).
- Design self-verification:
  - Steve rendered a local `astro build` of e28d9f1's screens, with the §3 API responses stubbed, in real Chrome via Playwright. He re-shot every state at the final lane tip f220188 and viewed each one; e28d9f1 changed no default layout.
  - States: kid submitted / marked / todo / log-failed (390), kid 768/1280, home 390, celebration 390/1280, parent 390, admin 390/1024/1280, library 390/1280.
  - PNGs: _ops/outbox/homework-v2/built/*.png.
  - Elon compared them against the approved mocks (_ops/outbox/homework-v2/shots/), checking home, kid homework, celebration and admin 390 by eye. Buffet spot-checked admin 1280.
  - Verdict: match, with these accepted differences:
    - December shows the Christmas night look instead of the daytime sky;
    - the home "submitted" state keeps v111's green block (the approved caption: only the text changes);
    - library "Đã nghe" pills and parent video durations are dropped (no data);
    - admin adds a "Tuần" week picker and native video controls.
  - Still pending: a re-check on the deployed release (rule 20).
- Founder handoff: review page _ops/outbox/homework-v2/review-r1.html (approved vs built, side by side; what is done; what only he can check: a real phone camera upload on mobile data and marking on his phone). Three asks:
  1. the first week's stories plus their videos by USB;
  2. "Deploy to production";
  3. the phone test on Android + iPhone, then set the first real week.
- Verified commit: e28d9f1e78a03983dc62a4ce5b2545bee21749d7 (local main; Buffet ledger approve for lane S tip 2d4a5c1 and lane U tip e28d9f1). Not on origin yet: it rides with the release.
- Founder-operated surface check: pending. Phương drives the marking screen on production with the QA class (rule 26), as part of his phone test.

## Previous task — R2L-CODEX-P2 (complete)

- Task ID: R2L-CODEX-P2 (dev tooling only: the release rehearsal's default synthetic-fixture path and the release doc stop pointing into the retired ~/Documents/Codex folder; Codex workshop retirement Phase 2 step 2)
- Status: complete
- Owner: Elon (Lead); builder Mark; reviewer Buffet. Approved by Phương 2026-12-04 (Codex retirement plan, Phase 2) and re-confirmed 2026-12-05 ("Yes, start it now").
- Lane: one background worker in the named worktree `.claude/worktrees/mark-codex-p2` (branch claude-bg/mark-codex-p2, cut from local main aad2a63 via `company dispatch register … --create`).
- Starting commit: aad2a63 (main = origin/main = live v111)
- Spec: the synthetic fixture (rehearsal-v90-fixture.mjs + sibling candidate-v90-inactive/ + sky-release-proof.json) now lives at ~/work/r2l-workshop/rehearsal-fixture-v90/ (moved 2026-12-04, hard-linked). scripts/r2l-release/rehearse.mjs:38-39 still defaults to /home/felixbuilderhub/Documents/Codex/…/rehearsal-v90-fixture.mjs, which resolves only through a leftover shortcut folder. Repoint the default to path.join(os.homedir(), 'work', 'r2l-workshop', 'rehearsal-fixture-v90', 'rehearsal-v90-fixture.mjs') (keep `--fixture` override), fix the header comment (:12-14), and update docs/R2L_WORKER_RELEASE.md (:71 historical first-release base — mark as historical/deleted 2026-12-04; :106-108 known dependency → new folder; :199-204 hard-links note → the Codex folder is gone, the live base is ~/work/r2l-candidates/<live> plus ~/work/r2l-releases/). After merge, Elon removes the ~/Documents/Codex shortcut and re-runs the rehearsal tests.
- Files owned: Mark — scripts/r2l-release/rehearse.mjs; docs/R2L_WORKER_RELEASE.md.
- Acceptance criteria:
  - T1: `grep -rn "Documents/Codex"` over scripts/, tests/, docs/R2L_WORKER_RELEASE.md returns nothing except clearly-historical wording in the doc.
  - T2: tests/r2l-rehearsal-routing.test.mjs PASS with the NEW default (no `--fixture` flag), not skipped.
  - T3: after Elon removes ~/Documents/Codex, T2 still PASSES (proves nothing reaches the old path).
  - T4: one full `npm test` 0 fail (Buffet's run at review).
- Stop condition: committed branch, targeted test green, report. No push or merge without Elon; nothing shipped (dev tool only — it rides along with the next release).
- Cost ceiling: Claude Sonnet background worker — Max plan usage, not metered; runtime USD 0.
- Reuse survey: N/A — a path-constant and doc correction in our own release tool; the existing fixture is REUSED as-is from its new folder and nothing new is built (no external candidate is applicable).
- State inventory: default path (no flag) vs `--fixture` override; shortcut present vs removed.
- Operational reality: affects only local rehearsals on this PC; production untouched.
- Tradeoff watch: N/A — no shortcut taken; removes a dependency on a folder that is being deleted.
- Runtime bindings/secrets: N/A — no new env.X.
- Design self-verification: N/A — non-visual dev tooling.
- Founder handoff: plain-language report in chat 2026-12-05: "the release test now uses the test data's new folder; the last Codex shortcut is deleted; nothing kids see changed; it ships with the next release". No decision was needed; the step had been approved 2026-12-04 and re-confirmed 2026-12-05.
- Verified commit: a0308f12f5141113f6d99014ace488a297a7b759 (Buffet review ledger tip-a0308f1… approve)
- Release state: `company merge` fast-forward → local main a0308f1, NOT pushed. It rides with the next release, so the Pages commit stays equal to the Worker candidate commit. Only scripts/r2l-release/rehearse.mjs and docs/ changed.
- Founder-operated surface check: N/A — no founder-operated surface touched.

## Acceptance criteria reconciliation

- R2L-OSAD-HOMEWORK-PATH (all lanes merged into local main ea70111 on 2026-12-10; release pending Phương's "Deploy to production"):
  - AC1: PASS. The week model has pure tests, including the Sunday 23:59 / Monday 00:00 VN boundary, legacy entries and next week hidden. Buffet's probes confirmed it on progress, week and log.
  - AC2: PASS. The kid sees at most 2 owed; `owed_total` counts all; submit and video are accepted for hidden owed and past tasks; another kid's or another class's task → 403.
  - AC3: PASS. Pay once (+10 / +5), replay 0, say/bonus 0, a closed week 0, a re-assign 0. Cross-product tested on the real progress state, and the concurrency test bites (Buffet removed the serialization and saw it fail).
  - AC4: PASS. data.json only (draft never served, even when data is invalid); assets by list; traversal names → 400.
  - AC5: PASS. osad-week validation, range, upsert keeping task ids, and kept for submitted stories.
  - AC6: PASS. The board states share the kid view's function; `missed` text comes from data.json only; `passed_all` is pinned (UA-2).
  - AC7: PASS. homework_week on progress; log statuses across several stories; the celebration on latest_mark; the parent log renders. Contract tests feed real lane S output into the UI renderers (UA-1).
  - AC8: PASS. The e2e runs with the preconditions DENIED (no SpeechRecognition, mic denied, pack 404, asset failure, play failure, reload) and the kid always has a way forward.
  - AC9: PASS. The star rules match story_games.html line by line; no Math.random; Buffet's seed probe shows uniform answer slots; e2e 44/44 on the real NP=5 pack and the NP=4 fixture.
  - AC10: PASS on the local render (see Design self-verification). The deployed re-check is pending (rule 20).
  - AC11: PASS. No protected or functions/** edits by the UI lanes; Live engine/audio changes are additive only, and the Live tests are green; 0 book-sentence hits (book titles are replaced by made-up stubs); full `npm test` on the merged code 4538 / 4534 / 0 fail / 4 skip (UA-2 tip; 4532/0 fail on cf248f6).
  - AC12: PASS. List-based existence checks; `mediaReadBinding` exported and behaviour-tested; prep `--apply` refuses an existing data.json unless `--replace-approved` (it fails closed when wrangler is absent; the real lookup is not run, because it needs credentials).
  - Review history:
    - S: approve (42/44 mutants killed; the survivor was pinned in UA-2).
    - UA: approve.
    - UB: approve.
    - UB-1, UA-1 and UA-2 follow-ups: approve.
  - Release note: an osad-week POST drops history entries that lack a usable week or a codes list (Buffet S-N3).

## Previous acceptance reconciliation — R2L-OSAD-GAMES

- R2L-OSAD-GAMES (both lanes merged 2026-12-09; released the same day as Pages f9aa62a + Worker 4244f9ec; class 1 OK):
  - AC1: PASS. Every validator rule has a failing and a passing test (tests/osad-games-pack.test.mjs); made-up fixtures.
  - AC2: PASS. The list, detail, approve and asset contracts are tested. Buffet's probes confirmed:
    - approve can't change anything but quiz and fix;
    - an invalid body writes nothing;
    - a draft-only pack with a missing asset gives the Vietnamese 404;
    - traversal → 400.
  - AC3: PASS. The 4 routes are in account-routes.mjs. The list route works through the REAL gateway (addendum S-1: media-read wrapper get + list). The middleware refuses unauthenticated access.
  - AC4: PASS. Path mapping, timing maths and auto_chunks parity, dry-run safety, and data.json never in the put plan. Known non-port: `wordTimes` (addendum S-2 follow-up).
  - AC5: PASS. The engine maths, plus fair hashed shuffles (addendum U-1: 3,000-seed test; Buffet's probe gave slots 25/25/25/25%, all-12-same 0%).
  - AC6: PASS. Real-Chrome e2e, 14/14: offline after Start, reload restore, sessionStorage throwing, NP 4/6 with surprises off.
  - AC7: PASS. The approval page tests include Hoàn tác restoring the loaded row after deletions (round-1 bug fixed).
  - AC8: PASS on the local render (see Design self-verification). On the deployed release, Phương used both screens in a real class with no problem (Elon has no production admin password).
  - AC9: PASS. No kid-facing or protected file in either lane. Full `npm test` on 7bd15b9: 4419 / 4415 pass / 0 fail / 4 skip.
  - AC10: PASS. Buffet's scripted corpus checks on both lanes found 0 sentence or item matches; no media committed.
  - Review history: lane S approved first time. Lane U was REJECTED in round 1 (the quiz answer order leaked: about 25% of games put all 12 answers in one slot; Hoàn tác used a draft index), fixed per addendum U-1, and approved in round 2.

## Paused acceptance reconciliation — R2L-HOMEWORK-V2-R1

- R2L-HOMEWORK-V2-R1 (built and reviewed 2026-12-05; release pending):
  - AC1: PASS. A first submit pays 0 and leaves the balance unchanged (tests/read2lead-homework-v2.test.mjs). Buffet's whole-repo grep found no pay path, and "+20 kim" is absent from src/.
  - AC2: PASS.
    - Replace before the mark: swap, old object deleted after the save, no door.
    - Replace after the mark → 409.
    - Marked between the pre-check and the save → 409, with rollback (race test).
    - Without `replace`: replay.
  - AC3: PASS. Delta pay through the real rewardStudent (re-save 0, 20→30 +10, a lower mark floored), limits, not_in_class 403, unknown sub 404. Non-blocking: on the plain-KV path a grade has no lock of its own; the gateway serializes it and the UI disables Save in flight.
  - AC4: PASS. A re-save merges codes; a missed week; a late joiner doesn't see older weeks; the old payload shape doesn't crash (Buffet probe).
  - AC5: PASS. Real log handler plus real homeworkTodayFor (lane S). Real renderParentView wiring test (lane U; mutation-checked by Buffet).
  - AC6: PASS. Cross product replace × marked × door day × not in class (test at line ~480).
  - AC7: PASS. Local render vs the mocks, see Design self-verification. A re-check on the deployed release is still due (rule 20).
  - AC8: PASS. Celebration once per sub_id+marked_at, again after a changed mark; close works when localStorage throws (hand-rolled DOM test).
  - AC9: PASS. Library first visit = Bộ 1 · Quyển 1, returning = last book, chip switch (tests). The finish-listening code is untouched.
  - AC10: PASS. Buffet's full `npm test` on e28d9f1: 4299 / 4295 pass / 0 fail / 4 skip. No protected file changed.
  - Review history: lane U round 1 was REJECTED by Buffet. The parent weekly-task call had been swallowed into a comment; all tests were green and couldn't see it. Fixed, a real-path test added, approved in round 2.
  - Files-owned additions accepted at review: src/styles/read2lead-homework.css and tests/r2l-xmas-offseason.test.mjs (Steve).

## Previous acceptance reconciliation — R2L-CODEX-P2

- T1: PASS. `grep -rn "Documents/Codex" scripts tests docs/R2L_WORKER_RELEASE.md` → one hit, docs/R2L_WORKER_RELEASE.md:71, labelled "history only; that Codex folder was deleted on 2026-12-04" (Buffet; main had 4 hits).
- T2: PASS. `node --test tests/r2l-rehearsal-routing.test.mjs` with the new default → 5 tests / 3 pass / 0 fail / 2 skipped. The 2 skips need candidate xmas-rc2-pages, deleted 2026-12-05 on Phương's OK. They cover candidate-added page routing, which this change does not touch; that routing is exercised by the xmas-rc6 smoke ("serving candidate-added pages: /read2lead/homework").
- T3: PASS. Buffet ran strace on the xmas-rc6 rehearsal: 0 file accesses under ~/Documents, 1463 under ~/work/r2l-workshop/rehearsal-fixture-v90. Then Elon deleted ~/Documents/Codex (a README plus a symlink chain) and re-ran from main a0308f1: routing test 3/0 fail/2 skip; `rehearse.mjs --candidate ~/work/r2l-candidates/xmas-rc6` → "PASS rehearsal: smoke ok, 4 _astro assets byte-identical to candidate, outbound attempts=0".
- T4: PASS. Buffet's full `npm test` on a0308f1 → 4258 tests / 4254 pass / 0 fail / 4 skipped.
- Side note (not a criterion): xmas-rc6's UPLOAD-MANIFEST.json and its __private/package.json `evidence_ref` fields still name old Codex paths. They are historical records, dangling since the 2026-12-04 quarantine delete. Nothing reads them as files: `grep` over scripts/r2l-release/ and functions/ finds no reader of UPLOAD-MANIFEST, and `evidence_ref` is validated as text only (publisher-contract.mjs:36).

## Paused task — R2L-XMAS-OSAD (homework part dormant until the homework-v2 plan)

- Task ID: R2L-XMAS-OSAD (One Story a Day homework first; old StoryWeaver books hidden; library listening counts; Christmas look + 24-door countdown, 1 Dec–1 Jan)
- Status: active — Part 1 RELEASED 2026-12-04 (v111: Christmas look, countdown, OSAD library, old books retired); homework part dormant until the homework-v2 plan.
  - Plan approved: Phương "let's start the work", 2026-11-28.
  - Release approved: Phương 2026-12-04 "keep, keep, deploy to production" (A: library button stays after the reader + audio; B: rank card + leaderboard stay on the Christmas home).
  - The daily story = his homework (his answer, 2026-11-28).
- Owner: Elon (Lead; spec, contracts, Christmas pictures, integration). Builders: Mark ×2 (lane B books/library/countdown server; lane H homework Step 1 server + admin) and Steve (lane U kid screens + Christmas look, only after Phương approves the pictures). Reviewer: Buffet.
- Lane:
  - three background workers in named worktrees (`company dispatch register … --worktree <name> --create`), disjoint files;
  - team-level cost is justified by a hard date (Christmas must be live in the first week of December) and two independent lanes (books/Christmas vs homework), per Phương's "both at once".
- Starting commit: 6b6e1f5 (main = origin/main; live Worker fb53cb18 = v110).
- Spec: _ops/specs/SPEC_R2L_OSAD_HOMEWORK_XMAS.md (§3 lanes and files, §6 acceptance). Source handoff: ~/work/onestory-data/HANDOFF_ONESTORY_HOMEWORK_2026-11-27.md.
- Files owned: exact lists in spec §3.
  - Mark (lane B):
    - functions/api/generate-read2lead-pack.js;
    - functions/lib/read2lead/osad-listen.mjs (new);
    - functions/api/read2lead-library-complete.js (new);
    - functions/lib/read2lead/account-routes.mjs (lane B adds both lanes' route entries);
    - functions/api/read2lead-progress.js;
    - src/data/monster-parts.json + the game policy hat lock;
    - tests/read2lead-osad-listen.test.mjs (new) + selection tests;
    - the 11 baseline date-drift test fixes.
  - Mark (lane H):
    - functions/api/_homework.js;
    - src/components/admin/HomeworkModal.astro;
    - src/pages/admin/classes.astro;
    - functions/api/read2lead-osad-video.js (new);
    - functions/api/read2lead-homework-submit.js (new);
    - functions/lib/read2lead/osad-homework.mjs (new);
    - scripts/osad/build-osad-catalogue.mjs (new);
    - homework tests.
  - Steve (lane U):
    - src/styles/r2l-season-christmas.css (new) + the season module;
    - src/components/Read2LeadChildHome.astro;
    - src/scripts/read2lead-child-home.ts;
    - src/styles/read2lead-home-island.css;
    - src/pages/read2lead/homework.astro (new) + script;
    - src/pages/read2lead/library.astro;
    - src/scripts/read2lead-book-library.mjs;
    - public/assets/cosmetics/hat/santa.svg;
    - tests/design-tokens.test.mjs.
    - Added 2026-11-28 from the lane B / H reports:
      - src/pages/ho-so/ho-so-parent-view.ts: hide or replace "Cho con làm lại" for `library:` entries;
      - src/pages/ho-so/ho-so-kid-view.ts (~L354-361) and src/scripts/r2l-builder.client.ts (~L366-368): the no-story refusal must offer a way forward (library or home), not only "retry";
      - the companion page must show the Santa hat locked until 24 doors;
      - the homework page must show a Vietnamese fallback for the gateway's 409 account_changed_retry / 503 account_transaction_unavailable;
      - remove the TEMPORARY santa.svg test stubs (game-policy / game-assets tests) in the merge that lands santa.svg.
  - Mark (lane B) also owns: functions/api/_read2lead-v2-state.js (Santa lock in saveAvatarMonster).
  - Mark (lane H) also owns: functions/api/admin/osad-catalogue.js, functions/api/admin/classes/[id]/osad-submissions.js.
  - Elon: _design/read2lead-giang-sinh/ (the approved pictures), _ops/specs/design-contracts/r2l-christmas/.
- Acceptance criteria: AC1–AC9 in spec §6.
- Non-goals:
  - automatic scoring (handoff Step 2);
  - Zalo reminders (Step 3);
  - Level 3;
  - lessons or slides for self-study;
  - any OSAD content in the PUBLIC repo;
  - parent page / main site look.
- Stop condition: per lane, a committed branch + targeted tests + one full `npm test` green, then a report. No push, merge or deploy without Elon; production needs Phương's "Deploy to production"; R2 uploads need his OK.
- Cost ceiling: Claude team (Max plan, not metered). Runtime USD 0 new: Workers AI Whisper is not used in Step 1; R2 stays under the free 10 GB, because only the assigned stories' videos are uploaded. Any paid storage → ask Phương first.
- Reuse survey:
  - (1) REUSED, ours: the One Story a Day library reader (src/scripts/read2lead-book-library.mjs + vendored PDF.js + bookLibraryMedia), the v3 homework tasks[] system (_homework.js, HomeworkModal), video upload validation (admin/portfolio/upload.js validateVideoFile, MAX_VIDEO_BYTES), the Range video streaming pattern (parent/video.js), the per-pack diamond ledger, and the companion hat slot.
  - (2) ADOPTED, external: the browser MediaRecorder API for in-page video, rather than a recording SDK.
  - (3) REJECTED — RecordRTC (npm): extra JS on cheap kid phones for features MediaRecorder already gives us (webm/mp4 + bitrate).
  - (4) REJECTED — magic-snowflakes (npm): a JS snow animation; CSS-only snow is lighter and respects reduced-motion.
  - (5) REJECTED — tsParticles: heavy and main-thread.
  - (6) REJECTED — zca-js (unofficial Zalo API): breaks Zalo's terms; the handoff forbids it.
- State inventory: child × {has homework to do / submitted / none} × {mid old book / mid Sky / fresh} × {before 1 Dec / 1–24 Dec / 25 Dec–1 Jan / from 2 Jan} × {camera allowed / denied} × {audio loads / fails} × 390/768/1024/1280.
- Operational reality:
  - Pages push of main + Worker candidate v111 built from base v110.
  - Phương must re-run `wrangler login` once (the token expired 2026-10-21).
  - Rollback: Worker fb53cb18 (v110) + revert main.
- Tradeoff watch: diamonds without a read-aloud check (library listening).
  - SIGNAL: one child farming listen completions.
  - QUERY: count of `library_completions` per code per Vietnam day.
  - THRESHOLD: >20 in one day by one child → Elon reviews and tells Phương.
  - (Also in spec §5: countdown engagement <5 children with a door open 1–8 Dec; R2 bucket ≥8 GB.)
- Runtime bindings/secrets: no new env.X. Confirmed 2026-12-04 after Phương's `wrangler login` (Cloudflare API, read-only): Pages `felixbuilderhub` Production AND Preview both have R2L_MEDIA→felixbuilderhub-read2lead, DO R2L_MAINTENANCE_STATE, AI, KV READ2LEAD_CODES. Worker version 1e7dd7d6 carries the same 6 secrets + bindings as v110 fb53cb18 (`versions view`).
  - Lane H reuses R2L_MEDIA (R2) and the existing DO; homework is dormant, so no R2 content was uploaded.
- Design self-verification: rc5/rc6 fidelity (Mark, _ops/outbox/xmas-osad/fidelity-rc5/summary-final.txt): 6/8 Christmas contracts PASS; xmas-home-submitted and xmas-library-finish FAIL only on below-fold order (home keeps the existing rank + leaderboard cards; library keeps the real reader, declared 11-28) — both shown to Phương as decisions A/B and KEPT by him; island-nopack companion@390 diff = harness clock mismatch (locked Santa tile in season, expected); parents PASS; off-season sweep 10/10. Live render as Minhdt at 390/1280: _ops/outbox/xmas-osad/live-v111/.
- Founder handoff: review page _ops/outbox/xmas-osad/review-rc5/index.html (built-vs-approved at 390/1280, the 3 bounded asks A/B/C, what is not agent-verifiable: real phone speaker); Phương: "keep, keep, deploy to production" 2026-12-04.
- Verified commit: aad2a63 (= origin/main = Pages 89102d40 = Worker candidate xmas-rc6 repoCommit).
- Open before 2 Jan 2027 (Elon): layout-only contracts for the OFF-season home (homework todo / submitted / none) and library. The island home/library contracts are superseded (r2l-island/README.md).
- Founder-operated surface check: pending — deferred with homework. The admin homework modal (story picker, dub/retell) and the submissions list are founder-operated (rule 26); they are not in use while homework is dormant, and the homework-v2 plan changes them (diamond grant per submission), so Phương tries them then.

## Paused acceptance reconciliation — R2L-XMAS-OSAD

- Pending (R2L-XMAS-OSAD, spec §6 AC1–AC9). Part 1 (Christmas look, countdown, library, old books retired) is live and evidenced above; the homework ACs stay open until homework is switched on under the homework-v2 plan, so the full bullet-by-bullet reconciliation is done then (the task is not claimed complete).

## Previous task — R2L-MAINT-2 (complete)

- Task ID: R2L-MAINT-2 (dev tooling only: the release rehearsal routes requests to the account gateway the way production does)
- Status: complete
- Owner: Elon (Lead); builder Mark; reviewer Buffet. Phương said "do it now" 2026-10-21 (light path: one worker, one review, one full test run).
- Lane: one background worker in an isolated worktree (agent-<id>)
- Starting commit: c3fbf59 (main, live)
- Spec: scripts/r2l-release/rehearse-worker.template.mjs:55 only sends /api, /read2lead and /ho-so to unifiedAccountGateway, while production (functions/_middleware.js:78) calls the gateway for EVERY request and lets it decide (it also serves /_astro and /story-retell to a reader with the account cookie). So the step-3 storyboard 404s in every rehearsal. Fix: call the gateway for every request that reaches that line, like production; keep the existing local pre-filters.
- Files owned: Mark — scripts/r2l-release/rehearse-worker.template.mjs; scripts/r2l-release/rehearse.mjs (widened 2026-10-21 after his first report: the rehearsal's synthetic v90 fixture manifest lists only the old storyboard PNG, so the candidate's /story-retell/* publicAssets are merged into it, with the package sha kept consistent); tests/r2l-rehearsal-routing.test.mjs.
- Acceptance criteria:
  - T1: in a rehearsal of candidate v110, a logged-in reader's GET /story-retell/sky/storyboard-v1.webp returns 200 image/webp; without the account cookie it is NOT served by the Worker (same as production).
  - T2: a test with a bite: the old routing line makes it fail.
  - T3: rehearsal smoke PASS on v110, and the 22 contracts still PASS.
- Stop condition: committed branch, targeted tests + one full npm test green, report. No push or merge without Elon; nothing shipped to production (dev tool only — no deploy needed).
- Cost ceiling: Claude team (Max plan, not metered); runtime USD 0.
- Reuse survey: N/A — a one-line routing correction in our own release tool; the production gateway (unifiedAccountGateway) is REUSED as-is, nothing new is built.
- State inventory: logged-in vs logged-out × /story-retell png/webp, /_astro js/css, /read2lead pages.
- Operational reality: affects only local rehearsals on this machine; production untouched.
- Tradeoff watch: N/A — no shortcut taken; the change makes the rehearsal match production more closely.
- Runtime bindings/secrets: N/A — no new env.X.
- Design self-verification: N/A — non-visual dev tooling (the 22 contracts are re-run only to prove nothing regressed).
- Founder handoff: plain-language explanation given before the work ("what is this and how hard"); Phương said "do it now". Result reported in chat: story pictures now load in rehearsals; dev tool only, nothing children see changed.
- Verified commit: 465cb7ca39e9035c955b96088cff08a2a8a047a5
- Release state: main 465cb7c pushed 2026-10-21 (`company merge` of the Buffet-approved tip, fast-forward). Only scripts/r2l-release/* and one test changed, so the Pages rebuild serves the same site; no Worker change.
- Founder-operated surface check: N/A — no founder-operated surface touched.

## Previous acceptance reconciliation — R2L-MAINT-2

- T1: PASS. Rehearsal of v110: logged-in GET /story-retell/sky/storyboard-v1.webp → 200 image/webp 339,848 B; without the cookie 404 (same as production). Two causes fixed: the routing (rehearse-worker.template.mjs) and the v90 synthetic manifest missing the candidate's /story-retell assets (rehearse.mjs merges them in memory).
- T2: PASS. Two bites: old routing → 404 with cookie; merge disabled → .webp 404 while png 200.
- T3: PASS. Smoke PASS on v110; design-fidelity suite 119 pass / 0 fail (it spawns the rehearsal); Mark's full npm test 4104 pass / 0 fail. The 22 contracts were not re-run separately: the design-fidelity suite exercises the same rehearsal, and Buffet traced that cookieless and non-account paths fall through exactly as before.

## Previous task — R2L-MAINT-1 (complete, live 2026-10-21)

- Task ID: R2L-MAINT-1 (maintenance fix bundle: the R3 leftovers D1–D7, decided by Elon on Phương's delegation 2026-10-21; decision record _ops/outbox/CLAUDE_HANDOFF_2026-10-21-R3-LIVE.md §2)
- Status: complete
- Owner: Elon (Lead; writes the layout-only contract); builders Mark (packet A) and Steve (packet B); reviewer Buffet
- Lane: background workers, one isolated worktree each (registered as agent-<id>), disjoint files
- Starting commit: 9e71ca1 (main = Pages f3d31938; Worker 40b3f245 = v109)
- Spec: the decision table in the handoff §2 (D1–D7). No protected file is touched: lesson.astro stays byte-identical.
- Files owned:
  - Mark (A — D4 layout-only contracts, D5 never_red, D6 flaky tests):
    - scripts/design/** (harness, drivers, lib; a proposed contract under scripts/design/proposed-contracts/ — Elon copies it into _ops/specs/design-contracts/r2l-island/);
    - tests/design-*.test.mjs;
    - tests/read2lead-publisher-worker.test.mjs (timing only — no assertion weakened).
  - Steve (B — D1 storyboard weight, D2 admin-gifts fallback, D3 measure 3D Minny):
    - a new repo copy of the re-encoded storyboard (worker-assets/story-retell/sky/…);
    - scripts/r2l-release/build_candidate.py (one VERBATIM_ASSETS entry only) + tests/test_r2l_release_candidate.py;
    - functions/lib/read2lead/picture-retell.mjs (the picture path only, and only if the format changes);
    - src/lib/admin-gifts.ts (the photo thumb fallback only), the admin gifts page script that installs the listener, and their tests;
    - D3, only if the measurement says reachable: src/components/read2lead/v2/ReadAloud.astro and ListenAndSpeak.astro (markup only) + a test.
    - Added 2026-10-21 after his first report (Elon OK): scripts/ssim.mjs (new, reusable SSIM); tests/admin-gifts-page.test.mjs (the one assertion that pinned the old inline onerror/onload); tests/read2lead-account-unified-gateway.test.mjs (add a .webp storyboard path to the gateway routing loop).
  - D1 decision (Elon, 2026-10-21): WebP q90 (332 KB, SSIM luma 0.992; best PNG was 492 KB at 0.973). SSIM ≥ 0.98 is measured on luminance; per-channel blue is 0.959 because of WebP colour subsampling, and the side-by-side at 100% shows no visible difference.
  - D3 verdict: reachable in code (classic speak activities set the mp4 as video src), so the video element was removed from the two components and the flat PNG fallback shows; lesson.astro unedited (its two [data-minny-video] readers are null-safe).
  - Elon: _ops/specs/design-contracts/r2l-island/story-picture-retell*.json (outside the repo).
- Acceptance criteria:
  - M1 (D1): the step-3 storyboard is < 400 KB at the same 1672×941 pixel size, SSIM ≥ 0.98 against the original; it reaches the Worker candidate through VERBATIM_ASSETS with a bite test; the hard-linked base file is never written.
  - M2 (D2): the admin gifts photo thumb has no inline onerror/onload; a broken photo still falls back to the emoji and a good one still adds ag-thumb--has-img (test with a bite).
  - M3 (D3): a written measurement of whether any pack a child can get today renders the classic read_aloud/listen_and_speak Minny video; if none, closed with no code change; if some, the flat still shows instead (lesson.astro untouched).
  - M4 (D4): the harness supports layout-only contracts (no mock: order, texts, no-overlap / layout sanity at 360–1280, no h-scroll, reduced-motion, contrast), with a bite test (the pre-fix step-3 overlap must FAIL); a story-picture-retell contract (before attempt + partial result) PASSES on the new candidate.
  - M5 (D5): never_red also checks SVG fill/stroke and normalises oklch/display-p3/rgb forms, each with a bite test; the 2-id wrapper residual is documented as accepted.
  - M6 (D6): raf-motion and the publisher-worker "withdrawal during worker loading" test are deterministic; 5 consecutive full `npm test` runs with 0 fail.
  - M7: all 20 existing contracts + the new one pass on the candidate; Phương sees before/after load time, the storyboard comparison and the admin fallback, then says "Deploy to production".
  - Accepted residuals (no work): D7 the +5 💎 ticker under reduced motion (protected script); the never_red 2-id wrapper case.
- Stop condition: per packet — committed branch, targeted tests green, report. No push, merge or deploy without Phương.
- Cost ceiling: Claude team (Max plan, not metered); runtime USD 0 new (smaller file = less bandwidth; no new service or dependency).
- Reuse survey:
  - D1: sharp (already in node_modules) — ADOPTED as the encoder; cwebp — no fit unless PNG cannot reach the target (then WebP via sharp, same result); oxipng / pngquant — rejected, not installed and no new installs for one file.
  - D2: the CSP-safe capture-phase listener in src/lib/gift-ux.ts — REUSED (same pattern, not re-invented).
  - D4/D5: the existing fidelity harness (scripts/design/fidelity.mjs + lib/in-page.mjs) — REUSED and extended; Playwright toHaveScreenshot — rejected (needs a baseline workflow; we check facts, not a prior image).
  - D6: node:test mock timers (built-in) — ADOPTED where a timer is the race; a longer settle only where no clock can be injected.
- State inventory: step 3 (picture_retell) before attempt / partial result × 360/390/768/1024/1280 × reduced-motion; admin gifts with a good photo / broken photo / no photo; classic vs book packs.
- Operational reality: Pages push of main + Worker candidate v110 built from base v109 (the storyboard ships only via the Worker). Rollback: Worker 40b3f245 (v109).
- Tradeoff watch: a lighter storyboard can lose detail a child needs to retell the story.
  - SIGNAL: the re-encoded image differs visibly from the original.
  - QUERY: SSIM of the new file vs the original at full size (scripted in Steve's test/report), plus a side-by-side crop at 100% on the review page.
  - THRESHOLD: SSIM < 0.98, or any visible banding/blur in the side-by-side, blocks the release.
- Runtime bindings/secrets: N/A — no new env.X.
- Branch: claude-bg/r2l-maint-1 (integration worktree .claude/worktrees/elon-maint-1) = 9e71ca1 + Steve 78b2db5 (fast-forward) + merge of Mark 8218cd0 → 7a8405e. Both tips Buffet-approved, ledger by SHA (reports in _ops/outbox/maint-1/).
- Design self-verification: all 22 contracts (20 R1–R3 + the 2 new layout-only step-3 contracts) PASS on the rehearsal of candidate v110 (~/work/r2l-releases/v110-20261021, built from 7a8405e on base v109). The 2 step-3 contracts pass at 360/390/768/1024/1280; Mark showed the same contract FAILS v108 at 360/390 (the R3 live defect). `parents` needed a dist built with the Cloudflare public Turnstile test key (logged-out sign-up card), then PASSED. Reports: _ops/outbox/maint-1/candidate-v110/ and candidate-v110-parents/. Storyboard side-by-side: _ops/outbox/maint-1/storyboard-compare.png (no visible difference). Load time, throttled Chrome, same files: Fast 3G 11.7 s → 1.9 s; 4G 4.7 s → 0.8 s; 10 Mbps 1.9 s → 0.3 s. Lesson page diff v109→v110 = only the two `<video data-minny-video>` elements removed.
  - Gap found (follow-up, not in this bundle): the local rehearsal routes only /api, /read2lead and /ho-so to the Worker (scripts/r2l-release/rehearse-worker.template.mjs:55), while production also routes /_astro and /story-retell (with the account cookie). So the step-3 picture never loads in a rehearsal — old or new. The webp is therefore verified by the gateway unit test + candidate manifest, and gets a live HEAD/GET check right after the deploy.
- Founder handoff: one ask (before/after load times, the side-by-side _ops/outbox/maint-1/storyboard-compare.png, the admin-gifts change, the two things not agent-verifiable); Phương said "deploy to production" 2026-10-21.
- Verified commit: c3fbf59051c3842082c104bfe420514ab2123108
- Release state (live 2026-10-21):
  - main c3fbf59 = `company merge` of the two reviewed tips (78b2db5 ff + 8218cd0); its tree is byte-identical to the tested integration tip 7a8405e (`git diff --quiet` passes). Pages production deployment 7e38af6d at c3fbf59.
  - Worker version fb53cb18 (candidate v110) at 100%. Rollback: 40b3f245 (v109), then 22319667 (v108).
  - Live check as Minhdt (lesson opened): /story-retell/sky/storyboard-v1.webp → 200 image/webp 339,848 B; 0 `video[data-minny-video]`, 2 flat Minny images; no page errors, no 4xx/5xx (the console's Cloudflare beacon CSP block is pre-existing). Worker observability 09:35–10:30Z: 23×200, 1×401 (my own unauthenticated probe), 0×5xx.
- Founder-operated surface check: pending. Branch previews are now behind Cloudflare Access, so no agent can open /admin/gifts; the fallback is covered by unit tests with a bite. Ask Phương to glance at the admin gifts page after the deploy (photos still show; a broken photo shows the emoji).

## Previous acceptance reconciliation — R2L-MAINT-1

- M1: PASS. WebP 332 KB (was 2,250 KB), 1672×941, SSIM luma 0.992 (≥ 0.98; blue channel 0.959 from WebP colour subsampling, side-by-side shows no difference). Ships via VERBATIM_ASSETS (bite: NO_VERBATIM keeps the base file); base file and a hard-linked sibling proven unchanged; candidate v110 lists it in publicAssets.
- M2: PASS (code + tests). No inline onerror/onload; capture-phase listener; bite on the old template. Live surface check pending (above).
- M3: PASS. Reachable in code (classic speak activities set the 3D mp4 as the video src), so the video was removed from ReadAloud/ListenAndSpeak; the flat PNG shows; lesson.astro byte-identical; its two readers are null-safe (Buffet).
- M4: PASS. layout_only contract kind with no_overlap/contained/widths/locate_wrappers; unit bites; v108 FAIL / v109 PASS; both contracts PASS on v110.
- M5: PASS. never_red checks inline SVG fill/stroke/stop-color and every CSS colour syntax; an unreadable colour fails; the 2-id wrapper residual documented as accepted.
- M6: PASS. Both flaky tests made deterministic; Mark 5 consecutive full runs 4090/4087/0 fail; integration branch 2 consecutive runs 4103/4100/0 fail.
- M7: PASS. 22/22 contracts on candidate v110; Phương said "deploy to production"; live 2026-10-21 (Pages 7e38af6d @ c3fbf59, Worker fb53cb18); live check as Minhdt clean, 0×5xx.

## Previous task — R2L-ISLAND (complete, live 2026-10-21)

- Task ID: R2L-ISLAND (the "Đảo phiêu lưu" redesign of the Read2Lead kid screens + site-wide re-theme, in 3 releases). Plan approved by Phương 2026-10-19 (~/.claude/plans/zesty-singing-flute.md).
- Status: complete
- Owner: Elon (Lead, writes the screen contracts); builders Mark (fidelity harness + design lock) and Steve (foundation, re-theme, screens); reviewer Buffet
- Lane: background packets in named worktrees with disjoint files; one release at a time
- Branches:
  - R1: claude-bg/r2l-island-lock (Mark) and claude-bg/r2l-island-r1 (Steve), both from main dfe8c4c (live).
  - R2: live 6540dc8.
  - **R3 (dispatched 2026-10-20, plan ~/.claude/plans/cached-doodling-possum.md approved by Phương), all from main 6540dc8:**
    - claude-bg/r2l-island-r3-harness (Mark, worktree mark-island3);
    - claude-bg/r2l-island-r3-read (Steve, worktree steve-island3a);
    - claude-bg/r2l-island-r3-public (Steve, worktree steve-island3b).
- Starting commit: dfe8c4c (R1); 6540dc8 (R3)
- Spec: _ops/specs/SPEC_R2L_DAO_PHIEU_LUU.md. The design of record is the Claude Design handoff (README, SCREENS, mocks, screenshots), committed to _design/read2lead-dao-phieu-luu/.
- Files owned:
  - Mark:
    - _design/read2lead-dao-phieu-luu/** (copy + manifest; NOT the contracts/ folder);
    - scripts/design/*;
    - tests/design-*.test.mjs;
    - package.json + package-lock.json (pixelmatch dev-dependency only).
  - Steve (R1):
    - tailwind.config.mjs, src/styles/design-system.css, src/styles/global.css;
    - a new src/styles/r2l-*.css;
    - src/layouts/BaseLayout.astro and src/layouts/AdminLayout.astro;
    - public/fonts/**;
    - colour-only edits in src/styles/*.css and src/pages/** + src/components/**;
    - the kid home: src/components/Read2LeadChildHome.astro, src/scripts/read2lead-child-home.ts, src/styles/read2lead-child-home.css;
    - reward/rank-up: src/scripts/read2lead-story-voice.mjs (markup/class only), src/components/read2lead/v3/rank/RankUpModal.astro;
    - their tests.
    - lesson.astro is NOT in R1, except removing the star-field class it inherits from the layout.
  - Elon: screen contracts in _ops/specs/design-contracts/r2l-island/*.json (outside the repo; builders cannot edit them).
  - **R3 Mark (A):**
    - scripts/design/**;
    - tests/design-*.test.mjs.
    - Added 2026-10-20 (Buffet D2): functions/api/read2lead-lesson.js, its 5 kid-visible error messages only (restore Vietnamese diacritics, same meaning), plus its test.
  - **R3 Steve (B, reading + voice):**
    - src/pages/read2lead/lesson.astro: `<style>` blocks, class attributes and presentation-only HTML. The `<script>` blocks, ids and handlers stay byte-identical (Phương 2026-10-20, spec addendum R3);
    - src/styles/read2lead-story-mission.css;
    - new src/styles/r2l-reading.css;
    - src/scripts/read2lead-story-voice.mjs (markup/class only);
    - their tests (tests/r2l-island-r3-read*.test.mjs).
  - **R3 Steve (C, public + Minny art + R2 backlog):**
    - src/components/Read2LeadChildHome.astro (logged-out part only);
    - src/styles/read2lead-child-home.css and src/styles/read2lead-home-island.css (logged-out rules only);
    - public/assets/minny/** and public/assets/r2l/minny/*.png;
    - the R2 backlog files: src/scripts/read2lead-book-library.mjs, src/styles/read2lead-book-library.css, src/scripts/read2lead-companion.ts, src/lib/monster-builder.ts (display names only), src/styles/read2lead-companion.css, src/pages/read2lead/gifts.astro, src/lib/gift-ux.ts, src/styles/read2lead-gifts.css;
    - their tests (tests/r2l-island-r3-public*.test.mjs).
    - Added 2026-10-20 after his first report:
      - src/scripts/read2lead-child-home.ts (Turnstile theme value only);
      - src/lib/gift-goal-card.ts (CSP-safe photo fallback);
      - a new scripts/minny/render-minny.mjs (reproducible PNG render);
      - the assertion-only updates he made in tests/gift-ux.test.mjs, tests/read2lead-final-ui.test.mjs and tests/read2lead-public-home.test.mjs (accepted; Buffet verifies they follow the approved wording/CSP change).
  - The B and C sets are disjoint. A file outside them needs Elon's OK first.
- Acceptance criteria:
  - L1: the design is locked by manifest + test (bite: a changed file fails).
  - L2: tokens are generated from tokens.json and equal it (bite); the fonts are byte-identical.
  - L3: the fidelity harness checks contracts + pixel diff + composites. Bite: the current navy home FAILS the new home contract.
  - R1a: the star field is deleted site-wide (no star-field class, variable or twinkle remains in shipped pages).
  - R1b: every page is re-themed by role (spec mapping table) with no layout change outside Read2Lead. Before/after screenshots exist for every page at 390 and 1280. Contrast is ≥4.5:1 (harness).
  - R1c: the kid home (first visit / mid-story / empty), the reward and the rank-up pass their contracts at 390 and 1280; no horizontal scroll at 5 widths; a reduce-motion still twin.
  - R1d: every current element and action is still present (Buffet diff).
  - R1e: Phương sees the composites, then "Deploy to production", then the live harness.
  - R2 and R3: same pattern; their contracts are written before dispatch.
  - **R3 contracts written 2026-10-20 before dispatch (11):**
    - reading-listen, reading-question, reading-question-retry, reading-speak, reading-page-done, reading-last-page;
    - story-read;
    - voice-question, voice-resting;
    - friendly-error;
    - parents.
  - R3a: every R3 contract passes at 390/1280 on the rehearsal (new harness fields each with a bite test). All 20 contracts pass together.
  - R3b: lesson.astro `<script>` blocks, ids and handlers are byte-identical to main 6540dc8 (Buffet diff).
  - R3c: flat Minny in every place Minny appears. The PNGs are swapped at the file level with the same names and sizes; the pose table is reviewed.
  - R3d: the R2 backlog is closed: 1280 library art crop, toolbar Up/Down, "Chọn kiểu" label, unique companion names, CSP-safe gift-photo fallback.
  - R3e: Phương sees the review page, then "Deploy to production", then the live harness. Read2Lead then returns to maintenance-only.
- Stop condition: per release — committed branches, tests green, harness composites, reports. No push, merge or deploy without Phương.
- Cost ceiling: Claude team (Max plan, not metered); runtime USD 0 new (self-hosted fonts, no new services).
- Reuse survey:
  - (1) the Claude Design handoff tokens.css / r2l.css / fonts: REUSED verbatim (generated and copied, not retyped);
  - (2) pixelmatch (MIT, ~150 lines, the de-facto pixel-diff library): ADOPTED as a dev-dependency for the harness;
  - (3) Playwright's toHaveScreenshot (@playwright/test): rejected, because it needs a new test runner and baseline workflow while we compare against external design mocks, not prior builds;
  - (4) BackstopJS / Percy: rejected (heavy or paid; we need contract checks too);
  - (5) the existing rehearsal harness (scripts/r2l-release/rehearse.mjs): REUSED to serve the real Worker candidate for the kid screens.
- State inventory: kid home first-visit / mid-story / empty × logged-in data; reward grade S/A/B/F × rank change yes/no; 360/390/768/1024/1280 × reduce-motion on/off; marketing/admin/parent pages × light theme.
- Operational reality: each release = a Pages push + a Worker candidate (13 kid pages are served from the Worker build) built from base v105, plus a rehearsal. Release needs Phương's "Deploy to production". Rollback: Worker e1883671 (v105).
- Tradeoff watch: a whole-site re-theme can hide a low-contrast or invisible element on a page nobody screenshots.
  - SIGNAL: any text/background pair below 4.5:1, or an element with zero visible area that was visible before.
  - QUERY: the harness contrast + visibility sweep over every page in the page inventory at 390 and 1280.
  - THRESHOLD: any failure blocks the release.
  - R3 adds a second watch: the file-level Minny PNG swap reaches every page that uses those files.
    - SIGNAL: a page where Minny's image is blank, or has a different rendered size than before the swap.
    - QUERY: the harness visibility sweep, plus before/after screenshots of every inventory page that references /assets/minny or /assets/r2l/minny.
    - THRESHOLD: any difference blocks the release.
- Runtime bindings/secrets: N/A — no new env.X (fonts self-hosted).
- Design self-verification:
  - **R3:** 11 R3 contracts plus the 9 R1/R2 contracts run with the fidelity harness on the exact release candidate v108 (Mark, 2026-10-20). All 20 contracts PASS at the founder-approved ceilings at 390/1280. Composites are in _ops/outbox/design-compare/release-3/candidate-v108/.
  - **Review page:** https://claude.ai/artifact/CrgXrWnzXkSNzjLrPLa1z8.
  - **Live checks after the release:**
    - logged-out /read2lead/ at 390/1280 (new copy, code box, sign-up, donation, no h-scroll);
    - Minhdt home and lesson (R3 CSS served, no errors).
  - **Step 3 (picture_retell):** this step had no mock, and the live check found the help-box overlap. It was fixed in 9e71ca1 and verified live at 360/390/1280: root == scrollHeight, 0 overlaps.
- Founder handoff:
  - Review page (above) with design | built composites for every R3 state, the ceiling table, and the step-3 before/after.
  - Phương said "deploy to production" (R3) and "deploy the fix" (step 3).
  - Open, not urgent:
    - the 3D Minny videos stay for now (his default);
    - the storyboard PNG is 2.3 MB (~10 s first load);
    - admin-gifts.ts still has inline onerror/onload under CSP.
- Verified commit: 9e71ca180523f92e33f95fe754e903160ed9530d
- Release state (R3 and the step-3 fix went live 2026-10-21; Read2Lead is back to maintenance-only):
  - 9e71ca1 is on origin/main and is the Pages production deployment f3d31938.
  - Worker version 40b3f245 (v109) was built from it.
- Founder-operated surface check: PASS. On 2026-10-21 Phương confirmed the re-themed admin pages look right ("I confirm the admin page look right"). R3 touched no admin page.

## Previous acceptance reconciliation — R2L-ISLAND

- L1, L2, L3 (design lock, tokens, harness): PASS. Delivered in R1; the R3 harness fields each have a bite test (Buffet-approved 953eae7).
- R1a–R1e: PASS (R1 live 2026-10-19).
- R2: PASS (live 2026-10-20, Worker 49b59f3f).
- R3a: PASS. All 20 contracts pass on candidate v108 at the founder-approved ceilings.
- R3b: PASS. lesson.astro body `<script>` blocks are sha256-identical to 6540dc8 at main 6aa5049 and 9e71ca1 (Elon check plus four Buffet rounds); the frontmatter adds only the CSS import.
- R3c: PASS. The 14 Minny PNGs were re-rendered at the same names and sizes, and the 3 SVGs added are byte-identical; live sha == build. The 3D mp4 videos are SKIPPED: kept by founder default, and they appear only in classic read_aloud/listen_and_speak activities.
- R3d: PASS. The library 1280 crop, Up/Down keys (already present; test added), the "Chọn kiểu · {category}" aria-label, unique companion names and the CSP-safe gift photo fallback all shipped. admin-gifts.ts is out of scope (backlog).
- R3e: PASS. Phương saw the review page and said "deploy to production". The live checks ran, and the step-3 defect found live was fixed and deployed on his "deploy the fix".

## Previous task — R2L-FINAL (complete, live 2026-10-19)

- Task ID: R2L-FINAL (release v104 + freeze). Plan approved by Phương 2026-10-19 (~/.claude/plans/zesty-singing-flute.md).
  - Spec: _ops/specs/SPEC_R2L_OPEN_ACCESS.md, addendum 2026-10-19.
  - Packets: A Mark (signup.js name rules + blocklist, Worker/SQL sign-up proof); B Steve (sign-up card, donation card, "Quà thật" → "Shop đổi quà").
  - Elon: read-only check-up; Turnstile widget + secret, rate-limit rule, signup switch-on.
- Status: complete
- Owner: Elon (Lead); builders Mark (A), Steve (B); reviewer Buffet
- Lane: two background packets in parallel, named worktrees mark-signup / steve-final, disjoint files
- Branches: claude-bg/r2l-signup, claude-bg/r2l-final-ui, both from main 467b586 (live code = ab0e0ff)
- Starting commit: 467b586
- Spec: _ops/specs/SPEC_R2L_OPEN_ACCESS.md + addendum 2026-10-19
- Files owned:
  - Mark: functions/api/signup.js; tests/*signup*; functions/api/admin/signup-config.js (new) + one route in functions/lib/read2lead/account-routes.mjs (founder on/off switch, 2026-10-19); functions/_middleware.js (admin auth path normalisation only, 2026-10-19); functions/lib/read2lead/account-unified-gateway.mjs (logged-out page redirect, added 2026-10-19 from the check-up; app.mjs NOT changed) + tests/read2lead-unified-account-app.test.mjs and a new redirect test.
  - Steve:
    - src/components/Read2LeadChildHome.astro, src/scripts/read2lead-child-home.ts and src/styles/read2lead-child-home.css (logged-out state only);
    - public/ (donation QR image);
    - src/pages/privacy.astro (one public-name sentence, approved 2026-10-19);
    - the user-visible "Quà thật" strings in src/lib/admin-gifts.ts, src/lib/gift-ux.ts, src/pages/read2lead/gifts.astro, src/pages/ho-so/ho-so-kid-view.ts, src/components/Header.astro, src/pages/ho-so/ho-so-parent-view.ts, src/pages/admin/gifts.astro, src/layouts/AdminLayout.astro and src/pages/admin/index.astro;
    - functions/api/_gifts-v2.js, functions/api/admin/gifts.js and functions/api/admin/_gifts.js (message strings only);
    - tests for these.
- Acceptance criteria:
  - S1: a sign-up in rehearsal mints a code that works on the Worker: link → home → book → save.
  - S2: the name rules and blocklist refuse bad names with kind Vietnamese messages; "Ngọc Anh" passes; bite tests.
  - S3: Turnstile, per-IP and daily-cap fences unchanged (existing tests green).
  - U1: the "Tạo mã miễn phí" card on the logged-out page (name, age, boy/girl, Turnstile) sends the child to their home on success; errors are shown in Vietnamese; no phone is collected.
  - U2: the donation card is at the bottom of the logged-out page, with QR, account and wording approved by Phương.
  - U3: no user-visible "Quà thật" remains; the shop's behaviour is unchanged.
  - U4: screenshots at 390/768/1024/1280, logged-out and logged-in, are shown to Phương.
  - C1: a check-up report with bills, health, safety and cancellations to approve.
  - F1: live — a test sign-up works, then is removed.
  - F2: CONTROL is set to maintenance-only, and a runbook exists.
- Stop condition: committed claude-bg branches, tests green, completion reports. No push/merge/deploy.
- Cost ceiling: Claude team (Max plan, not metered). Runtime $0 new: Turnstile and the rate-limit rule are free. The voice stays under the existing $15 pool.
- Reuse survey:
  - (1) the existing signup.js + rate-limit fences (Codex/Claude R2L-OPEN-ACCESS): REUSED;
  - (2) Cloudflare Turnstile (free managed CAPTCHA): ADOPTED, already integrated server-side;
  - (3) open-source profanity lists (e.g. LDNOOBW): their English list is the reference for the small built-in blocklist; no new dependency, since a package would add weight for ~40 words;
  - (4) the public-page card styles from v103: REUSED for the sign-up and donation cards.
- State inventory: signup flag off/on × Turnstile pass/fail × IP count 0–3 × daily cap below/at × name valid/empty/too long/symbols/blocked × age 4/5/14/15 × success redirect.
- Operational reality: one Worker candidate v104 (base ~/work/r2l-releases/v103-20261018) + main push. Release needs Phương's "Deploy to production". Rollback Worker b91235ef.
- Tradeoff watch: typed names on public rankings may include real full names or slip past the blocklist.
  - SIGNAL: a self-serve name that is offensive or looks like a full real name.
  - QUERY: the admin codes list filtered to origin self_serve, reviewed during any fix visit, plus the signup daily counter.
  - THRESHOLD: any offensive name → rename it in admin and add the word to the blocklist (a fix-only change).
- Runtime bindings/secrets: TURNSTILE_SECRET_KEY (existing env.X, documented in docs/ENV.md) to be set on the Worker by Elon; proof is the signup endpoint returning turnstile_required rather than turnstile_not_configured.
- Design self-verification:
  - Built from approved parts (no new design language), per Phương's plan approval.
  - Steve rendered at 390/768/1024/1280: the public page with the sign-up card + donation card (scratchpad shots/final2-loggedout-390.png, final2-loggedout-1280.png), the shop rename (after-shop-390.png), the admin switch card (signup-switch-390.png, signup-switch-1280.png) and the privacy page (final2-privacy-390.png). Elon viewed the 390 shots.
  - LIVE: the public page at 390@2x shows the sign-up card, the real Turnstile widget ("Xác minh bạn là con người"), the donation card and the QR (scratchpad v104/live/live-signup-card-v105.png, live-donate-390-2x.png). After 16s there is no false warning (v105). The QR decoded from the live screenshot gives VietQR 970422 / 0396868675.
  - Verdict: match.
- Founder handoff:
  - Delivered the check-up report (_ops/outbox/R2L_FINAL_CHECKUP_2026-10-19.md) plus the screenshots.
  - Phương approved: the plan, content and wording, the Render pause, "Deploy to production" for v104, and "Deploy to production" for v105.
  - The remaining ask is for Phương to press "Bật đăng ký" on the admin home to open sign-up.
- Verified commit: 8d63452ba14f7cc2746bf3fda40a60b0c8332530
- Deployed state:
  - Pages production @ 8d63452 (main);
  - Worker read2lead-story-private-preview e1883671 @100% (candidate ~/work/r2l-releases/v105-20261019, with the TURNSTILE_SECRET_KEY identical to Pages);
  - rollback 40ea0816 (v104), b91235ef (v103).
- Founder-operated surface check: the admin "Đăng ký công khai" switch and the renamed admin gift pages have NOT yet been used by Phương on the live site; Elon has no production admin password.
  - Covered instead by Buffet's rehearsal: 401 without auth, on/off/cap effects proven.
  - Phương's first live press of "Bật đăng ký" IS the human check, flagged to him in the handoff and the runbook.

## Previous acceptance reconciliation — R2L-FINAL

- PASS — S1: a self-serve code works on the Worker store (rehearsal: "Ngọc Anh" and "Bưởi" sign up, get a pack and submit successfully).
- PASS — S2: name rules + blocklist + Zalgo, with Vietnamese messages. "Ngọc Anh" passes; Bưởi, Đỗ Ngữ and Kshitij pass; true positives are refused (bite tests).
- PASS — S3: fences intact. Turnstile is now verified in the gateway with a 3s timeout and an HMAC marker; per-IP and daily cap are serialized by the account runner.
- PASS — U1: the sign-up card works end to end in rehearsal. Live: the real widget renders, and the API refuses a missing or junk token in Vietnamese. No phone is collected.
- PASS — U2: the donation card has Phương's QR (verified to decode to his MB account, live), the account lines and the approved wording.
- PASS — U3: no user-visible "Quà thật" in current pages. Stale old-hash JS files in the cumulative asset folder still contain it; they are unreferenced, so this is accepted.
- PASS — U4: screenshots at 4 widths, logged out and logged in, were shown to Phương before release.
- PASS — C1: check-up report delivered. Render suspended with OK; the AI spend measured is about $0–0.50 this month.
- SKIPPED — F1: a live test sign-up. Sign-up stays OFF until Phương presses "Bật". A live sign-up needs a real human Turnstile solve, which an agent cannot do; the rehearsal plus the live API gate checks stand in.
- PASS — F2: CONTROL is set to maintenance-only, and the runbook _ops/outbox/R2L_MAINTENANCE.md exists.
- ADDED in-flight (all reviewed):
  - logged-out page → 303 /read2lead/ (live 303 verified);
  - admin path case/encoding hardening (live /Api/admin/classes → 401);
  - founder sign-up switch API + card;
  - v105 watchdog fix (live verified).

## Previous task — R2L-TUNE-FINISH (complete, live 2026-10-18)

- Task ID: R2L-TUNE-FINISH (release v103). Four packets:
  - 1 R2L-MINNY-TUNE (Mark);
  - 2 R2L-BOOK-FINISH (Steve);
  - 3 R2L-PUBLIC-HOME (Steve, worktree steve-home);
  - 4 R2L-DIAMOND-UNLIMITED (Mark, worktree mark-diamond).
  Packets 3 and 4 were added 2026-10-17 by Phương's approved plan: public page with rankings, built from approved parts; no admin diamond cap, with a confirm above 10,000.
  - Files owned, packet 3: src/components/Read2LeadChildHome.astro; src/scripts/read2lead-child-home.ts; src/styles/read2lead-child-home.css; its tests.
  - Files owned, packet 4: functions/api/admin/_classes.js; src/pages/admin/classes.astro; any same-purpose admin diamond cap found (reported); its tests.
  - Acceptance, packet 3:
    - P1 the logged-out /read2lead/ shows Minny + the approved one-liner + the 3-step strip + the live top-3 rankings + the unchanged code box;
    - P2 a rankings failure never blanks the page;
    - P3 the logged-in home is unchanged (screenshots before and after);
    - P4 Steve's screenshots at 390/768/1024/1280 are shown to Phương before release.
  - Acceptance, packet 4:
    - D1 no ±2000 clamp; 100,000 is applied exactly; non-numbers are rejected; the balance floors at 0;
    - D2 an admin confirm appears above 10,000;
    - D3 live: a 100,000 gift lands on the test account Minhdt.
- Owner: Elon (Lead); builders Mark (packet 1), Steve (packet 2); reviewer Buffet
- Lane: two background packets in parallel, separate worktrees, disjoint files
- Branches:
  - claude-bg/r2l-minny-tune (worktree mark-tune);
  - claude-bg/r2l-book-finish (worktree steve-finish);
  - both from main bf5a4e7 (live code = a60f3a0).
- Starting commit: bf5a4e7
- Spec:
  - _ops/specs/SPEC_R2L_MINNY_VOICE_COST.md, addendum 2026-10-17 (live costs, B2 debits, C grader comparison);
  - _ops/specs/SPEC_R2L_BOOK_FINISH.md (protected lesson.astro edit).
  - Phương approved the plan 2026-10-17.
- Files owned:
  - Mark: functions/lib/read2lead/story-budget.mjs; functions/lib/read2lead/story-assessor.mjs; functions/lib/read2lead/student-voice.mjs; scripts/r2l-assessor-compare.mjs (new); scripts/r2l-release/build_candidate.py; tests/test_r2l_release_candidate.py; docs/R2L_WORKER_RELEASE.md; tests for budget/assessor/student-voice.
  - Steve: src/pages/read2lead/lesson.astro (protected; spec above); src/styles/read2lead-story-mission.css (only if the button style lives there); a new or updated lesson finish test.
- Acceptance criteria:
  - T1 debit constants = spec addendum values; tests updated; the 50k floor unchanged.
  - T2 the comparison script runs both models on ≥60 Sky cases; the report is saved to _ops/outbox/; the disagreement count is stated.
  - T3 20b is enabled only if disagreements = 0, via loader + --student-voice-assessor flag with bite tests; otherwise 120b stays and the report says why.
  - F1 last-page labels: "Hoàn thành trang →" and the real submit "Lưu chiến công 💾"; save logic unchanged (still one submit request).
  - F2 "Đọc thêm truyện" readable (≥4.5:1, ≥44px) or explained if inert.
  - F3 toasts/overlays cleared when the finish card shows.
  - F4 Steve's rule-18 screenshots at 390/768/1024/1280, before and after.
  - R rehearsal of v103 (book to save; Sky voice story; meter charges), then live on Minhdt with a Cloudflare cost reading.
- Stop condition: committed claude-bg branches, tests green, completion reports. No push/merge/deploy.
- Cost ceiling: Claude team (Max plan, not metered); comparison script live Workers AI calls ≤ ~5k neurons (free tier, ≤ USD 0.05).
- Reuse survey:
  - (1) the existing story-assessor + validateStoryJudgment — REUSED as the comparison harness core;
  - (2) Workers AI gpt-oss-20b — the CANDIDATE, adopted only on zero disagreements;
  - (3) Workers AI qwen3-30b-a3b (STORY_QWEN_MODEL already wired) — NOT this round: one candidate at a time, so the cheapest-with-same-family model is tried first;
  - finish-screen fixes reuse the existing r2l-primary/r2l-secondary classes, with no new UI.
- State inventory: grader 120b/20b × answer correct/paraphrase/wrong/partial/help × question 1–12/retell; book last page × shadow-continue pending/done × submit in-flight/done × toast visible/not.
- Operational reality: one Worker candidate v103 (base ~/work/r2l-releases/v102b-20261016) + main push. Release needs Phương's "deploy to production". Rollback Worker 06a9ae7a.
- Tradeoff watch: the cheaper grader could grade differently on real child speech than on TTS/synthetic transcripts.
  - SIGNAL: share of interview answers judged confirmed-correct per week.
  - QUERY: story_voice_turns judgments (SQL) or Workers Logs on story-turn, compared with the 4 weeks before the switch.
  - THRESHOLD: a shift > 10 points → revert to 120b (one config value).
- Runtime bindings/secrets: N/A — no new env.X. R2L_STUDENT_VOICE_CONFIG.assessorModel value may change via the release flag; the Worker has a single production environment.
- Status: complete
- Design self-verification:
  - The public page reuses approved pieces: the monster, the site one-liner, the #home-steps copy and the #home-rankings card.
  - Steve rendered before/after at 390/768/1024/1280 (scratchpad public-home/), and Elon viewed 390 and 1280. After Elon's review, a polish round made the step strip into cards and the card widths equal.
  - Book finish before/after at 390/768/1024/1280 (scratchpad finish/). Elon viewed 390 before/after: the button is readable and the toast is gone.
  - Rehearsal of the REAL v103 candidate: scratchpad v103/anon-{390,768,1024,1280}.png, home-in-390.png, v103-*-{390..1280}.png.
  - LIVE after release, fresh browser at 390 and 1280: scratchpad v103/live/live-anon-390.png. It shows the h1 one-liner, 3 step cards, live XP and diamond boards (real data), the code box, no overflow and no page errors.
  - Verdict: match.
- Founder handoff:
  - Plain-language report with the rehearsal screenshot paths: public page 390/1280, finish card 390.
  - Asks: (1) "deploy to production", which Phương gave 2026-10-18 via AskUserQuestion; (2) project-recovery cleanup, approved; (3) $15→$20 pool, NOT answered, so it stays $15.
- Verified commit: ab0e0ff4fda315674303a19d01de1075764b55cf
- Deployed state:
  - origin/main = ab0e0ff (Pages);
  - Worker read2lead-story-private-preview version b91235ef-2582-42f9-83a6-91e100134035 @100%, candidate ~/work/r2l-releases/v103-20261018;
  - rollback Worker 06a9ae7a.
- Founder-operated surface check: NOT DONE live. The admin gift (packet 4) could not be exercised on production because /admin needs the production admin password, which Elon does not hold (401).
  - Covered instead by Buffet: he ran the real applyClassReward in a VM, confirming a number is sent, the confirm appears at 10,001 but not 10,000, and cancel sends nothing; and the real reward handler, confirming 100000 is applied exactly.
  - Phương's first large gift on /admin/classes is the human check, and it is flagged to him.

## Previous acceptance reconciliation — R2L-TUNE-FINISH

- PASS — T1: debits are the measured ×1.25 values; a test bites on revert; the 50k floor is unchanged.
- PASS — T2: 65 Sky cases compared, report in _ops/outbox/assessor-compare-2026-10-17/, 9 disagreements.
- PASS — T3: 20b is NOT enabled (9 ≠ 0). The loader and the --student-voice-assessor flag ship OFF, with bite tests.
- PASS — F1: the live rehearsal shows "Hoàn thành trang →" on page 7/7, then "Lưu chiến công 💾"; exactly 1 submit POST.
- PASS — F2: white #fff / #17364e (~11:1), 52px; the button is a real action (not inert).
- PASS — F3: dismissFinishOverlays; the rehearsal shows toast opacity 0 on the finish card.
- PASS — F4: before/after at 4 widths (Steve).
- PASS — P1: live page shows the one-liner, 3 steps, top-3 rankings and the code box.
- PASS — P2: fetch failure, empty or non-JSON results hide only the card (tests).
- PASS — P3: logged-in home is pixel-identical at 1280; at 390 only the monster animation box differs.
- PASS — P4: screenshots were presented before release.
- PASS — D1: Buffet ran the handler: 100000 exact, the floor holds, >1e9 and strings get 400.
- PASS — D2: the confirm fires above 10,000 (VM run plus a helper test).
- SKIPPED — D3: the live 100k gift to Minhdt was not done, for lack of the production admin password (see Founder-operated surface check).
- PASS (partial) — R: the rehearsal covered a book to save and Sky voice (2 missions, 12/12, 0 errors); the meter debits are unit-tested.
  - SKIPPED: a live voice run on Minhdt with a Cloudflare cost reading. The session was ended by Phương after the deploy; the daily-health R4 spend check watches the pool.

## Previous task — R2L-BOOK-READER-FIX (complete, live 2026-10-17)

- Task ID: R2L-BOOK-READER-FIX (regular-book lessons blank on the Worker)
- Status: complete
- Owner: Elon (Lead); builder Mark; reviewer Buffet
- Lane: one background packet
- Branch: claude-bg/r2l-book-reader-fix from main 7dcecdc (live code = a52cbaa)
- Starting commit: 7dcecdc
- Spec: plan approved by Phương 2026-10-16 (~/.claude/plans/zesty-singing-flute.md).
  - Problem: the Worker pages are built with no PUBLIC_R2L_W1, so lesson.astro's book reader never renders for book lessons; the page is blank, with mic panel only and "Tiếp tục" disabled.
  - Reproduced on v100 and v101b in rehearsal; live with ?w1=1 the book renders.
  - Fix: build Worker pages with PUBLIC_R2L_W1=1 (as Pages production already does); V3 stays off.
  - Phương's sign-off for this build-env change is the plan approval.
- Files owned: scripts/r2l-release/build-env.worker.json; scripts/r2l-release/build_candidate.py (only if its env cross-check needs to accept the W1=1 marker); tests/test_r2l_release_candidate.py; docs/R2L_WORKER_RELEASE.md. NOT lesson.astro (protected, unchanged).
- Acceptance criteria:
  - K1 build-env.worker.json sets PUBLIC_R2L_W1=1 and leaves all other PUBLIC_* unset. The tool's cross-check accepts a dist with data-r2l-w1-ssr="1" and refuses a mismatch (bite test).
  - K2 a candidate v102 built from base v101b changes only lesson-page assets (plus scriptHashes/publicAssets); the pool grant is carried over unchanged; 2092 protected files verified.
  - K3 rehearsal at 390/768:
    - an ordinary book lesson shows the story text and can be carried to the save screen;
    - one quiz lesson works;
    - the Sky voice story still works;
    - home, rankings and the parent page are unchanged.
  - K4 live after release: the Minhdt test account opens "Rain" with story text without ?w1=1.
- Stop condition: committed claude-bg branch, tests green, completion report. No push/merge/deploy.
- Cost ceiling: Claude team (Max plan, not metered); USD 0 metered.
- Reuse survey: N/A — config flag change only. The existing W1 book reader in lesson.astro is reused as-is, and nothing new is built.
- State inventory: lesson type book/quiz × W1 on × mic allowed/denied × first page/middle/last page/save.
- Operational reality: ships as Worker candidate v102 (base ~/work/r2l-releases/v101b-20261016) + main push. Release needs Phương's "deploy to production". Rollback Worker 97f8638c.
- Tradeoff watch: quiz lessons switch to the W1 flow (2 tries, quest path), which is what Pages production serves.
  - SIGNAL: kids stuck or failing in quiz lessons.
  - QUERY: Workers Logs count of POST /api/submit-read2lead-progress versus GET /read2lead/lesson per day.
  - THRESHOLD: completion ratio below 50% over a week → review the W1 quiz flow.
- Runtime bindings/secrets: N/A — no env.X change (build-time PUBLIC_ flag only).
- Design self-verification: the W1 book reader is the existing approved lesson design. lesson.astro is unchanged; only the flag that enables it changed.
  - Buffet's rehearsal of v102 at 390/768: a book lesson renders and completes to the finish screen. Elon viewed scratch micgate/v102a-16-summary.png ("Con đã đọc xong 'Meet the Mammals!'", +65 💎, 20 XP).
  - LIVE after release: Elon opened "Rain" on the Minhdt test account without ?w1. data-r2l-w1-ssr="1", "Trang 1 / 8", "I love water.", illustration and play button shown: _ops/.playwright-mcp/live-v102-minhdt-rain-390.png (rendered at a 1280 viewport).
  - Verdict: match; the blank page is gone.
- Founder handoff: plain-language report with the rehearsal finish screen; Phương said "deploy to production" 2026-10-17.
- Verified commit: a60f3a0d245c219a8b9d04085f1dc4f91a96b202
- Deployed state:
  - origin/main;
  - Pages production 72e72930 @ a60f3a0;
  - Worker read2lead-story-private-preview version 06a9ae7a-5709-4e17-bf05-842066de6047 @100%, candidate ~/work/r2l-releases/v102b-20261016;
  - rollback Worker 97f8638c.
- Founder-operated surface check: N/A — child-facing lesson page.
- Known test-only issue (not fixed here): a test account holding an UNRELEASED draft story pack ("QA Phuong": "Fruit or Vegetables?") gets 409 content_unavailable and a blank story page. Real children are only assigned released stories.

## Previous acceptance reconciliation — R2L-BOOK-READER-FIX

- PASS — K1:
  - build-env.worker.json sets W1=1; V3 and the rest stay unset;
  - the tool cross-check refuses both mismatch directions (tests);
  - the shipped-env test bites on the old file.
- PASS — K2 v102b proof:
  - only assets/read2lead/lesson/index.html changed, no source changes, 2092 protected files verified;
  - pool grant c95c7ad2 carried (manifest identical);
  - lesson page byte-identical to the rehearsed v102.
- PASS — K3 rehearsal:
  - a book lesson renders and completes to save, with diamonds credited, at 390 and 768;
  - the speak step works with a fake mic;
  - Sky voice story 12/12 complete;
  - home, rankings and /ho-so return 200;
  - v101b is blank for the same lessons.
- SKIPPED — K3 quiz lesson: the synthetic fixture only issues book packs. Quiz lessons now get the same W1 flow Pages production already serves; watched by the tradeoff watch above.
- PASS — K4 live: Minhdt opens "Rain" with story text without ?w1. Public pages and all assets return 200. Pages @ a60f3a0.

## Previous task — R2L-MINNY-COST (complete, live 2026-10-16)

- Task ID: R2L-MINNY-COST (Minny voice for 100 kids under $20/month — packets A+B)
- Status: complete
- Owner: Elon (Lead); builder Mark; reviewer Buffet
- Lane: one background packet (A then B, same worktree — they share student-voice.mjs)
- Branch: claude-bg/r2l-minny-cost from main 4c9f183 (code = live b885fb2)
- Starting commit: 4c9f183
- Spec: _ops/specs/SPEC_R2L_MINNY_VOICE_COST.md (Phương approved plan + decisions 2026-10-16: fixed reply lines; no kid limits, $15/month safety stop; no paid Azure)
- Files owned: functions/lib/read2lead/story-voice.mjs; functions/lib/read2lead/student-voice.mjs; functions/lib/read2lead/story-budget.mjs; scripts/lib/read2lead-story-budget-store.mjs; scripts/r2l-voice-warmup.mjs (new); the story-voice client/result UI file(s) only for the B4 pause message and B6 pronunciation-unavailable note (Mark names the exact file in his report); scripts/r2l-release/* only if the student voice config shape changes (it does: second Mark packet on claude-bg/r2l-release-voice-grant adds a controlled --student-voice-grant option to build_candidate.py + tests/test_r2l_release_candidate.py + docs/R2L_WORKER_RELEASE.md); tests/read2lead-story-turn.test.mjs; tests/read2lead-story-authored-feedback.test.mjs (new); existing story-budget / student-voice tests.
- Acceptance criteria:
  - M1 student voice uses getOrSynthesize (saved audio in account SQL); a second child on the same story causes zero new synthesis for question prompts and authored lines (test with a counting fake AI).
  - M2 interview answer turn: all criteria matched → fixed praise, NO reply/safety LLM call; confirmed-but-wrong → "Good try! " + authored correct answer, replySupport model, no LLM call; uncertain → fixed clarification; story_question/help → existing AI + safety path unchanged (tests for each, incl. known-bad: praise never spoken when any criterion is unmatched).
  - M3 monthly pool $15 (15_000_000 µUSD), debit per claimed action per spec B2, resets each UTC month, transactional in SQL; no per-child/per-day mission limit (test: one child can start many missions while the pool has money).
  - M4 pool exhausted → voice refused, kind Vietnamese pause message, reading + tap answers still work (test + rehearsal screenshot 390).
  - M5 Azure free seconds exhausted → retell screen says pronunciation unavailable in Vietnamese; content score still saved (test).
  - M6 warm-up script dry-run lists every fixed line for Sky with char count; Elon reviews all lines for correctness before release.
  - M7 npm test + build green; student voice no longer expires 2026-10-22.
- Stop condition: committed claude-bg branch, tests green, completion report. No push/merge/deploy/production or paid calls.
- Cost ceiling: Claude team (Max plan, not metered); Workers AI test calls only inside the free 10k neurons/day — USD 0 metered.
- Reuse survey: (1) existing getOrSynthesize + account-SQL TTS cache (_minny-tts.js, account-voice-metadata.mjs) — ADOPTED; (2) Workers AI MeloTTS — REJECTED: robot-quality voice, cached Aura-2 is ~free anyway; (3) Workers AI Aura-1 — REJECTED: still pays per character, the cache is free; (4) Cloudflare AI Gateway response caching — REJECTED: duplicates the in-repo per-text cache and adds a hop; (5) existing monthly budget scope in story-budget.mjs — REUSED/extended.
- State inventory: lesson interview/non-interview × judgment correct/wrong/uncertain/story_question/help × audio cached/uncached × pool has money/exhausted/new month × Azure seconds left/exhausted/failing.
- Operational reality: student voice runs in the Worker (SQL); ships as a Worker candidate via scripts/r2l-release (base ~/work/r2l-releases/v100-20261016) + main push for Pages. Release needs Phương's "deploy to production" in-session. Must be live before 2026-10-22 (batch grant expiry).
- Tradeoff watch: SIGNAL monthly Workers AI paid spend; QUERY aiInferenceAdaptiveGroups sum(totalNeurons) this month minus 10k/day free × $0.011/1k; THRESHOLD $10 → alert Phương, $15 → in-code stop. Second: SIGNAL wrong/confusing authored answer line; QUERY warm-up dry-run review of all lines per released story; THRESHOLD any wrong line blocks that story's release.
- Runtime bindings/secrets: no new env.X. R2L_STUDENT_VOICE_CONFIG value changed: the batch grant became the pool, approvalSha256 c95c7ad2…, approval record _ops/approvals/R2L_MINNY_POOL_APPROVAL_2026-10-16.json. The Worker has a single (production) environment with no Preview counterpart. Confirmed in production in two ways:
  - the wrangler upload of version 97f8638c listed the var;
  - the candidate proof's loaderCheck ran the shipped loader against the shipped manifest + var → enabled, pool budget.
  Pages functions do not read this var.
- Design self-verification: Buffet (tester) rendered the exact v101b candidate (a52cbaa) in the synthetic rehearsal harness at 390 and 768. Screens covered:
  - mid-interview praise reply ("Great job!");
  - retell result with the Vietnamese pronunciation-unavailable note;
  - pool-rest screen: new text, mic hidden, no retry buttons, one "Về đọc sách" button 56px high that navigates to the reading home.
  Elon viewed the 390 screenshots: _ops scratch rehearsal-v101/pool-02-feedback-q3.png, pool2-07-retell-result-details.png, v101b-answer-390-scrolled.png. Verdict: match to the spec wording and states. There is no Claude Design mock for these states: they are text and states inside the existing approved story reader, which is otherwise unchanged.
- Founder handoff: plain-language report to Phương before release (what changes for kids, rehearsal numbers, rollback). He approved with "deploy to production" 2026-10-16.
  Open asks:
  - the 3 pronunciation-brainstorm decisions;
  - the Testbot link for a live logged-in voice check;
  - the Render API key.
- Verified commit: a52cbaa0f40c8a528f9ea34b7b9feb8a6abbf93b (origin/main; Pages production 4e0878fc @ a52cbaa; Worker read2lead-story-private-preview version 97f8638c-82ea-45a3-90ee-2d7d4c9a026d @100%, candidate ~/work/r2l-releases/v101b-20261016; rollback Worker ab54ac40).
- Founder-operated surface check: N/A — child-facing voice; no founder-operated surface.

## Previous acceptance reconciliation — R2L-MINNY-COST

- PASS — M1 saved audio: unit test (counting fake AI). Rehearsal of the exact candidate through the real Worker + DO SQL: aura calls 16 after run 1, still 16 after run 2; run 2's prompts debited 0.
- PASS — M2 authored feedback: tests for praise, wrong answer (replySupport model), uncertain, story_question/help → AI+safety, plus a known-bad (never praise when any criterion is unmatched). Buffet's old-vs-new cross-product run shows only the intended differences. Rehearsal: 24/24 replies from the fixed praise set, 0 llama calls.
  - Limit: the harness fake grader is always correct, so the wrong-answer line was not exercised end to end; it is covered by unit tests.
- PASS — M3 $15 pool:
  - per-action debits match spec B2 (rehearsal: 61,000 µUSD first mission with cold cache, 13,000 µUSD warm);
  - UTC monthly reset test;
  - BEGIN IMMEDIATE transaction;
  - no per-child limit test;
  - a new mission is not offered below 50,000 µUSD remaining (boundary 111,000/110,999 verified).
- PASS (amended) — M4 pool exhausted: voice is refused with HTTP 503 voice_pool_exhausted. "Tap answers still work" was inaccurate: the interview has no tap path. Superseded by Buffet's finding and the a52cbaa fix: honest text, plus one "Về đọc sách" button with no retry loop; new voice stories are not offered, so children get ordinary books. Test + rehearsal screenshots at 390/768.
- PASS — M5 pronunciation-unavailable note: test + rehearsal screenshot.
- PASS — M6 warm-up dry run of Sky: 29 lines, 1,151 chars. Elon reviewed all 12 answer lines; all correct. Q10's wording is clunky (a story content fix, not blocking).
- PASS — M7 npm test 3763/3763, build PASS, release-tool tests 27/27. The pool works with the clock at 2026-10-23 (rehearsal). The old batch expiry is no longer a dependency.
- SKIPPED — a live logged-in voice mission on production: no Testbot credential (asked of Phương). Production behaviour of the cache and pool is proven only on the exact candidate in rehearsal. The live probe and a per-mission neuron reading follow once the Testbot link is available.
- Follow-up (B5) — the $10 alert is Cloudflare's own default budget alert (billing_budget_alert, $10, email, enabled; verified 2026-10-16). R4 spend check added to _ops/scripts/mcp-monitor/daily-health.prompt.md.

## Previous task — R2L-STUDENT-ENTRY (complete, live 2026-10-16)

- Task ID: R2L-STUDENT-ENTRY (code box + clean student switch)
- Status: complete
- Owner: Elon (Lead); builder Mark; reviewer Buffet
- Lane: one background packet
- Branch: claude-bg/r2l-student-entry from main afae68c (live = 24b9bfd + control-doc commit)
- Starting commit: afae68c
- Spec: Codex's owner-approved plan (_ops/archive/codex-student-entry-wip-2026-10-16/CODEX_PLAN.md; Phương: "two access methods (personal link and manual student code), friendly entry instead of raw 401") with ONE Elon deviation under Phương's 2026-10-16 delegation: a device that already holds a VALID student session opens straight to that child's home on the bare /read2lead/ address (kids-have-no-patience); only a device with no valid session sees the code form. The switch bug is fixed at its root: parent "Change student code" must clear the reader session cookie (same-origin POST, idempotent, no DB access), so the previous child can never come back.
- Files owned: functions/_middleware.js; functions/lib/read2lead/account-unified-gateway.mjs; src/lib/read2lead/student-entry.mjs (new); src/components/Read2LeadChildHome.astro; src/scripts/read2lead-child-home.ts; src/styles/read2lead-child-home.css; src/pages/ho-so/ho-so.ts; src/pages/r2l/start.astro (+ its script/style if separate); tests/read2lead-account-unified-gateway.test.mjs; tests/read2lead-student-switch.test.mjs (new); the existing test asserting "child home puts reading before secondary rankings" (update its forbidden-pattern list only as needed).
- Acceptance criteria:
  - E1 no valid session + bare /read2lead/ (and /r2l/start/ without t) → 200 friendly navy/gold Vietnamese page with ONE code box + one button (never the bare English 401 "Student access required").
  - E2 a valid code (trimmed, case-insensitive) or a personal link signs in exactly that student; an invalid explicit code/link never falls back to a remembered student and shows a kind retryable error.
  - E3 valid session + bare /read2lead/ → that child's home (no regression for current kids).
  - E4 parent "Change student code" → server clears the reader session cookie(s) via same-origin POST (idempotent, cache no-store, no DB access); old child's view cleared; next bare /read2lead/ shows the code form; a stale in-flight response cannot restore the old child.
  - E5 protected APIs, private packages, student media stay protected (explicit negative tests: anonymous access to /api/read2lead-progress, /__private/*, media still refused).
  - E6 npm test + build green; known-bad tests (old code shows 401 / old switch keeps cookie) fail on old code.
- Stop condition: committed claude-bg branch, tests green, completion report. No push/merge/deploy/production tools.
- Cost ceiling: Claude team (Max plan, not metered); USD 0 metered.
- Reuse survey: (1) Codex's WIP patch (_ops/archive/codex-student-entry-wip-2026-10-16/source.patch) — ADOPTED as the starting point; (2) existing personal-link (/api/r2l-link) + cookie expiry mechanics — REUSED; (3) external auth (Auth0/Clerk/Cloudflare Access) — REJECTED: children use short codes, no emails/passwords; an IdP adds cost, a third party holding kids' identities and a login flow young kids can't do.
- State inventory: session none/valid/expired/revoked × entry bare URL/?code=/personal link t=/invalid code × parent switch before/after × two tabs / back button / stale pending response.
- Operational reality: gateway paths run inside the Worker (SQL); every change ships as Worker candidate (scripts/r2l-release, base ~/work/r2l-releases/v99-20261016) + main push for Pages. Cookies are HttpOnly; the reader cookie name/attributes are set in account-unified-gateway.mjs.
- Tradeoff watch: remembering a device's session keeps the shared-device risk that a sibling opens the app as the other child. SIGNAL: parent reports of the wrong child shown. QUERY: count of parent "Change student code" POSTs per week (gateway log once Workers Logs is on) vs support messages. THRESHOLD: any confirmed wrong-child report after release → add a "Not you? Đổi bạn" link on the kid home.
- Runtime bindings/secrets: N/A — no new env.X.
- Design self-verification: Elon rendered the exact v100 candidate in the Miniflare rehearsal at 390: code form, invalid-code kind error, lowercase+spaces code → Linh's home with monster + rankings card (_ops/.playwright-mcp/v100-0{1,2,3}-*-390.png). Then LIVE at 390 after release: bare /read2lead/ shows the form; typed wrong code shows the kind error (_ops/.playwright-mcp/live-v100-wrong-code-390.png). Parent switch could NOT be exercised in rehearsal (the harness runs the Worker + static dist, not Pages Functions middleware, so /api/read2lead-session-reset 404s there — the page correctly kept the child and showed an honest error); verified live instead: POST same-origin → 204 no-store with both `__Host-r2l_account` and `__Host-r2l_student_test` expired (HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0), cross-site → 403, GET → 405. Match. 768/1280 not rendered by Elon (Mark rendered 1280).
- Founder handoff: plain-language report with live screenshots; no QA asked of Phương.
- Verified commit: b885fb2eb2d4b722c7486193671d9afd06cfea04 (origin/main; Pages live — reset endpoint 204 observed; Worker read2lead-story-private-preview ab54ac40-ce98-4def-83c8-abe0239ce81c @100% with observability enabled; rollback Worker 2d22515c).
- Founder-operated surface check: N/A — parent surface is used by parents, not the founder; covered by rehearsal.

## Previous acceptance reconciliation — R2L-STUDENT-ENTRY

- PASS — E1 bare /read2lead/ and /ho-so/ with no session → 200 friendly Vietnamese code form (live curl 200 + `home-entry-form`; live screenshot).
- PASS — E2 code trimmed/case-insensitive (rehearsal " r2l-synthetic-phone " → home); invalid code → kind retryable error, never a remembered child (live screenshot; gateway tests).
- PASS — E3 tab-remembered child reopens home; rejected remembered child forgotten (tests; Buffet). Scope note: across NEW tabs the code form shows (HttpOnly cookie, no localStorage credential on shared devices) — Elon decision.
- PASS — E4 parent switch clears both reader cookies server-side (live 204 + exact Set-Cookie expiry; cross-site 403; GET 405); stale responses dropped (ho-so.ts revision guard, Buffet).
- PASS — E5 protected surfaces still refused (live: /read2lead/lesson 401, wrong-code URL 401; 16-variant gateway attack by Buffet).
- PASS — E6 npm test 3743/3743, build PASS, new tests fail on old code (gateway 5/36, switch 10/14).
- SKIPPED — parent switch in rehearsal (harness lacks Pages middleware) — covered live.
- Follow-up — a raw URL with a wrong `?code=` still shows the host's bare "Student access required" (pre-existing; typed codes never hit it).

## Previous task — R2L-TAKEOVER-P1P2 (complete, live 2026-10-16)

- Task ID: R2L-TAKEOVER-P1P2 (rankings back + chosen monster everywhere + Worker release tool)
- Status: complete
- Owner: Elon (Lead); builders Mark (A: rankings), Mark (B: monster); then Mark (C: release tool) when a slot frees (max two active workers); reviewer Buffet
- Lane: two parallel background packets with disjoint file sets; C queued
- State inventory: rankings — empty/populated board, test/bot/expired accounts present/absent, tie/no tie, own child on/off top list; monster — chosen/not chosen × level L0/L1/L2+ × surface (home, hồ sơ, companion, board row); release tool — base present/missing, changed/unchanged dist asset, new/existing inline script, `__private` file altered/untouched.
- Operational reality: production = Pages 8fd5fc80 + Worker 97b4bceb (`read2lead-story-private-preview`) at bd3fcb7, both env R2L_ACCOUNT_MODE=unified-v1 (verified 2026-10-16). Gateway routes (/read2lead*, /ho-so*, /api/read2lead-*) run inside the Worker against SQL, so every packet here ships only via BOTH a main push (Pages) AND a Worker version built from candidate-v98 (Codex folder theme-match-20261016/release/header-followup/candidate-v98). ~611 accounts; the board scan over all accounts is in-process.
- Branch: claude-bg/r2l-ranks, claude-bg/r2l-monster, claude-bg/r2l-release-tool (each from origin/main bd3fcb7)
- Starting commit: bd3fcb77cc979089dcbbe3539f7e0df70a8e824f
- Spec: Phương's words 2026-10-16 — "the old ranking of all the students, separate in 2: XP ranking and diamond ranking … visible where the kids can see it most easily (all kids) so it gives them a hype" and "kids can choose their monster freely now, but what's shown at low level is still the egg or the ugly avatar, not the monster". Elon decisions: boards are ALL-TIME across all real students (no weekly reset, no start-date gate, no bots); XP board = total_xp; diamond board = current diamond balance (no lifetime-earned field exists; matches the old board); test/bot/shared/disabled/expired accounts excluded; a chosen monster is shown at EVERY level on every surface; egg only for a child who has never chosen.
- Files owned:
  - A (rankings): functions/api/read2lead-leaderboard.js; functions/lib/read2lead/learning-stars-board.mjs; functions/lib/read2lead/learning-stars.mjs; src/pages/read2lead/leaderboard.astro; src/scripts/read2lead-stars.ts; src/components/Read2LeadChildHome.astro; src/scripts/read2lead-child-home.ts; src/styles/read2lead-child-home.css; any new src/styles/read2lead-stars*.css; tests/*leaderboard*/*stars* (new or existing).
  - B (monster): functions/api/_read2lead-v2-state.js; src/pages/ho-so/ho-so-kid-view.ts; src/lib/egg-renderer.ts; src/lib/monster-builder.ts; src/lib/*monster*render* helpers; src/pages/read2lead/companion.astro and its script; tests/*monster*/*avatar*/*egg*/*companion* (new or existing).
  - C (release tool): new scripts/r2l-worker-candidate.py + tests/test_r2l_worker_candidate.py + docs/R2L_WORKER_RELEASE.md. Never touches app source.
- Acceptance criteria:
  - A1 /api/read2lead-leaderboard returns two all-time boards (xp, diamonds) over every eligible real student, ranked desc with ties sharing a rank, own row included; excluded accounts never appear.
  - A2 kid home shows a prominent rankings card ABOVE the fold at 390px (top 3 of each board + the child's own rank), tapping opens the full board.
  - A3 full board page has two tabs (XP / Kim cương) with name, monster avatar, value; own row highlighted; works at 390/768/1280.
  - B1 a child with a stored chosen monster sees that monster (not egg, not basic) at every level on home, hồ sơ, companion page and leaderboard rows.
  - B2 a child with no stored monster still sees the existing egg/basic flow (no regression); chosen parts are not stripped by level unlock rules.
  - C1 tool builds candidate vN+1 from a base candidate (hard-linked copy) + repo build output + repo server source, updates manifest publicAssets/scriptHashes, writes wrangler config; asserts every `__private` content file (story packages + illustrations) is byte-identical to the base; refuses to run if the base is missing. Prints but NEVER runs upload/deploy.
  - All: full `npm test` green; `npm run build` green; known-bad tests for each fix fail on the old code.
- Stop condition: each packet stops at a committed claude-bg branch with tests green and a completion report. No push to main, no deploy, no Cloudflare/KV/D1/R2 writes, no paid provider calls.
- Cost ceiling: Claude team (Max plan, not metered); USD 0 metered spend.
- Reuse survey: (1) the retired all-student leaderboard (archive/retired-rankings/read2lead-leaderboard.js.txt) — REUSED for ranking semantics, minus seasons/bots; (2) Codex's existing learning-stars board module + monster renderer — REUSED, extended not replaced; (3) external leaderboard libraries/services (e.g. Redis sorted sets, LootLocker, PlayFab leaderboards) — REJECTED: ~600 rows sorted in-process from the existing SQL store; an external service adds cost, credentials and a second copy of children's data. (4) Codex's prepare.py release scripts (Codex private folder) — ADOPTED as the basis for C, committed and generalized.
- Tradeoff watch: diamond board ranks by balance, so spending on gifts lowers rank. SIGNAL: kids stop redeeming gifts. QUERY: admin gift-redemptions count per week vs prior 4-week average (read admin:gift-redemptions:v1 entries). THRESHOLD: redemptions drop >50% for 2 consecutive weeks after release → switch the diamond board to lifetime-earned (needs a new counter).
- Runtime bindings/secrets: N/A — no new env.X; uses existing READ2LEAD_CODES/READ2LEAD_PROGRESS interfaces (SQL-backed in the Worker).
- Design self-verification: Elon rendered the EXACT release candidate (~/work/r2l-releases/v99-20261016, byte-identical to what was uploaded) in the committed Miniflare rehearsal (scripts/r2l-release/rehearse.mjs, synthetic accounts, network off) at 390 and 768: kid home (chosen monster whole, rankings card above the fold with whole monsters, own rank), full board XP + Kim cương tabs (podium, own row pinned), companion save → home shows saved monster; 0 console errors. Compared against the existing navy/gold theme and the old leaderboard semantics (no Claude Design mock exists for this restore). Screenshots: _ops/.playwright-mcp/v99b-board-diamonds-390.png, v99-final-home-390.png (768 render), v99-home-390.png, v99-board-390.png. Rehearsal first surfaced the empty-detail fallback blob and the clipped/fragmented avatars — both fixed and re-rendered before release. Match.
- Founder handoff: plain-language report to Phương with before (green blob / empty weekly board) vs after screenshots; no QA asked of him. Not agent-verifiable: the logged-in LIVE screens with a real student (Elon has no test-account credential; the anonymous bundle 404 is by design) — live verification is via the API payload (r2l-ranks-v2, 9 participants per board, real monsters), deployed version ids, and byte-identical candidate assets.
- Founder-operated surface check: N/A — no admin surface touched.
- Verified commit: 24b9bfd8859b016ad156d71b8896049666411f2a (origin/main; Pages 4c4ff55b production success; Worker read2lead-story-private-preview version 2d22515c-e9bf-4795-9aab-dd4ae0fad7ad @100%; rollback Worker 97b4bceb).

## Previous acceptance reconciliation — R2L-TAKEOVER-P1P2

- PASS — A1 API two all-time boards over eligible real students: live `/api/read2lead-leaderboard` returns version r2l-ranks-v2, xp + diamonds, 9 participants each, ties share rank (tests read2lead-stars-board 12/12; Buffet repro).
- PASS — A2 home card above the fold at 390 with top 3 + own rank, taps to board (rehearsal screenshot; card y≈575–730 of 844).
- PASS — A3 full board two tabs, podium, own row pinned, 390/768 rendered in rehearsal. 1280 rendered by Mark (qa/r2l-home-monster/), not by Elon.
- PASS — B1 saved monster at every level on home, hồ sơ, lesson header, companion, board rows (r2l-saved-monster-shows 18 tests + rehearsal save→home).
- PASS — B2 never-chosen child renders the real BASIC white monster (was the green fallback blob) — Buffet verified BASIC config parts exist.
- PASS — B3 no progress field dropped (round-trip test).
- PASS — C1 release tool: hard-link candidate, protected `__private` 2092 files verified, manifest/CSP, wrangler config, prints-only; 18 unittests; two-generation write-through bug caught by Buffet and fixed.
- PASS — All: npm test 3720/3720, build PASS, known-bad tests fail on old code.
- SKIPPED — logged-in live screenshot with a real/test student: no credential available to Elon (R2L_TEST_ACCOUNT_CODE is a secret); covered by byte-identical candidate rehearsal + live API payload.
- Deviation — lesson.astro (protected) changed by one condition under _ops/specs/SPEC_R2L_MONSTER_EVERYWHERE.md on Phương's delegated authority.

## Previous task — R2L-P0-CONTROLS (Codex, historical)

- Task ID: R2L-P0-CONTROLS
- Status: complete
- Completion scope: isolated base and control reconciliation only; application baseline remains red; P0 still open.
- Owner: Codex
- Session ID: codex-r2l-controls-20260917
- Lane: control reconciliation and isolated implementation-base setup; no app fixes
- Branch: codex/r2l-self-learn (new worktree); _ops/main docs; shared hub main control pointers only
- Starting commit: 5963370774799ed919a3978c5d9f98175bab9263
- Worktree: /home/felixbuilderhub/work/repos/hub-codex-r2l-self-learn
- Spec: _ops/specs/SPEC_R2L_SELF_LEARN_V1.md P0-CONTROLS; P0_VERIFY.md findings
- Files owned: _ops/specs/read2lead-self-learn/{P0_CONTROLS.md,STATUS.md,DECISIONS.md}; append-only _ops/AGENT_LOG.md; shared hub .founder-os/products/read2lead/{PRODUCT.md,EVIDENCE.md,BUDGET.md,CONTROL.md,CHECKPOINT.md}; new worktree same five control files plus AGENTS.md, CLAUDE.md, docs/ENV.md; private /home/felixbuilderhub/r2l-p0-controls-20260917-N9UQY2/.
- Acceptance criteria: reconcile remote/local base and legacy ownership; create one isolated worktree with no unrelated source commits; prove inherited hook allow/deny without changing real indexes; existing governance regressions pass; exact CI/gate gaps and bounded remediation documented; preserved originals and reproducible checkpoint.
- Stop condition: controls report and safe worktree verified; no application fixes, dependency installs, CI weakening, credential use, live-data access, paid calls, push, merge or deployment.
- Cost ceiling: USD 0 metered.
- Reuse survey: N/A — existing Git worktree, Company OS gates/tests and control documents; no new product capability or installed verifier.
- State inventory: expected/drifted SHA; free/occupied branch; guarded/unguarded worktree; docs allowed/unreviewed source blocked; current/historical ownership; green/red baseline.
- Operational reality: local main differs from remote by one AGENTS.md-only commit; all application source is identical. Legacy agents/processes and dirty source/control work must not be disturbed.
- Tradeoff watch: retain tested base 5963370 after proving remote d1132a2 ancestry and AGENTS-only difference; zero source imports from old feature branches. No green-app claim from governance tests.
- Design self-verification: N/A — nonvisual controls/docs and Git setup only.
- Founder handoff: self-verified controls, measured limitations, exact next bounded task; not a request for founder QA.
- Tests: actual worktree hook docs-allow/source-deny PASS; real indexes unchanged; collision good/bad PASS; 61 governance regressions + 112 bite checks + self-canary PASS; build/complete gates PASS. Existing application baseline remains 2149/1, backend 206/0 and 205/1, Astro 1278 errors; not rerun.
- Recovery: private ops-before.tar and hub-before.tar; preserve prior history and compare files before scoped recovery.
- Blockers: application baseline still red; no push/release permitted. No blocker established for local control setup.
- Next action: claim test-only R2L-P0-CONTROLS-TRACKER in this same worktree; exact file and acceptance in P0_CONTROLS.md section 4A. No source fixes, installs, push or deploy performed by this packet.

## Previous acceptance reconciliation — R2L-P0-CONTROLS (Codex)

- PASS — remote d1132a2/local 5963370 differ only by one AGENTS.md commit; new codex/r2l-self-learn worktree established at tested 5963370 with no unrelated feature source.
- PASS — inherited project resolution/hook path; actual synthetic docs allowed and unreviewed source denied; real indexes unchanged; collision positive/negative controls.
- PASS — 61 governance regression tests, 112 registered bite checks and engine self-canary; build/complete gates for this nonvisual control packet.
- PASS — current product/evidence/budget notices and exact eight-file branch documentation set; historical text and original work preserved.
- PASS — CI/gate gaps and bounded tracker/L0/static remediation in _ops/specs/read2lead-self-learn/P0_CONTROLS.md; no waived check.
- N/A — application/UI tests or deployment this packet: no application/test/CI behavior edits; prior failing baseline remains explicitly unresolved.
- Deviation: no remote server-side protection or current-spend verification; no claim these local checks establish either. Deployed resource separation remains later P0-ISOLATION work.
- Handoff: eight uncommitted worktree docs, five shared control updates, ops report/STATUS/DECISIONS/log; no commit/push/merge/deploy. Exact inventory and restore evidence: /home/felixbuilderhub/r2l-p0-controls-20260917-N9UQY2/.

## Previous completed packet — R2L-P0-VERIFY

- Task ID: R2L-P0-VERIFY
- Status: complete
- Completion scope: offline measurement and recovery packet only; baseline failures remain open; P0 NOT complete.
- Owner: Codex
- Session ID: codex-r2l-verify-20260917
- Lane: offline baseline verification, no application fixes
- Branch/commit: _ops/main 431c614; pinned hub main 5963370; backend main 6f0c5ec; governance checkpoint bb72860 (clean).
- Files owned: _ops/qa/r2l-p0-verify/{runner.py,canary.py,storage.mjs,test_runner.py}; _ops/specs/read2lead-self-learn/{P0_VERIFY.md,STATUS.md,DECISIONS.md}; append-only _ops/AGENT_LOG.md; hub .founder-os/products/read2lead/{CONTROL.md,CHECKPOINT.md}; private /home/felixbuilderhub/r2l-p0-verify-20260917-skTXaI/.
- Acceptance criteria: proven external-traffic and credential/storage isolation; scoped baseline commands with raw outputs; source/dirty-work archive restore checks; synthetic recovery and negative controls; exact baseline failures and next packet; all original work preserved.
- Stop condition: evidence report/checkpoint complete or exact isolation/dependency blocker; no application fix, install, live-data request, paid API, deletion, redesign or deployment.
- Cost ceiling: USD 0 metered.
- Reuse survey: (1) Bubblewrap — adopted: installed OS network/filesystem isolation. (2) Linux unshare — rejected as sole runner: network namespaces alone do not hide credentials/files. Existing Node/Python test runners reused.
- State inventory: sandbox unavailable/denied; isolation good/bad; dependency present/missing; test pass/fail; restore match/corruption; conflicting source/ownership.
- Operational reality: tests may call paid services or mutate broad child records; fixture mocks alone do not isolate a process. Host repositories and credentials must remain inaccessible from tests.
- Tradeoff watch: strict isolation can expose missing dependencies; any successful external socket or visible credential path stops the run before application code.
- Design self-verification: N/A — no UI implementation.
- Founder handoff: evidence-backed baseline and bounded next action; no founder bug hunt.
- Recovery: /home/felixbuilderhub/r2l-p0-verify-20260917-skTXaI/control-before.tar and hub-control-before.tar; restore only scoped files after comparing later work.
- Tests: 12 runner controls PASS; discovery/build/type freshness PASS; hub 2149 pass/1 fail; standalone backend 206 pass; hub/backend 205 pass/1 fail; Astro 1278 errors/107 hints; source/dirty/synthetic restore and negative controls PASS. See P0_VERIFY.md and checksum-bound final-*.result.json.
- Blockers: no blocker to this completed measurement packet. Application baseline is red; stale-checkpoint/gift races reproduced. Integration worktree/base, CI remediation and deployed resource separation remain unresolved; no app implementation authorized by this checkpoint.
- Next action: claim R2L-P0-CONTROLS on resume; reconcile/select isolated integration base and gates, scope exact baseline remediation. No redesign, live data or deploy.

## Previous acceptance reconciliation — R2L-P0-VERIFY

- PASS — pinned sources, task ownership and pre-implementation build gate.
- PASS — OS network/filesystem isolation, positive local execution and 12 runner tests including known-bad controls.
- PASS — all baseline commands executed with raw evidence; hub 2149/1, standalone backend 206/0, hub/backend 205/1, Astro 1278 errors/107 hints; failures identified, not waived.
- PASS — discovery/build/type freshness; source/dirty patches/selected untracked delivery files/synthetic restore and deliberate corruption.
- PASS — stale checkpoint, sequential/concurrent submits, competing redemptions and interrupted writes measured; defects retained in report, not fixed.
- PASS — original work preserved; 2216 comparisons; no application edit, install, live data, spending, retired-agent dispatch or deployment.
- N/A — UI/render/deployed parity: offline QA harness and documentation only.
- NOT VERIFIED — deployed resource separation, real D1/R2 engine recovery and release readiness; later recorded P0/P2 work, not this packet's completion claim.
- Deviation from spec: synthetic media/table envelopes prove serialization only, not real storage-engine durability. P2 actual-runtime proof remains required. Full evidence: _ops/specs/read2lead-self-learn/P0_VERIFY.md.
- Uncommitted handoff: QA/report in _ops/main 431c614; this CONTROL/CHECKPOINT on hub main 5963370. No source commit/merge/push. Exact inventory: /home/felixbuilderhub/r2l-p0-verify-20260917-skTXaI/workspace-state.json.

## Previous completed packet — R2L-P0-BASELINE

- Task ID: R2L-P0-BASELINE
- Status: complete — seven-section read-only audit; P0-VERIFY remains unrun
- Owner: Codex
- Session ID: codex-r2l-solo-20260917
- Lane: documentation / baseline audit
- Spec: _ops/specs/SPEC_R2L_SELF_LEARN_V1.md, P0; durable state _ops/specs/read2lead-self-learn/STATUS.md
- Acceptance criteria: seven evidenced P0_BASELINE sections; preserve all dirty work and historical records; exact safe P0-VERIFY plan.
- Files owned: _ops/specs/read2lead-self-learn/P0_BASELINE.md, STATUS.md, DECISIONS.md; this control/checkpoint; current entry notices; append-only _ops/AGENT_LOG.md.
- Stop condition: documented read-only baseline; no unknown-side-effect application tests, remote data, installs, redesign or deployment.
- Cost ceiling: USD 0 metered.
- Reuse survey: N/A — source/configuration audit and governance reconciliation, no new product capability.
- Tradeoff watch: audit evidence is not test evidence; threshold zero claims of product completion from unrun tests.
- Design self-verification: N/A — no UI change.
- Founder handoff: local evidence/report, not a request for Phuong to find defects.
- Governance evidence: bb72860; 112 bite checks and 61 tests passed, solo verification independent=false.
- Rollback: private recovery archives; never restore broad archives over dirty working directories.

## Previous acceptance reconciliation — R2L-P0-BASELINE

- PASS — seven-section P0_BASELINE report and exact Git/ownership reconciliation.
- PASS — governance: bb72860; installed 112 bite checks + 61 tests, solo not independent.
- PASS — preservation: 2,216 comparisons plus known-bad byte-change control.
- PASS — documented sandbox/test/restore plan; next task R2L-P0-VERIFY, unclaimed.
- N/A — UI, provider and production proof: no app source changes or release.
- NOT RUN — application baselines and synthetic storage recovery; P0 not complete.

## Historical control record — preserved verbatim below

Legacy role/dispatch/approval clauses and old active-task labels are historical.
Their product data hazards remain relevant; no old production action is authorized.

# Control — Read2Lead

- Product: Read2Lead
- Current goal: **STUDENTS-ONLY, STEADY STATE** — growth plan cancelled 2026-08-02; R2L-BOOK-QA audit COMPLETE 2026-08-03 (431/431 books, $0: 94 pass · 113 typo-fix proposals · 190 review pile · 34 flagged; book_107734 removed live). TWO HANDOFF STEPS remain in `_ops/outbox/book-audit/FINISH_CLEANUP_RUNBOOK.md` (founder-approved, permission-classifier-blocked in the closing session): (1) shelf-removal write for the 35 approved books, (2) `company merge claude-bg/bookqa` (tip f17b3e9, Buffet-approved). FUTURE (own packet, founder-gated): apply archived typo fixes + republish (audio-mismatch design note in spec follow-ups). Audit data of record: `_ops/outbox/book-audit/qa_state/` (431 verdicts).
- Latest staging URL: PRODUCTION — https://felixbuilderhub.com (rewards merged 2026-07-19, dbb65bd)
- Active workers: 0 (all lanes cleared)
- Last updated: 2026-08-01 (R2L-OPEN-ACCESS backend MERGED TO PRODUCTION on Phương's "merge GO" — abb34a8; prod smoke PASS: /api/signup live and DARK, 503 signup_disabled. Going live gated by the spec's launch checklist: welcome page + Turnstile keys + CF edge rate-limit rule + Phương flips config:signup_enabled. Voice decision = Aura-2 luna + loudnorm, awaiting founder ear-check of louder samples; coin→diamond balance migration STILL pending Phương's separate OK)

## Operating team

| Agent | Role | Current authority |
|---|---|---|
| Claude | Lead + Reviewer | Plans, dispatches, reviews, and integrates |
| Aider Senior (DeepSeek V4 Pro) | Senior worker | Features, multi-file changes, complex logic via `aider-senior` |
| Aider Junior (DeepSeek V4 Flash) | Junior worker | Renames, simple edits, tests via `aider-junior` |
| Claude Sonnet (background worker) | Coding worker | General first-choice dispatch option alongside Aider — own isolated worktree/branch (`claude-bg/<topic>`), commits/pushes its own branch only. See `~/.claude/rules/claude-bg-dispatch.md`. |
| Lonewolf | Read-only bridge | Explains progress, decisions, learning, budget, and blockers |

Decision path: `Phuong -> Claude -> Aider/Claude Sonnet -> Claude review -> Phuong approval`.
Codex and Cline are retired org-wide (see `_ops/AGENTS.md`) — this table was
stale until 2026-07-05.

## Current task

- Status: active
- Started: 2026-08-02
- Task ID: R2L-BOOK-QA
- Lane: product (quality audit — proofreading + categorization of the 432 PUBLISHED books; founder request 2026-08-02 "system to categorize and proofread the books, some have typos". RE-SCOPED same day when the expansion was cancelled: the audit targets the LIVE library, verdict `fixed` means a RECORDED FIX PROPOSAL — no live book text changes without Phương's per-list OK.)
- Spec: `_ops/specs/SPEC_R2L_BOOK_QA.md` — approved by Phương 2026-08-02, re-scope note at top (decisions: auto-fix ≤5 clear typos as proposals; strict auto-reject; borderline → 🟡 founder pile).
- Owner: Mark (backend packet, worktree `mark-bookqa`). Buffet reviews. Elon integrates and runs the real 432-book audit.
- Problem: StoryWeaver books are community-written — typos, grammar errors, and off-tone content exist, and 432 of these books are in front of Phương's real students TODAY with no proofread ever done. The pre-publish hard gate still lands so any future publishing (if the founder ever reopens expansion) cannot spend TTS money on an unchecked book.
- Approach: new `backend/book_qa.py` — 4 gates per book (mechanical reuse, AI proofread, kid-appropriateness, 12-topic categorization) via ONE whole-book Gemini free-tier call (OpenRouter fallback); verdicts pass/fixed/quarantine/reject; auto-fixes recorded per page + CC-BY change note; `qa_state/<slug>.json` + `--resume` checkpoint + `--report` founder markdown; HARD GATE in `process_books.py`: no TTS/enrich/publish without verdict pass/fixed (missing state = refused). Source corpus dirs never mutated. Full detail in spec.
- Acceptance criteria: the 7 bite tests in spec §Bite tests (seeded typo→fixed with exact corrections; 12-typo→quarantine; violent→reject; sad-ending→quarantine; clean→pass; publish-path refusal with NO TTS call for reject/missing-state; malformed LLM JSON→quarantine after one retry); report shows counts + full 🟡 list + 10-random-✅ spot-check sample; existing pipeline behavior unchanged for books with pass/fixed state.
- Files owned: Mark — `backend/book_qa.py` (NEW), `backend/process_books.py` (publish-path gate only), Python tests per backend convention (e.g. `backend/test_book_qa.py`). Elon — this CONTROL.md + the spec. No app/frontend files.
- Non-goals: no app changes (topic-filter UI is later); no re-shelving logic (reading-load system untouched); no TTS/audio work (separate task, funding decision open); no admin review page (markdown report first); no changes to already-published 432 books in this packet (back-QA of published corpus is a follow-up decision).
- Stop condition: bite tests pass + Buffet SHIP + founder gates PASS; then a REAL 20-book pilot run whose report Phương reads before any full-corpus run.
- Cost ceiling: Claude team (Max plan, not metered). Runtime ≈ $0 (Gemini free tier; OpenRouter fallback pennies; explicitly NO TTS spend in this task).
- Reuse survey (rule 21): (1) existing enrichment LLM client/whole-book-call pattern in process_books.py — ADOPTED for the QA call; (2) existing mechanical validation (PIL verify, attribution hard-fail, page parser) — ADOPTED, extended not duplicated; (3) existing checkpoint/--resume convention — ADOPTED; (4) book_quarantine:<level> KV keys — NOT used yet (QA state stays file-local until publish; KV quarantine is a later integration); (5) external spell-check libs (aspell/hunspell) — REJECTED: the LLM call already covers typos in context, a wordlist can't (proper nouns, invented kid-words like "Chikkiri"); (6) building a web review UI — REJECTED for now, markdown report suffices for one founder.
- State inventory: per book — pass / fixed(≤5) / quarantine(>5 typos, heavy grammar, borderline content) / reject(strict list) / missing-state (publish refused) / LLM-malformed (retry once → quarantine) / LLM-unavailable (book skipped, checkpoint not advanced — never silently passed). Report states: batch with 0 🟡 (say so explicitly), reject-rate spike >2× running average (flagged in report per Tradeoff watch).
- Operational reality: the AI is sorting content for real Vietnamese children learning English; a wrong ✅ puts a violent or broken story in front of a 6-year-old with narration, and nobody will file a bug — the parent just quietly loses trust. That is why reject/quarantine fail toward the founder's eyes, why malformed output can never become pass, and why every batch report carries a random-✅ spot-check sample so a drifting model gets caught by skim, not by incident.
- Runtime bindings/secrets: GOOGLE_API_KEY (Gemini free tier) + OPENROUTER_API_KEY fallback — both already used by enrichment, locations per existing runbook. No new secrets, no Cloudflare bindings.

## Previous task — R2L-OPEN-ACCESS (backend)

- Status: complete — and the LAUNCH IS CANCELLED (founder ruling 2026-08-02: students-only; endpoint stays dark PERMANENTLY; spec marked CLOSED; welcome page/Turnstile/edge-rule/flag-on all void). Code remains merged on production (abb34a8), reviewed and harmless — reopening someday needs only the spec's checklist.
- Started: 2026-08-01
- Task ID: R2L-OPEN-ACCESS
- Lane: product (growth — self-serve free signup; removes the founder-as-signup-endpoint bottleneck)
- Spec: `_ops/specs/SPEC_R2L_OPEN_ACCESS.md` — approved via the growth plan, Phương "proceed" 2026-08-01. Founder decisions recorded there: everything free for now (3-pack allowance as the cost fuse), 1-book TTS test only, grow-first-charge-later.
- Owner: Mark (backend packet, worktree `mark-signup`). Buffet reviews the diff. Elon integrates. Steve's welcome-page UI is a SEPARATE later packet, blocked on a founder-approved Claude Design mock (design-first rule).
- Problem: access is 100% manual — a parent messages Phương on Zalo and he hand-creates a code in `/admin/codes`. That human bottleneck, not cost, is what stops "free for everyone": marginal cost per reader is near zero (book audio pre-generated in R2; the one expensive path, pack generation, is already metered by `uses_remaining`).
- Approach: reuse the code-record model wholesale — extract `functions/api/_code-factory.js` from `admin/codes.js`; new public `functions/api/signup.js` (name/age/gender only, optional parent-Zalo; creates `origin:'self_serve'` code with `uses_total:3`, `expiry_days:90`; returns code + magic link via the existing `r2l_link` pattern; SHIPS DARK behind `config:signup_enabled`); abuse fences (Turnstile siteverify fail-closed, `rl-signup:<ip>` 3/day, `config:signup_daily_cap` default 50 + daily counter, mirroring the Free Talk cap pattern); `scripts/cleanup-dormant-codes.mjs` (dry-run default). Full detail in the spec.
- Acceptance criteria: (1) valid signup (flag on, Turnstile pass) → unique code + working magic link, record byte-compatible with admin-created codes; (2) admin creation unchanged after the factory extraction; (3) bite tests all FAIL CLOSED — flag off→503, secret missing→refused, bad token→refused, 4th same-IP same-day→refused, global cap→refused, age out of 5–14→refused; (4) magic link resolves without burning anything; (5) cleanup dry-run lists only dormant self-serve codes, never admin codes or active kids; (6) `node --test` green, no new deps.
- Files owned: Mark — `functions/api/_code-factory.js` (NEW), `functions/api/signup.js` (NEW), `functions/api/admin/codes.js` (refactor to factory only), `functions/api/_rate-limit.js` (additive signup limiter), `scripts/cleanup-dormant-codes.mjs` (NEW), tests under `tests/`. Elon — this CONTROL.md + the spec. No other files.
- Non-goals: no welcome page UI (Steve, later, design-first); no admin `codes.astro` changes; no change to pack-generation metering, Free Talk caps, or any kid-facing surface; no Turnstile widget creation (founder/authed session); flag stays OFF — flipping `config:signup_enabled` is Phương's launch call.
- Stop condition: acceptance criteria pass + Buffet SHIP + founder gates PASS. The endpoint ships dark; going live = welcome page shipped + Turnstile keys set + Phương flips the flag.
- Cost ceiling: Claude team (Max plan, not metered). Runtime $0 — KV within plan, Turnstile free.
- Reuse survey (rule 21): (1) existing admin code-creation logic — ADOPTED via extraction, not duplication; (2) existing `r2l_link` magic-link mint — ADOPTED; (3) `_rate-limit.js` IP-limit pattern — ADOPTED additively; (4) Free Talk's KV-config global-cap pattern — ADOPTED for the signup tap; (5) Cloudflare Turnstile (free, native) — ADOPTED over hand-rolled captcha/email verification (REJECTED: PII + friction for kids); (6) a separate accounts/auth system — REJECTED, the code IS the account.
- State inventory: signup states — flag off (503); flag on + fences pass (code minted); Turnstile missing-secret / bad-token (refused); IP over 3/day (refused); global cap hit (refused); invalid age/name (refused); KV write failure mid-mint (no partial record — code write is the last step). Cleanup states — dormant self-serve (deleted on --apply), self-serve with progress (never touched), admin-created (never touched), dry-run (writes nothing).
- Operational reality: every record this endpoint mints is a potential real child on a Vietnamese phone; a bot flood is founder VND (gift budget) and namespace pollution, which is why every fence fails closed and the whole endpoint ships dark until Phương flips the flag. Self-serve codes mix into the same KV namespace the leaderboard scans — cleanup keeps the dormant tail short until the Phase-3 hardening lands.
- Runtime bindings/secrets: existing `READ2LEAD_CODES` KV only. NEW env `TURNSTILE_SECRET_KEY` (+ site key for the later UI) — created by Phương in dashboard, needed in Production AND Preview before flag-on; endpoint refuses signups if flag is on without it.

## Previous task — R2L-REWARDS-REDESIGN

- Status: complete (merged 2026-07-19; coin→diamond migration still pending Phương's OK)
- Started: 2026-07-18
- Task ID: R2L-REWARDS-REDESIGN
- Lane: product (reward economy redesign — diamond currency, free Silver shop, page-based diamond rewards)
- Spec: `_ops/specs/SPEC_R2L_REWARDS_REDESIGN.md` — FINAL, approved by Phuong 2026-07-18
- Owner: Mark (backend — Phases 1-3) + Steve (frontend — Phases 4-5). Buffet reviews combined diff. Elon integrates.
- Problem: Kids earn coins (🪙) from reading lessons and spend them in a monster shop that "no kid ever talked about" (founder). Meanwhile, diamonds (💎) — the currency for real-gift redemptions kids ARE excited about — are only awarded by teachers manually. The reward loop does not motivate reading. Currency redesign: merge coins→diamonds, award diamonds per page read, make the monster shop free at Silver rank.
- Approach: Three changes — (1) **Diamond rewards for reading**: 5💎 per page in book lessons, grade-based diamonds for standard packs (S=10, A=8, B=4, F=0), confetti + sound celebration; (2) **Free shop at Silver rank**: all monster shop items show 0💎 for Silver+ kids (L2+); (3) **Currency consolidation**: coins→diamonds migration at 2🪙=1💎, all reward tables converted to diamonds, coin-only code paths removed. See spec §3 for full design.
- Acceptance criteria: (1) Backend: all GRADE_TIERS coin rewards→diamonds, executeBuy sets price=0 for Silver+, buildShopView shows free items, chest/quest/season rewards all converted, migration script runs, page-based 5💎/page rewards, standard-pack S=10/A=8/B=4/F=0, XP unchanged; (2) Frontend: shop shows 💎 prices, Silver+ kids see "Free"/"0💎", page-completion "+5💎" animation with confetti, chime sound, all coin references replaced; (3) Tests: node --test, npx astro check, npm run build all pass; (4) Migration: dry-run + live run, no kid has coins>0 post-migration; (5) E2E: book lesson→diamonds+confetti, standard pack→grade diamonds, Silver→free shop, below-Silver→diamond prices, gifts unchanged, classroom rewards unchanged; (6) Amendment 2026-07-18 (spec §11): page diamonds credited even when the overall book fails (N passed pages → exactly N×5💎, grade bonus still gated); monster shop opens without the v3 flag, Header menu entry + one cross-link each way with the gift shop; monster-shop diamond UI matches the gift shop's language (gold tokens, "Kim cương của con", spaced "N 💎"); daily-login MAX_STREAK stays 10 (day count, not currency).
- Files owned: Mark (backend): `functions/api/_read2lead-v2-state.js`, `functions/api/_read2lead-shop-v2.js`, `functions/api/_read2lead-chests.js`, `functions/api/_read2lead-quests.js`, `functions/api/_read2lead-seasons.js`, `functions/api/submit-read2lead-lesson.js`, `functions/api/read2lead-shop-buy.js`, `functions/api/read2lead-shop.js`, `scripts/convert-coins-to-diamonds.mjs` (NEW), `functions/api/read2lead-shop-list.js` (amendment §11: stale `coins` field → `diamonds`), and per §11.9 post-review: `functions/api/read2lead-quest-claim.js`, `read2lead-chest-open.js`, `read2lead-daily-chest-claim.js` (frozen top-level `coins` responses) plus `tests/read2lead-stranded-rescue.test.mjs`, `tests/read2lead-w2-endpoints.test.mjs`, `tests/read2lead-w2-submit-integration.test.mjs`, `tests/v5-cosmetic-shop.test.mjs` (regression-hit), plus tests under `tests/` for those modules. Steve (frontend): `src/pages/read2lead/shop.astro`, `src/pages/read2lead/lesson.astro`, `src/lib/shop-ux.ts`, `src/styles/` (diamond styling), the chime SFX asset, `src/components/Header.astro` (NARROW: remove the R2L 🪙 coin badge only — the SpeakUp diamond HUD there is live production, untouched), `InsufficientCoinsModal.astro` (static "xu" string → 💎 wording), and per amendment §11: `src/components/read2lead/v4/QuestList.astro`, `QuestCard.astro`, `src/components/read2lead/v3/rank/season-rank-render.mjs`, `season-rank-ui.ts`, `src/pages/ho-so/ho-so-kid-view.ts` (orphaned coin references + "🪙 Xu" stat-card wording), the Header dropdown shop entry, ONE cross-link element in `gifts.astro` (narrow — nothing else on the gift shop), and per the second orphan sweep 2026-07-18: `src/lib/rank-up-celebration.ts` + `src/pages/ho-so/ho-so-parent-view.ts` (remaining coin references) and the Header `data-r2l-diamonds` pill color cyan→gold (visual-parity decision), plus tests for those. Scope extension logged 2026-07-18: the two component files were missed by spec §6 but are required by founder decision #5 (🪙 removed everywhere) and the acceptance criterion "all existing coin references in UI replaced". Elon (integration): this CONTROL.md. No two workers share a file; `src/components/read2lead/v4/UnlockCelebration.astro` is read/reuse only — neither worker edits it.
- Non-goals: no change to XP/level/rank progression; no change to real-gift redemption prices or admin classroom rewards; no change to real-gift shop; no change to the monster part catalogue itself (only its pricing); no change to the lesson scoring model (S/A/B/F thresholds unchanged).
- Stop condition: all acceptance criteria pass on deployed preview + Buffet SHIP + founder gates PASS + Phương merge GO.
- Cost ceiling: Claude team (Max plan, not metered). KV read/write for migration is within free tier.
- State inventory: each state exercised before ship — (a) book page passed (score ≥50) → +5💎 at the `advance` step, confetti + chime; (b) image-only page (0 sentences) → no read unit, 0💎; (c) mic-skip page (`completed_without_reward`) → 0💎; (d) standard-pack grades S/A/B/F → 10/8/4/0💎, combo cap 3💎/pack; (e) Silver+ kid (L2+) in shop → every item price 0, buy always enabled, part lands in `unlocked_parts`; (f) below-Silver kid in shop → diamond prices shown, buy succeeds with sufficient balance, insufficient → clean refusal; (g) migration: kid with coins → `diamonds += floor(coins/2)`, coins=0; kid with 0 coins → untouched; idempotent on re-run; (h) gift redemption and admin classroom awards → behaviour unchanged (already diamonds); (i) book mid-progress at deploy → rewards start on the next page completed; (j) rapid page completion → celebration debounced to ≥1.5s.
- Operational reality: real kids' live balances in production KV — the migration rewrites every child's earned currency once, and a wrong conversion silently shrinks what a kid saved toward a real gift; no child will file a bug report, the reward loop just quietly stops motivating. Kids are on Vietnamese phones mid-lesson: a diamond award that doesn't visibly land (badge/confetti/sound) reads as "reading pays nothing." Deploy ordering matters: frontend showing 🪙 while the backend pays 💎 (or vice versa) shows kids a zero balance — backend + frontend merge together, and the LIVE migration run is a production write that happens only on Phương's explicit OK (dry-run first, logged). Concurrent submits during migration can race on the coins field; accepted (coins deprecated), watched via the post-migration "no kid has coins>0" sweep.
- Design self-verification: DONE 2026-07-18 on the DEPLOYED preview (rule-20): shop + gifts at 390 and 1280 — zero 🪙 in served HTML, "Kim cương của con" live, gold one-diamond-language consistent across both shops, cross-links both directions, chime asset serves, v3 gate gone. Screenshots `_ops/r2l-rewards-preview-{shop,gifts,menu}-{390,1280}.png`. Header shop/gift menu entries are runtime-conditional on an active kid code (prod behaves identically — verified, not a regression); with-code flows (balance, Silver-free items, +5💎 celebration) are the founder-QA step with a real code.
- Founder handoff: MERGED TO MAIN 2026-07-19 (dbb65bd) on Phương's explicit "merge go" after full kid-E2E with founder-provided is_test code R2L-FLAVORBOT-TR6Q (two real generated books: 60💎 exact for 10-page pass, 20💎 exact for 4-passed/3-skipped; below-Silver purchase; Silver-free claim; dead insufficient-modal found→fixed→re-verified live "Còn thiếu 60 💎"). Screenshots _ops/r2l-e2e-*.png. REMAINING: the one-time coin→diamond balance migration (scripts/convert-coins-to-diamonds.mjs) runs from Phương's authenticated machine — dry-run first (numbers shown to Phương), then --apply --namespace-id <prod id> only on Phương's separate explicit OK, then the no-kid-has-coins sweep. Until it runs, kids' old coins sit invisible (UI shows diamonds only) and all NEW earnings are diamonds.

## Previous task — R2L-VOCAB-TTS

- Status: complete
- Started: 2026-07-16
- Completed: 2026-07-16 — MERGED AND LIVE ON PRODUCTION. Clean fast-forward 69e0e94..51a9b47, carrying exactly the reviewed commit. AUTO-DEPLOYED from main (Cloudflare). Phuong approved.
- Verified commit: 51a9b47 (origin/main, deployed via Cloudflare auto-deploy)
- Task ID: R2L-VOCAB-TTS
- Owner: Mark (single bounded builder packet, own worktree `claude-bg/r2l-vocab-tts`) — client PROTECTED file + one Worker file + a test. Buffet reviews the diff; Elon integrates and verifies on the deployed preview; the author is never the final reviewer.
- Lane: product (bug fix — vocabulary tap-to-hear reads English in a Vietnamese-accent robot voice, teaching the wrong sound; spec `_ops/specs/SPEC_R2L_VOCAB_TTS.md`)
- Problem: When a child taps an English word/sentence in a Read2Lead lesson, `_r2lSpeakLine()` (`lesson.astro:4343`) speaks it through the phone's Web Speech API (`window.speechSynthesis`). Every pilot child is on a Vietnamese-configured phone with no natural English voice installed, so the English is read with a Vietnamese-accented robot voice (or mangled). A child practising pronunciation is being taught the wrong sound — the tap-to-hear feature actively misteaches. Reached via `_r2lSpeakEnglishLine()` at three call sites: `:5935` (question stem), `:6046` (sentence read-along), `:7965` (read-aloud item). Story narration is UNAFFECTED — it plays pre-generated `sentence.audio_url` files and is out of scope.
- Approach: Option A from the spec — route English tap-to-hear through the existing proven server TTS (`/api/minny-voice` → `getOrSynthesize` in `_minny-tts.js`: Aura-2 on Cloudflare Workers AI primary, MeloTTS fallback, OpenAI `tts-1-hd` last-resort, SHA-256 KV cache per phrase), decode the returned base-64 MP3, play via `new Audio()`. Browser Web Speech is retained ONLY as the offline fallback when the network call fails, so no tap is ever a silent dead-end. Vietnamese taps (`_r2lSpeakVietnameseLine`) stay on browser speech — Vietnamese IS the phone's native voice, correct there. Authorization: the endpoint is not an open TTS proxy — Mark admits R2L pack vocabulary explicitly (either extend `minny-voice.js`'s allowlist to derive from the child's current R2L pack in KV, or add a sibling `read2lead-voice.js` importing the same `getOrSynthesize`), whichever is smaller/cleaner; source of truth is always the child's own current pack in KV, never caller-supplied text.
- Acceptance criteria: (1) accent bug gone — on a Vietnamese-locale device tapping an English word plays a natural English voice, not the robot voice; (2) cache works — first tap synthesizes, second tap of the same word is a free KV hit; (3) authorization holds — the child's own pack text is spoken, arbitrary off-pack text still returns `not_allowed`; (4) offline fallback — with the network blocked a tap still speaks via browser Web Speech (no dead-end); (5) story narration unchanged (no regression on `audio_url`); (6) Vietnamese taps unchanged (still phone voice); (7) `node --test` green (hard push gate), `npx astro check` advisory, plus a test asserting `_r2lSpeakEnglishLine` routes through the server endpoint with a browser-speech fallback; (8) live e2e on the deployed preview via Playwright before DONE.
- Files owned: `src/pages/read2lead/lesson.astro` (PROTECTED — this spec authorises the change), `functions/api/minny-voice.js` OR new `functions/api/read2lead-voice.js` (Mark's build-time choice), a test file under `tests/` (new or adjusted), and this CONTROL.md — all Mark's packet except CONTROL.md (Elon). No two workers share a file.
- Non-goals: NO change to `_minny-tts.js` (engine chain + cache reused as-is), the story `audio_url` narration path, `_r2lSpeakVietnameseLine`, or the pack backend (`read2lead_v0_codex`). Not pre-generating vocabulary audio at pack-build time (spec Option B, rejected as primary — revisit later only as a warm-cache optimisation). Not removing or loosening the endpoint's allowlist gate.
- Stop condition: all 8 acceptance criteria pass on the deployed preview + Buffet SHIP + `founder_check.py --gate complete` PASS. Merge to `main` (production — real kids) only on Phương's explicit GO.
- Cost ceiling: one bounded Claude builder packet (Mark) — Max plan, not metered. Only metered runtime cost is fractional-cent TTS: Aura-2 billed as Workers AI neurons (no per-call OpenAI charge) with free KV cache hits on repeats; OpenAI `tts-1` (~US$15/1M chars, ~US$0.00009 per uncached ~6-char word) is last-resort only. Pilot worst case ≤ US$0.10/day, near-zero in practice. Comfortably inside the US$80/mo ceiling.
- State inventory: an English tap has four outcomes and each must be exercised — (a) HEALTHY: server TTS returns `ok`, natural English voice plays from cache or fresh synthesis; (b) OFFLINE/endpoint-fail: network call fails → falls through to browser Web Speech, still speaks (never silent); (c) NOT-ALLOWED: off-pack text is refused by the gate (must not fall through to speaking arbitrary text via the server, though browser fallback for the child's own legitimate word is fine); (d) RAPID RE-TAP: a new tap while one is in flight cancels/supersedes the prior so two words never overlap. Vietnamese tap is a fifth, unchanged (phone voice). Story narration is a separate untouched path.
- Operational reality: pilot kids tap these words on Vietnamese phones over mobile connections that flap; the child is mid-lesson and cannot debug. A tap that hangs or goes silent is a dead end for a 6-year-old, so the offline browser-speech fallback is load-bearing, not decorative — a flaky connection must degrade to the imperfect phone voice, never to silence.
- Reuse survey (rule 21 — external/free first, satisfied in the spec): (1) Cloudflare Workers AI Aura-2 (`@cf/deepgram/aura-2-en`, voice `luna`) — external, free-tier neuron-billed, no API key — ADOPTED as primary engine, already integrated via `_minny-tts.js`. (2) MeloTTS on Cloudflare — free open-source model — ADOPTED as the middle CF fallback, already wired. (3) OpenAI `tts-1-hd`/`nova` — external paid API — ADOPTED as last-resort fallback only (when the `AI` binding is absent), already wired. (4) the in-repo `getOrSynthesize`/`ttsCacheKey` SHA-256 KV cache and the `minny-voice.js` allowlist gate — ADOPTED wholesale so no new TTS or cache is hand-rolled (this is reuse of a PROVEN-IN-PRODUCTION path built for Minny/SpeakUp, not reuse of our own scaffold to dodge a design). (5) bundling a client-side WASM TTS engine into the browser (spec Option C) — REJECTED: heavier than an endpoint we already run and there is no reliable English voice to select on a Vietnamese phone, which is the whole bug. (6) test tooling — Node's built-in `node:test` — ADOPTED (repo's existing runner, zero new dependency); vitest/jest/nock — REJECTED, no need in a Workers repo.
- Tradeoff watch (rule 29): the accepted tradeoff is DEPENDENCE ON THE NETWORK for the clean voice — on failure the child silently drops back to the exact wrong-accent phone voice this fix exists to remove, and neither child nor parent will report "the voice sounded a bit off." SIGNAL: rate of taps served by the browser-speech fallback vs. the server path. THRESHOLD: fallback should be rare; if the endpoint is systematically failing (bad binding, allowlist rejecting legitimate pack text, quota) the child is back on the robot voice full-time and no one complains. QUERY: after deploy, tap several words on the preview and confirm from the network panel that `/api/minny-voice` returns `ok` (not `not_allowed` / 5xx) for the child's own pack words; a second tap of the same word must be an instant cache hit. If legitimate pack words return `not_allowed`, the allowlist derivation is wrong and every child is on the fallback voice — re-open the authorization design before shipping.
- Runtime bindings/secrets: reuses the bindings `minny-voice.js`/`_minny-tts.js` already declare — `AI` (Workers AI, Aura-2/MeloTTS), `OPENAI_API_KEY` (last-resort TTS), and the KV namespace used for the phrase cache and the R2L pack lookup. No NEW binding is introduced by this task (the client change is browser-side; the Worker change reuses existing bindings). Present in both Production and Preview (the Minny/SpeakUp TTS runs live today on both).

## Previous task — R2L-LINK-REVIVE + R2L-READING-LOAD

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13 — **MERGED AND LIVE ON PRODUCTION** (Phương: "merge"). Clean fast-forward 85937f9..9f42d0b, carrying exactly the two reviewed commits. 1579/1579 on the merged tree. PRODUCTION SMOKE PASS, on the parent's REAL link: `GET /api/r2l-link?token=0a53b677…` returned **HTTP 410 `link_exhausted`** before the deploy and **HTTP 200 `{"access_code":"R2L-PHUPERCY-X567","student_name":"Percy","level":"L0"}`** after it — the same URL, the same KV record, revived in place. The parent taps the link she already has; nothing was re-sent to anyone.
- Verified commit: 9f42d0b (origin/main, live on felixbuilderhub.com)
- REINDEX: **DONE 2026-07-14, on Phương's explicit "apply".** The production shelves are now bucketed by reading load. Verified by reading the LIVE shelves back afterwards, not by trusting the script: the beginner shelf went from **90 books with THIRTY L4s on it — hardest 902 words at 170 words/page, drawable by a level-zero child — to 76 books with ZERO L4s, hardest 113 words at 20/page.** Library-wide, books sitting on a shelf harder than they belong on: **198 of 432 → 0**. Both books the L0 child was actually served moved off the beginner shelf (Never too late… and Community Helper, both L0 → L2). Server-side verify: all five shelves MATCH. Rollback file committed (`book-index-backup-2026-07-14T06-24-56-360Z.json`, holds the pre-reindex shelves; `--restore <file> --apply` reverts). `config:book_levels` untouched — activation stays a founder decision.
- (SUPERSEDED, kept for the record) OPEN FOLLOW-UP: **the production book shelves are still bucketed by the OLD page-count rule — the data migration was never run.** The shipped code re-grades every book it draws and rejects anything harder than its shelf, and a `book_shelf_stale` fallback serves the gentlest book rather than erroring, so NO child is harmed or stranded meanwhile. But ~77% of the L0 shelf is rejected on every draw, so beginners draw from a needlessly small slice of the library. To finish: `READ2LEAD_PUBLISH_URL=… READ2LEAD_BACKEND_SECRET=… node scripts/reindex-books-by-pages.mjs` (DRY RUN first, then `--apply`; it snapshots a backup and `--restore` rolls back). Blocked only on the secret, which Phương holds. Expected result: beginner shelf 86 → 72 books, ZERO L4.
- Task ID: R2L-LINK-REVIVE + R2L-READING-LOAD
- Owner: Elon (both packets — tightly-coupled single code paths; Buffet reviews both, the author is never the final reviewer)
- Lane: product (two bugs, one P0, found from a single parent complaint)
- Problem: a parent reported "can't open link"; the link Felix opened on his laptop worked. They were NOT the same link — the parent's token was `link_exhausted` (HTTP 410, confirmed on production). ROOT CAUSE 1: `/r2l/start` is the child's HOME PAGE, and `r2l-link.js` spent one "use" of a counter on EVERY page view. Links minted before 2026-07-13 had only 50 uses (the bump to 5000 landed the same day and applies only to NEWLY minted links), so every pre-existing link is a ticking bomb; this parent's simply went off first. Checking the same student's reading history surfaced ROOT CAUSE 2, unrelated and worse: an L0 (beginner) child had been served an L4 book ("Never too late to accept your mistakes" — 5 pages but 206 words, 41 words/page). R2L-PAGE-BANDS (df9c5e4) shelves books by PAGE COUNT, which is blind to text density, so short-but-dense books land on the beginner shelf. Measured over the real 394-book corpus: **the L0 shelf holds 86 books of which only 6 are genuinely L0 text, and 30 are L4** — a beginner had a ~94% chance of drawing a book above their level. Systemic since 2026-07-12, not a fluke. NOT a regression either: SPEC_R2L_PAGE_BANDS.md line 20 logged this exact follow-up in advance — "page count != text difficulty; a words-per-page guard inside bands is the logged follow-up if pilot feedback demands it." This is that pilot feedback.
- Approach: (A) LINK — stop metering page views entirely (Phương's decision). The token is 128 bits of unguessable random; the counter never protected anything, it only ever locked the real child out. Expiry + admin revoke remain the security controls. `validateLinkRecord` no longer returns `link_exhausted` — and because dead records still sit in KV at `uses_remaining: 0`, that one line REVIVES every already-dead link on next open, with no data migration and no re-sending of links. Plus sliding expiry (an actively-used link never ages out) and write-at-most-once-per-day (the old code wrote to KV on every single request). (B) BOOKS — shelve by READING LOAD instead of page count: total words (cuts [116,202,332,531], quintiles of the corpus) plus a words-per-page ceiling that PROMOTES a short-but-dense book up a shelf. Books only ever move up, so no shelf loses stock. The selector now re-grades the book it drew and rejects+redraws anything harder than its shelf (the old `book_band_mismatch` alarm compared page count against a band derived from page count — tautological, and warn-only). The served pack now reports the shelf the child drew from, not the book's StoryWeaver tag — that tag is exactly what showed the parent "Cấp 4".
- Acceptance criteria: the parent's ORIGINAL link (`t=0a53b677…`) opens again with no new link sent; no link can die of use; expired/revoked links still refused; the beginner shelf contains ZERO L4-level books; a child is NEVER stranded with an error by a stale shelf; `node --test` green; verified on production.
- Files owned: `functions/api/r2l-link.js`, `functions/api/admin/codes/[code]/links.js`, `functions/api/publish-read2lead-book.js`, `functions/api/generate-read2lead-pack.js`, `scripts/reindex-books-by-pages.mjs`, `tests/r2l-magic-link.test.mjs` (NEW), `tests/read2lead-book-{publish,assignment}.test.mjs`, this CONTROL.md — all Elon.
- Non-goals: the access CODE's own `uses_remaining` (the lesson-pack quota) is a DIFFERENT and legitimate counter — untouched. Not backfilling `review_history` rows already stamped with a StoryWeaver level, so this child's PAST history still shows "Cấp 4" (they did read that book); only new entries report the child's lane. Not re-tuning the band cuts beyond adding the density guard.
- Stop condition: acceptance criteria pass on production + Buffet SHIP + founder gates PASS. Merge on Phương's explicit GO.
- Cost ceiling: Claude team (Max plan, not metered).
- Reuse survey: (1) the EXISTING secret-gated `reindex_only` action in `publish-read2lead-book.js` plus `scripts/reindex-books-by-pages.mjs` (dry-run, backup, `--restore` rollback, disjoint/union integrity checks) — ADOPTED wholesale for re-shelving; a new migration endpoint or script was REJECTED, the existing one already does all of it and imports the band function as a single source of truth. (2) that band function stays the ONE place the thresholds live, now shared by three callers (publish, selector guard, reindex) so the table cannot drift. (3) the selector's existing `softFallback` "never strand the child" pattern — ADOPTED and extended as the `mishelved` fallback instead of inventing a new error path. (4) `validateLinkRecord`, already exported and unit-testable — ADOPTED as the single place to drop the exhaustion rule, which is why ONE line revives every dead link. (5) a KV migration to reset `uses_remaining` on every link — REJECTED: ignoring the field achieves the same revival with zero writes and zero risk. (6) TEST TOOLING for the two new test files: Node's BUILT-IN `node:test` runner — ADOPTED (already this repo's runner, zero new dependency); adding an external framework (vitest / jest / ava) — REJECTED, it would pull a dependency tree into a Cloudflare Workers repo to gain nothing these tests need. (7) an external HTTP-mocking library (nock / msw) to fake KV and the Request/Response cycle — REJECTED: the endpoints take a real `Request` and a KV-shaped object, and the repo's OWN in-memory KV double plus `tests/helpers/book-pack-fixture.mjs` (`makeStoredBookPack`, `makeBookReaderState`) already drive the REAL production handlers end-to-end, which is strictly stronger than mocking the transport — ADOPTED.
- Tradeoff watch: this task IS the watcher the previous one never had (rule 29, ratified 2026-07-14 off exactly this failure). Reading load approximates text difficulty — better than page count, but still an approximation, so an outlier can still be mis-shelved. SIGNAL: a book graded harder than the shelf it was drawn from. QUERY: the corpus cross-tab printed by `node scripts/reindex-books-by-pages.mjs` (dry run, writes nothing), plus the `book_band_mismatch` warning the live selector already emits on every rejection. THRESHOLD: fires above ZERO on the L0 shelf — a beginner must never draw above their lane. **STATUS 2026-07-14, after the reindex: the watcher reads ZERO (0 of 432 books sit on a shelf harder than they belong on; it was 198 of 432 before).** This is the first time this number has been measured at all — the whole point of rule 29 is that nobody was measuring it, which is why 30 L4 books sat on the beginner shelf for two days. If it ever climbs back above zero, the shelving has drifted: re-run the dry run, which prints the cross-tab and writes nothing.
- State inventory: LINK — resolves / expired / revoked / malformed token / rate-limited; the `exhausted` state is DELETED (it can no longer occur), which is the point, and reviving a record sitting at zero is the acceptance test. BOOK SELECTION — in-band healthy (normal); cosmetically-flawed in-band (`softFallback`); mis-shelved harder than the shelf (rejected + redrawn); and EVERY healthy book on the shelf grading too hard (`book_shelf_stale` → serve the gentlest rather than error). That last state is the dangerous one, and it is the state production is in TODAY: the guard would reject 77% of the current L0 shelf before the reindex runs, so without the fallback roughly 1 in 10 beginners would have got an ERROR instead of a lesson.
- Operational reality: parents open these links from Zalo, on phones, daily, for months. A magic link here is not a one-shot credential — it is the child's front door. Any counter that ticks down on a front door eventually locks the family out, and the only recovery was Felix hand-issuing a new URL over Zalo, one parent at a time.
- Design self-verification: **N/A for pixels — this task shipped no UI. Both changes are API/data-path only** (`r2l-link.js`, `links.js`, `publish-read2lead-book.js`, `generate-read2lead-pack.js`, `submit-read2lead-lesson.js`); no `.astro`, no CSS, no component, no new screen, so there is no design to render against. What WAS verified on the deployed production surface, which is the behaviour that matters here: the parent's REAL magic link `t=0a53b677…` returned **HTTP 410 `link_exhausted`** before the deploy and **HTTP 200 `{"access_code":"R2L-PHUPERCY-X567","student_name":"Percy","level":"L0"}`** after it — same URL, same live KV record. **HONEST GAP, stated rather than papered over:** I did NOT render Percy's home page in a browser. A CONCURRENT Claude session held the Playwright browser for the whole session and I would not hijack it. The error card in the parent's screenshot is driven purely by the resolve API answering `!ok`, and that API now answers `ok` on the real token, so the card cannot render — but that is an inference, not a look, and rule 18 asks for a look. Handed to Phương to close by tapping the link on a real phone, which is a better check than my screenshot anyway.
- Founder-operated surface check: **NOT DONE, and it cannot be done by me — recorded as an open discrepancy, not a waiver.** This task touches an admin-adjacent endpoint (`/api/admin/codes/:code/links` — the magic-link list stopped emitting the meaningless `is_exhausted` field; the "🔗 Link" CREATE button Phương actually uses is unchanged and the admin UI never listed links at all, so his workflow is untouched by construction). Nobody drove the deployed `/admin` screen because **nobody can**: `felixbuilderhub.com/admin` returns 401, and the password Phương supplied (`130798`) is the PREVIEW environment's, not production's — `functions/_middleware.js:checkBasicAuth()` ignores the username entirely, so this is a value mismatch, not a login mistake. A previous session logged the identical discrepancy today. Credential guessing is not a debugging strategy and I stopped. ACTION FOR PHUONG: reconcile `ADMIN_PASSWORD` in the Cloudflare Pages **Production** env — this is a live discrepancy on the surface he uses for student codes, homework and gifts, and it is unrelated to this task.
- Review history: PART 1 — Buffet APPROVED with no defects: independently verified the access-code quota is untouched, the TTL is always re-asserted (a `put` without one strips expiry and leaks keys forever), no write-storm, nothing else consumed the removed field, no security regression. He also caught me in a FALSE CLAIM: I reported "1572/1572 green" while a half-finished Part 2 rename was breaking the suite in the same tree — the gate was RED at the moment I called it green. **PART 2 — Buffet returned NEEDS CHANGES with TWO BLOCKERS, both real, both proven by running the real endpoints rather than reading the code, and both in MY work.** (1) The reading-load guard ran only inside `if (health.ok)`, so a book that was too dense AND had any cosmetic blemish (one doubled word) skipped the grading entirely, was kept as the cosmetic `softFallback` — which is served ahead of everything below it — and reached the child. The exact class of book the whole fix exists to stop could still be served, through a hole in the guard built to stop it. He demonstrated a 210-word wall of text going to an L1 child. (2) The level fix DID NOT REACH THE PARENT: `submit-read2lead-lesson.js:484` re-derives the level from `review_context` (the raw book record, carrying the StoryWeaver tag), so `review_history` still recorded "Cấp 4" — my own code comment claimed it fixed the parent's list, and it did not. FIXED: the re-grade now runs before any health branching (only an in-band book can become `softFallback`); the submit precedence is flipped so the pack's level — the child's lane — wins. Both fixes carry a test that FAILS without them (the level test reproduces the parent's screenshot exactly: `actual: 'L4', expected: 'L0'`). Buffet re-verified with fresh independent repros and gave SHIP. ELON'S OWN MISS, caught by his own test run: the first `denseBook` fixture used non-numeric slugs (`book_dense`), which `selectUnreadBook`'s `/^book_[0-9]+$/` filter silently drops — the test failed for a reason unrelated to the code under test. A fixture that cannot even be selected proves nothing. LESSON: both blockers were invisible to 1577 passing tests, and both were found by DRIVING THE REAL ENDPOINT with the awkward input (dense AND flawed; follow the value to the screen the parent actually reads) rather than by reading the diff.
- Founder handoff: presented to Phương in plain language — (a) the two links were never the same link, which is the whole reason his laptop worked and the parent's phone did not; (b) the counter fix, and the fact that dropping it REVIVES her existing link in place so nothing has to be re-sent; (c) the L4-book finding, with the number that makes it real (the beginner shelf held 86 books, only 6 genuinely beginner, 30 of them L4 — a ~94% chance of drawing above level); (d) that his OWN spec predicted this exact failure the day before and we shipped it anyway, which is the lesson worth more than either bug; (e) that Buffet found two blockers in MY work, both of which passed 1577 green tests. DECISIONS ASKED FOR AND GIVEN: **"merge"** — approved for production, shipped as 9f42d0b. Still OPEN with him: the `READ2LEAD_BACKEND_SECRET` needed to run the book reindex (logged as a follow-up above), and the production `ADMIN_PASSWORD` discrepancy.
- Cost spent: USD 0

## Previous task — R2L-GIFTS-FIX

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13 — SHIPPED TO PRODUCTION (merge 1ed2645, Phương "go and merge"). Production smoke PASS on felixbuilderhub.com with a real child's code: all 8 photos render at their true size (not the Shopee overlay), every photo URL versioned, emoji correctly hidden behind photos and shown for Gundam, ZERO free gifts, cost_vnd absent from the kid API, 2 columns at 390px, smallest button 44px, 0 console errors.
- Verified commit: 1ed2645 (origin/main)
- Task ID: R2L-GIFTS-FIX
- Owner: Steve (bg worker) — UI: `src/lib/admin-gifts.ts`, `src/pages/admin/gifts.astro`, `src/lib/gift-ux.ts`, `src/styles/qua-that.css` + their tests. Elon — `functions/api/_gifts-v2.js` + `tests/read2lead-gifts.test.mjs` (two-line security fix, file set disjoint from Steve's; Buffet is its reviewer, not Elon). Buffet reviews the combined diff.
- Lane: product (gift shop follow-up — admin CRUD gap + one live security hole + one rendering bug)
- Problem: founder reported two things a day after ship — "I uploaded the photo and the link but not shown in the real shop" and "I can't delete gift in the admin either". Investigating on PRODUCTION (not by reading code) turned up FOUR facts, three of them different from the report. (1) The photo pipeline is fine: `/api/read2lead-gift-image?id=sticker` returns 200/image/png/94.362 bytes; `R2L_MEDIA` IS bound in production. The uploaded FILE is wrong — a 1200×1200 almost-entirely-transparent Shopee CAMPAIGN OVERLAY whose only opaque pixels are a "15.7 VOUCHER XTRA" badge. Right-clicking a Shopee listing saves the overlay layer, not the product. The same file (identical md5) is on both Sticker and Bút. (2) The `image_url` he pasted is a Shopee PRODUCT PAGE (`shopee.vn/…-i.1253087927.…`), an HTML page — an `<img src>` can never render it; the field accepts anything with no validation. (3) REAL BUG: `renderPhotoWell()` always stacks the emoji AND the `<img>`, so with a transparent PNG the child sees both — the emoji is supposed to be a FALLBACK. (4) REAL BUG, and the urgent one: a junk row "Quà 8" (`gift-mrj3tnzu-g47dkw`, `price_diamonds: 0`, `active: true`) is LIVE and FREE — `can_afford` is `diamonds >= price` and every balance clears 0 — so any child can claim it and each claim queues a real object Coach Felix is expected to go out and buy. He cannot remove it because the gift manager has no delete button at all.
- Approach: (A) per-row delete + "Xoá ảnh" in the gift manager — no new endpoint, `POST /api/admin/gifts` already replaces the whole array and `collectAll()` already rebuilds it. (B) `isGiftAvailable()` refuses any gift priced ≤ 0, and `progress_percent` reports 0 rather than a full green bar; the admin additionally refuses to SAVE a price-0 active gift. Belt and braces: the engine check is load-bearing because it holds for rows already sitting in KV. (C) the emoji becomes a true fallback — `onload` on the `<img>` adds `.qt-photo-well--has-img`, CSS hides the emoji; same for the admin thumb, so the ADMIN PREVIEW would have shown Coach Felix his broken transparent PNG instead of a friendly star. (D) the image-URL field validates and teaches: reject a product-page URL, tell him to right-click the image → "Sao chép địa chỉ hình ảnh".
- Acceptance criteria: Coach Felix can delete a gift, unaided, in under a minute, and clear a wrong photo; no child can ever redeem a gift priced 0, even one already in KV; a gift with a photo shows the photo and NOT the emoji, while a gift whose photo fails to load still shows the emoji; pasting a Shopee product-page link is refused with a hint that says what to do instead; deleting a gift leaves in-flight redemptions renderable and refundable; `node --test` green; `npx astro check` clean; verified on production in a real browser.
- Files owned: as per Owner above, plus `.founder-os/products/read2lead/CONTROL.md` — Elon.
- Non-goals: no change to diamond earning, the redemption lifecycle, refunds, the budget cap, or any kid-facing copy beyond the photo well. Not fixing the last-write-wins race in `POST /api/admin/gifts` (pre-existing for every edit in this manager, not introduced by delete) — flagged, deferred.
- Stop condition: acceptance criteria pass on production + Buffet SHIP + founder gates PASS. Merge to main only on Phương's explicit GO.
- Cost ceiling: Claude team (Max plan, not metered).
- Reuse survey: (1) `POST /api/admin/gifts` (full-array replace) + the existing `collectAll()` row collector — ADOPTED for delete; a new `DELETE /api/admin/gifts/:id` endpoint was REJECTED, it would add a second write path to the same KV key for no benefit. (2) the existing `fx-btn`/`fx-btn--ghost` primitives — ADOPTED for the delete button; hand-rolled button styling REJECTED per the design system. (3) the delegated click handler already serving `toggle-active`/`toggle-photo` — ADOPTED for `delete-gift`. (4) `isGiftAvailable()` as the single availability rule already reused by the goal endpoint — ADOPTED as the one place to put the price check, so the fix covers redeem, view AND goal-setting at once. (5) a schema migration to purge price-0 rows from KV — REJECTED: the engine check makes them inert without touching a live key, and the founder can now simply delete them.
- State inventory: the shop's nine states are unchanged; this task moves a gift BETWEEN them (a price-0 gift now lands in `unavailable` instead of `affordable`) and adds two admin-side states — gift row with a photo (emoji hidden) and gift row whose photo 404s (emoji restored). Both must be rendered and looked at, plus the `unavailable` band, which gains a new member.
- Operational reality: unchanged — Coach Felix still holds zero inventory and buys on demand. What changed is that he is a NON-TECHNICAL founder editing a live catalogue with no undo: "+ Thêm quà" created a row he could not remove, and that row was free to every child. Any admin surface he operates must let him undo what it lets him do.
- Design self-verification: PASS on the deployed preview against REAL production data (claude-r2l-gifts-fix.felixbuilderhub.pages.dev, R2L-PILOT-CYJS). The free gift now reports `can_afford: false`, `available: false`, `progress_percent: 0` and is banded under "Tạm thời chưa mở" instead of "Đổi được rồi!"; `cost_vnd` absent from the kid API; 0 console errors; screenshots `_ops/giftsfix-preview-390.png` and `_ops/giftsfix-preview-1280.png`. Admin flows driven end-to-end on a LOCAL wrangler instance seeded with the real catalogue (never the preview — previews write to PRODUCTION KV): delete persists to KV, blank row refused, Shopee page-link warned, "Xoá ảnh" clears a photo, mid-save mutations refused. Screenshots `_ops/gifts-admin-delete-1280.png`, `_ops/gifts-admin-photo-panel.png`.
- Review history: NINE defects on this feature now, and every one passed the test suite first. This round added: (a) the Save button read "✓ Đã lưu" in every state, so a deleted gift looked saved and was not — Coach Felix would have closed the tab with the free gift still live (Elon, reviewing Steve); (b) saveAll() snapshots the DOM before awaiting and render() repaints from the server's answer to that OLD snapshot, so a delete made during an in-flight save was RESURRECTED under a button reading "Saved" (Buffet, HIGH — the exact harm the task exists to prevent, reintroduced by the fix for it); (c) the goal card recomputed its own bar and showed a FULL GOLD BAR above "tạm thời chưa đổi được" on the child's profile, the lesson card and the parent report (Buffet, MEDIUM); (d) delete freed gift ids for reuse, so re-adding a same-named gift would capture an in-flight redemption (Buffet); (e) the "Đặt làm mục tiêu ★" button on an unavailable gift is a DEAD CLICK — the server answers 400 gift_unavailable (Elon, from a screenshot of the deployed preview). **7 of the 9 were found only by rendering a real screen with real data, or by reasoning about interleavings.**
- The test was encoding the bug: defect (e)'s guard test asserted the dead button's PRESENCE and was green throughout — it greps gift-ux.ts's source text, so it could not tell code from prose, and when the code was fixed it matched the COMMENT explaining the button's removal. Replaced with tests that render the card. Buffet then found two more grep-only tests guarding the escape hatch a stuck child depends on, plus `blocked` (untested entirely); all now rendered. A test that cannot see what a child is offered cannot defend it.
- Verified commit: aa4a55d (origin/claude/r2l-gifts-fix) — NOT merged, awaiting founder GO
- Founder handoff: pending — Phương to walk the preview and give the merge GO.
- Cost spent: USD 0

## Live-data work done on the founder's behalf (2026-07-13, explicit permission: "Full permission for photo")

**How.** His admin password (`130798`) is the **preview** environment's `ADMIN_PASSWORD`, not production's — and Cloudflare Pages previews **share the production database**. So the preview admin API reads and writes his real catalogue and real R2 bucket. This is how the work below was done, and it is also a **security hole**: a guessable preview URL plus a short password is a back door into live data and his private `cost_vnd` figures. Reported to him; his decision.

1. **The free gift is dead.** He said "quà 8 has been deleted". It was NOT — I read the live catalogue back and found `gift-mrj3tnzu-g47dkw`, price 0, active, still claimable by every child. He had tried to delete it in the PRODUCTION admin, which has no delete button — the very bug this branch fixes. Removed via a read-modify-write of the live array; re-read confirms **no gift with `price_diamonds <= 0` remains**.
2. **Two gifts added, as requested:** Quả bóng rổ 🏀 30.000💎 and Mô hình Gundam 🤖 100.000💎. Both got random server-assigned ids (`gift-mrj9rdh6-…`) — the name-derived id path was removed this session on Buffet's collision finding, and this is the first live proof it works.
3. **Eight photos sourced, processed and uploaded** (CC0/public-domain only — no attribution line may ever appear on a child's screen). All eight serve 200 with the right content type. **Gundam has NO photo and keeps its 🤖 emoji: every CC0 result for "gundam"/"gunpla" was a blue 3D-printed barrel**, because the kits are trademarked. A clean emoji beats a bad photo — pretending otherwise is exactly how the voucher badge shipped.

**Two of my own defects, both caught only by rendering the images on the navy card:**
- The first set was square, so every photo sat in the 4:3 well like a **postage stamp**. Photos are now cropped to 4:3 (the well's own aspect) and fill it; cut-outs stay square and float.
- My white-background remover **ate the pens**: they are pastel, so the flood fill treated the subject as backdrop and left a ghost. That photo is now a plain tile.

An earlier attempt at this was thrown away entirely — it had produced WordPress-conference stickers and a football with a transparency checkerboard baked into it, and would have looked *worse* than the emoji it replaced. It was only visible by looking.

## Previous task — R2L-REAL-GIFTS

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13
- Task ID: R2L-HOME-DOI-QUA
- Owner: Claude Lead (Elon) — start.astro + r2l-start.client.ts + tests; Buffet reviews.
- Lane: product (student home; zero backend change)
- Problem: the real-gift shop ("Quà thật") shipped to production today, but the student home — which shipped this morning to Claude Design's design — knows nothing about it. Founder's product ranking, verbatim: **"Kids care more about the real shop. No kid ever talked about the monster shop. But they are all excited about this gift shop."** So the home currently gives a prime tile to a shop children ignore (🛒 Cửa hàng, the coin/monster shop) and no slot at all to the thing that motivates them.
- CORRECTION THAT SHAPED THE DESIGN: Elon first told Phương the gift card should sit under Đọc tiếp because "she reads → she gets closer to the prize". **That was wrong.** Reading earns 🪙 coins; real gifts cost 💎 diamonds, and diamonds are a **coaching-only currency granted by hand by the teacher** (`admin/_classes.js:213` `applyManualReward`, whose own comment says diamonds "do NOT affect XP, level progression, or rank points"). Neither reading nor SpeakUp grants one — Ong has 1400 coins and 0 diamonds. Placing the card under Đọc tiếp would have implied reading fills the diamond bar; the child would read a whole book, see the bar unmoved, and learn that reading is pointless. The gift shop's OWN handoff warns of exactly this ("never make the reading feel worthless; diamonds come from class, gently"). Founder was told, and re-decided.
- Approach: host Claude Design's OWN `renderGiftGoalCard()` (`src/lib/gift-goal-card.ts`, the shared "what I'm saving for" widget already used on the lesson-end screen, the kid profile and the parent report) in the home's actions column, **below SpeakUp** — deliberately NOT under Đọc tiếp — using the `wide` variant. Demote the 🛒 Cửa hàng tile; the row becomes two wider tiles (Hồ sơ, Xếp hạng).
- Founder decisions (2026-07-13): (a) card below SpeakUp, not under Đọc tiếp, with the honest "kim cương đến từ lớp học" note the card already carries; (b) monster shop demoted off the home — verified safe, Hồ sơ still links to it (`ho-so-kid-view.ts:536`), so nothing is stranded; (c) two wider tiles, not a filler third; (d) NO Claude Design round trip needed — we are placing THEIR component, so "looks exactly as Claude Design" holds by construction; screenshots to Phương before merge; (e) the fact that reading now pays only in a currency kids ignore is a real motivation hole — acknowledged, explicitly OUT OF SCOPE for this task.
- Acceptance criteria: (1) home renders the gift-goal card below SpeakUp in all its states — no goal (invitation), saving (photo + name + `x/y 💎` + bar), affordable, and card-absent when the gifts call fails; (2) 🛒 Cửa hàng tile is gone and the tile row is two wide tiles; (3) with the gift call failing, the rest of the home is unchanged and still fully usable — no dead screen; (4) the card is Claude Design's component, not a lookalike: `renderGiftGoalCard` imported, zero re-implementation of gift state rules; (5) full suite green; astro build clean; (6) verified on the deployed preview with a real student magic link.
- Files owned: src/pages/r2l/start.astro, src/scripts/r2l-start.client.ts, tests/r2l-start-hub.test.mjs, CONTROL.md.
- Non-goals: no backend change; no change to how diamonds are earned; no change to the gift shop itself; the monster shop keeps working and stays linked from Hồ sơ.
- Stop condition: Phương approves the screenshots + Buffet SHIP + gates PASS + merge GO.
- Cost ceiling: Claude team (Max plan, not metered). No new API surface; one extra call only when a child actually has a goal set.
- Reuse survey (rule 21): (1) `renderGiftGoalCard()` + `GiftGoalItem`/`GiftGoalRedemption` (`src/lib/gift-goal-card.ts`) — ADOPTED wholesale. It was built precisely to be hosted outside the shop, its own comment says the state rules must have ONE definition so "the child would not be told two different things on two different screens", and it imports the shop's own `deriveGiftCardState`. Writing a home-specific gift card would be the exact drift it was designed to prevent. (2) The profile's integration (`ho-so-kid-view.ts:527-550` `loadGiftGoalCard`) — ADOPTED as the pattern: read `gift_goal`/`diamonds`/`redemptions` from the progress payload the home ALREADY fetches, and resolve the goal id via `POST /api/read2lead-gifts-list` only when a goal exists. Best-effort and non-blocking, exactly as ho-so does it. (3) A new home-only gift component or a new backend field (`gift_goal_detail`) — REJECTED: the component exists and the second call is already the established pattern; a new field would be a second source of truth for zero gain. (4) Existing `.r2l-tile`/token styles for the demoted row — ADOPTED.
- State inventory: every state the home's gift slot can be in, each to be seen with eyes, not just asserted — (1) **no goal chosen** → the card's invitation ("chọn món quà con muốn"); this is the DEFAULT for every existing student today, not an edge case; (2) **goal set, saving** → photo/emoji + name + `x/y 💎` + progress bar (Ong today would be 0/20.000 = 0%); (3) **goal set, affordable** (`can_afford`) → the celebratory state; (4) **goal set on a gift that has since been disabled/removed from the catalog** → the id resolves to nothing; must fall back to the invitation, never a blank or broken card; (5) **a redemption already in flight for that gift** (requested / preparing / delivered / rejected) → the card's own redemption states, driven by the shop's `deriveGiftCardState`; (6) **the gifts call fails, 500s, or the gift feature is unconfigured** → NO card at all, and the rest of the home is untouched and fully usable; (7) **reduced motion** → the card ships motion-off by design; confirm nothing we add reintroduces it.
- Operational reality: 💎 diamonds are handed out BY COACH FELIX BY HAND after a live class (300–1.000 per session, `admin/_classes.js` `applyManualReward`) — there is no automatic path, and neither reading nor SpeakUp grants any. Consequences we must design for, not paper over: (a) at launch essentially every child has **0 diamonds and no goal**, so the empty/invitation state is the NORMAL state, the one Phương will actually see on most kids' screens — it has to look deliberate and inviting, not broken; (b) a child's bar only moves when they attend class, so the card must say where diamonds come from (it already carries "Kim cương đến từ lớp học và SpeakUp!") — otherwise a child reads all week, sees no movement, and concludes reading is worthless; (c) this is precisely why the card is NOT placed under Đọc tiếp. Gift photos are optional (an emoji is the fallback), so the card must not assume an image exists.
- Design self-verification: PASS — seen with eyes on the deployed preview AND on production with a real student magic link. Ong (no goal, 0 diamonds) gets the card's invitation ("Con chưa chọn quà để dành dụm — chọn ngay một món quà con thích nhé!" + Chọn quà ngay 🎁 → /read2lead/gifts?code=…). The saving state was driven with the REAL compiled component (esbuild of gift-goal-card.ts) at 390 and 1280: photo well + "CON ĐANG ĐỂ DÀNH CHO — Bộ Lego" + gold bar + "8.400/20.000 💎" + the honest "Kim cương đến từ lớp học" note. Monster shop gone (0 occurrences of "Cửa hàng"); tile row is two wide tiles. Screenshots: _ops/doiqua-PROD-390.png, doiqua-narrow-390.png, doiqua-desktop.png, doiqua-390.png.
- FIDELITY BUG THE TESTS COULDN'T SEE (3de2025): the first cut forced the card's `wide` variant everywhere. On a 390px phone that shrank the prize to a thumbnail and squeezed the progress bar — and the prize is the entire point of the feature. Claude Design had shipped a `narrow` variant (stacked, big 16:9 photo) precisely for phones. Now `matchMedia('(min-width: 768px)')` picks wide on desktop, narrow on phones. Every test was green both before and after; only looking at it caught this. Same lesson as the monster-medal bug on R2L-HOME-HUB.
- OPEN BUG FOUND, NOT INTRODUCED HERE (handed to founder): the Sticker gift's `image_url` in the LIVE catalogue is a **Shopee product-page link, not an image**. `gift-ux.ts:156-157` falls back to `image_url` as an `<img src>` when there is no uploaded `image_key`, so any child who picks Sticker as their goal sees a BROKEN IMAGE — on the home, and on the profile / lesson-end / parent screens, which already shipped. The shop page itself hides it (it paints photos as a CSS background, which fails silently), which is why nobody noticed. Two fixes offered: (a) founder replaces the photo in admin with a real image URL or an upload — one minute, zero code; (b) a code guard so a bad photo falls back to the gift's emoji — proposed as a follow-up, deliberately NOT slipped into this diff unreviewed.
- Verified commit: 4c780ec (origin/main) — the exact commit self-verified live on felixbuilderhub.com, not on a preview.
- Founder handoff: DONE — Phương gave the merge GO. Merged to main (4c780ec) and LIVE ON PRODUCTION, verified on felixbuilderhub.com with a real magic link: greeting "Chào Ong! 👋", the Đổi quà card below SpeakUp, Cửa hàng gone, tiles = [Hồ sơ, Xếp hạng], her real book and pet intact. Only console error is Sentry rate-limiting (429), unrelated. The greeting fix (Chào con Ong! → Chào Ong!, every student) shipped in the same merge at Phương's instruction.

## Previous task — R2L-REAL-GIFTS

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13 — SHIPPED TO PRODUCTION (merge 7ff8816, Phương GO). Production smoke PASS: all 7 gifts live at felixbuilderhub.com/read2lead/gifts, zero console errors, catalogue seeded, cost_vnd absent from the kid API. Refund proven on live Cloudflare KV BEFORE merge (Pilot spent 1.000💎 → founder rejected → all 1.000 back).
- Verified commit: 7ff8816 (origin/main)
- Task ID: R2L-REAL-GIFTS
- Owner: Mark (bg worker) — backend: `functions/api/admin/_gifts.js`, `functions/api/_gifts-v2.js`, `functions/api/admin/gifts.js`, `functions/api/admin/gifts/upload.js`, `functions/api/admin/gifts/redemptions*.js`, `functions/api/read2lead-gifts-*.js`, `functions/api/read2lead-gift-image.js`, `clampDelta` fix in `functions/api/admin/_classes.js` + their tests. Steve (bg worker) — UI: `src/pages/admin/gifts.astro`, `src/pages/read2lead/gifts.astro`, `src/lib/gift-ux.ts`, `src/lib/gift-goal-card.ts`, marketing surfaces. Buffet reviews the combined diff. Elon plans, reviews line by line, integrates, commits.
- Lane: product (new kid-facing gift shop + admin catalogue/queue; coin economy, monster shop, XP, rank and leaderboard semantics all UNCHANGED)
- Problem: founder-reported — kids are not excited by the monster shop, so the reward loop does not motivate reading. Production data 2026-07-13 confirms the shop is not a driver: top reader Pilot has 60 lessons and 4,000 coins but 0 diamonds; the top diamond holder (4,295) has read 0 lessons.
- Approach: a SECOND shop ("Quà thật") priced in 💎 diamonds (coins stay monster-only, per founder). Catalogue lives in KV `config:gifts:v1`, fully editable from a new `/admin/gifts` page with PHOTO UPLOAD (reuses the existing `R2L_MEDIA` R2 bucket + `portfolio/upload.js` pattern) so the founder adds gifts with no deploy. Kid redeems → 💎 deducted → append-only `redemptions[]` ledger → request lands in an admin queue → founder marks delivered, or rejects with AUTOMATIC refund of diamonds and stock. Marketing hangs off a kid-chosen `gift_goal` with a progress bar on the lesson-completion card, kid profile, parent report, R2L home, header and leaderboard.
- Founder decisions (2026-07-13): coins = monsters, diamonds = gifts only. Catalogue is a deliberate LADDER of 7: sticker 1,000💎 · bút 5,000💎 · hộp bút 7,000💎 · trà sữa 10,000💎 · Lego 20,000💎 · sách 20,000💎 · bóng đá 30,000💎. (Founder added the three cheap rungs after Elon showed that with a 10,000💎 floor NO child could afford anything for months — the sticker makes 6 of 14 kids able to buy on day one, and puts TuAnh 10💎 away from her first gift.) Diamond payout left as-is (300–1000 awarded manually per class). Reading pays no diamonds, so the in-lesson advert funnels kids toward class + SpeakUp. Gifts need PHOTOS — sourced from online product images (Shopee/Lazada), since the founder does not own the items. FULFILMENT IS BUY-ON-DEMAND: he holds zero inventory and buys each gift only after a child redeems it — so the lifecycle is `requested → preparing (he is out buying it) → delivered`, with `rejected` (auto-refund) as a branch; and `stock` is NOT inventory but an optional per-gift budget cap (blank = unlimited, the normal case). No inventory/"hết hàng" language may ever reach a child.
- Acceptance criteria: founder can add a fifth gift with a photo, unaided, in under a minute; kid can redeem and the diamonds drop; the request appears in the admin queue; approving marks it delivered; REJECTING REFUNDS THE DIAMONDS AND RESTORES STOCK exactly; a kid can never overspend, double-redeem, or claim out-of-stock; redeeming leaves `rank_points`, `total_xp` and `coins` byte-identical; a 1,000💎 award lands as 1,000 not 500; `node --test` green; astro build clean; e2e verified in a real browser at 390px and 1280px.
- Files owned: as per Owner above, plus `.founder-os/products/read2lead/CONTROL.md`, `docs/ENV.md` (document the undocumented `R2L_MEDIA` binding) — Elon.
- Non-goals: NO change to coin earning, the monster shop, XP, level, rank points, or leaderboard ordering. NOT wiring SpeakUp to pay diamonds (it pays nothing today, is an unlaunched prototype, its practice-log endpoint has no replay protection, and its PRODUCT.md scopes gamification out of V0) — that is a separate founder decision. Not rebalancing the diamond payout rate (founder chose to keep it).
- Stop condition: acceptance criteria pass on a deployed preview + Buffet SHIP + founder gates PASS, then STOP — merge to main only on Phương's explicit GO.
- Cost ceiling: Claude team (Max plan, not metered). R2 photo storage is a handful of ~200KB images on the existing bucket, $0.
- Reuse survey: (1) `_read2lead-shop-v2.js` pure engine (buildShopView/executeBuy) — ADOPTED as the shape for `_gifts-v2.js` (catalog+view+execute as pure functions is the testable seam). (2) `R2L_MEDIA` R2 bucket + `admin/portfolio/upload.js` + `parent/video.js` — ADOPTED for gift photo upload/serving; no new storage, no new dependency. (3) `_classes.js` KV store module + the `admin/classes.astro` preset-editor rows — ADOPTED for the founder-editable catalogue. (4) Basic Auth on `/admin/*` via `functions/_middleware.js` — ADOPTED (new admin routes are protected for free). (5) `config/book-levels.js` auth shape — REJECTED for the endpoint (requires an `X-Read2Lead-Secret` header a browser cannot send); only its `config:<name>` KV key convention is reused. (6) Reusing the existing monster shop page/`unlocked_parts` set — REJECTED: a gift is consumable and needs an append-only ledger plus a fulfilment lifecycle the cosmetic shop has no analogue for. (7) A new image CDN / third-party upload widget — REJECTED: the R2 bucket already does this.
- State inventory: NINE kid-facing states, and the happy path exercises TWO — `saving` · `nearmiss` · `affordable` · `pending` · `preparing` · `delivered` · `unavailable` · empty catalogue · no-goal-chosen. Backfilled honestly: this field did not exist when the task started, and its absence is exactly why 5 of the 8 defects shipped to review. Enumerating it would have asked, on day one, "what if the child's chosen goal IS the near-miss?" (it always is — children pick what they are closest to) and "what happens to a delivered gift?" (it must return to the shop, or the shop shrinks with every present given). Both were found in round 3.
- Operational reality: Coach Felix holds ZERO inventory. He buys each physical gift only AFTER a child redeems it, then hands it over in class. Consequences the software must honour: a real-world delay (hence the `preparing` state — a child who spends four months of savings and then hears nothing concludes the app stole their diamonds); supply is unlimited, so no inventory language may ever reach a child; and `Giới hạn` is a BUDGET CAP protecting his cash flow, not a shelf count. Asked far too late — the first design proposed a physical gift shelf, twice, for gifts he does not own.
- Design self-verification: Phase 0 mocks (kid gift page, confirm/success modals, gift-goal card, admin manager + queue) approved by Phương before any UI is built, per the design-first rule.
- Build state (2026-07-13): CODE COMPLETE, Buffet SHIP. 1372/1372 `node --test`, `npx astro build` clean. All 7 Claude Design screens built (kid shop + confirm/success modals + goal card + parent view + admin gift manager + redemption queue). Screenshot-verified at 390px and 1280px.
- Review history (why this took 4 rounds): 8 defects were caught in review, and EVERY ONE passed the test suite first. (1) the "còn N 💎" figure was reconstructed from a rounded percent, telling a child 700 when the true answer was 705; (2) the near-miss state was unreachable in practice — a child's chosen goal is pulled out of the catalogue, and a child always chooses the gift they are closest to; (3) a delivered gift locked its card forever, so the shop shrank with every present given; (4) redeem CTAs stayed enabled while a request was pending, inviting a tap the server would refuse; (5) gifts in flight were banded under "Con có thể đổi ngay"; (6) `gift_goal`/`redemptions` were not on the `normalizeProgressState` whitelist, so finishing ONE reading lesson wiped a child's redemption ledger — taking the refund path with it (Elon, in review of Mark); (7) the admin queue could not tell a paid redemption from a phantom, so the founder could buy a real football for a child who never paid (Buffet); (8) an inactive or cap-exhausted gift still told a child "Chỉ còn 500 💎 nữa thôi! 🔥" about something no amount of diamonds could ever unlock (Buffet). 6 of the 8 were found by DRIVING THE RENDERED SCREEN or reasoning about crash interleavings — not by reading code and not by running tests.
- Deliberate design rulings: fail-safe ordering — the admin queue entry is written BEFORE the child's diamonds are debited (a queue row with no debit is recoverable; a debit with no queue row means a child paid for a gift the founder never learns to buy), and `restoreCap` stamps the ledger BEFORE decrementing the budget cap (fail-closed: an interrupted reject leaves the slot counted as used and the founder raises the limit himself, rather than silently committing him to buy more than he budgeted).
- Known residual (accepted, Buffet-reproduced): KV has no cross-key transactions, so a process crash inside the two-write `restoreCap` window can leave the budget cap over-counted. Fail-closed by construction; touches budget bookkeeping only, never diamonds, never kid-facing state. A fully airtight fix needs a Durable Object or a single-key redesign — out of scope, logged.
- Nav entry points: DONE. The logo-rebrand session merged before ship, so both deferred links landed in the same release — the child's header gift link (with their code carried onto it at runtime) and the `/admin/gifts` nav tab. The guard test that had pinned "AdminLayout must stay untouched" fired the moment the boundary was crossed, and was flipped to assert the tab now exists.
- Founder handoff: pending — preview walkthrough, then merge GO.

## Previous task — R2L-PAGE-BANDS

- Status: complete

## Previous task — R2L-HOME-HUB (and prior, merged from main)

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13
- Task ID: R2L-HOME-HUB
- Owner: Claude Lead (Elon) — shared extraction, start.astro, r2l-start.client.ts, tests; Buffet reviews the diff (author ≠ reviewer).
- Lane: product (student-facing home page; zero backend change)
- Problem: `/r2l/start` is the child's daily front door but is still a topic-picker screen whose picker the server ignores. Attempt 1 (branch `claude/r2l-student-home`) was built, Buffet-reviewed and preview-verified — and Phương REJECTED THE VISUAL at the merge gate: "boring — not for a kid" and "missing the child's world" (no pet, coins, rank, current book, Minny). It never shipped.
- Approach: build Claude Design's redesign from `design_handoff_r2l_student_home/` (prose spec + 6 state screenshots + interactive mock + a production-shaped reference implementation). Two columns wrapping to one stack on a phone: LEFT = the child's world (real pet monster + rank medal + Hạng + level/streak/coins chips); RIGHT = a CONTEXTUAL primary CTA (gold "ĐỌC TIẾP" card with cover, book title and progress bar when a book is open; gold "BÀI ĐỌC MỚI" create card when not), then SpeakUp (Minny the red robot), then three tiles (Hồ sơ / Xếp hạng / Cửa hàng with her coin count). Data comes from ONE existing endpoint, `GET /api/read2lead-progress?code=` — the same one ho-so already uses. No backend work.
- FOUNDER'S GOAL, VERBATIM: "My only goal is the home looks exactly as claude design." Fidelity IS the acceptance criterion — verified by whole-screen comparison against the handoff screenshots at 390px and desktop, not by "it builds".
- Acceptance criteria: (1) the ready screen matches the design at 390 + desktop in BOTH variants (continue and create), rendering real data — pet, medal, rank, streak, coins, book title, progress; (2) the other five states match screenshots 02..06; (3) one tap creates a reading end-to-end, Đọc tiếp opens the open book, and SpeakUp/Hồ sơ/Xếp hạng/Cửa hàng all carry the access code; no topic picker anywhere; (4) `buildHeroCta`/`statusMeta` exist in exactly ONE place in the codebase; (5) ho-so is provably unbroken by the extraction; full suite green; astro build clean.
- Files owned: src/lib/r2l-hero.ts (NEW, shared), src/pages/ho-so/ho-so-kid-view.ts (imports the extracted helpers — no behaviour change), src/pages/r2l/start.astro, src/scripts/r2l-start.client.ts, tests/r2l-start-hub.test.mjs, CONTROL.md.
- Non-goals: no backend change; no new dependency; `src/pages/read2lead.astro` (legacy public typed-code page) keeps its own topic picker; no sixth button.
- Stop condition: fidelity verified against the handoff screenshots + full suite green + Buffet SHIP + founder gates PASS + Phương merge GO.
- Cost ceiling: Claude team (Max plan, not metered). No metered spend — no new API calls beyond one existing endpoint the page already has the code for.
- Reuse survey (rule 21): (1) the FOUR helpers already in `ho-so/ho-so-kid-view.ts` — `buildHeroCta` (the exact continue-vs-create rule the founder wants), `statusMeta`, `PROFILE_TIERS`, `defaultMonsterSvg` — ADOPTED by EXTRACTING them to `src/lib/r2l-hero.ts` and importing from both pages. The design handoff's reference implementation ships trimmed COPIES of these; shipping those copies is REJECTED — it would create a second source of truth for the rule deciding what a child sees first, and the two would drift. (2) `renderMonster()` (`src/lib/monster-avatar.ts`) — ADOPTED to draw the child's REAL pet (the mock's purple monster is a placeholder; Ong has a custom one, and "the screen belongs to that child" is the entire point of the redesign). (3) existing rank medal SVGs `public/assets/r2l/ranks/rank-l{0..5}-*.svg` — ADOPTED, all six already exist. (4) `Button.astro`/`Card.astro`/`ProgressBar.astro` + `design-system.css` tokens — ADOPTED; zero hard-coded hex. (5) the existing phase machine, generate/poll loop, honeypot and `activateOpenLessonWhenReady()` gate in `r2l-start.client.ts` — ADOPTED unchanged. (6) a new component library / new fonts — REJECTED (no new deps; the design is expressible in the existing token system).
- Design self-verification: PASS — verified on the DEPLOYED preview (claude-r2l-home-hub.felixbuilderhub.pages.dev) with a REAL student magic link, not a mock. Student Ong renders with real data: her own customised monster (NOT the mock's placeholder purple pet), rank medal correctly derived (tier_index 1 → rank-l2-silver.svg, matching the server's own rank_asset_url), "Hạng Bạc III", Cấp L2, 🔥 3 ngày, 🪙 1400 xu; the gold ĐỌC TIẾP card showing her real open book "The Big, Big Matchbox" at 33% with #continue-link → /read2lead/lesson?code=R2L-ONG-U5M6&pack_id=ee37d645…; SpeakUp/Hồ sơ/Cửa hàng all carrying her code; magic-link token NOT leaked into any href. All six states checked against the handoff screenshots at 390 + 1280 (ready-continue, ready-create, generating, result, error, gen-error, resolving) — MATCH. Screenshots in _ops/: hub-final-1280.png, hub-live-390.png, hub-create-variant.png, hub-generating.png, hub-result.png.
- Fidelity fix caught by the visual check (becfc7b): the design was drawn around the starter pet SVG, whose creature sits well inside its box. A real customised monster fills its box edge-to-edge, so the rank medal landed on the pet's CHEST and "Hạng …" was cramped against its feet. Inset the rendered monster to restore the design's proportions. This is exactly the class of defect that only a screenshot finds — the tests were green throughout.
- Deliberate deviation from the mock (founder-aligned): the mock draws the generic purple starter monster, but a child who has customised a monster sees THEIRS. "The screen belongs to that child" is the entire reason attempt 1 was rejected; showing a stranger's pet would defeat it. Falls back to the starter pet for a child who has not made one.
- Two artwork-derived hex values kept literal (`--minny-red #e0533f`, `--book-cover-lit #2f6285`) as named locals in the page's scoped style, and pinned by a test that allows exactly those two and no others. They are sampled from Minny's PNG and the book-cover art; mapping them onto the nearest navy token would visibly change the approved design. Everything else is a design-system token — stated honestly rather than claiming "zero hex".
- Review record: Buffet SHIP, no blocking findings. He independently proved the four extracted helpers are BYTE-IDENTICAL to the originals on origin/main (so ho-so cannot have drifted), that the two edited ho-so tests had their assertions FOLLOW the moved code rather than be weakened, that no ho-so dashboard code leaked into the start page bundle (checked dist/), that renderMonster() cannot strip the animated wrapper, and — the risk that mattered most — he could NOT construct a path where a child ends up with no primary button (every exit of resolveToken() lands on a CTA, including junk/failed progress data; he cross-checked against Ong's real record, whose `web_lesson_steps` is null and is correctly guarded). Two non-blocking notes: (a) the mid-poll copy dropped "Minny" — INTENTIONAL and consistent with the design's own copy ruling that Minny must not be credited with preparing the reading (the books are human-written), but it was not called out in the commit, which was a fair catch; (b) see follow-up below.
- KNOWN GAP (follow-up, accepted for this ship): if a child opens their magic link while a pack started elsewhere is still `generation_in_progress`, the home page shows an honest disabled "Đang chuẩn bị bài đọc cho con…" create card but does NOT auto-refresh when generation finishes — they must reload. ho-so's equivalent screen does poll. Not a dead screen (SpeakUp, the three tiles and the profile all remain usable) and the window is short, but it is a real UX gap. Deliberately NOT fixed minutes before merge: adding a new polling path would introduce unreviewed behaviour into a diff that is currently verified end-to-end.
- Founder handoff: DONE — Phương gave the merge GO after walking the preview. Merged to main (a39cdb0) and LIVE ON PRODUCTION, rule-20 verified on the real site with a real student magic link: felixbuilderhub.com/r2l/start renders the continue variant for Ong with her REAL customised monster, medal rank-l2-silver (tier_index 1), Hạng Bạc III, Cấp L2, 🔥 3 ngày, 🪙 1400 xu, her open book "The Big, Big Matchbox" at 33%, #continue-link → /read2lead/lesson?code=R2L-ONG-U5M6&pack_id=ee37d645…, SpeakUp/Hồ sơ/Cửa hàng all carrying her code, topic picker gone, magic-link token NOT leaked. Screenshot _ops/hub-PROD-390.png. 1403/1403 tests on the merged tree; astro build clean; founder build gate PASS.

## Previous task — R2L-TEST-CODE-UNLIMITED

- Status: complete
- Started: 2026-07-13
- Completed: 2026-07-13
- Task ID: R2L-TEST-CODE-UNLIMITED
- LIVE VERIFICATION ON PRODUCTION (0bcd88e, ~20s after merge): POST /api/generate-read2lead-pack with R2L-ONG-U5M6 — the code that had `uses_remaining: 0` and was returning `code_exhausted` — now returns `{ok: true, status: "done", story_title: "The Big, Big Matchbox", lesson_link: /read2lead/lesson?code=R2L-ONG-U5M6&pack_id=ee37d645…}`. Acceptance criterion #7 PASS: the test code generates again with no admin credit top-up. Criteria #1-#6 PASS via the 1270-test suite (15 new), including the four-path coverage and the six real-student regression guards. Criterion #2's no-decrement behaviour is not directly observable on prod (no machine-readable read of `uses_remaining` without the admin password) — it is covered by unit tests on all four completion paths plus the targeted mutation proof; and since the code was already clamped at 0, a decrement would have been a no-op there anyway. Stated honestly rather than claimed.
- Founder handoff: DONE — Phương approved the expiry scope call (keep the kill switch) and gave the merge GO; merged to main 0bcd88e and deployed. Real students remain metered.
- Owner: Claude Lead (Elon) — functions/api/generate-read2lead-pack.js + tests; Buffet reviews (author ≠ reviewer).
- Lane: product (bug fix; no UI surface)
- Problem: test codes are supposed to have unlimited testing, and they ALREADY bypass the "must review your previous pack" gate (`shouldRequireReviewBeforeNextPack` exempts `is_test`/`is_shared`) — but nobody ever exempted them from the LESSON-CREDIT gate. So a test code burns `uses_remaining` like a real student and eventually hits `code_exhausted` ("Mã đã hết lượt"), which is exactly what happened to R2L-ONG-U5M6 (verified `is_test: true` on prod) during the r2l-student-home live test: one generate consumed its last credit and the code is now dead for testing.
- Approach: `isUnlimitedCode(codeData)` (= `is_test === true`) and `spendUse(codeData)` live in the SHARED module `functions/api/_read2lead-v2-state.js`, because a pack is finalised — and a credit spent — from FOUR places, not one: generate-read2lead-pack.js (×2 branches), check-generation-status.js (client polling an async job) and read2lead-progress.js (dashboard self-heal of a stranded job). Every one of them now calls `spendUse()`; a test code therefore never burns a credit on any path, and `checkCodeAvailability()` skips the exhaustion gate for it. The clear-open-lessons refund path also skips test codes (it would otherwise inflate a meter that never decrements). Deliberately NOT extended to `is_shared`: a shared code is by definition handed to several people, so unlimited generation on it is a cost/abuse hole — shared codes stay metered.
- SCOPE CALL (Buffet, ratified by Elon): **expiry is still ENFORCED for test codes.** It is the only time-based kill switch on a code that now has no credit ceiling — without it a leaked test code (pasted in a doc, screenshotted into Zalo) would be a permanently live, review-gate-free generator costing real money per call. An admin bumps `expires_at` to keep a test code alive. The reported bug was exhausted USES, not expiry. FOUNDER QUESTION OPEN: Phương said "unlimited test time"; if she wants literal never-expiring test codes, we set `expires_at` far in the future per code (keeps the off-switch) rather than removing the gate.
- Acceptance criteria: (1) a test code with `uses_remaining: 0` can still generate a pack (no `code_exhausted`); (2) a test code's `uses_remaining` is NOT decremented by a successful generate — on ANY of the four completion paths, including the async/legacy polling path; (3) an EXPIRED test code is still refused (kill switch retained — see scope call); (4) REGRESSION GUARD — a normal student code with `uses_remaining: 0` still gets `code_exhausted`, and still decrements exactly once on success, on both the sync and async paths (the meter must keep working for real students); (5) an `is_shared` code is still metered and still exhausts; (6) full suite green; (7) live check on prod: R2L-ONG-U5M6 can generate again without a manual credit top-up.
- Files owned: functions/api/_read2lead-v2-state.js, functions/api/generate-read2lead-pack.js, functions/api/check-generation-status.js, functions/api/read2lead-progress.js, functions/api/_read2lead-clear-open-lessons.js, tests/read2lead-test-code-unlimited.test.mjs, tests/read2lead-book-assignment.test.mjs (fixture flip), CONTROL.md (Elon).
- Review record (two rounds, both NEEDS CHANGES, both adopted in full — the fix shipped is materially better than the one Elon first wrote):
  - **Round 1:** caught TWO missed decrement sites (check-generation-status.js, read2lead-progress.js) that the first cut left unguarded, and correctly diagnosed WHY the tests could not see them — all 9 forced the synchronous book-pool path, so the async/legacy branch was structurally unreachable from the suite. Also argued expiry must stay enforced (adopted; then ratified by Phương), and flagged the refund-path inflation (adopted). Fix reworked: `isUnlimitedCode`/`spendUse` moved into the shared `_read2lead-v2-state.js` so a fifth caller cannot silently re-introduce the bug.
  - **Round 2:** verified all four round-1 items, then caught the remaining hole: the FOURTH completion path (`read2lead-progress.js` `reconcileGenerationState`, the dashboard self-heal) had **zero** test coverage, before or after the change — and because it is a HAND-DUPLICATED copy of check-generation-status.js's promote logic ("Mirrors the promote logic…" per its own comment), a regression test on the polling path protects it not at all. Adopted: added a test pair driving `progressGet` through a `task:<id>` done record.
  - **Proof the new test is load-bearing (targeted mutation):** reverting ONLY `read2lead-progress.js:277` to the old raw decrement is now caught — full suite goes 1270 pass → 1 fail, and the failing test is exactly `a test code does NOT burn a credit when the dashboard self-heals a finished generation`. Before that test existed, Buffet's stated prediction was that the entire suite would pass through that revert; confirmed true. Broad mutation (forcing `isUnlimitedCode` → false): 7 exemption tests fail, all 6 regression guards hold.
- Test totals: 1270/1270 (1255 pre-existing + 15 new); `npx astro build` clean.
- Non-goals: no change to rewards/XP/coins/rank; no change to who is marked `is_test` (admin decides); no change to `is_shared` semantics; no UI change.
- Stop condition: suite green + Buffet SHIP + founder gates PASS + Phương merge GO.
- Cost ceiling: Claude team (Max plan, not metered). No metered spend; the fix REMOVES generation cost accounting for test codes only, which is the intent.
- Reuse survey: (1) the endpoint's OWN existing exemption helper `shouldRequireReviewBeforeNextPack(codeData)` — ADOPTED as the precedent and mirrored exactly (same `is_test` flag, same shape, same file), rather than inventing a new flag or a new config key; (2) a new KV field like `unlimited_uses` — REJECTED: `is_test` already exists, is already set from admin, and is already surfaced by the progress API, so a second flag would be two sources of truth; (3) giving test codes a very large `uses_remaining` (e.g. 999999) — REJECTED: it only postpones the bug, still decrements, and lies in the admin UI about what the code is.
- Design self-verification: N/A — backend gate, no UI surface; verified by unit tests against the real endpoint + a live prod generate on the test code.
- Founder handoff: pending.

## Previous task — R2L-PAGE-BANDS

- Status: complete (shipped 2026-07-12, 672ffd7 + bd3fc28; CONTROL block rotated 2026-07-13)
- Started: 2026-07-12
- Completed: 2026-07-12 — shipped to main (page-count assignment + reindex, admin clear-open-books button); founder-verified.
- Task ID: R2L-PAGE-BANDS
- Owner: Claude Lead (Elon) — generate-read2lead-pack.js (bandForLevel/normalizeKidLevel/drift warn) + migration script + assignment tests; Mark (bg worker) — publish-read2lead-book.js (bandForPageCount, banded publish, reindex_only) + tests; Buffet reviews combined diff.
- Lane: product (book assignment by page-count band per SPEC_R2L_PAGE_BANDS.md; selection/health/reward logic untouched)
- Problem: books were assigned by StoryWeaver text level; founder wants length-based bands matched to kid stamina (L0:3-6 … L4:16+ pages, chosen from the 432-book histogram so every band has ≥45 books).
- Approach: re-bucket the five book_index:<L> KV lists (migration script with snapshot backup + verify); publish endpoint auto-bands future books; bandForLevel normalization + L5 clamp; book_band_mismatch drift warn.
- Acceptance criteria: per-level integration tests prove a kid at each level L0-L5 draws an in-band book; bandForPageCount boundary table green; reindex_only auth/shape/overwrite tests green; migration dry-run verifies disjoint union preserved with expected counts before any write; post-apply live check: low-level code gets 3-6-page book, high-level gets 16+; full suite green; build clean.
- Files owned: functions/api/publish-read2lead-book.js (Mark), functions/api/generate-read2lead-pack.js, scripts/reindex-books-by-pages.mjs, tests/read2lead-book-assignment.test.mjs, tests/read2lead-book-publish.test.mjs, CONTROL.md (Elon).
- Non-goals: no change to selection randomness, health gate, quarantine semantics, rewards; config:book_levels activation is a separate explicit founder decision; text-difficulty guard inside bands is a logged follow-up only.
- Stop condition: suite green + Buffet SHIP + founder gates PASS + Phương merge GO; migration runs only after merge, with backup file as rollback.
- Cost ceiling: Claude team (Max plan, not metered); migration is KV reads + one reindex POST, $0.
- Reuse survey: (1) in-repo book_index machinery — ADOPTED (re-bucketing the existing lists IS the feature; assignment path untouched); (2) sidecar book_index_pages:<band> store — REJECTED (two sources of truth); (3) assignment-time page filtering — REJECTED (extra KV reads on the hot path).
- Design self-verification: N/A — backend assignment logic, no UI surface; verified by per-level integration tests + live low/high-level pack generation.
- Founder handoff: pending — merge GO then migration report with band counts.

## Previous task — R2L-PAGE-LOOP

- Status: complete
- Started: 2026-07-11
- Completed: 2026-07-12 — merged to main 73c4d25 (Phương GO after preview
  verification), production smoke PASS (fresh pack: v3 client live, 12/12
  text_vi, 11 vocabulary entries in payload, 24/24 questions page-aligned)
- Verified commit: 73c4d25 (origin/main)
- Task ID: R2L-PAGE-LOOP
- Owner: Claude Lead (Elon) — lesson.astro direct (guard-protected, spec-covered);
  Mark (background worker) owns src/lib/read2lead-book-flow.mjs,
  functions/api/submit-read2lead-lesson.js, src/lib/read2lead-book-health.mjs +
  their tests; Buffet reviews the combined diff and runs the real-speech e2e.
  Author≠reviewer preserved: Elon reviews Mark line by line; Buffet reviews
  Elon's lesson.astro changes.
- Lane: product (kid-facing lesson flow restructure per approved spec;
  scoring/reward/gate SEMANTICS unchanged by founder decision — only the
  speaking unit changes from sentence-chunks to page reads)
- Problem: e2e 2026-07-11 (R2L-PILOT-CYJS) — 6.5 min passive listening before
  any interaction, questions batched minutes after content, options reshuffled
  on retry, 31+ shadow chunks, 18-20 min sessions; exhausting for the 6-12 age
  group (PRODUCT_CONTEXT: "attention span short — activities must be snappy").
- Approach: book flow v3 per SPEC_R2L_PAGE_LOOP.md — per-page
  story→questions(4, AJ Hoge style, stable option order)→page read-aloud(1-2
  units, word cap 60, mic unlocked after the page listen)→advance; version-gated
  validateBookFlowSubmission (v2 accepted indefinitely — pending-submit replay
  is the 2026-06-27 P0 shape); server counts page reads under the existing
  summary keys; checkpoint resume self-heals by id re-derivation.
- Acceptance criteria: per-page loop works end-to-end on the deployed preview
  with code R2L-PILOT-CYJS INCLUDING real-speech recording (record → Whisper →
  score ≥50 → submit → real XP/rank movement); 4 questions/page from the
  existing pool with graceful degradation; option order stable across retries;
  mic unlocks without the sample-listen lock; a v2-shaped payload still submits
  successfully; standard-pack path byte-identical (finalizeWithoutReward
  regression pin); old checkpoints resume without loss of required progress;
  node --test green; astro build clean; session-time estimate ≤15 min verified
  in e2e timing.
- Files owned: src/pages/read2lead/lesson.astro (Elon),
  src/lib/read2lead-book-flow.mjs, functions/api/submit-read2lead-lesson.js,
  src/lib/read2lead-book-health.mjs (Mark), tests/read2lead-book-flow.test.mjs,
  tests/read2lead-book-health.test.mjs, tests/read2lead-book-reader-behaviour.test.mjs,
  tests/helpers/book-pack-fixture.mjs, new test files (Mark),
  .founder-os/products/read2lead/CONTROL.md + EVIDENCE.md (this entry).
  No overlap with the concurrent SpeakUp session's active set (verified in
  claude-bg-worker-active.json).
- Non-goals: reward/gate semantics (completed_without_reward, pass ≥50,
  3 attempts, S/A/B/F) — UNCHANGED per founder; XP economy rebalance; Hoge-style
  question regeneration in the Python backend (follow-up); mid-book rest stop;
  recorder pipeline files (untouched).
- Stop condition: acceptance criteria pass on the deployed preview + Buffet
  SHIP + founder build/complete gates PASS, then STOP — merge to main only on
  Phương's explicit approval after she taps through the preview.
- Cost ceiling: Claude team (Max plan, not metered); Whisper/TTS e2e usage on
  existing Cloudflare/OpenAI plumbing, one pilot code's sessions.
- Reuse survey: (1) in-repo versioned-rules in `read2lead-book-flow.mjs`
  (shared client+server via ?raw + server import) — ADOPTED for v2/v3 gating,
  same single-source pattern the health gate already trusts; (2) `xstate` for
  the lesson state machine — REJECTED: the inline ?raw script can't take a
  bundled dependency and the string-stage machine is small; (3) `canvas-confetti`
  for page-complete moments — REJECTED: `fireStreakConfetti`/`__r2lJuice`
  (src/lib/lesson-juice.ts) already ship; (4) AJ Hoge mini-story questioning —
  adopted as a PATTERN (frequent easy questions), served from the existing
  generated pool.
- Design self-verification: DONE 2026-07-12 — live e2e screenshots at 390px on
  the deployed preview (listen/read/summary stages) vs SPEC_R2L_PAGE_LOOP.md §3;
  all components are pattern-copies of existing approved lesson cards; summary
  card + header XP movement verified rendered. Screenshots in session scratchpad
  r2l-e2e/shots/. Flagged for Phương's visual veto before merge.
- Verified commit: 5c56be5 (origin/claude/r2l-page-loop; preview
  claude-r2l-page-loop.felixbuilderhub.pages.dev)
- Founder handoff: preview URL + e2e results reported 2026-07-12; Phương taps
  through one lesson before any merge to main. Acceptance evidence: live
  real-speech e2e (R2L-PILOT-CYJS) — 8 pages, 32 questions, 9/9 page reads
  Whisper-scored 81-95, submit passed grade S +25 coins/+20 XP (header
  200→220 XP verified), mic unlocked without sample re-listen, mic-check
  safety gate still blocks silent mics, est. kid session ~13 min (was 18-20);
  1066/1066 tests; astro build clean; Buffet review: one Medium finding fixed
  + regression-pinned, submit-path/validator/reward semantics verified clean.

## Acceptance criteria reconciliation (R2L-PAGE-LOOP)

- Per-page loop end-to-end on deployed preview with real-speech recording:
  PASS — live e2e (R2L-PILOT-CYJS): 8 pages, 32 questions, 9/9 page reads
  Whisper-scored 81-95, submit 200 passed grade S, +25 coins/+20 XP, header
  XP 200→220 on-screen.
- 4 questions/page from the existing pool with graceful degradation: PASS —
  selection tests (limit-4, top-up, thin pages) + live packs (10/page pools,
  4 selected).
- Option order stable across retries: PASS — deterministic seeded order,
  unit-pinned; verified in e2e retry path.
- Mic unlocks without sample-listen lock: PASS — e2e `micUnlockedWithoutSample`
  flag true on every read; mic-check safety gate still blocks silent mics
  (verified by the harness's own first failed run).
- v2-shaped payload still submits: PASS — version-matrix unit tests +
  submit-endpoint v2 end-to-end test.
- Standard-pack path byte-identical: PASS — `finalizeWithoutReward`
  regression pin + Buffet trace of `isBookFlowV2` fencing.
- Old checkpoints resume without loss of required progress: PASS —
  re-derivation merge tests; e2e relaunch-per-read resumed via checkpoint 10x.
- node --test green: PASS — 1172/1172 on the merged tree (incl. SpeakUp).
- astro build clean: PASS — 25 pages, zero leaked inline exports.
- Session-time ≤15 min: PASS — e2e estimate ~13 min (was 18-20).
- Fix round 2 (founder findings): PASS — Dịch/Từ khó live-verified by Phương
  on preview; 429/430 servable books enriched (text_vi + vocabulary +
  page-answerable questions); next-page-question guard unit-pinned.

## Previous task — R2L-BOOK-HEALTH-GATE

- Status: complete
- Started: 2026-07-09
- Completed: 2026-07-09 — pushed to main 06d18f9 (Phương approved commit+deploy), 765 tests, astro build clean, Buffet review clean
- Verified commit: 06d18f9 (origin/main + origin/claude/r2l-book-health-gate)
- Task ID: R2L-BOOK-HEALTH-GATE
- Owner: Claude Lead (Elon) — direct build (Tier1); `functions/api/generate-read2lead-pack.js`
  and the new `src/lib/read2lead-book-health.mjs` are author-owned. Author≠reviewer
  preserved by a mandatory independent Buffet review (Tier2) before commit; plan
  approved by Felix 2026-07-09
- Lane: product (backend finishability gate on the book-pool assignment path;
  no change to scoring, rewards, or the mic/recorder pipeline)
- Problem: the book pool is picked at random with zero content check, so a book
  with inconsistent internal data can dead-end a child (a page whose audio can
  never complete leaves the next button disabled; a word-order item whose tokens
  can't rebuild the sentence traps a W1 kid) — the founder-reported "some story
  packs are impossible to finish".
- Approach: new `src/lib/read2lead-book-health.mjs` (`assessBookHealth`) mirrors
  the app's own completion logic — reuses the real `selectBookQuestions` /
  `buildBookShadowChunks` and re-derives the runtime `normalizeOrderSentence` —
  to prove a book is finishable before assignment, classifying defects HARD
  (unfinishable → skip) vs SOFT (cosmetic → deprioritize). `assignBookPack` in
  `generate-read2lead-pack.js` becomes a bounded retry loop (skip broken → try
  next) with a per-level KV quarantine (`book_quarantine:<level>`) so known-bad
  books are skipped cheaply and are reportable to ops. Exhaustion is never a
  strand: a cosmetic-only pool still serves the least-bad finishable book
  (`book_pool_degraded`), and only an all-unfinishable pool returns
  `book_pool_needs_repair` (409) without burning a use.
- Acceptance criteria: a book that fails finishability is skipped and a healthy
  one assigned; the failed slug is quarantined and never re-read; a cosmetic-only
  pool still assigns (no strand); an all-unfinishable pool returns
  book_pool_needs_repair without decrementing uses; the gate never throws on
  garbage input; a book served under the wrong key is rejected (slug_mismatch);
  read_aloud-only books with empty sentences remain finishable (no false
  positive); a pack that passes the gate also passes validateBookFlowSubmission;
  `node --test` green; astro build clean.
- Files owned: src/lib/read2lead-book-health.mjs (new),
  functions/api/generate-read2lead-pack.js,
  tests/read2lead-book-health.test.mjs (new), tests/helpers/book-pack-fixture.mjs,
  tests/read2lead-book-assignment.test.mjs,
  tests/read2lead-book-reader-behaviour.test.mjs, tests/index.js,
  .founder-os/products/read2lead/CONTROL.md (this entry)
- Non-goals: does NOT gate the LLM-generated (bespoke per-child) pack path — there
  is no "other book" to pick there (deferred); does NOT repair the books already
  broken in the library (the gate skips them; regenerating them is a follow-up).
- Stop condition: tests green (incl. new gate + integration tests), Buffet review
  clean, founder build gate PASS, astro build clean, then push to main (Phương
  approved commit+deploy 2026-07-09).
- Cost ceiling: USD 0 metered — Claude Lead direct + one Buffet review on the Max
  plan; actual USD 0.
- Reuse survey: (1) the product's OWN runtime flow module
  `src/lib/read2lead-book-flow.mjs` (`selectBookQuestions`/`buildBookShadowChunks`)
  — ADOPTED wholesale: the gate calls the real production functions so "passes the
  gate" provably means "the runtime accepts it", never a re-implementation that
  can drift; (2) a bundled English dictionary / spell-checker (nspell, hunspell,
  an npm wordlist) for typo detection — REJECTED: heavy for a Cloudflare Worker,
  high false-positive rate on character names/kid words, and it misses the actual
  dead-ends (which are structural, not spelling); (3) the existing generation-time
  validators (`read2lead_v0_codex/api/validator_v2.py`) — NO FIT at assignment
  time: they run only at generation and can't be trusted for already-shipped KV
  books, but their reconstruction logic was ported as the reference for the
  listen_and_order check.
- Design self-verification: N/A — backend gate, no UI/design surface; verified by
  the new executing unit + integration tests and the runtime-parity regression.
- Founder handoff: reported in chat with a plain-language summary; Phương approved
  commit + deploy. No decisions pending.

## Acceptance criteria reconciliation (R2L-BOOK-HEALTH-GATE)

- Broken book skipped, healthy one assigned, broken slug quarantined: PASS —
  "a broken book is skipped, a healthy one assigned, and the broken slug
  quarantined" integration test.
- Quarantined book skipped without re-read: PASS — get-spy test asserts
  `book:book_1` is never fetched.
- Cosmetic-only pool still assigns (no strand): PASS — "a pool of only
  cosmetically-flawed books still assigns one" test.
- All-unfinishable pool → needs_repair, no use burned: PASS — two tests (all-hard
  pool and all-quarantined pool) assert 409 `book_pool_needs_repair`,
  `uses_remaining` unchanged.
- Gate never throws on garbage: PASS — null/`{}` return hard-fail, not an
  exception.
- Wrong-key pack rejected: PASS — `slug_mismatch` unit + integration tests.
- Empty-sentence read_aloud books stay finishable: PASS — explicit health test.
- Gate ⇒ runtime-finishable: PASS — a pack passing `assessBookHealth` also passes
  `validateBookFlowSubmission`.
- node --test green: PASS — 765/765 (manifest run 134/134).

## Previous task

- Status: complete
- Started: 2026-07-09
- Completed: 2026-07-09 — merged to main ff48675 (Felix approved), 744/744 tests, astro build clean
- Task ID: R2L-BOOK-TEST-FIXTURE
- Owner: Claude Lead (Elon) — direct; `src/pages/read2lead/lesson.astro` is on
  the dispatch-guard PROTECTED allowlist (spec required; the approved plan is
  that spec), plan approved by Felix 2026-07-09
- Lane: product (test infrastructure + a byte-identical refactor of the
  scroll-reset helper; no change to lesson completion, scoring, rewards, or the
  mic/recorder pipeline)
- Problem: the book-reader is only checkable by hand (live pack + mic), and its
  "tests" are static source-regex assertions that never execute the reader — so
  a behaviour bug like the scroll-to-bottom one cannot be caught automatically.
  This is the ratified EVOLUTION_LOG proposal (2026-07-09) to add the missing
  test seam.
- Approach: (1) new `tests/helpers/book-pack-fixture.mjs` — `makeBookPackLesson`
  builds a valid lesson-pack object (story paragraphs/sentences, guided_listening
  questions, book_images, page audio, attribution) in the exact shape
  `src/lib/read2lead-book-flow.mjs` + the reader consume, plus `makeBookReaderState`
  for a completed run; (2) extract the scroll-reset one-liner from the inline
  `bookShowPage` into `read2lead-book-flow.mjs` as `scrollBookReaderToTop(doc)`
  (byte-identical runtime — same `#w1-book-reader-phase` + `scrollIntoView({block:'start'})`)
  and call it from `bookShowPage`, so the exact fix becomes unit-testable;
  (3) new `tests/read2lead-book-reader-behaviour.test.mjs` — executing tests that
  feed the fixture through the flow module (question selection, shadow chunks,
  submission validation) and spy on `scrollIntoView` to prove the page-turn
  resets to the reader top.
- Acceptance criteria: fixture produces data that `selectBookQuestions` /
  `buildBookShadowChunks` / `validateBookFlowSubmission` accept; a completed
  reader state validates `ok:true`; `scrollBookReaderToTop` targets
  `#w1-book-reader-phase` with `{behavior:'smooth',block:'start'}` and is null-safe;
  `bookShowPage` runtime unchanged; `node --test tests/*.test.mjs` passes;
  astro build clean; no unrelated refactor.
- Files owned: tests/helpers/book-pack-fixture.mjs (new),
  tests/read2lead-book-reader-behaviour.test.mjs (new),
  src/lib/read2lead-book-flow.mjs, src/pages/read2lead/lesson.astro,
  .founder-os/products/read2lead/CONTROL.md (this entry)
- Non-goals: no local KV seed / Playwright harness this packet (deferred — the
  `node --test` coverage is the core ask); no change to reader behaviour beyond
  the byte-identical scroll-helper extraction.
- Stop condition: tests green (incl. the new behaviour tests), founder build
  gate PASS, astro build clean, then Felix + Phương approve merge to main.
- Cost ceiling: USD 0 metered — Claude Lead direct on the Max plan; actual USD 0.
- Reuse survey: (1) the existing `src/lib/read2lead-book-flow.mjs` self-contained
  flow module + its ESM test pattern (`tests/read2lead-book-flow.test.mjs`) —
  ADOPTED wholesale: extend it and its import-and-run test style rather than build
  a parallel harness; (2) jsdom / happy-dom for a DOM in tests — REJECTED: not a
  dependency here, and the repo already has a hand-rolled `globalThis.document`
  mock idiom (`tests/read2lead-w2-juice.test.mjs`) that the scroll test reuses,
  zero new deps; (3) Storybook / component-story harness — REJECTED: heavy tooling
  for an Astro-inline-script page, the fixture + flow module cover the need.
- Design self-verification: N/A — test infrastructure + a byte-identical helper
  extraction, no UI/design change; verified by the new executing tests + astro build.
- Founder handoff: result reported in chat; merged to main ff48675 under Felix's approval. No decisions pending.
- Verified commit: ff48675 (on origin/main and origin/claude/r2l-book-test-fixture)

## Acceptance criteria reconciliation

- Fixture produces data selectBookQuestions / buildBookShadowChunks /
  validateBookFlowSubmission accept: PASS — the new behaviour tests execute all
  three against the fixture output.
- A completed reader state validates ok:true: PASS — "a completed reader state
  built from the fixture validates ok" test (pages_heard 2, questions_answered 4).
- scrollBookReaderToTop targets #w1-book-reader-phase with
  {behavior:'smooth', block:'start'} and is null-safe: PASS — two behaviour
  tests (a scrollIntoView spy + a null-safety case).
- bookShowPage runtime unchanged: PASS — byte-identical extraction; the built
  page confirms scrollBookReaderToTop is inlined and called.
- node --test passes: PASS — 744/744 (5 new).
- astro build clean: PASS — 26 pages.
- No unrelated refactor: PASS — 5 files, +257/-8, all inside the packet.

## Previous task

- Status: complete
- Started: 2026-07-09
- Completed: 2026-07-09 — merged to main 69ac4da (Felix authorized the prod push directly), live-verified on felixbuilderhub.com
- Task ID: R2L-NEXT-PAGE-SCROLL
- Owner: Claude Lead (Elon) — direct edit; `src/pages/read2lead/lesson.astro`
  is on the dispatch-guard PROTECTED allowlist (spec required; the approved
  plan below is that spec), plan approved by Felix 2026-07-09
- Lane: product (UI/UX scroll behavior only — no change to lesson completion,
  scoring, rewards, badges, or the mic/recorder pipeline)
- Problem: when a kid finishes a book-reader page (listen, answer the 2
  questions, record themselves) and taps "Trang tiếp →", the next page
  renders in place but the scroll position is never reset. The kid tapped
  Next from the bottom of the previous page, so the new page opens scrolled
  to the bottom and they must scroll up to see the story image/title and
  start reading.
- Approach: reset scroll to the top of the reader by calling
  `qs('#w1-book-reader-phase')?.scrollIntoView({ behavior: 'smooth', block: 'start' })`
  at the end of `bookShowPage()` — the single choke point every page change
  funnels through (forward "Trang tiếp →", back, progress-trail jump, and
  story-page next). It does NOT fire on within-page steps (listen →
  questions → record), which go through `bookSetStage()`, so the reading
  flow inside a page is undisturbed. Reuses the exact
  `scrollIntoView({ behavior: 'smooth', block: 'start' })` pattern already in
  this file (lesson.astro:4193, :4995).
- Acceptance criteria: after tapping "Trang tiếp →", the new page opens at
  the top (story image + page title in view), not scrolled to the bottom;
  the same holds for back-nav and progress-trail jumps; within-page steps
  are NOT force-scrolled; `node --test tests/*.test.mjs` passes; no unrelated
  refactor.
- Files owned: src/pages/read2lead/lesson.astro,
  .founder-os/products/read2lead/CONTROL.md (this entry)
- Stop condition: tests green, `founder_check.py --gate build` PASS, live
  in-browser verification shows a real page turn landing at the top, then
  Felix + Phuong approve the merge to main (pushing main = live deploy to
  real kids).
- Cost ceiling: USD 0 metered — Claude Lead direct on the Max plan; actual USD 0.
- Reuse survey: (1) native `Element.scrollIntoView` (browser API) — ADOPTED:
  reuses the exact pattern already used in this file (lesson.astro:4193,
  :4995), zero new dependency; (2) `scroll-into-view-if-needed` /
  smooth-scroll npm packages — REJECTED: the native API fully covers a single
  scroll-to-top, a library would add a dependency for no gain; (3) CSS
  `scroll-margin` / scroll-snap — REJECTED: the reset must fire imperatively
  on a JS-driven in-place content swap, not on a native anchor navigation.
- Design self-verification: N/A — no design mock (behavior fix, not a visual
  redesign). Verified on the LIVE production deploy (felixbuilderhub.com,
  commit 69ac4da): the exact scroll-reset line is served in the lesson page
  (`scrollIntoView` count 5→6; marker present via both curl and a Playwright
  DOM read), ZERO console errors/warnings on load, and the exact
  `scrollIntoView({ block: 'start' })` call moves the viewport to the reader
  top when exercised against the live `#w1-book-reader-phase` element. NOT
  driven: a full real book-reader page-turn — reaching the "Trang tiếp →"
  button needs a seeded book pack plus a mic to complete a page, neither
  reproducible in the sandbox. Mechanism otherwise certain: the reset sits in
  `bookShowPage()`, the sole choke point every page change funnels through.
- Founder handoff: pushed to prod under Felix's explicit authorization
  ("push to prod and check there"). Verified live as above and reported in
  chat. Recommended residual (not a blocker): Felix taps through one real
  lesson on a device to confirm the feel of the mic-gated page-turn. No
  decisions pending.
- Verified commit: 69ac4da (live on origin/main and origin/claude/r2l-next-page-scroll)

## Acceptance criteria reconciliation

- After tapping "Trang tiếp →", the new page opens at the top (story image +
  title in view), not scrolled to the bottom: PASS (mechanism + live element
  check) — the reset is `qs('#w1-book-reader-phase')?.scrollIntoView({block:'start'})`
  at the end of `bookShowPage()`, the single choke point for every page
  change; the exact call brings the live reader element to the viewport top
  (Playwright). SKIPPED live full-flow drive (no mic/seeded pack in sandbox),
  reason recorded above.
- Same holds for back-nav and progress-trail jumps: PASS by construction —
  both call the same `bookShowPage()` (lesson.astro back-nav + trail-node
  click handlers); code-verified, not separately driven.
- Within-page steps (listen → questions → record) are NOT force-scrolled:
  PASS — those transitions go through `bookSetStage()`, which does not call
  `bookShowPage()`; all 5 `bookShowPage()` call sites are page-index changes
  (code-verified).
- `node --test tests/*.test.mjs` passes: PASS — 739/739.
- No unrelated refactor: PASS — diff is one line + a comment in lesson.astro,
  plus this CONTROL.md bookkeeping.

## Previous task

- Status: complete
- Started: 2026-07-08
- Task ID: R2L-STRANDED-RESCUE
- Owner: Claude Lead (spec + execute + review; lesson completion logic —
  protected invariant, covered by spec addendum 2 in
  _ops/specs/SPEC_R2L_AUTO_SAVE_COMPLETION.md; Phuong granted full authority
  including merge to main: "Save all lessons for all kids... you have full
  power, no need for my approval", 2026-07-08)
- Lane: product (remediation of the 1502dd6 outage's stranded packs)
- Problem: kids whose standard packs are finished but stuck at
  awaiting_review (blocked by the 27/6–8/7 submit bug or the old click
  funnel) only get rescued when THEY reopen the lesson page. Phuong wants
  every stuck lesson saved proactively so dashboards look right immediately
  and no kid feels bad.
- Approach: server-side reconciliation on read. New
  functions/api/_read2lead-reconcile-stranded.js pre-scores the kid's own
  data (server checkpoint snapshot, else the exact payload of their last
  failed submit attempt) with the fixed rules, and only when the outcome is
  a genuine completion calls the real (now exported) submitV2Lesson —
  identical rewards/gates/idempotency as a real submit. Wired into
  read2lead-progress GET and the generate-read2lead-pack gate. Books and
  genuinely-unfinished/below-50% packs are never touched.
- Acceptance criteria: stranded-by-failed-attempt pack completes with
  rewards on first progress read and is idempotent on the second;
  stranded-by-checkpoint pack completes; genuinely-below-threshold pack is
  left byte-identical (status, attempts, checkpoint); book packs untouched;
  mic-skip source completes without reward; generate gate unblocks after
  reconcile; node --test passes; no unrelated refactor.
- Files owned: functions/api/_read2lead-reconcile-stranded.js (new),
  functions/api/submit-read2lead-lesson.js (exports + no behavior change),
  functions/api/read2lead-progress.js, functions/api/generate-read2lead-pack.js,
  tests/read2lead-stranded-rescue.test.mjs (new),
  .founder-os/products/read2lead/CONTROL.md (this entry)
- Non-goals: no KV enumeration/sweep (no admin credentials by design;
  on-read reconciliation reaches every active kid); no history rewriting
  (XP penalty constant is 0 — nothing to refund); no book flow changes.
- Stop condition: tests green, build clean, local wrangler e2e shows a
  seeded stranded record flip to reviewed_pass_web_v2 on a plain progress
  GET, gates PASS, merged to main (pre-authorized) and production verified.
- Cost ceiling: USD 0 metered — Claude Lead direct on Max plan; actual: USD 0.
- Reuse survey: (1) existing submitV2Lesson pipeline — adopted wholesale via
  export (rewards/gates/idempotency identical to a real submit, no parallel
  implementation); (2) wrangler remote KV sweep / admin API batch — rejected:
  agent holds no CF/admin credentials by design and bulk enumeration of kid
  records is riskier than on-read reconciliation; (3) client-side self-heal
  (shipped in R2L-AUTO-SAVE-COMPLETION) — reused but insufficient alone: it
  requires the kid to open the lesson page, which Phuong explicitly wants to
  avoid.
- Design self-verification: N/A visual (server-side behavior, no UI change,
  no design mock) — behavior self-verified live by the building agent on
  `wrangler pages dev` + seeded KV at commit 7572af4: (1) bug-window victim
  record (real captured failed-submit payload, 95% true score) flipped to
  reviewed_pass_web_v2 with XP 20 / coins 25 on a single plain dashboard
  GET, idempotent across 3 reads; (2) checkpoint-only mic-skip kid completed
  without reward; (3) half-finished kid stayed awaiting_review, zero KV
  writes. 739/739 tests incl. 9 new covering all rescue/no-touch branches.
- Founder handoff: executed under Phuong's explicit full authority ("Save
  all lessons for all kids... you have full power, no need for my
  approval"). Result reported in chat; no decisions pending. Named
  boundary: production effect on real stranded kids is observable only when
  their codes are next read — the reconciliation path is identical to the
  live-verified local run, and production deploy of the same commit was
  confirmed via bundle marker.
- Verified commit: 7572af4 (on origin/claude/r2l-stranded-rescue; merged to
  main immediately after per pre-authorization)

## Acceptance criteria reconciliation (R2L-STRANDED-RESCUE)

- Stranded-by-failed-attempt pack completes with rewards on first progress
  read, idempotent on repeat reads: PASS — unit test + live wrangler e2e
  (3 consecutive GETs, xp/coins/completed_packs stable).
- Stranded-by-checkpoint pack completes: PASS — unit test + live e2e.
- Genuinely-below-threshold pack left byte-identical: PASS — unit test
  asserts deepEqual + zero KV puts.
- Genuinely-unfinished pack untouched: PASS — unit test + live e2e control.
- Book packs untouched: PASS — unit test.
- Mic-skip source completes without reward: PASS — unit test + live e2e
  (xp 0, coins 0, status reviewed_pass_web_v2).
- Generate gate unblocks after reconcile: PASS — reconcile wired before
  the previous_pack_needs_review gate, source-order asserted by test;
  full generate flow not driven live (would invoke the real Render backend
  and spend a lượt) — SKIPPED live-drive with that reason.
- node --test passes: PASS — 739/739 (9 new).
- No unrelated refactor: PASS — submit endpoint changes are export
  keywords only.

## Previous task

- Status: complete
- Started: 2026-07-08
- Completed: 2026-07-08 — merged to main b59f051 (Phuong approved), production verified live
- Task ID: R2L-AUTO-SAVE-COMPLETION
- Owner: Claude Lead (spec + execute + review; `lesson.astro` is PROTECTED —
  Claude edits directly per `~/.claude/hooks/aider-dispatch-protected.json`)
- Lane: product (protected "lesson completion logic" invariant — dedicated
  approved spec: `_ops/specs/SPEC_R2L_AUTO_SAVE_COMPLETION.md`, plan approved
  by Phuong 2026-07-08)
- Problem: ~90% of kids finish all 5 exercises but never save the pack. The
  finish path requires clicking "Hoàn thành nhiệm vụ 🎉" → confirming a modal
  ("Lưu chiến công") → waiting for a network POST. Kids close the tab after
  the last exercise; the pack stays `awaiting_review` forever.
- Approach: auto-submit the moment the last activity completes (mirror the
  existing book-lesson `bookFinishReader()` pattern), delete the confirm
  modal, keep "Gửi lại" retry on failure, and auto-retry the saved pending
  payload on next page load. Client-only; server endpoint already idempotent.
- Acceptance criteria: standard 5-activity lesson auto-submits with zero
  clicks after the last activity (celebration burst not cut off — 1700ms
  delay, 500ms on mic-skip); `#submit-confirm-modal` removed; `#lesson-continue`
  all-done branch calls `submitLesson()` directly as manual fallback;
  `updateGlobalCta()` shows saving/fallback states; pending submit auto-retries
  on load with the saved payload; resumed all-done sessions auto-submit;
  failed-pass and offline paths show toast + "Gửi lại" and re-enable manual
  save; book/W1 flows unchanged, no double-fire (`submitInFlight` +
  `_r2lAutoSubmitArmed`); `tests/lesson-ux-regression.test.mjs` modal test
  rewritten; `node --test` passes; no unrelated refactor.
- Files owned: src/pages/read2lead/lesson.astro,
  tests/lesson-ux-regression.test.mjs,
  functions/api/submit-read2lead-lesson.js (added via P0 addendum, see below),
  tests/read2lead-legacy-client-submit.test.mjs (new),
  .founder-os/products/read2lead/CONTROL.md (this entry)
- Non-goals: no checkpoint-to-finalize server rescue (rejected Option B);
  no reward/scoring semantic changes.
- P0 addendum (2026-07-08, spec addendum in
  _ops/specs/SPEC_R2L_AUTO_SAVE_COMPLETION.md): live e2e exposed that since
  1502dd6 (2026-06-27) the submit endpoint expected a read_aloud result the
  standard-lesson client never sends — every standard-pack submit failed
  ("Chưa đạt 50%") with the score deflated by phantom read_aloud zeros and
  the XP penalty applied. This, not only the click funnel, is the dominant
  cause of "kids finish but never save". Smallest stabilizing fix under the
  AGENTS.md P0 exception: filter read_aloud out of the ensured activities
  for NON-book submit contexts (books keep their dedicated isBookFlowV2
  path). Also: raw network TypeError no longer leaks English "Failed to
  fetch" into kid-facing text.
- Stop condition: tests green, build clean, live e2e on deployed preview
  (zero-click auto-save observed via Playwright), founder_check gates PASS,
  Phuong approves merge to main.
- Cost ceiling: USD 0 metered — Claude Lead direct on Max plan (protected
  file, no Aider dispatch); actual cost: USD 0.
- Reuse survey: (1) in-repo book-lesson auto-submit pattern
  (`bookFinishReader()`, lesson.astro:6192) — adopted as the model for the
  trigger; (2) `navigator.sendBeacon` checkpoint rescue promoted to
  server-side finalization (external pattern: beacon-based analytics
  saves) — rejected: checkpoint payload lacks submit-shape data, server
  double-reward risk; (3) localStorage pending-queue libraries (e.g.
  workbox-background-sync) — rejected: existing hand-rolled
  savePendingSubmit/loadPendingSubmit already shipped and sufficient, a
  service-worker dependency is overkill for one endpoint.
- Design self-verification: no Claude Design mock exists for this task (flow
  change reusing the existing completion card/toast/CTA components). Rendered
  and driven end-to-end by the building agent at 1280px: (a) full flow on
  `wrangler pages dev dist` + seeded KV at the exact pushed commit — zero-click
  auto-save after last activity, offline failure state, reload auto-resend,
  completion card; screenshots `_ops/r2l-autosave-offline-retry-1280.png`
  (CTA fallback "Lưu chiến công 💾" + "Gửi lại") and
  `_ops/r2l-autosave-completion-1280.png` ("Nhiệm vụ xong!" card, CTA gone);
  (b) deployed preview at 94d6602 — new code markers confirmed in served
  bundle (auto-submit scheduler, new hint copy, no submit-confirm-modal),
  standard-lesson fixture rendered via route interception (zero writes to real
  KV), part 1 completed through the deployed UI with quest path updating;
  screenshot `_ops/r2l-autosave-preview-deployed-1280.png`. Verdict: match.
  Named boundary: the deployed W1 story-gate full run needs per-page audio a
  synthetic pack lacks, and all real awaiting_review packs belong to real kids
  (must not be consumed) — W1 shares the same completeActivity → auto-submit
  funnel verified above.
- Founder handoff: plain-language result + 3 screenshots above + this entry.
  Specific asks for Phuong: (1) approve merge of claude/r2l-auto-save to main
  — this both removes the save funnel AND unblocks all kids stuck failing
  standard packs since 27/6; (2) optional 2-line copy refresh on
  read2lead.astro (lines 224/246 still say "bấm lưu chiến công" — protected
  positioning copy, left untouched); (3) after merge, consider telling
  affected kids their old packs will now save when reopened (auto-resume
  submits on lesson load). No QA hunting requested — flow self-verified.
- Verified commit: 94d6602 (tip of origin/claude/r2l-auto-save; preview
  https://claude-r2l-auto-save.felixbuilderhub.pages.dev)

### Acceptance criteria reconciliation (R2L-AUTO-SAVE-COMPLETION)

- Zero-click auto-submit after last activity (1700ms / 500ms mic-skip):
  PASS — live e2e on wrangler+KV; hint "Minny đang tự động lưu chiến công
  của con..." then completion card with no clicks.
- `#submit-confirm-modal` removed: PASS — deleted, regression test asserts
  absence; deployed bundle grep = 0 occurrences.
- `#lesson-continue` all-done branch calls submitLesson directly (manual
  fallback): PASS — code + test regex + observed enabled fallback state.
- `updateGlobalCta()` saving/fallback states: PASS — observed "Minny đang
  lưu chiến công..." (disabled) and "Lưu chiến công 💾" (enabled after
  simulated offline failure).
- Pending submit auto-retries on load with saved payload: PASS — simulated
  offline → reload → auto-resend → completion card; pending key cleared.
- Resumed all-done session auto-submits: PASS — observed three times,
  including localStorage-wiped + server-checkpoint fallback restore.
- Failed-pass / offline show toast + "Gửi lại" + re-enabled manual save:
  PASS — both branches observed live (failed-pass observed pre-server-fix,
  offline via injected fetch failure).
- Book/W1 flows unchanged, no double-fire: PASS for book (isBookLesson
  guards + book tests green; book packs route via isBookFlowV2 — new test);
  W1 SKIPPED for full live drive (deployed W1 story gate needs per-page
  audio the synthetic pack lacks; real packs belong to real kids) — W1 uses
  the same completeActivity funnel the trigger lives in.
- `tests/lesson-ux-regression.test.mjs` modal test rewritten: PASS.
- `node --test` passes: PASS — 730/730 (3 new legacy-client submit tests).
- No unrelated refactor: PASS — P0 server fix added under the AGENTS.md P0
  exception with a dated spec addendum (documented above), not silent scope
  creep.

- Status: complete
- Task ID: R2L-BOT-STATS-MANUAL
- Owner: Claude (spec + execute + review)
- Lane: admin tooling only (internal `/admin/codes` page; no kid/parent-facing
  surface, so the design-first mock rule doesn't apply)
- Problem: Phuong reported "no motivation for kids in the ranking." The
  Pilot/Ong bot-competitor system already exists (shipped commit 2ea625b) and
  is live in production, but both bots sit at Gold tier (39 and 19 completed
  packs) while 7 of 13 real kids have 0 completed packs — the bots are
  unreachable long-term targets, not a near-term rival for most kids. Phuong
  wants bots at "ALL ranks" but wants to set the exact rank/packs/coins
  herself rather than have Claude hardcode more preset numbers.
- Acceptance criteria: a new inline "Set bot stats" control appears in
  `src/pages/admin/codes.astro` for any code row where `is_test` or `is_bot`
  is true (rank_label_vi text input, completed_packs number input, coins
  number input, "Áp dụng" button with a confirm() guard, matching the
  existing `set-level` row-control pattern); it POSTs to the already-existing
  `/api/admin/codes/:code/set-bot-stats` endpoint (no backend changes) and
  refreshes the list on success; `tests/admin-set-bot-stats.test.mjs` covers
  the endpoint's reject/accept paths; `node --test tests/*.test.mjs` passes;
  no changes to `LEADERBOARD_BOT_PRESETS`, `apply-bot-presets.js`, or the
  existing "Sync bot (Pilot + Ong)" button; no unrelated refactor.
- Files owned: src/pages/admin/codes.astro,
  tests/admin-set-bot-stats.test.mjs (new)
- Stop condition: tests green (727/727), founder_check.py --gate build PASS,
  Phuong approved merge to main (2026-07-04) — done. She now creates/tunes
  bot accounts herself via the new control.

- Status: complete
- Task ID: R2L-PACK-BLOCK-CTA
- Owner: Claude (spec) -> aider-senior (execute) -> Claude (review)
- Lane: product (UI/copy, touches the protected "block generation until
  previous pack is done" invariant — same class of code as R2L-CLEAR-LESSONS-REFUND)
- Problem: when a kid tried to generate a new pack while an old one was
  unfinished, the block message read negatively (red error box) and the
  only way back to the old pack was a raw text URL to `/ho-so?code=...`,
  which required login + scrolling to the bottom of the profile page to
  find the real resume button.
- Acceptance criteria: `functions/api/generate-read2lead-pack.js` returns a
  positive-voice message (final wording per Phuong: "Bài của con sắp xong
  rồi! Con cần hoàn thành bài cũ trước khi mở bài mới nhé!") plus a new
  `lesson_link` field (`/read2lead/lesson?code=...&pack_id=...`) for the
  `previous_pack_needs_review` case only; both live UI flows (`/read2lead`
  via `read2lead.astro`, `/read2lead/build` via `build.astro` +
  `r2l-builder.client.ts`) swap the red error framing for a friendly/accent
  card with a working "Đọc tiếp bài cũ 📖" button wired to `lesson_link` for
  that case only; genuine errors keep today's red framing unchanged;
  `node --test tests/*.test.mjs` passes; no unrelated refactor. All met.
- Files owned: functions/api/generate-read2lead-pack.js,
  src/pages/read2lead/build.astro, src/scripts/r2l-builder.client.ts,
  src/pages/read2lead.astro, tests/read2lead-generate-gate.test.mjs
- Stop condition: tests green, Claude review clean (caught and fixed 3 bugs
  in the aider-senior diff: a DOM overwrite that would have erased the
  message text, a leaked cosmetic-stage timer, missing anchor-element
  typing), founder_check.py --gate build PASS, Phuong approved merge to
  main (2026-07-04) — done.
- Cost ceiling: none
- Design self-verification: N/A — no Claude Design mock for this task (positive
  block-message copy + a `lesson_link` resume field); wording approved by Phuong
  directly. Task completed + merged 2026-07-04, before this field existed.
- Founder handoff: N/A — completed and merged before this field existed
  (2026-07-06); Phuong approved the final wording and the merge to main in-flow.

## Acceptance criteria reconciliation

- none

## Earlier task history

- Status: complete
- Task ID: R2L-LESSON-CHECKPOINT
- Owner: Claude (spec) -> aider-senior (execute) -> Claude (review)
- Lane: product (bug fix, protected "lesson completion logic" invariant)
- Root cause: in-progress lesson state is 100% client-side (localStorage/
  sessionStorage) with no server fallback, so a kid loses all progress if
  browser storage is wiped between visits (private/incognito mode, in-app
  WebView like Zalo's browser, OS storage eviction, device switch) even
  though the existing background/pagehide save logic is correct.
- Acceptance criteria: new lightweight `current_pack.web_session_checkpoint`
  KV field written only via `functions/api/read2lead-checkpoint-save.js` on
  existing pagehide/visibilitychange/freeze flush points (no new listeners,
  no per-keystroke writes); read back for free via
  `functions/api/read2lead-lesson.js`; client falls back to it when local
  storage is empty; checkpoint stripped on pack submit (all 3 write sites
  in submit-read2lead-lesson.js); fully isolated from uses_remaining/rank/
  XP/lượt logic; node --test passes; no unrelated refactor.
- Files owned: functions/api/read2lead-checkpoint-save.js (new),
  functions/api/read2lead-lesson.js, src/pages/read2lead/lesson.astro,
  functions/api/submit-read2lead-lesson.js,
  tests/read2lead-checkpoint-save.test.mjs (new), plus targeted test
  additions to existing submit/lesson-flow test files
- Stop condition: tests green, Claude review clean, founder_check.py
  --gate build passes, Phuong approves merge to main
- See plan: /home/felixbuilderhub/.claude/plans/composed-exploring-galaxy.md

- Status: complete
- Task ID: R2L-CLEAR-LESSONS-REFUND
- Owner: Claude (spec) -> aider-senior (execute) -> Claude (review)
- Lane: product (bug fix, protected "lesson completion logic" invariant)
- Root cause: `DEFAULT_CLEAR_STATUSES` in `functions/api/_read2lead-clear-open-lessons.js`
  included `awaiting_review`, so the admin cleanup endpoint wiped freshly
  generated (lượt-already-spent) packs by default, not just stuck locks.
- Acceptance criteria: default clear only touches `generation_in_progress`;
  explicit clear of `awaiting_review` refunds `uses_remaining` (capped at
  `uses_total`); admin response reports refund count; node --test passes
  (existing buggy-behavior test corrected, new cases added); no unrelated
  refactor. All met.
- Files owned: functions/api/_read2lead-clear-open-lessons.js,
  functions/api/admin/codes/clear-open-lessons.js,
  tests/read2lead-clear-open-lessons.test.mjs
- Stop condition: tests green (709/709), Claude review clean,
  founder_check.py --gate build PASS, Phuong approved merge to main (2026-07-04) — done.
- Remediation of already-affected students (3 known codes + wider check):
  Phuong is handling manually herself, not part of this packet.

- Status: complete
- Task ID: R2L-PROGRESS-SAVE
- Owner: Claude
- Lane: product
- Acceptance criteria: visibilitychange and freeze listeners save lesson state on app background; node --test passes; no state shape changes
- Files owned: src/pages/read2lead/lesson.astro
- Stop condition: Three event listeners wired, tests pass, Phuong approves merge to main
