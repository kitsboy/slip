# Latest update — 2026-12-11

Live release: **v0.31.71**, release commit `7a15944` (feature `b740f75`).
The sell screen leads: one heading, the sale first, admin and how-tos moved into Tools.

What changed in v0.31.71:

- The duplicate Sell heading, the "You're ready" pitch and the Till eyebrow are gone from the
  first screen; the honest online/offline line stays.
- On a phone the till reorders to: title → sale (catalog, categories, search, held) → Tools →
  wallet row. Busy counter and Open the till sink below; Charge stays above the fold.
- Categories scroll on one line instead of wrapping.
- The demo banner is one compact line; the exit button keeps a 44px target.
- With a single wallet the "Which wallet gets the money" picker hides (the element stays in the
  DOM, so nothing is deleted).
- Next address and the 11s how-to video moved into Tools.
- An empty shop shows one "Start setup" button that opens the wizard.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).

Physical print, phone camera/install and funded payments remain unproven. The wizard e2e suite
(`tests/e2e/wizard.mjs`) is parked until a real xpub is placed in it.
