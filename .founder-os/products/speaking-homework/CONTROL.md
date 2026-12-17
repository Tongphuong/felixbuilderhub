# Control — Speaking homework

- Product: Speaking homework
- Spec of record: `_ops/specs/SPEC_SPEAKING_HOMEWORK.md` (approved 2026-12-17)
- Current goal: each speaking student has one private link with the week's slides and one recording to send
- Latest staging URL: none
- Active workers: 2
- Last updated: 2026-12-17

## Current task

<!-- founder_check.py reads each field below with a strict regex: the line
     must start with "- Label:" exactly -- nothing else between the label
     and the colon (e.g. "- Acceptance criteria (see spec): ..." breaks
     the match entirely and the gate reads the field as missing). Wrapping
     the value onto a following line/list is fine; just don't put any text
     before the colon on the label's own line. -->

- Status: active
- Task ID: SPK-HW (speaking homework link, first version)
- Owner: Elon (spec, integration, release). Builders: Mark (server), Steve (screens). Reviewer: Buffet.
- Lane: Mark: worktree `.claude/worktrees/mark-spk`, branch claude-bg/mark-spk. Steve: worktree `.claude/worktrees/steve-spk`, branch claude-bg/steve-spk. Disjoint files, contract fixed in spec §3 and §4. Integration order: Mark, then Steve.
- Acceptance criteria: A1-A10 (spec §8).
- Files owned: spec §9.
- Stop condition: per lane, a committed branch + targeted tests green, then a report. No push, merge, deploy or storage write by workers. Stop and ask if the middleware, the account gateway, R2L_MEDIA or KV would need to change.
- Cost ceiling: Claude team (Max plan, not metered). Runtime: no AI. About 40 MB of recordings a week, inside the free storage allowance.
- Reuse survey: our homework camera flow, voice recorder, Range streaming, stream-to-R2 upload and Telegram alert: ADOPTED. pdfjs-dist (Mozilla, Apache-2.0) for drawing slides: ADOPTED, admin page only. Read2Lead homework and accounts: rejected, they pay diamonds, use the fenced store and need a Worker release. Google Classroom / Forms: rejected, every child needs a Google account and there is no simple recorder. Padlet-style boards: rejected, another company holds children's videos.
- Runtime bindings/secrets: NEW private bucket binding SPEAKING_MEDIA (Production + Preview), to be created before release. TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, ADMIN_PASSWORD as today.
- Tradeoff watch: a link works like a key: whoever has it can see that child's recordings. SIGNAL: a link shared outside the family, seen as more than 3 replaced recordings in a day for one child. QUERY: `tries` and uploads-{date} of the child, shown on the marking page. THRESHOLD: more than 3 in one day, then press "Link mới".
- State inventory: {Talk Lab / IELTS} x {no link / wrong / paused / good} x {no week open / week open / sent / marked / mock before and after its slides open} x {slides ready / missing / one page fails} x {camera or mic ok / refused / missing / inside Zalo / file chosen} x {upload ok / slow / lost / refused} x admin {empty roster / nobody sent / some sent / deck private / copy interrupted / storage missing} x 360, 390, 768, 1280 and landscape.
- Operational reality: Phương presses "Bắt đầu tuần này" once per class per week, listens to about 10 recordings (2 minutes each) and writes one good thing and one fix. For private decks he downloads a PDF first. He sends each link once through Zalo.
- Design self-verification: none
- Verified commit: none
- Founder-operated surface check: none
- Founder handoff: none
- Started: 2026-12-17
- Cost spent: USD 0

## How to fill "Tradeoff watch"

Added 2026-07-14 (rule 29), after an L0 child was served an L4 book. The spec that
shipped that behaviour had **already written the failure down**, in its own approved
Decision section:

> *"Known tradeoff: page count != text difficulty; a words-per-page guard inside bands
> is the logged follow-up **if pilot feedback demands it**."*

We knew. We shipped anyway. The "pilot feedback" that eventually demanded it turned out
to be a parent noticing her child was reading a book she couldn't read. The query that
would have caught it took **60 seconds** against data already sitting on disk — 80 of the
86 books on the beginner shelf graded above beginner — and nobody ran it, because nothing
asked anyone to.

**An accepted risk with no watcher is not accepted. It is deferred onto a user.**

So if this task takes a shortcut, an approximation, or a "good enough for now", name three
things — and the gate checks for them:

1. **The signal** — what, observably, would mean the tradeoff has gone bad?
2. **The query** — the actual command, metric or report that measures that signal.
3. **The threshold** — the value at which it is no longer acceptable.

A real one:

> `- Tradeoff watch: books are shelved by reading load, which approximates difficulty and
> can still mis-shelve an outlier. SIGNAL: a book graded harder than the shelf it sits on.
> QUERY: the corpus cross-tab in scripts/reindex-books-by-pages.mjs (dry run prints it).
> THRESHOLD: fires above ZERO on the L0 shelf — a beginner must never draw above their lane.`

Refused by name, because this is the language that failed: *"follow-up if…"*, *"if pilot
feedback demands it"*, *"revisit later"*, *"if it becomes a problem"*, *"we'll keep an eye
on it"*, *"TBD"*. Those read as diligence and commit no one to anything. A watcher is a
thing that **fires**.

If the task genuinely accepts no tradeoff, write `N/A — <reason>`.

## How to fill "State inventory" and "Operational reality"

Both were added 2026-07-13 after R2L-REAL-GIFTS shipped, where **8 defects were
caught in review and every single one passed the test suite first**. Both accept
`N/A — <reason>`. The point is to force the question, not to generate paperwork.

**State inventory** — *before* building any UI, list every state it can render.
Not the happy path: the whole set.

> The gift shop had nine: saving · near-miss · affordable · pending · preparing ·
> delivered · unavailable · empty · no-goal. **The happy path exercises two.**
> Five of the eight bugs were hiding in the other seven, and all five had green
> tests — because the tests were written by the same agent, carrying the same
> blind spot.

Writing the list is worth more than checking it, because the *enumeration itself*
asks the design questions. Putting "near-miss" and "chosen goal" on one list forces
*"what if the goal IS the near-miss?"* — which was a real bug, and which no test
would ever have asked. Every state on this list must be **rendered and looked at**
before release (see RELEASE.md); a state nobody has seen is a state nobody has
tested.

**Operational reality** — if a human (usually Phương) must *do* something in the
real world for this feature to work: who does what, with what, when, and what does
it cost them?

> The gift shop was designed assuming a shelf of gifts. Phương owns none — he buys
> each item *after* a child redeems it. That single unasked question had already
> produced inventory tracking for a man with zero inventory, and had missed an
> entire state ("Coach Felix đang chuẩn bị quà") that exists only because there is
> a real-world delay while he goes to the shop.

Design the software for the operation, not the operation for the software.

## File ownership

| Path or area | Owner | State |
|---|---|---|
| none | none | none |

## Acceptance criteria reconciliation

- none

## Daily update

- Visible result: none
- Completed: none
- Cost today: USD 0
- Problem: none
- Next: define product evidence
- Need Phuong: approve product brief
