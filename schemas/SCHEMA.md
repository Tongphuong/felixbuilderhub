# Read2Lead V2 pack schema

Canonical: [pack.schema.v2.json](pack.schema.v2.json). Versioned alongside
the hub repo. R2L backend mirrors this file.

## Why V2

V1 was a printable worksheet contract: chunks, blanks, answer keys, PDF links.
V2 is a web-first lesson contract: story audio, sentence audio, four activity
blocks, rewards, and rank-state readiness. Keeping the schema explicit prevents
backend, hub functions, and lesson UI from drifting apart.

## Top-level fields

| Field | Type | Required | Description |
|---|---|---|---|
| `schema_version` | integer const `2` | yes | Version marker. V2 lesson only opens packs with this value. |
| `student_name` | string | yes | Child name used in story and UI. |
| `level` | enum | yes | `L1` through `L5`. |
| `level_label` | string | yes | Human-readable level label. |
| `topic` | string | yes | Topic/theme of the pack. |
| `slug` | string | yes | Lowercase file-safe slug. |
| `audio_filename` | string | yes | MP3 filename. Kept for future audio packaging. |
| `story` | object | yes | Story title, paragraphs, translations, sentence audio map. |
| `activities` | array | yes | Exactly four V2 activities. |
| `rewards` | object | yes | Coins/XP awarded on completion. |
| `parent_note_vi` | string | yes | Short Vietnamese parent note. |
| `next_suggestion_vi` | string | yes | Suggested next lesson direction. |

## Nested types

### story

- `title` — story title shown in the lesson UI.
- `paragraphs_en` — English story paragraphs.
- `paragraphs_vi` — Vietnamese support paragraphs.
- `full_audio_url` — full story audio URL when available.
- `sentences[]` — sentence-level English, Vietnamese, audio URL, and paragraph index.

### activities[]

Exactly four activity types are allowed:

- `listening_comprehension` — listen to story, answer multiple-choice questions.
- `listen_and_order` — listen to sentence audio and rebuild sentence order.
- `listen_and_speak` — listen and repeat; currently self-rated/soft-checked.
- `reading_comprehension` — read story, answer comprehension questions.

Each activity carries:

- `type`
- `title_vi`
- `identity_vi`
- `instructions_vi`
- `items` or `questions`, depending on activity type

### rewards

- `coins_on_complete` — base coins for completing the lesson.
- `xp_on_complete` — XP earned on completion.
- `bonus_coins_per_activity_attempted` — small reward per attempted activity.

## What the schema does NOT enforce

Semantic rules stay in the R2L backend validator:

- Story should be natural and level-appropriate.
- Audio URLs may be empty during early V2 pilot if audio generation is deferred.
- Activity questions should be answerable from the story.
- Listen-and-order tokens must reconstruct the original sentence.
- Reward values should feel motivating without inflating the economy.

JSON Schema enforces structure. Product quality still lives in prompt,
validator, tests, and Felix's pilot review.

## Versioning

Breaking changes require:

1. Update `schemas/pack.schema.v2.json`.
2. Regenerate `src/types/pack.d.ts` with `npm run gen:types`.
3. Mirror the schema to R2L backend.
4. Update both CHANGELOG files.
5. Deploy hub graceful handling before backend emits changed data.

Additive optional fields can ship without a major version bump, but must still
update this doc and regenerate types.

## One Story a Day story game packs (private R2, R2L-OSAD-GAMES)

Stored in the private `R2L_MEDIA` bucket, never in git (they hold book text and audio).
`{KEY}` matches `^L[12]_[A-Z][a-z]{2}_\d{2}$`.

| R2 key | Written by | Notes |
|---|---|---|
| `osad/games/{KEY}/draft.json` | `scripts/osad/prep-osad-games.mjs` (Lead-run) | the draft pack |
| `osad/games/{KEY}/data.json` | ONLY `POST /api/admin/osad-games/{KEY}/approve` | the approved pack, overwritten on re-approval |
| `osad/games/{KEY}/a100.mp3` | prep tool | book voice at 100%, mono, 44.1 kHz, 80 kbps |
| `osad/games/{KEY}/a85.mp3` | prep tool | same, `atempo=0.85` |
| `osad/games/{KEY}/pic.jpg` | prep tool | 5 equal panels side by side, 1600 px wide |

Pack JSON (the same shape for draft and approved):

