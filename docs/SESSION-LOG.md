# Session log

One entry per working session, newest first. Each entry says what shipped, what broke, and what the
next person should know. Measured facts (version, test counts, suites) live in
[`../LATEST-UPDATE.md`](../LATEST-UPDATE.md), which is generated — never copy them here.

The working handoff, with the traps and the open threads, is [`KIMI-HANDOFF.md`](KIMI-HANDOFF.md).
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
