# Latest update — 2026-12-12

Live release: **v0.31.75**, release commit `bbe53ae` (diet `f36cb93`) on top of v0.31.74.
Same paper till, 38 KB lighter, and CI green again — the first green run in this stretch of releases.

## v0.31.75 — the first real bundle diet

The page crossed its 800 KB raw ceiling at v0.31.73 (810 KB) while the gzip figure went from 229 to
248 KB. CI's `Bundle budget` step went red on every push and stayed red, because that gate is not part
of the release loop I had been running. That miss is recorded here rather than quietly fixed.

`npm ls @noble/curves` showed the cause: **two copies of the curve library** — 1.7.0 at the top and
1.4.2 nested under `@scure/btc-signer`, each dragging its own `@noble/hashes`. `package.json` now
overrides both to a single version.

| | before | after |
| --- | --- | --- |
| raw page | 810 KB | **772 KB** (791,019 bytes served live) |
| gzip | 248 KB | **235 KB** (240,210 bytes served live) |
| raw headroom under the 800 KB ceiling | −10 KB | **+28 KB** |

No feature was removed and no address moved: every golden vector in `tests/derive.test.ts`
(`bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu` and the rest) still matches, and the full suite passes.

Still 5 KB over the 230 KB *target* — a warning, not a failure. The cheapest remaining cut is the
`?gallery=1` parts bench at about 3 KB gzipped, which ships on purpose; that one needs the owner's word.

`scripts/measure-modules.mjs` now prints every module by rendered size, so the next diet is aimed
rather than guessed: React's renderer is 130 KB of the page on its own, `Till.tsx` is the largest app
module, and a duplicate in the dependency tree is invisible in the source until you measure it.

## The wizard suite tells the truth again

`tests/e2e/wizard.mjs` had been failing its last check since the start screen changed: it looked for the
new counter's name on the page straight after setup, but setup now finishes on the start screen ("Open
the till"), where no counter name is printed. The suite opens Setup and reads the counter there instead.
All 12 wizard checks pass, so CI's e2e job — which runs every suite including wizard — is green.

## Still true from v0.31.74

The ten Paper Till moves are unchanged and live: serif tabular money, cream ruled receipt with a
perforated edge, the 260ms odometer roll, struck tile plates, letterpress signboard with a 6px wood
counter edge, paper empty states, the rose-into-brass rule, and the drawn landing scene.

On cream, 30 text nodes were painting light-page inks after the receipt went to paper; all 30 now read
ink or paper-muted, and the paid status is a darkened green (`#2f6b3a`, 5.59:1 on paper, a
contrast-audit pair). High contrast stays a plain page.

Gates at this release: `tsc`, `eslint`, `lint-tokens`, `contrast-audit` (33/33 AA), `vitest`
(710 passed | 1 skipped), build scan clean, budget gate green, all 33 local browser suites pass, and
GitHub CI green on both jobs.

Still unproven, unchanged: a real phone camera scan, a funded sale, a stranger running the trial
unaided, install to a home screen, and the A4 day close off a real printer. `docs/NEXT-TEN.md` carries
these as Part 1; items 2.9 (bundle diet) and 2.10 (tap targets) are closed there with measurements.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).
