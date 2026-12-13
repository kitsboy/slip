# Session log

## 2026-12-13 — Market price release · Pages `67cd1c3f`

Both production hosts matched the release checksum in mobile and desktop Chromium. Full browser sweep and GitHub source CI passed. On the public demo, all six currencies matched the provider response, with the same timestamp across currencies. Simulated checkout, Lightning, calendar isolation and tap checks passed. See [release evidence](../LATEST-UPDATE.md).

The old saved-rate message is retired. Existing real shops retain manual mode until they choose live prices. The demo uses public price tables; all demo transactions remain simulated. Do not describe this as tick streaming, an exchange guarantee, currency conversion of the menu, or a funded merchant trial. Physical acceptance checks remain in [TRIAL-KIT](TRIAL-KIT.md).

## 2026-12-13 — Published to both origins, ready for a supervised pilot

Supersedes the local-only note below. Fixed missing FFmpeg on the CI camera runner. Full local browser sweep and GitHub run 49135810094 passed. Pages deployment `84b34c53` served the identical build at slip.giveabit.io and slip-6d6.pages.dev, both phone landing and desktop demo. Live demo checkout, Learn, file picker and touch checks passed. See [measured release](../LATEST-UPDATE.md) and [merchant guide](MERCHANT_GUIDE.md). The verification command is `node scripts/verify-surface.mjs https://slip.giveabit.io/ https://slip-6d6.pages.dev/` with the published dist still on disk.

Next: merchant adds only the public export, verifies 0/0 and tests the backup. Funded payment, real phone camera, paper, two-counter and unaided trials remain unverified. No integration or wallet action taken.

## 2026-12-13 — Earlier local pilot checkpoint (superseded)

The orientation commit reached master. The local candidate adds the Give A Bit till identity, guided wallet checks, safer partial refunds, correct live-test pricing, and a shared glossary and manual pipeline. Refresh with `npm run docs:sync`. See the runbook and trial kit. No wallet added, funds moved or physical trial certified.

Typecheck, lint, unit run, strict docs, build checks, demo, local desktop/mobile checksum and tap audit passed; one unit check skipped. The first browser sweep caught two tests reaching through a folded footer. Both passed after opening the visible summary. A combined retry hit the runner time limit during handoff; handoff, range/refund and Learn passed separately. Do not use the old browser JSON as release evidence.

Resume in a user-present turn: push local master (background remote-write gate), run uninterrupted CI, refresh release evidence after deployment, verify both hosts and push closeout. The protected AGENTS gate note could not be updated; see NEXT-TEN for current budget and tap results. Leave payment integrations parked.

One entry per working session, newest first. Each entry says what shipped, what broke, and what the
next person should know. Measured facts (version, test counts, suites) live in
[`../LATEST-UPDATE.md`](../LATEST-UPDATE.md), which is generated — never copy them here.

This is also the maintainer handoff. For passing a shop day between counters see [Day handoff](DAY-HANDOFF.md).
Dated resumes from November are in [`archive/`](archive/); they describe builds that no longer exist
and are kept only so a decision can be traced.

## 2026-12-12 — the manual, the footer fold, the docs front door

- **The manual teaches.** Every card in the in-app manual now carries an ELI16 sentence (`say`), the
  tap path, numbered steps, the honest limit, and the narration for its short video (`script`).
  `docs/MANUAL-SCRIPTS.md` is generated from the same entries.
- **The footer folds.** Proof, build stamp, film and install steps sit behind one summary line; the
  measured "0 requests to other servers" stays on the summary, because a proof you must click to read
  is not a proof. ~520px of scroll back on a phone.
- **The docs front door was rebuilt** after a cold-reader audit: this page, [`VISION.md`](VISION.md)
  (the end goal, previously written nowhere), [`AGENTS.md`](../AGENTS.md), one entry point, one
  generated state file, and 21 dated briefs moved to `archive/`.
