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
