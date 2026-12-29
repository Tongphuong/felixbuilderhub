# Release — Read2Lead

## Current release — SPK-LOOP (prepared 2026-12-29)

- Task: SPK-LOOP — the weekly speaking homework becomes a redo loop (record → transcript → ticks on 3–4 weekly checks → one fix → again, until all pass or 3 tries), in the new dark "Phòng tối" look for every student page + hub home; marking page shows first try + best try.
- Buffet approved: aea32331 — release check of main (merge of mark-loop 1e1484fb + steve-loop f34ed535), approve, no MUST/SHOULD, Pages only: yes — report _ops/outbox/speaking-loop/buffet-release-aea32331.md; lane reviews: mark-loop 1e1484fb approve (round 4, no findings), steve-loop f34ed535 approve (round 3, no MUST/SHOULD).
- Phương said deploy: 2026-12-29 — "deploy, i'll test later"
- Release: Pages only (push main); the Worker stays on 44948dc8 (admin-tidy-rc1) — nothing it runs or serves changed (Buffet: closure of 207 files unchanged, its 15 pages byte-identical). No Worker change, no data change (rubrics are loaded later, on his word, after the new screens are live).
- Rollback: Pages back to the deployment for main 2494fcc7 (the R2L-ADMIN-TIDY release) in the Cloudflare dashboard, or `git revert` the loop merges and push. No data to undo: weeks without a rubric behave as before; tries stored by the loop stay in the private bucket and the old page ignores the extra fields.
- Not checked before release: a real child's voice on a real phone (iPhone, two recorders at once), real Workers AI reply shapes, real Telegram alert — Phương tests later; Elon's pretend-child check needs the admin password.

## Previous release — R2L-ADMIN-TIDY (prepared and released 2026-12-29)

