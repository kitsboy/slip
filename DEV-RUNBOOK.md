# slip development and release runbook

Use `/root/projects/slip` (a symlink sits at `/root/slip`), branch `master`; inspect git status and
branch before edits. Read `AGENTS.md`, `LATEST-UPDATE.md` and `docs/SESSION-LOG.md` first; the
`slip-product-lane` skill has the operating rules for this machine.
Use the existing lockfile; no runtime dependency changes without a reason.

## Code release gates

Run sequentially; never rebuild while suites read dist:

```sh
npx tsc -p tsconfig.json --noEmit
npx eslint .
npx vitest run
npm run build
node scripts/docs-audit.mjs --strict
node scripts/contrast-audit.mjs --strict
node scripts/lint-tokens.mjs
node scripts/check-budget.mjs
```

Start `npx vite preview --port 4181 --strictPort --host 127.0.0.1` separately in a tracked
background process; run `node tests/e2e/run-all.mjs 'http://127.0.0.1:4181/'`.
Run `node scripts/tap-audit.mjs http://127.0.0.1:4181/` against that same build.
For shift changes also repeat `node tests/e2e/shifts.mjs 'http://127.0.0.1:4181/'` at least
five times, including closure, stale successor, recovery and interrupted-witness wipe.
Storage changes require independent read-only review. Read counts from actual output.
Stop only the preview PID you started.

## Publish

Commit/push source to origin/master first. Run `bash scripts/deploy.sh patch` with
SLIP_NOTE describing the change; unset stale inherited Cloudflare variables so the
existing credential loader can work. Never print secrets. Commit/push the release bump.
Verify both origins' exact slip-version meta and live DOM, then run
`node scripts/demo-check.mjs 'https://slip.giveabit.io/'`. Watch CI on the exact pushed
head; never report a prior green run as current CI.

Run `node tests/e2e/market.mjs https://slip.giveabit.io/ --live` for a public price readback. It checks USD, CAD, JPY, EUR, GBP and AUD against the actual response, including the source timestamp, in a fresh demo drawer. Without `--live` it uses a deterministic browser fixture and exercises expiration and invoice locks; that is not real feed evidence. Never move funds to validate this test.

## Documentation closeout

Run `npm run docs:sync` after editing the manual, glossary, or explanations. Stage new paths first so the tree map sees them. The strict audit compares full teaching files, not just headings. When a merchant gets stuck, record the exact step without wallet data, fix the source card, add a regression check and repeat the task with a new reader. No usage tracking.

Update LATEST-UPDATE (`npm run evidence`), docs/SESSION-LOG.md, architecture/privacy/merchant docs and
`docs/NEXT-TEN.md`
when their claims changed. Add a final debrief. Refresh docs/STRUCTURE-MAP.md from tracked
paths plus explicitly named new deliverables, excluding ignored/generated/sensitive files.
Run the strict docs audit, referenced-path checks and git diff --check.
Commit/push scoped files, verify the exact remote head and documentation CI.
Documentation-only closeout needs no app deploy or version bump.
