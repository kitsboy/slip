# Latest update — 2026-12-12

Live release: **v0.31.76** — the proofs batch. Build: 791,636 bytes raw, 773 KB / 236 KB gzip;
budget WARN at 6 KB over the 230 KB wire target and 27 KB under the 800 KB ceiling.

## Six things that can fail loudly

Chosen for what they would catch, not what they would add. Nothing new for the merchant to learn.

| | what it proves | where |
| --- | --- | --- |
| CSP drift gate | the shipped policy matches the inline script, and the head carries the version | `scripts/check-csp.mjs` (runs in `npm run build`) |
| key hygiene | every private format is refused by name, at every door, with no echo | `tests/key-hygiene.test.ts` (8) |
| money maths | inclusive tax, discounts, rate round-trips across 3 decimal shapes | `tests/money-fuzz.test.ts` (17, seeded PRNG, no new dependency) |
| restore drill | export → wipe → restore gives back the same shop, addresses re-derived | `tests/backup-drill.test.ts` (10) |
| A4 print | the day close is one real PDF page, readable ink, no fixed bar on the sheet | `tests/e2e/print-a4.mjs` (17 checks) |
| gate parity | CI runs what I had been running by hand | `.github/workflows/ci.yml`, `npm run gates` |

Tests: **745 passed | 1 skipped** in 66 files (was 710). Browser suites: **29 passed**, including the
new `print-a4` and a `console-check` that had been checking nothing.

## The finding that mattered: the page had no CSP

`vite.config.ts` injected the CSP and the `slip-version` metas with `html.replace('</head>', …)` — the
**first** match. The app builds its A4 print document as a JS template string, and that string contains
its own `</head>`, so both metas landed inside the bundle. Until today:

- the live page's real `<head>` carried **no Content-Security-Policy** — the hash-pinned policy existed
  as a string inside the script, where it protects nothing;
- it carried **no `slip-version` meta** either, so "both origins report the new version" was proved by
  grepping the bundle, not by reading the page.

Insertion now uses the last `</head>`. `scripts/check-csp.mjs` blanks script bodies, reads the head, and
fails on: a missing policy, a script whose SHA-256 the policy does not allow, a policy hash that matches
nothing, or a head version that disagrees with `package.json`. Proven able to fail both ways — a mutated
script and a removed meta each turn it red. `scripts/head-meta.mjs` is what `deploy.sh` calls now.

`console-check.mjs` had been throwing a `TimeoutError` for months: it pointed at `/root/slip/dist` and
filled `#xpub`, a field the wizard renamed. It takes a URL like every other suite now, walks setup to the
wallet step, and asserts the freshly-enforced policy blocks nothing the app needs.

## The finding that cost a merchant their settings

`Backup.tsx` assembled the `.slip` file by hand and the list left out `slip.settings.v1` — while the page
above it promised "your wallets, settings and staff log, in one file". Currency, tax rate, receipt
wording, text size and sound would have vanished on a restore to a new phone, silently, and no test could
see it: the envelope round-tripped whatever it was handed.

The list lives in `src/core/backup-state.ts` (`assembleBackupState`, pure), the restore applies settings
and says when a file predates them, and `tests/backup-drill.test.ts` fails if a field is dropped —
verified by deleting the settings line and watching two tests go red.

## What the money fuzz found (and did not change)

- Inclusive tax rounds the net half-up and takes tax as the remainder, so at an exact net tie the tax
  lands one minor unit below `roundHalfUp(total × rate ÷ (1 + rate))`. Pinned as the implemented rule;
  3,333 such cases in an exhaustive sweep of totals 0–5000 × 11 rates.
- A >100% percent discount is capped at 100% when the excess is under half a minor unit.
- `roundToIncrement` is asymmetric for negative amounts (BigInt truncation toward zero). Cash totals are
  non-negative; the test covers 0–1,000,000 only, and says so.

None of these is a live bug for a till. They are written down now instead of assumed.

## Key material inside a descriptor

`assertNotSecret` now checks token by token, so `wpkh(xprv…/0/*)` is refused with the loud private-key
message instead of whatever the grammar said next. Eight formats are covered at the merchant-facing
door, no refusal echoes any part of the material, and a public xpub still gets through.

## Still unproven

Unchanged, and still waiting on a human or hardware: a real phone camera scan, a funded sale, a stranger
running the trial unaided, install to a home screen, and the A4 close off a real printer. The A4 suite
proves the document, not the paper.

Gates at this release: `tsc`, `eslint`, `lint-tokens`, `contrast-audit --strict` (33/33 AA), `vitest`
(745 | 1 skipped), build + `csp: clean`, budget WARN, docs audit, 29 browser suites.

Start with [resume](docs/RESUME-2026-11-16.md), [Kimi handoff](docs/KIMI-HANDOFF.md),
[full tree](docs/STRUCTURE-MAP.md), [runbook](DEV-RUNBOOK.md) and
[remaining queue](docs/NEXT-TEN.md).