- **Known red at HEAD:** bundle budget over its ceiling; tap-audit finds controls under the 44px floor.

## Earlier

- 2026-11-22 → 2026-12-12: the proofs batch, per-day receipt numbers, the customer's own copy, print
  when paid, range reports and the refund ask. See [`../CHANGELOG.md`](../CHANGELOG.md) for the
  version-by-version record.
- 2026-11-16 → 2026-11-21: design passes, save recovery, shift coordination, the till lock.
- November and before: [`archive/`](archive/).

## Earlier handoffs (historical, not current instructions)

## 2026-11-17 — session closed: v0.31.64 shipped

Seven approved upgrades shipped: coordinated sales/index reservations, customer-held digital
receipts, daily receipt numbers, guided day close, unclosed-day reminder, non-mutating backup
testing, and receipt/customer display polish. Existing manual printing remains; no automatic
printing added. Feature `62f45de`, release `929f566`, both pushed to origin/master.
Exact release CI passed: https://github.com/kitsboy/slip/actions/runs/44013357706.

Evidence and failure-boundary corrections: `archive/UPGRADES-1-7.md`. Local gates at that time: 697 unit tests,
one opt-in skipped, all 24 browser suites. Both production hosts served v0.31.64;
live demo 8/8, rendered BTC/LTC payment QR decoding and customer receipt tests passed.
Budget warning remains: 797 KB raw / 242 KB gzip, under hard ceilings.

Physical phone/camera/install and newly funded test-payment checks remain UNVERIFIED.
Historical read-only Litecoin chain access is not fresh-sale proof. No funds moved.
Close older app tabs before using the durable ledger protocol. No cross-device sync;
restore spans separately coordinated records, not an all-or-nothing database transaction.
Two generated tracked screenshot modifications were left unstaged, not included in release.


## 2026-11-16 — session close: v0.31.63 shipped, docs and paths reconciled

**Start at `SESSION-LOG.md`** (current state is `../LATEST-UPDATE.md`), then `SHIFT-CONCURRENCY.md`,
`../DEV-RUNBOOK.md` and `STRUCTURE-MAP.md`. Live v0.31.63; implementation `0d25842`,
release `6d5ca1d`, pushed to origin/master. Exact release CI succeeded:
https://github.com/kitsboy/slip/actions/runs/43823589262.

First two polish passes shipped in v0.31.62: per-record save recovery, encrypted
unsaved-cart recovery export, split-save guards and clearer selling screen. v0.31.63
adds durable IndexedDB shift coordination under Web Locks across append, async retry,
restore, wipe and demo exit. Interrupted-witness wipe explicitly replaces first.
Release proof: 673 units passed, one opt-in skipped; 20 browser suites; repeated
focused concurrency tests; live shifts and demo checks. No device/real-money proof.

**Correction to the November 12 note below:** sequential ledger reloads never proved
cross-tab atomicity. Chromium reproduced stale localStorage under an exclusive Web
Lock; transient markers also disappear when a writer closes. Browser shift writes now
require a durable witness and fail closed when unavailable or interrupted. Normal reads
remain localStorage; old/noncooperating writers and cross-device sync are outside scope.

Queue 2.1–2.3 is shipped, not next work. 2.4–2.10 and later polish passes remain proposals.
Camera/install/persistence grant on a phone, physical print, funded payment and an
unaided merchant trial still need humans/devices. Close old tabs before using this build.

Docs-only closeout: no app redeploy/version bump. Source/docs on THOR `/root/slip`;
shop data stays on each merchant device. Global handoff `/root/hq/docs/KIMI-HANDOFF.md`;
knowledge index `/root/MASTER-BRAIN/03-Projects/slip/README.md`.
Analytics reference (not installed by this pass): https://github.com/plausible/analytics.

---

## 2026-11-12 (later) — the review, a red CI, and the queue

