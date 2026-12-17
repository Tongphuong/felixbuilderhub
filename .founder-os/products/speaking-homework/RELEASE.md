# Release — Speaking homework

- Candidate version: none
- Staging URL: none
- Rollback commit or deployment: none
- Scope and UI approved: no
- Targeted tests passed: no
- Relevant full tests passed: no
- Core browser flow passed: no
- Mobile check passed: no
- Tablet check passed: no
- Desktop check passed: no
- Console and API errors checked: no
- Privacy and cost checked: no
- Screenshot or video proof ready: no
- Founder production approval: no
- Production smoke test passed: no

## Responsive is a rule (founder, 2026-07-13)

> "responsive, works on phone, ipad and laptop. **This is a rule.**" — Phương

The three checks above mean: **the screen was rendered and LOOKED AT** at

| 390px | phone |
| 768px / 1024px | tablet, portrait and landscape |
| 1280px | laptop |

Not "it has a media query." Not "the tests pass." Somebody opened it and looked.

The gift shop was checked at 390px and 1280px, passed both, and shipped a layout
that put **one enormous card per row on a phone and three cramped ones on an iPad** —
because the two widths anyone checked happened to be the two the CSS was written for.
A responsive layout is not defined by two points.

**Prefer intrinsic layouts to hand-picked breakpoints** (`repeat(auto-fill,
minmax(<floor>, 1fr))` over `@media (min-width: 720px)`) — a layout that adapts to any
width cannot have a hole at the width nobody tested. And **tap targets stay ≥44px at
every width**: a narrowing card may shrink its text; it may never shrink the button a
child has to hit.

## Two checks that look easy and are not

Both added 2026-07-13 after R2L-REAL-GIFTS, where 8 defects reached review with a
fully green test suite.

**"Core browser flow passed" does NOT mean the happy path worked.** It means every
state on the task's `State inventory` (CONTROL.md) has been **rendered and looked
at**. The happy path is one line through a feature; the bugs live in the other
lines. In the gift shop the happy path passed while a child was being told
*"chỉ còn 500 💎 nữa thôi! 🔥"* about a gift no amount of diamonds could ever
unlock — because nobody had rendered that state. A green suite is not evidence
that a screen is correct; it is evidence that the code does what its author
thought it did.

**Before running any destructive test, establish what the test environment
actually writes to.** Do not assume staging is a sandbox. On Cloudflare Pages,
**preview deployments read and write PRODUCTION data** — a naive "let me just try
redeeming something" would have spent a real child's real savings. Probe it, state
it in this file, and only then test. If the destructive path touches a person's
money, currency, or progress, test it against a throwaway record — and get the
founder to watch.

## Notes

- Known limitations: none
- Rollback instruction: none