- Released 2026-12-29: Worker version 44948dc8-0eab-4c1e-8f08-977953cb0a20 uploaded then deployed at 100% (admin-tidy-rc1); main 2494fcc7 pushed → Pages. Probes: / /read2lead/ /r2l/start/ 200; /admin/codes, /admin/live, /api/admin/codes and POST cleanup 401 without login; new CSS classes.BWWNGcew + speaking.14B2DpNr 200; live admin-shared chunk escapes (&amp; &lt;), codes chunk has "Dọn dẹp", live chunk has "Chọn truyện khác". Worker tail 2 min: 0 requests, 0 errors. Cost USD 0.
- Phương said deploy: 2026-12-29 — "go ahead".
- Buffet approved: mark-admin-tidy 9d1d6ee0 (round 2), steve-admin-tidy b574ff5a (round 3, incl. the live admin XSS fix: escapeHtml was a no-op since ac515a13). Reports in the session scratchpad (buffet-*-admin-tidy*.md).
- Candidate: ~/work/r2l-candidates/admin-tidy-rc1 (repo 2494fcc7, base signup-save-rc1 = live e55e8e4f, manifest sha checked; --full-verify PASS; protected 2092 verified; source changed = Mark's 9 files + 2 new; child pages changed only to point at 2 shared CSS files that gained 12 admin utility rules, 0 removed). Rehearsal PASS (smoke, outbound 0).
- Not checked live: a real clean-up or delete (would delete real data), the admin pages behind login.
- Rollback: Worker back to e55e8e4f-8830-48dc-bc85-370027352f13 (`npx wrangler@4.129.0 versions deploy e55e8e4f-8830-48dc-bc85-370027352f13@100% --config ~/work/r2l-candidates/signup-save-rc1/wrangler.release.json -y`); Pages back to deployment 4f2a3dd4 (main 518b42ed) in the dashboard. A rollback brings the admin XSS hole back. Deletes already made cannot be undone by a rollback.

## Previous release — R2L-SIGNUP-SAVE (prepared 2026-12-26, released 2026-12-26)

- Released 2026-12-26: Worker version e55e8e4f-8830-48dc-bc85-370027352f13 uploaded then deployed at 100% (signup-save-rc1); main 518b42ed pushed → Pages deployment 4f2a3dd4-d259-4a09-b996-29c027a5b3e1 (Production). Probes: / and /read2lead/ 200; live /read2lead/ holds the save block; child-home chunk CbCcewJT 200 holds "Đã chép"; start.CttECJA_.css 200 holds the save styles; /r2l/start/ 200; GET /api/signup 405. Cost USD 0. Not probed live: a real sign-up's 365-day expiry (would create a real record).

- Task: R2L-SIGNUP-SAVE — after a public sign-up, show the child's code + personal link to save ("Sao chép link", then "Vào học"); self-serve codes + links last 365 days instead of 90 (new sign-ups only; existing codes untouched).
- Buffet approved: 1a881c8e — round 3 (1-year change, no findings + release check of feffd265..1a881c8e, 10 files; MUST: new Worker because /api/signup runs on the Worker account host) — report _ops/outbox/r2l-signup-save/buffet-round3-1a881c8e.md; before it 59bd9525 round 2 (approve, 1 LOW accepted: code hidden if "Vào học" never signs the child in) and da753b80 round 1 (approve; MEDIUM back-button finding fixed in 59bd9525).
- Phương said deploy: 2026-12-26 — "deploy"; then "change to 1 year" (same release).
- Ships with it: R2L-TEST-ROBOTS 8f80d806 (test scripts only) + docs.
- Rollback: Worker read2lead-story-private-preview back to f94f3670-2ab8-4b92-8340-9800185b91b2 (`npx wrangler@4.129.0 versions deploy f94f3670-2ab8-4b92-8340-9800185b91b2@100% --config ~/work/r2l-candidates/make-rc1/wrangler.release.json -y`); Pages back to deployment 6cb920c7-d3ca-470a-9c09-bd7e25c3d6b8 (main feffd265) in the Cloudflare dashboard. No data or config change; codes minted with 365 days stay valid after a rollback (harmless).
- Candidate: ~/work/r2l-candidates/signup-save-rc1 (repo 1a881c8e; base make-rc1 = live Worker f94f3670, manifest sha 80d23611… checked; --full-verify PASS; protected files 2092 verified; sourceChanged functions/api/signup.js (365 days); changed assets = /read2lead + /r2l/start html, child-home script, start css (save-screen styles only), and 3 chunks renamed only (classes, osad-board, osad-results-view: content identical to live with hashes normalised); unshipped pages allowed as in make-rc1). Rehearsal PASS (smoke, 5 assets byte-identical, outbound 0). On main: npm test 5059 / 5055 pass / 0 fail / 4 skipped (Buffet, built tree).
- Release steps (only after his words): 1) wrangler versions upload signup-save-rc1; 2) push main → Pages; 3) versions deploy @100%; 4) probes: /read2lead/ and / 200, new child-home chunk 200 on Pages and holds "Lưu mã của con", Worker chunk 200. Cost: USD 0.

## Previous release — R2L-LIVE-MAKE (prepared 2026-12-25, released 2026-12-25)