```
{ schema_version: 1, key, title, level, month, num, slow: 0.85,
  sentences: [ { text, who, si, s, e,
                 words:  [[word, s, e], ...],
                 chunks: [{ text, s, e }, ...] } ],
  extra: { quiz: [ { q, a: [correct, wrong, wrong, wrong], s } ],
           fix:  [ [ { s, word, fake, opts: [word, other, other] } x 3..5 ], [ ... ] ] },
  status: 'draft' | 'approved', source: 'imported' | 'llm',
  drafted_at, approved_at?, checks: [ { level: 'error'|'warn', item, msg_vi } ] }
```

- `s`/`e` are seconds on the 100% audio timeline, relative to the cut start. A player at speed k plays `[s/k, e/k]` of the matching file.
- Sentence `si` is the panel index; panel count `NP = max(si) + 1` (2 to 8, normally 5).
- `quiz[].a[0]` is the correct answer and `fix[][].opts[0] === word`; screens shuffle for display.
- Assets are served to the admin only while `draft.json` OR `data.json` exists. The validator is `validateGamePack` in `functions/lib/read2lead/osad-games.mjs`.

## One Story a Day homework path (account store, R2L-OSAD-HOMEWORK-PATH)

Kid and class state lives in the account store (never in git). Nothing here holds book text.

### Class assignment history `osad_assign:{CLASS_ID}`

`{ schema_version: 1, assignments: [ { task_id, story_key, mode: 'dub'|'retell', assigned_at, week_start?, due_date?, codes: [CODE] } ] }`

- New writes (`POST /api/admin/classes/{id}/osad-week`) always set `week_start` (a Monday, `YYYY-MM-DD`, Vietnam time) and `due_date` (that Sunday).
- A legacy entry (written by `homework.js`, no `week_start`) takes the Vietnam Monday of `assigned_at`, `due_date = week_start + 6`; its old `due_date` is ignored for the window.
- This history is the ONLY source of a kid's stories. `codeData.homework.tasks` is no longer read for One Story a Day.
- A kid's entries are those whose `codes` include the kid (`kidAssignments`), newest week first.

### Kid record `osad_hw:{CODE}` (additions to `submissions`)

```
games:  { [story_key]: { [game]: { best: 0..3, plays, paid: 0|10|15, first_at, last_at, tap? } } }
missed: { [story_key]: [item ids] }             // union over plays, at most 30 per story
listens:{ [week_start]: { [story_key]: n } }    // the newest 12 weeks
listen_last: { [story_key]: ISO }               // 20-second guard
day:    { date: 'YYYY-MM-DD', n }               // daily event counter (VN date), cap 400
```

**Wake the Story (R2L-OSAD-WAKE)**: `games[story_key].wake = { awake:[panel], voiced:[panel], np, plays, paid, secs, first_at, last_at }`. `awake`/`voiced` are sorted unique picture indexes (`si` values of the approved pack), `voiced` is a subset of `awake`; `np` = the number of distinct pictures when last saved; `paid` = diamonds applied (10 once per story, never more, even when the story is assigned again); `secs` = total seconds reported (each event capped at 1800). Written by `POST /api/read2lead-homework-play` `{event:'wake', panel, voiced, secs?}`; kept by every save path (`saveOsadRecord` keeps `games`).

**Wake speaking tries (R2L-OSAD-SAY-SOLO)**: `games[story_key].wake.tries = { said, low, off }`, running totals of whole numbers. The `wake` event of `POST /api/read2lead-homework-play` may also carry `said`, `low`, `off` (each a whole number 0..60; anything else is ignored, never an error). `tries` is stored only when the event carries at least one valid number or the record already has `tries`; an event without them leaves the record and the answer exactly as before. `said` = steps that ended with a score; `low` = steps ended by "Đi tiếp" after 3 low tries; `off` = steps passed because the scorer gave no answer. `tries` is never in a kid's answer; the class board (`osad-board`) shows it as `wake_tries` on a story cell, only for a wake story with stored `tries` (JSON only).

**Speaking score route**: `POST /api/read2lead-homework-say` (multipart `code, task_id, panel, round, unit, audio` WAV; account route state `homework-say`). The words come from the approved pack, the audio and transcript are never stored or logged, the transcript is never returned. Rate counter KV key `hwsay-rl:{CODE}` = `{ m:{k:minute index, n}, d:{k:Vietnam date, n} }` (30 a minute, 300 a day; TTL 2 days). It is not an access-code key (does not start with `R2L-`), so no scan of the code namespace takes it for a kid. Written only when a call is accepted; a refused call (400/403/413/429) writes nothing.

