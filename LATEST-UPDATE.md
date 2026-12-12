# Latest update — 2026-12-12

Live release: **v0.31.74**, release commit `3056a68e5c2a` (feature `ea334b3`) on top of v0.31.73.
The counter looks like a paper till, and now it behaves like one: cream paper at the receipt, a
printed serif for money, a mechanical roll when the amount changes, and a shop sign over it all.

The ten finishing moves in v0.31.74:

1. **Serif money.** The till total and the receipt amount use a display serif with tabular digits, so
   prices read like a printed menu and the number does not jitter between sales. System faces only —
   no webfont, nothing fetched.
2. **Cream receipt.** The receipt is cream paper: ruled lines every 28px, ink text, a scalloped
   (perforated) bottom edge and a flat 4px corner instead of a card. Print keeps its own white sheet.
3. **Odometer roll.** When the amount changes the figure rolls up from below in 260ms. It is a CSS
   animation on a remounted span, not a ticking counter: no intermediate number is ever shown as real.
4. **Struck tiles.** Each counter tile puts its drawn mark on a struck circular plate with an inset
   edge, and a dashed menu rule separates the name from the price.
5. **Shop sign header.** The header is a signboard: brass-lit inner bevel and a hanging-plate shadow.
6. **Paper empty states.** An empty panel is a dashed cream card with a brass glyph, centred, with one
   sentence saying what would fill it — "No standing money yet. Add rent, a subscription or a wage…".
7. **Letterpress band.** A 1px light hatch every 4px sits over the header wash, the way letterpress
   texture catches on a painted board.
8. **Counter edge.** Six pixels of warm wood grain along the bottom of the header: the strip a till
   actually stands on, not another rule.
9. **Rose into brass.** The rule under the total is a gradient from the warm rose end of the palette
   into brass, so the money line reads as printed rather than bordered.
10. **Drawn landing scene.** The landing hero carries a line drawing of a counter, a till, a receipt
    and a payment bolt in brass strokes. Decoration only: the sentence under it carries the claim.

Where the ink had to change on paper: on cream, 30 text nodes were still painting light-page colours.
Every one now reads ink or paper-muted, the paid status is a darkened green (`#2f6b3a`, 5.59:1 on
paper, added as a contrast-audit pair), and inputs and secondary buttons on the receipt get ink on
white. Measured light-on-cream nodes: 30 → 0.

High contrast stays a plain page: no wood strip, no hatch, no cream receipt, no gradient; the figure
falls back to a white rule.

Gates: `tsc`, `eslint`, `lint-tokens`, `contrast-audit` (33/33 AA), `vitest` (710 passed | 1 skipped),
build scan clean at 828,950 bytes (253,573 gzipped), and all 33 browser suites pass.

Still true from v0.31.73, and worth keeping in mind: no animation on a panel itself. A transform moved
the till's `position:fixed` sale bar from 632px to 1515px at 320px/24px text, and an opacity fade made
the settings Save button unclickable straight after a panel switch. Arrival lives on the cards.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).

Physical print, phone camera/install and funded payments remain unproven. The wizard e2e suite
(`tests/e2e/wizard.mjs`) is parked until a real xpub is placed in it.