- Task: R2L-LIVE-MAKE
- Buffet approved: a01c990e — release check of main, approve, no MUST (report _ops/outbox/osad-live-make/review-notes/buffet-release-a01c990e.md; SHOULD: live-e2e clicks every 60 ms and the 350 ms tap lock drops them when step 7 rolls Ghế nóng/Đặt câu hỏi — test-only, fixed after the release; with 500 ms clicks 44 team + 20 solo PASS); before it 5e159dcf — lane S round 2, no MUST/SHOULD (2 NITs: pay-button lock across teams; long team names on the podium); before it lane S round 1 3ab6477e (approve + SHOULD double-tap lock, fixed), lane M b9e85f5e (approve, SHOULD test limits → 97f942ed approve, no findings)
- Phương said deploy: 2026-12-25 — "deploy to production"
- Released 2026-12-25: main feffd265 pushed → Pages deployment 6cb920c7-d3ca-470a-9c09-bd7e25c3d6b8 (Production); Worker version f94f3670-2ab8-4b92-8340-9800185b91b2 at 100% (make-rc1); 180 talk.json uploaded to R2 (L1_Jan_01, L2_Feb_15, L2_Mar_31 read back). Probes: live js 200 and holds "Tự nói"/"Ghế nóng"; /admin/live 401 and the talk + map asset routes 401 unauthenticated; / and /read2lead/ 200. Cost USD 0. Follow-up: live-e2e click gap (Buffet SHOULD), self-read-e2e listen-label flake in full runs.
- Rollback: Worker read2lead-story-private-preview back to 3306d857-4e0f-4c26-8686-81735e1f51eb (`npx wrangler@4.129.0 versions deploy 3306d857-4e0f-4c26-8686-81735e1f51eb@100% --config ~/work/r2l-candidates/ladder-rc2/wrangler.release.json -y`); Pages back to deployment a8cecd88-ffe9-468a-8d33-2450aaf7c877 (main f4bfb086) in the Cloudflare dashboard. After a Pages rollback the old screen does not know a saved game that has step 7: the teacher chooses "Chơi ván mới", not "Tiếp tục". The 180 new R2 files osad/games/<KEY>/talk.json are harmless when left: the old screen never asks for them.
- Candidate: ~/work/r2l-candidates/make-rc1 (repo 6d42bdbc, code = merge 392f192c; base ladder-rc2 = live Worker 3306d857; --full-verify PASS; protected files 2092 verified; sourceChanged functions/lib/read2lead/osad-games.mjs (talk.json game asset); changed assets = live screen css/js plus homework/home chunks renamed only because the shared engine chunk lost two live-only English helpers (tree-shaken; homework code unchanged); unshipped pages allowed as in ladder-rc2). Rehearsal PASS (smoke, 5 assets byte-identical, outbound 0). On main: npm test 5057 / 5053 pass / 0 fail / 4 skipped; astro build OK; live-e2e 44 team + 20 solo PASS. 180 talk.json prepared in ~/work/r2l-candidates/make-talk (dry run; check_talk.py 180/0).
- Release steps (only after his words): 1) push main → Pages; 2) `npx wrangler@4.129.0 versions upload --config ~/work/r2l-candidates/make-rc1/wrangler.release.json --message "R2L 6d42bdbc R2L-LIVE-MAKE"` + deploy @100%; 3) `node scripts/osad/prep-talk.mjs --src ~/work/onestory-data/games/content/talk --out ~/work/r2l-candidates/make-talk-up --all --upload --apply --bucket felixbuilderhub-read2lead` (180 talk.json, free); 4) probes: new live chunk 200 on Pages and holds "Tự nói"/"Ghế nóng", /admin/live 401 unauth, talk route 401 unauth, read back 3 talk.json, / and /read2lead/ 200. Cost: USD 0.

## Previous release — R2L-LIVE-LADDER (prepared 2026-12-24, released 2026-12-25)

