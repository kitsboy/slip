# AGENTS.md — for an AI agent picking up slip

You are working on **slip**: a non-custodial, serverless, watch-only point-of-sale for Bitcoin and
Litecoin that ships as one static `index.html`. Read this page first; it is written to be enough on
its own, and every claim in it is checkable in this repo.

## Read in this order (and stop reading there unless you need more)

| # | File | Why |
|---|---|---|
| 1 | `docs/VISION.md` | what the product is for and what "v1 done" means |
| 2 | `LATEST-UPDATE.md` | the generated current state: version, tests, suites, what ships |
| 3 | `docs/NEXT-TEN.md` | what is open, each item with a "done when" |
| 4 | `docs/ARCHITECTURE.md` | module map, the rules that shaped it, how it is tested |
| 5 | `docs/FEATURE-MAP.md` | every capability, its honest status, the file it lives in |
| 6 | `SECURITY.md` | the invariant, what is in scope, how to report a problem |
| 7 | `docs/SESSION-LOG.md` | how the last sessions went, newest first |

`docs/archive/` holds dated briefs and old resumes. They are history: read one only when a specific
question sends you there, and never treat it as current state.

## The invariants you may not break

1. **No custody, ever.** No seed phrase, xprv/yprv/zprv/Ltpv, WIF or bare hex is accepted, stored or
   echoed. There is no send function. A change that needs a private key is refused, not scoped.
2. **No invented status.** `seen` is not `paid`; `submitted` is not `confirmed`; a manual confirmation
   says it was manual; a rehearsal and the demo say they were simulated. If slip did not observe it,
   the UI says so in those words.
3. **No silent network.** No analytics, fonts from elsewhere, CDN, cookie or beacon. Every request goes
   to an endpoint the merchant chose or the public default named in Settings.
4. **Money maths is frozen.** Integer sats only, per-coin totals, taxes, tips, round-up and the
   overpayment-as-a-note rule. Changing them needs an explicit decision recorded in `DECISIONS.md`.
5. **A wallet is unusable until address 0/0 is confirmed by a human.** Never auto-confirm, never
   pre-tick, never import a wallet as trusted.
6. **Honest limits stay honest.** The "what slip cannot do" panel, the manual's `limit` lines and the
   README's deferred list must keep pace with the code — docs are checked like tests (see below).

## Commands that actually work here

Requires Node 22 (`node -v`) and, once per machine, `npx playwright install chromium`.

```bash
npm ci
npm run dev                              # http://localhost:5173 (Vite binds ::1 by default)
npm test                                 # vitest; read the count from the output, never from a doc
npm run build                            # → dist/index.html + dist/SHA256SUMS
npm run docs:audit                       # manual ↔ panels ↔ FEATURE-MAP, plus version/link drift
npm run gates                            # the full local chain (see note below)
```

Browser suites need the built file served, not the dev server:

```bash
npx vite preview --port 4181 --strictPort --host 127.0.0.1 &
node tests/e2e/run-all.mjs "http://127.0.0.1:4181/"
```

**Known red at HEAD:** `npm run gates` currently fails at the bundle-budget step (the raw page is over
the 800 KB ceiling) and `node scripts/tap-audit.mjs <url>` reports controls under the 44px floor. Both
are measured facts, not your breakage — re-read them before assuming you caused them.

## How to change something

1. `git status` and `git log -1` first; know the branch and the clean/dirty state.
2. Find the module in `src/core/` before touching `src/ui/`; the core is where the rules live and the
   tests point.
3. A new on-screen panel needs a `data-panel` id, an entry in `src/manual/entries.ts` (with `why`,
   `say`, `where`, `steps`, `script`, `limit`, `code`, `tests`) and, if it is a capability, a row in
   `docs/FEATURE-MAP.md`. `npm run docs:audit` fails otherwise — that is the point.
4. Run `npx tsc --noEmit`, `npx eslint .`, `npx vitest run` and `npm run docs:audit` before claiming
   anything works.
5. Files that rewrite themselves from the tree: `docs/EDUCATION.md` (`npm run docs:education`),
   `LATEST-UPDATE.md` (`npm run evidence`), `docs/STATUS.md` (`node scripts/shipped-audit.mjs`), the
   in-app manual screenshots (`npm run manual`), `docs/MANUAL-SCRIPTS.md`
   (`node scripts/manual-scripts.ts`). Run them on purpose, not in a read-only pass.

## Deploying (maintainer only)

```bash
SLIP_NOTE="one line for the changelog" bash scripts/deploy.sh patch
```

Then commit the version files (`CHANGELOG.md`, `package.json`, `package-lock.json`). Never pipe the
deploy: a piped tail reports exit 0 while `tsc` fails. Details in `README.md` → Live.

## House rules

- Commit and push to `master` when a batch is finished; never leave finished work uncommitted.
- Do not claim a version, a test count or a "verified" state from memory. Read `LATEST-UPDATE.md` or run
  the command.
- Do not describe a feature as shipped when it is core-only. `docs/STATUS.md` computes reachability —
  if it says "core only", the UI does not offer it.
- Never print, log or commit secrets. The wallet material in this app is public by design; the till PIN
  and the backup passphrase never leave the device.
- Anything security-shaped: report privately, see `SECURITY.md`.