Live stays **v0.31.59**; nothing in this pass changed the till. Two commits on `master`, both pushed,
**CI green on both runs**.

**A red CI, found by looking rather than by being told.** The docs-only commit came back `failure`:
`wizard` failed on the runner while passing here three runs in a row. It waited for `h1` after "Finish
setup", and the setup screens have headings too — so the wait resolved mid-swap and the next two checks
read a page that was still tearing down. Now it waits for `#tl-charge`, the control that actually means
the till is up, with a 15s budget and a clear failure (`a346d9d`).

**The roadmap is written down.** `docs/NEXT-TEN.md` is now in two parts: Part 1 is what the build cannot
yet do (unchanged), Part 2 is the proposal queue from this review, ordered by cost of skipping, each with
a "done when". The first three, marked *do first, small*:

1. `navigator.storage.persist()` — never called today. Everything a shop owns is in localStorage, and a
   browser evicts site data under disk pressure. Ask, then say the answer in Settings.
2. A **dated backup nudge** on the day close — the `.slip` file is the only recovery for a lost phone, a
   wiped browser, or a forgotten lock PIN, and no screen ever says when it was last taken.
3. A **visible failure when a write fails** — `save()` is a bare `setItem`; a full disk throws inside a
   click handler and the sale looks taken. No `try/catch`, no quota handling anywhere.

Then: per-day receipt numbers, "yesterday was never closed", the customer-held record, print-on-payment,
the two-counter decision, a bundle diet, and the 44–48px tap targets.

**A hypothesis tested and falsified** — record it so nobody re-opens it: two tabs on the same shop do
not lose sales. Every ledger write calls `load()` first; a sale in each tab gave 40 → 41 → 42. Keep that
read-modify-write shape.

**Section numbering changed** in `docs/NEXT-TEN.md`: items are now `1.1`–`1.9` and `2.1`–`2.10`. Old
notes that say "§1–3" mean Part 1 items 1.1–1.3.

**Next session, on Cam's word:** items 2.1–2.3 as one small ship (no visible feature, all under an hour),
then 2.4.

---

## 2026-11-12 — a lock on the till, a word for an overpayment, and docs that were lying

Live is **v0.31.59** on both the Pages origin and `slip.giveabit.io`, verified against the live DOM
not just the deploy log. Tree clean, everything pushed to `master` and `v2-foundations`. Commit
`5a7dc10` is the version commit; `dd7099a` is the feature.

Read `docs/archive/RESUME-2026-11-10.md` for the November history, then `docs/NEXT-TEN.md` — rewritten today
as **What is actually open**, because five of its ten items had shipped and one pointed at a file that
does not exist. A list that lies is worse than no list.

Short version:

- **The till lock** (`core/lock.ts`, `ui/Lock.tsx`, Settings). A 4–8 digit PIN, stored as a salted
  PBKDF2-SHA256 hash (120k iterations) and never as the PIN. A shop with a PIN is locked **on every page
  load** and after N quiet minutes (1/5/10/30/never). Locked is a **whole-app** state: the shell returns
  the lock screen, so there is no header, no tabs and no books. The copy says it is a curtain, not
  encryption, and that a forgotten PIN is unrecoverable — recovery is the backup file.
- **Overpayment** (`core/orders.ts`, `history.ts`, `Till`, `History`, `reconcile`). Every observation now
  records `receivedAtoms`; `overpaidBy()` names the excess above 1%, symmetric with the short rule. It is
  deliberately **not a status**: the merchant has the money, so the sale is complete and the totals stay
  at the ask. Named in words in five places — receipt block, Books row (`· over by N sats`), printed
  receipt, printed day close, CSV column. Demo proves it: **Sales 5, Gross 431,000**, `inv_demo_00` at
  **35,000** with its 2,800 named and in no total.