- Task: R2L-LIVE-LADDER
- Buffet approved: 48f2662e — fix round 2, no findings (ledger tip-48f2662e…); before it lane S ddee28c3 round 2 (no findings; round 1 ef0d444f approve + 3 SHOULD, all fixed) and lane M ecd50c37 (no MUST/SHOULD); release check of main 370d45cd approved (carries over: only fix 2 + docs since)
- Phương said deploy: 2026-12-25, "deploy to production"
- Released 2026-12-25: main f4bfb086 pushed → Pages deployment a8cecd88-ffe9-468a-8d33-2450aaf7c877 (Production); Worker version 3306d857-4e0f-4c26-8686-81735e1f51eb at 100%; 180 map.json uploaded to R2 (L1_Jan_01, L2_Feb_15, L2_Mar_31 read back). Probes: new live js + css 200, js holds "Nghe và đoán"/"Truyện biến mất"/"Bản đồ truyện"; /admin/live 401 and the map asset route 401 unauthenticated; / and /read2lead/ 200. Cost USD 0.
- Rollback: Worker read2lead-story-private-preview back to 76c626a4-c1f0-4735-8a72-ae7367a5a06d (`npx wrangler@4.129.0 versions deploy 76c626a4-c1f0-4735-8a72-ae7367a5a06d@100% --config ~/work/r2l-candidates/retell-rc1/wrangler.release.json -y`); Pages back to the deployment live now, 8e948aea-848c-45ad-a4b9-bd1670661a3c (commit d3e5406; its code is identical to 6fae2750 and 0d6a5a82, only .founder-os docs differ), in the Cloudflare dashboard. The 180 new R2 files osad/games/<KEY>/map.json are harmless when left: the old screen never asks for them.
- Candidate: ~/work/r2l-candidates/ladder-rc2 (code 48f2662e; base retell-rc1 = live Worker 76c626a4, manifest sha checked; changed assets = live screen css + js only; sourceChanged functions/lib/read2lead/osad-games.mjs (map.json game asset); protected files 2092 verified). Rehearsal PASS (smoke, outbound 0; new live chunk 200 and holds the new rounds). On main: npm test 5038 / 5034 pass / 0 fail / 4 skipped; live-e2e 34 team + 20 solo PASS (on 48f2662e: same; rehearsal of ladder-rc2 PASS, outbound 0). ladder-rc1 is superseded, do not upload it.
- Release steps (only after his words): 1) push main → Pages; 2) wrangler versions upload + deploy ladder-rc2; 3) `node scripts/osad/prep-map.mjs --src ~/work/onestory-data/games/content/map --out ~/work/r2l-candidates/ladder-maps --all --upload --apply --bucket felixbuilderhub-read2lead` (180 map.json, free); 4) probes: new live chunk 200 on Pages, /admin/live 401 unauth, one map.json readable through the game route. Cost: USD 0.

## Previous release — R2L-RETELL-LADDER (2026-12-23)

- Task: R2L-RETELL-LADDER
- Buffet approved: 6fae2750 — flake fix, test-only (report /tmp/claude-1000/s/344891575763/scratchpad/buffet-retell-fix.md); before it lane S 69c0cb09 round 2 (buffet-retell-s2.md; round 1 rejected: voice not stopped on pick/hide/leave, fixed) and lane M e8def95a (buffet-retell-m.md)
- Phương said deploy: 2026-12-23, "deploy to production" (incl. the one-time example voice, about USD 1.20)
- Rollback: Worker read2lead-story-private-preview back to 87d1eff3-c8e6-48e9-b177-6354f1f32d96 (`npx wrangler@4.129.0 versions deploy 87d1eff3-c8e6-48e9-b177-6354f1f32d96@100% --config ~/work/r2l-candidates/live-mix-rc1/wrangler.release.json -y`); Pages back to the deployment of main 5661c389 in the Cloudflare dashboard. The new R2 files (osad/games/<KEY>/retell.json, r1..r5.mp3) are harmless when left: the old screen never asks for them.
- Candidate: ~/work/r2l-candidates/retell-rc1 (code 69c0cb09; base live-mix-rc1; homework page assets + new retell chunk; sourceChanged functions/lib/read2lead/osad-games.mjs). Rehearsal PASS (outbound 0). live 45, self-read 66, homework e2e 53, week-shifted say 19/19 + results 21/21 PASS.

## Previous release — R2L-LIVE-MIX (2026-12-22)

