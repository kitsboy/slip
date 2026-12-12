# Latest update — 2026-12-12

Live release: **v0.31.73**, release commit `198fbd4` / `35cc444` (feature `f7da2e2`).
The counter now looks like a paper till: warm lamplight on the page, a brass-tagged QR plate, paper
sale tickets in Books, chunky physical amount keys and a stamped receipt.

What changed in v0.31.73 — five of the six "Paper Till" moves:

- **Lamplight (2).** A warm radial glow plus an inline-SVG paper grain sits on the page and the till
  panel. The grain is a `data:` SVG, so nothing is fetched; high contrast turns both off.
- **Tagged QR (11).** The QR code sits on a white plate with brass corner marks and a printed ticket
  line above it (`wallet · amount due`), so the customer's screen reads like a docket. The pairing QR
  gets the same corner frame.
- **Paper sale tickets (12).** Books rows are cream tickets (`--v2-paper #f7efe0`) with notched sides,
  a dotted rule under the head and ink text: 14.8:1 for the amount, 5.9:1 for the muted meta. Both
  pairs are in the contrast audit.
- **Physical keys (14).** Amount keys get a charcoal gradient face, a hard 3px bottom edge, an inset
  top highlight and a 2px press. Brass was deliberately removed from the keys, so Charge stays the
  one brass control on the screen.
- **Paid stamp (16).** A rotated 104px seal (dashed inner ring, `seen on chain` / `marked by you` /
  `rehearsal`) lands behind the receipt status badge. It is decoration only and `aria-hidden`; the
  full honest claim stays in the receipt's own words.

Motion (19) ships as the card rise only. Animating a panel itself broke two real flows and was
reverted twice with measurements: a transform moved the till's `position:fixed` sale bar from 632px
to 1515px at 320px/24px text, and an opacity fade made the settings Save button unclickable straight
after a panel switch.

Also fixed: the explainer list was set to 16px while `site-polish` requires a 17px minimum reading
size (equal to the body type). That was red before this pass; it is green now. All 33 browser suites
pass, `tsc`, `eslint`, `lint-tokens`, `contrast-audit` (32/32 AA), `vitest` (710 tests) and the build
scan are green.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).

Physical print, phone camera/install and funded payments remain unproven. The wizard e2e suite
(`tests/e2e/wizard.mjs`) is parked until a real xpub is placed in it.
