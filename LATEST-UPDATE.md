# Latest update — 2026-12-12

Live release: **v0.31.72**, release commit `83bdb5a` (feature `f06a48d`).
The brand mark now leads: the slip logo sits top-left in the header and bottom-left in the footer,
replacing the wordmark in both places.

What changed in v0.31.72:

- Header: `slip-mark.png` replaces the "slip" word in the title (top-left), with "point of sale"
  beside it. The old top-right mark is gone.
- Footer: the same logo replaces the word in the closing line (bottom-left).
- The brand name stays as a visually-hidden `h1`, and the hero "A till that pays you" headings
  were demoted to `h2` — the page keeps exactly one heading for screen readers.
- Five e2e suites that had been red since the five-tab shell (keycheck, refine, quick-wins,
  pin-backup, wallets) now pass: they navigate to `#setup`, open the theme menu, scope wallet
  cards to `[data-panel=wallets]`, run the restore preflight, and match the `v2-pair-qr` box.
  All 32 suites pass.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).

Physical print, phone camera/install and funded payments remain unproven. The wizard e2e suite
(`tests/e2e/wizard.mjs`) is parked until a real xpub is placed in it.