**Wake switch**: private R2 object `osad/config/wake.json` = `{"stories":[story_key...], "classes":[class_id...] | "all"}`. On for a kid only when the story is listed AND the kid's class id is listed (or `classes` is `"all"`). Missing, unreadable, malformed, `classes` absent or not a list, or a kid with no class = OFF (every endpoint byte-identical to before). Read by `loadWakeStories(env, classId)` in `osad-homework.mjs`. When on, the story view gains `wake:{enabled:true, awake, voiced, np, paid, done}` and `stations.say` is derived from the wake record (best 3 voiced all / 1 awake all / else 0, never locked).

- Game ids: stations `pic`, `boss`, `fix_mem`, `say`; bonus `rain`, `train`, `ghost`, `order`, `boss_hard`.
- Item ids match `^(quiz\.\d{1,2}|fix\.[01]\.\d{1,2})$`.
- Diamonds are paid only for `pic`, `boss`, `fix_mem`, only while the task's week is open, to `[0,0,10,15][best]`, keyed by `story_key` (a story assigned again never pays twice). `say` and the bonus games give stars only.
- `saveOsadRecord` keeps every extra field a caller leaves out (grading saves only `submissions`).

### Routes

| Route | Notes |
|---|---|
| `GET /api/read2lead-homework-week?code=[&task=]` | `homework_week` view plus `pack:{ready, audio}` per story (one R2 `list` each) |
| `GET /api/read2lead-homework-pack?code=&task=` | approved `data.json` only, never `draft.json` |
| `GET /api/read2lead-homework-asset?code=&task=&name=` | `a100.mp3` / `a85.mp3` / `pic.jpg`, Range stream; draft-only packs serve assets |
| `POST /api/read2lead-homework-play` | listen or finished game; record save and `rewardStudent` share one transaction |
| `GET/POST /api/admin/classes/{id}/osad-week` | read / upsert one week |
| `GET /api/admin/classes/{id}/osad-board` | class board for a week |
| `GET /api/admin/classes/{id}/osad-results?code=&task=` or `?code=&week=` | one kid's game results (stations, bonus, listens, wrong questions, video state) for the marking screen / the board; read-only, damaged rows read as text (`unreadable:true`) |

`GET /api/read2lead-progress` returns `homework_week` (null without a class) and no longer returns `homework_today`.

## Self-reading of library stories (account store, R2L-SELF-READ + R2L-SELF-PATH)

### Kid record `osad_self:{CODE}`

Never mixed with `osad_hw:{CODE}`. Read and written only through `functions/lib/read2lead/osad-self-read.mjs`.

```
games:  { [story_id]: { [pic|boss|fix_mem]: { best: 0..3, plays, first_at, last_at } } }
listens:{ [story_id]: n }
weeks:  { [monday]: [story_id...] }        // newest 12 weeks
day:    { date, paid, n }                  // Vietnam date; paid = diamonds today (cap 200), n = events (cap 400)
wake:   { [story_id]: { awake:[panel], voiced:[panel], np, plays, runs, secs, tries?, first_at, last_at } }
```

`story_id` is the library id (`c1-b01-s05`), not the homework story key. `wake` is the retell ("Wake the Story"): `awake`/`voiced` belong to the run in progress; when every picture is voiced the run pays 10 (inside the day cap), `runs` goes up by 1 and both lists start empty. A Worker from before 2026-12-17 drops `wake` when it saves this record (only matters after a rollback).

### Speaking counters

`selfsay-rl:{CODE}` = `{ m:{k:minute index, n}, d:{k:Vietnam date, n} }` (30 a minute, 150 a day) and `selfsay-day` = `{ date, n }` (all children together, 5,000 a Vietnam day). TTL 2 days, written only for an accepted call. No audio, transcript or score is stored.

### Routes

| Route | Notes |
|---|---|
| `GET /api/read2lead-self-stories?code=` | `ready` story ids, the day, and `mine[story_id]` = `{listens, pic, boss, fix_mem, plays, listened, wake?}` |
| `GET /api/read2lead-self-pack`, `GET /api/read2lead-self-asset` | approved packs only |
| `POST /api/read2lead-self-play` | a finished game, or `event:'wake'` for one woken picture |
| `POST /api/read2lead-self-say` | scores one take; account route state `self-say`; shares its form check, engine call and scoring with `read2lead-homework-say` |