- Task: R2L-LIVE-MIX
- Buffet approved: dd885372 — round 2 (ledger tip-dd885372…), full suite 4991 / 4987 pass / 0 fail / 4 skipped; targeted 159/159
- Phương said deploy: 2026-12-22, "deploy to production"
- Rollback: Worker read2lead-story-private-preview back to da890029-cc5f-4945-a5b3-f93948d639f9 (`npx wrangler@4.129.0 versions deploy da890029-cc5f-4945-a5b3-f93948d639f9@100% --config ~/work/r2l-candidates/speak-fair-rc1/wrangler.release.json -y`); Pages back to the deployment of main 5d021e8e in the Cloudflare dashboard. No data or config change.
- Candidate: ~/work/r2l-candidates/live-mix-rc1 (code dd885372; base speak-fair-rc1; only the live screen's css/js assets change, sourceChanged []). Rehearsal PASS (outbound 0). live-e2e 25 team + 20 solo PASS.

## Previous release — R2L-SPEAK-FAIR (2026-12-22)

- Task: R2L-SPEAK-FAIR
- Buffet approved: 30e3ccf0 — round 2 report /tmp/claude-1000/s/344891575763/scratchpad/buffet-fair-r2.md (ledger tip-30e3ccf0cb3f…), full suite 4976 / 4972 pass / 0 fail / 4 skipped
- Phương said deploy: 2026-12-22, "deploy to production"
- Rollback: Worker read2lead-story-private-preview back to 563626c3-a3cd-422a-95d4-40480da3304b (`npx wrangler@4.129.0 versions deploy 563626c3-a3cd-422a-95d4-40480da3304b@100% --config ~/work/r2l-candidates/speak-fair-rc1/wrangler.release.json -y`); Pages back to deployment 14a865b1 (main 56cb0988) in the Cloudflare dashboard; R2 osad/config/wake.json back to {"stories":["L1_Jan_29"],"classes":["class-mrktknqh-wfisct"]}
- Ships with it: SPK-HW (speaking homework link, Buffet r3 approved 4072e94b; paused by Phương, no child links exist yet; probe /api/speaking/state with a fake token must answer 401/403).
- Candidate: ~/work/r2l-candidates/speak-fair-rc1 (code 30e3ccf0; base self-path-rc2). Rehearsal PASS (smoke, outbound 0). Real-Worker checks: live 35/35, homework 45/45; results 19/21 and say 17/19 — the 4 fails come from the fixed test week 14–20 Dec being closed now (board opens the empty week 21/12; Wake pays only while the week is open); re-run with the week moved forward: see AGENT_LOG.

## Older release — R2L-GIFTS-FIX

- Candidate version: R2L-GIFTS-FIX — gift delete, the free-gift hole, the photo mystery, the year-long photo cache, and a responsive grid — branch `claude/r2l-gifts-fix` (9dba2cd, f8e49cb, aa4a55d, 0ecdb4c, c92ab22, 691521e, 17021e8). FOUNDER GO GIVEN 2026-07-13 ("go and merge").
- Staging URL: `https://claude-r2l-gifts-fix.felixbuilderhub.pages.dev/read2lead/gifts` (production: `https://felixbuilderhub.com/read2lead/gifts`)
- Rollback commit or deployment: revert the three commits on main; Cloudflare Pages auto-redeploys. No schema change, no KV migration — the fix is inert against existing data.
- Scope and UI approved: yes
- Targeted tests passed: yes
- Relevant full tests passed: yes
- Core browser flow passed: yes
- Mobile check passed: yes
- Tablet check passed: yes
- Desktop check passed: yes
- Console and API errors checked: yes
- Privacy and cost checked: yes
- Screenshot or video proof ready: yes
- Founder production approval: yes
- Production smoke test passed: yes

## Evidence — R2L-GIFTS-FIX (2026-07-13)

- **State inventory rendered and looked at** (the RELEASE.md rule, earned the hard way): the `unavailable` band gained its first-ever production member, and looking at it found defect 9 — a dead "Đặt làm mục tiêu ★" button that the server answers 400 for. That state had never been rendered because the band had always been empty.
- **Core browser flow**: driven end to end on a LOCAL copy seeded with the real production catalogue — delete "Quà 8" → confirm → save → gone from KV; blank row refused with a named error; Shopee product-page link warned; "Xoá ảnh" clears a photo; and the save-race (mutating a row mid-save) refused.
- **Destructive-test environment established BEFORE testing** (the second RELEASE.md rule): Cloudflare Pages previews read and write PRODUCTION data, so every destructive action was run against `wrangler pages dev` with a LOCAL KV, never the preview. The only production call made was a read, plus one `gift-goal` POST that the server rejected (400) and therefore did not write.
- **Preview verified against real production data**: `can_afford: false` on the free gift, banded under "Tạm thời chưa mở", `cost_vnd` absent from the kid API, 0 console errors, screenshots at 390px and 1280px.
- **Review**: Buffet BLOCKED the first round on 3 findings (a save race that silently resurrected the deleted free gift under a button reading "✓ Đã lưu"; a full gold progress bar on an unobtainable gift across 3 kid/parent surfaces; gift-id reuse after delete). All fixed, re-reviewed, SHIP. He then re-reviewed defect 9 and named two more grep-only tests, now rendered.
- **1550 tests** (was 1520). `astro check` clean on every changed file. `astro build` clean.

## Production smoke test — 2026-07-13, merge 1ed2645, felixbuilderhub.com

Driven on the REAL site with a real child's code (`R2L-PILOT-CYJS`), after
`wait-for-deploy` confirmed the new bundle had propagated (the shared photo builder
with `&v=` was present in production's own JS, not just in the repo).

- **All 8 photos render**, every one at its true uploaded size (1000×750 / 800×800) —
  NOT the 1200×1200 Shopee voucher overlay. The year-long cache is broken.
- **Every photo URL is versioned** (`&v=`), on every card.
- **The emoji is hidden behind every photo** and shown for Gundam, which has none.
- **No free gift survives**: zero items with `price_diamonds <= 0`.
- **`cost_vnd` absent** from the kid-facing API.
- **2 columns at 390px, smallest button 44px**, no console errors.
- Screenshot: `_ops/gifts-PROD-final-390.png`.

## Responsive check — measured on the deployed preview, all four widths (2026-07-13)

Not eyeballed: read out of the live DOM with `getBoundingClientRect()`.

| Width | Columns | Smallest button | Names clipped | H-overflow |
|---|---|---|---|---|
| 390px (phone) | **2** | 44px | none | no |
| 768px (iPad portrait) | **4** | 44px | none | no |
| 1024px (iPad landscape) | **5** | 44px | none | no |
| 1280px (laptop) | **5** | 44px | none | no |

Before: **1 column below 720px, 3 above it.** One enormous card per row on a phone,
three cramped ones on an iPad, and nothing in between — and it had passed a "mobile
check" and a "desktop check", because those were the two widths the CSS was written
for. This is why the Tablet check now exists in the gate.

## Photos — all nine gifts, verified on the live shop

Eight CC0/public-domain photos uploaded to R2 and rendering (Sticker, Bút, Hộp bút,
Trà sữa, Bộ Lego, Sách, Quả bóng đá, Quả bóng rổ). **Mô hình Gundam has NO photo and
keeps its 🤖 emoji** — every CC0 result for "gundam"/"gunpla" was a blue 3D-printed
barrel, because the kits are trademarked. A clean emoji beats a bad photo.

**Defect 10, caught here and nowhere else:** the eight photos uploaded fine and the
server served them (curl: 1000×750 WebP, correct etag) — and the browser showed the
year-old Shopee voucher badge anyway. `read2lead-gift-image.js` answers
`max-age=31536000, immutable` from a URL of just `?id=<id>`, and the R2 key was stable
(`gifts/<id>.<ext>`), so a replaced photo was invisible to any browser or CDN edge that
had already cached the old one. **For a year.** That is the founder's original
complaint, primed to recur on every future photo change. Fixed: unique key per upload +
a `v` param on the URL, so `immutable` is finally true rather than a lie. Verified on
the live shop: Sticker and Bút now report 1000×750, not the old 1200×1200 overlay.

## Known state at ship (founder action required, not blockers)

1. **"Quà 8" is still in the catalogue.** The fix makes it inert (no child can claim it), but Coach Felix should DELETE it in `/admin/gifts` — which he now can.
2. **Sticker and Bút still carry the wrong photo** (a transparent Shopee campaign overlay). No code can fix that. He clears them with "Xoá ảnh" and pastes a real image link. The emoji no longer masks the problem, which is the point.

## Evidence

- **Scope and UI**: built to Claude Design's approved handoff bundle (`Read2Lead Real Gifts Shop/`); all 7 screens screenshot-verified at 390px and 1280px.
- **Tests**: 1372/1372 `node --test`, 0 fail. `npx astro build` clean (27 pages).
- **Core browser flow — on the deployed preview against REAL Cloudflare KV**: catalogue seeded (7 gifts) → redeemed Sticker as `R2L-PILOT-CYJS` (1.000 → 0 💎) → founder rejected it in the live admin queue → **all 1.000 💎 refunded**, gift returned to the shop. The redemption ledger also survived a real load→mutate→save cycle — the exact bug that would otherwise have destroyed the refund path.
- **Mobile/desktop/console**: 390px and 1280px on the live deploy, zero console errors.
- **Privacy and cost**: `cost_vnd`/₫ never reaches a kid or parent surface (stripped by `publicGift`, regression-tested). No new paid API calls. R2 storage is a handful of ~200KB gift photos on the existing bucket. Diamonds verified isolated from progression: a live redemption left `coins`, `total_xp`, rank and `completed_packs` byte-identical.
- **Proof**: `_ops/gifts-{hieuenzo,nearmiss,states}-{390,1280}.png`, `gifts-LIVE-390.png`, `gifts-manager-*.png`, `gifts-queue-focus.png`, `ho-so-parent-view.png`.
- **Independent review**: Buffet returned REQUEST CHANGES once (an inactive or cap-exhausted gift still told a child *"chỉ còn 500 💎 nữa thôi! 🔥"* about something no diamonds could ever unlock), then **SHIP** after the fixes.

## Notes

- **Rollback safety**: KV writes are additive-only (`config:gifts:v1`, `admin:gift-redemptions:v1`, plus `gift_goal`/`redemptions` on progress records). A revert leaves those keys orphaned but harmless; no existing key is overwritten or migrated.
- **Known residual (accepted)**: Cloudflare KV has no cross-key transactions, so a crash inside `restoreCap`'s two-write window can leave a gift's budget cap over-counted. Deliberately ordered to fail *closed* — the slot stays counted as used and the founder raises the limit himself — rather than fail open and silently commit him to buying more than he budgeted. Touches budget bookkeeping only; never diamonds, never kid-facing state. Buffet reproduced it and accepted it.
- **Not shipped, blocked on a concurrent session**: the site-header gift link (`src/components/Header.astro`) and the admin nav tab (`src/layouts/AdminLayout.astro`) — the logo-rebrand session owns those files. Entry points exist meanwhile: the ho-so kid nav, the R2L home action card, and the `/admin` index card. Add both once logo-rebrand merges.
- **Founder action (optional)**: `R2L_MEDIA` must be bound in the **Production** Cloudflare environment for gift photo *upload* to work. Pasting an image URL — the path the founder actually uses, since he does not own the gifts and cannot photograph them — needs no binding.
- **Economy on day one**: the diamond payout is unchanged (300–1.000 by hand per class), so the milk tea is ~2–3 months away and the football most of a year. The 1.000💎 sticker is reachable by 6 of 14 children immediately, and TuAnh (990💎) is **10 💎 short** — the single most motivating moment available anywhere in this product.

## Production smoke test (2026-07-13, post-merge)

- Deploy verified FULLY propagated via `_ops/scripts/wait-for-deploy.sh` — the marker went live BEFORE the `/_astro` stylesheets did, exactly the half-deploy trap the script exists to catch.
- `https://felixbuilderhub.com/read2lead/gifts` renders all 7 gifts, correct prices, correct bands, **zero console errors** at 390px.
- Catalogue seeded correctly on first production read.
- `cost_vnd` confirmed absent from the production kid-facing API response.
- R2L-PILOT-CYJS shows 1.000 💎 (the refunded diamonds), the Sticker affordable, his goal pinned, and his rejected redemption still in the ledger — i.e. the live-KV refund survived the merge.
- Both nav entry points now live: the child's header (`🎁 Quà thật`, code carried onto the link) and the admin nav tab.