- **Tests: 640 unit + 1 skipped, 18/18 browser suites.** New: `tests/overpaid.test.ts` (10),
  `tests/e2e/lock.mjs` (15 checks), `tests/e2e/overpaid.mjs` (6 checks).
- **Docs brought back to the truth this session:** `README.md` (it still claimed 436 tests, seven suites,
  485 KB and "there is deliberately no selling screen yet"), `docs/FEATURE-MAP.md` (added the lock,
  overpayment, A4 close, customer sheet, limits, installable, keyboard rows, and repaired a table tail
  that had six rows glued together), `docs/ARCHITECTURE.md` (new modules, the real eleven-gate recipe,
  and the `pkill` warning), `docs/MERCHANT_GUIDE.md` (§3s lock, overpayment subsection), `docs/NAV-MAP.md`
  (lock is a gate inside Settings, not a 22nd panel), `THREAT_MODEL.md` (the unattended counter, and that
  the lock is not encryption), `PRIVACY.md` (what is actually stored, and the stale "when the payment
  engine lands" paragraph), `DECISIONS.md` (D-60 overpayment, D-61 the curtain).
- **`scripts/manual-shot.mjs` can now photograph a section**, not only a panel — the two new manual cards
  describe a part of Settings and a Books row. `npm run manual` → 24/24; `docs/EDUCATION.md` regenerated.

## Watch out for

- **Wire budget is 229 KB against a 230 KB target.** These two features spent the headroom. The next
  addition needs a diet, not a shrug.
- **Deploy credentials:** run `bash scripts/deploy.sh patch` with **no** `CLOUDFLARE_API_TOKEN` exported.
  The script only reads `/root/.hermes/cf-credentials.env` when that variable is unset; a stale export
  makes it skip the file and fail with `missing CLOUDFLARE_ACCOUNT_ID` (it happened twice today).
- **`npm run build` kills `vite preview`.** Build first, then start the preview with `--strictPort`, then
  run the suites. Kill it by PID (`pgrep -f "^node .*slip/node_modules/.bin/vite preview"`), never
  `pkill -f "vite preview"` — that pattern matches the shell issuing it.
- **`vision_analyze` returns 401** on every image this session, so nothing visual has been *seen*: the
  lock screen, the balance of the new manual cards and the customer sheet rest on DOM geometry and
  pixel measurement. If it works for you, look at `screenshots/manual/lock.png` and
  `screenshots/manual/overpaid.png` first.

## What is still unproven (unchanged, and it is the headline)

Camera on a real phone · a funded sale on a real chain (the LTC faucet is behind Turnstile) · a stranger
running `docs/MERCHANT-TRIAL-LTC.md` · a real device install · the A4 close on paper. See
`docs/NEXT-TEN.md` Part 1, items 1.1–1.3 and 1.7–1.8. **No feature written today changes any of those.**

---

## 2026-11-10 — the footer, and six stale things repaired

Live is **v0.31.25** (both origin and vanity), CI green on `9826a6d`. Everything in this note was
deployed and verified against the live DOM.

Read `docs/RESUME-2026-11-10.md` before touching the till, and `docs/NEXT-TEN.md` for the ordered
repair list with a "done when" line for each.

Short version:

- The footer is its own component (`src/ui/Footer.tsx`): a live "nothing phones home" count drawn
  large, this build's stamp and book seal, and who made it.
- `camera=(self)` is **live** now (`curl -sI` proves it) — so the camera can finally be tested on a
  phone. Nothing else about the camera is proven.
- Two gates had been lying: `lint-tokens` was red on five deliberate brass uses, and
  `contrast-audit` only ever checked the old light palette. Both are green and now check the page
  that ships.
- `tests/e2e/quick-wins.mjs` had been red since the five-tab shell landed. It passes 18/18 now.
- Do not type a glyph where an SVG will do: `◈` and `₿` both had box risk and are gone.
- Do not commit `docs/matrix-shots/` again — 39 MB of generated PNGs, now ignored.
