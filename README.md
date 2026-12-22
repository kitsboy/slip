# slip

A non-custodial, serverless, watch-only point-of-sale terminal.

You paste **public** wallet material once — an xpub, a descriptor, a Silent Payments
address or your Lightning address — and every sale is paid straight into **your own
wallet**. There is no slip company, server, account, API key or payment processor.
slip cannot hold, move, recover or reverse your money, because it never has the
ability to sign anything.

It is built for **one person behind one counter** — a café, a stall, a barber — who already holds
their own bitcoin and wants to be paid in it without renting a payment processor or opening an
account. One phone or tablet, one browser, no server. What "finished" means is written down in
[`docs/VISION.md`](docs/VISION.md).

## Try the till without paying

Open [slip](https://slip.giveabit.io) → **See it with pretend sales**. In **Sell**, tap an item,
then **Charge**. Don't pay the code. Watch the simulated result, then find the sale in **Books**.
USD is the starting currency. **Setup → Settings → Currency → Fetch the rate for me → Save settings** offers USD, CAD, JPY, EUR, GBP and AUD. The demo checks public price services; [what they see](PRIVACY.md).

Choose **exit demo** before setting up your own shop.

For your first counter, follow the [merchant guide](docs/MERCHANT_GUIDE.md) with a test wallet.
Use only its public account code. Compare the whole first receiving address (0/0) in both places.
If it differs, stop. **Seen** means wait; a customer's screenshot isn't confirmation.

[Glossary](docs/GLOSSARY.md) · [Put it on your phone](docs/INSTALL.md) · [Camera on a real phone](docs/CAMERA-PHONE.md) · [Lightning verify-link coverage](docs/LIGHTNING-VERIFY.md) · [Unaided Litecoin trial](docs/MERCHANT-TRIAL-LTC.md) ·
[Check a receipt](docs/PROOF.md) · [Record a refund](docs/REFUNDS.md) · [Move one day](docs/DAY-HANDOFF.md)

## Where things stand

**Start with [`AGENTS.md`](AGENTS.md) if you are an AI agent, and [`docs/VISION.md`](docs/VISION.md)
for what the product is for and what "v1 done" means.** The measured current state — version, commit,
test counts, suites, what ships — is [`LATEST-UPDATE.md`](LATEST-UPDATE.md), generated from release
evidence. Nothing in this README restates a number that file already owns.

It takes payments and closes the day: on-chain (BTC/LTC, mainnet and testnets), Lightning via
LNURL-pay + LNURL-verify, receipts with customer-kept proofs, rent requests, a day book you can stamp,
wallet pairing by QR, a watchlist and a customer screen. Every rail is labelled with what was actually
observed — `seen` is never `paid`, `submitted` is never `confirmed`, and a manual confirmation says it
was manual.

Genuinely unproven, and named as such in [`docs/NEXT-TEN.md`](docs/NEXT-TEN.md): the camera has never
been pointed at a code on a real phone, no sale has been paid from a real wallet, and nobody outside
this repo has run [`docs/MERCHANT-TRIAL-LTC.md`](docs/MERCHANT-TRIAL-LTC.md). The hand-ticked sheet for
those checks is [`docs/TRIAL-KIT.md`](docs/TRIAL-KIT.md).

What exists right now: a single `index.html` (run `node scripts/check-budget.mjs` for current sizes) of strict
TypeScript and React — the ISO 4217 currency table, integer-only money maths, BTC + LTC address
derivation, SLIP-132 and BIP-380 descriptor parsing, counter accounts with a derivation gate, a
staff hand-off with a PBKDF2 PIN, a **till lock** that shuts the whole app behind a PIN, a
hash-chained shift log, an encrypted backup (books included), QR + BIP-21 URIs, the till with catalog
and receipts, **an overpayment note** that names money that arrived above the ask, standing requests,
Lightning, anchoring, pairing, the watchlist and a customer screen.

Verified against the official BIP-84 / BIP-86 / SLIP-132 vectors, against **Bitcoin Core's own
`deriveaddresses`** for every address shape, against an independent Python implementation for the
money maths, and against stubbed explorers/calendars/LNURL endpoints for every status transition.
The unit and browser suites run against the built artifact on every push;
[`LATEST-UPDATE.md`](LATEST-UPDATE.md) carries the count. Shift writes use Web Locks plus a
durable IndexedDB witness; unsupported coordination fails closed. See
`docs/SHIFT-CONCURRENCY.md`.


## Rails in scope (v1)

| Rail | Networks |
|---|---|
| Bitcoin on-chain (BIP-84/86/49/44, multisig, static) | mainnet · signet · testnet4 |
| Litecoin on-chain | mainnet · testnet |
| Lightning (merchant's own LNURL-pay / Lightning address) | via LNURL-verify |
| Silent Payments (BIP-352) — **display only**, Level-1 | BTC mainnet + testnets |
| Fedimint ecash — request mode (built, **switched off**) | regtest federation we host |
| BIP-85 isolated counter wallets (imported child xpubs) | any |

Deferred, not cancelled: Liquid, BCH, DOGE, Cashu, EVM/stablecoins, own-node REST,
NWC, 19 further languages, iOS App Store build, kiosk, peer sync. Thermal printing exists behind a
setting (`printWhenPaid`, off by default) but no real printer has produced a receipt, so it is not
approved for release as a silent path.

### What works today

| Capability | Notes |
|---|---|
| Counter accounts (BIP-85 child xpubs) | paste an xpub **or** a `wpkh()/tr()/sh(wpkh())/wsh(sortedmulti())` descriptor |
| Derivation gate | a counter stays disabled until address 0/0 is confirmed against your wallet |
| Staff hand-off | named holder, PBKDF2 till PIN, switching counters needs the PIN |
| Shift log | hash-chained, verifiable, printable day sheet — tamper-*evident* |
| Encrypted backup | `.slip` file, AES-GCM + PBKDF2, restore on a new device |
| Price maths | integer-only, 165 ISO currencies, tax inclusive/exclusive, tips, round-up to sats |
| Address check | refuses a wrong-chain address before it can reach a QR |
| QR | BIP-21, inline SVG, decode-verified in tests |
| Version stamping | every deploy carries a version, proven live by `scripts/deploy.sh` |
| Index discipline | reserve at invoice creation, release on cancel, burn on display, gap-limit scan (`src/core/indexes.ts`) |
| Print | white-background, black-text print/PDF variant for day sheets (`@media print`) |
| Guided setup | five-screen wizard; finishing requires a human check of address 0/0 (`src/core/settings.ts` gates) |
| Till | catalog + cart + charge + QR + receipt; tip jar; index reserved per sale and burned when shown |
| Payment detection | Esplora poll while a payment screen is open: `seen` (mempool) is never `paid` (mined) |
| Standing requests | rent/subscriptions with a due date, request QR and a blunt 30-day budget clock |
| Agent surface | `window.slip` — read-only wallets/invoices/requests/takings + events |
| Lightning | LNURL-pay to your own Lightning address; settled only if the wallet's verify URL says so |
| Day anchoring | Local SHA-256 day digest; optional OpenTimestamps calendar submission, honestly labelled |
| Pairing | Wallet material as a QR/text code; imports arrive **unchecked** by design |
| Watchlist | Any address, labelled, checked on demand with a read timestamp |
| Customer screen | `?display=1` shows the QR and amount, never the takings |
| Receipt proofs | `SLIP1\|…` record the customer keeps; verifiable against your own books |
| Sales history | Day close by rail, observed vs human-confirmed, printable sheet, CSV export |
| Range report | From/To dates → one CSV for a week or a month; quiet days stay in the file |
| Day handoff | `slip-day-YYYY-MM-DD.json` carried to a second phone and adopted there; conflicts shown, never merged |
| Receipt numbering | Per-day sale numbers a customer and an accountant can both quote |
| Refunds | Recorded with method and reference, with a BIP-21 ask for the merchant's own wallet; slip never moves money |
| Split payment | One sale across two wallets, two addresses, one receipt |
| Offline reconcile | Open sales re-checked on load and on reconnect |
| Silent Payments | `sp1…` display + BIP-21 QR, recorded as a manual confirmation by design |
| Scanning | Camera (BarcodeDetector) where supported, USB wedge anywhere, paste always |
| Install | Manifest + wordmark icons on black; Chromium reports zero installability errors through CDP |
| Manual | Generated from panel declarations; CI runs `npm run docs:audit`, which fails on drift |
| Freshness | Age rings on fetched numbers, from the same rule that refuses a stale rate |
| Book seal | Today's digest in the footer, changing as sales land |
| Parked tabs | Up to five held sales, resumed in one tap; repeat-last for the usual order |
| Assistance | Twelve switches so the screen can be quiet; flip them in Settings |
| Demo shop | `?demo=1`: a pretend café in its own drawer, real market prices online, simulated sales and sample history |
| Live 10,000 sat test | Signet uses test coins. Lightning requests 10,000 real sats. |
| Find a sale | Amount, address ending, time or invoice id |
| Quiet clock | Time, today's takings, last sale — for the gaps |
| Customer page | `?explain=1`: what they are paying, who holds it |
| Weekly letter | A week in sentences, printable, never emailed |
| Explain a number | Tap a figure for one plain sentence and its caveat |
| Rehearsal | Practise a sale: real QR, no books, no index |
| Self test | Five fixed vectors in the browser — proves the file's arithmetic |
| Handover note | Three generated lines for the next shift |
| Counter card | A4 rules sheet for the wall behind the till |
| **Till lock** | A 4–8 digit PIN (PBKDF2-SHA256, 120k iterations, salted) locks the whole app on open and after N quiet minutes; never stored, never recoverable |
| **Overpayment** | Money that arrived above the ask is named on the receipt, in Books, on the printed day close and in the CSV — and still counted at the ask |
| Day close on A4 | One A4 sheet with fixed columns and a footer; one page proved by a PDF page count |
| Customer sheet | A one-page A4 sheet at paper size (code at 95mm, wordmark, what they pay / who holds it) |
| The limits lesson | A panel behind More that says what slip cannot do, beside the short guide |
| Keyboard & reader | Every money path by keyboard, blocked actions stay focusable, each sale announced once |

## Live

- **https://slip.giveabit.io** — Cloudflare Pages project `slip` (direct-upload, free tier).
- Also reachable at https://slip-6d6.pages.dev. As measured on 2026-12-12 both hosts served the build
  byte-for-byte (`sha256sum dist/index.html` matched both origins), so either can be hash-checked.
  Cloudflare's zone has injected a bot-detection script into this domain in the past, which slip's own
  CSP refuses (`DECISIONS.md` D-15) — re-measure before relying on one origin as the clean copy.

Ship a new version from `master` (from THOR; the credentials live in
`/root/.hermes/cf-credentials.env`):

```bash
SLIP_NOTE="<one line for the changelog>" bash scripts/deploy.sh patch
```

It bumps the patch version, builds, deploys, then **verifies both the Pages origin and
slip.giveabit.io report the new version** — a deploy that cannot say its own version has failed.
Commit the version files afterwards: `git add CHANGELOG.md package.json package-lock.json`.
Do not export `CLOUDFLARE_API_TOKEN` before running it: the script only reads the credentials file
when that variable is unset, and otherwise fails on a missing account id.

Cost: $0. Pages free tier, existing giveabit.io zone, no new zone, no paid feature.

## Documentation

Three tiers. **Start here** is short on purpose; **Reference** is what you open when a question sends
you there; **History** is in [`docs/archive/`](docs/archive/) and never describes the current build.

### Start here

| Doc | For |
|---|---|
| [`docs/VISION.md`](docs/VISION.md) | what slip is for, what "v1 done" means, what is deliberately out of scope |
| [`LATEST-UPDATE.md`](LATEST-UPDATE.md) | the measured current state: version, commit, tests, suites, what ships |
| [`docs/NEXT-TEN.md`](docs/NEXT-TEN.md) | what is open, each with a "done when" line |
| [`docs/SESSION-LOG.md`](docs/SESSION-LOG.md) | how recent sessions went, newest first |
| [`AGENTS.md`](AGENTS.md) | the briefing for an AI agent or a new engineer: invariants, commands, house rules |

### Reference

| Doc | For |
|---|---|
| [`docs/MERCHANT_GUIDE.md`](docs/MERCHANT_GUIDE.md) | a shop owner: get your xpub, add a counter, hand it to staff, lock the till, back up |
| [`docs/MERCHANT-TRIAL-LTC.md`](docs/MERCHANT-TRIAL-LTC.md) | the trial to run before taking real money, printer or no printer |
| [`docs/TRIAL-KIT.md`](docs/TRIAL-KIT.md) | the four checks no software can close: a printed QR, a home-screen install, A4 on paper, a stranger's trial |
| [`docs/FEATURE-MAP.md`](docs/FEATURE-MAP.md) | every capability with its honest status and the file it lives in |
| [`docs/STATUS.md`](docs/STATUS.md) | computed reachability: reachable from a screen vs built but core-only |
| [`docs/NAV-MAP.md`](docs/NAV-MAP.md) | what is reachable from where, and why the tabs are these tabs |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | a developer: module map, the rules that shaped it, how it is tested |
| [`docs/STRUCTURE-MAP.md`](docs/STRUCTURE-MAP.md) | every tracked file and directory, generated from `git ls-files` |
| [`docs/MANUAL-SCRIPTS.md`](docs/MANUAL-SCRIPTS.md) | one video script per manual section, generated from the manual entries |
| [`docs/EDUCATION.md`](docs/EDUCATION.md) | the generated card pack behind the in-app manual |
| [`docs/DESIGN-BIBLE.md`](docs/DESIGN-BIBLE.md) · [`docs/DESIGN-DECISIONS.md`](docs/DESIGN-DECISIONS.md) | how it looks, and why it works the way it does |
| [`docs/SELF_HOSTING.md`](docs/SELF_HOSTING.md) | running it anywhere, including from a USB stick, and verifying a build |
| [`SECURITY.md`](SECURITY.md) · [`PRIVACY.md`](PRIVACY.md) · [`THREAT_MODEL.md`](THREAT_MODEL.md) | the invariant, what is stored, who can take what |
| [`DECISIONS.md`](DECISIONS.md) | every deviation and judgement call, with the reason |
| [`DEV-RUNBOOK.md`](DEV-RUNBOOK.md) | gates, preview, publish, closeout |
| [`CHANGELOG.md`](CHANGELOG.md) | every published version, its hash prefix and time |

### Plain words

| Doc | For |
|---|---|
| [`docs/GLOSSARY.md`](docs/GLOSSARY.md) | Look up a wallet term in plain English |

## Develop

Requires **Node 22** (`node -v`), then once per machine:

```bash
npm ci
npx playwright install chromium    # the browser suites launch a real Chromium
```

```bash
npm run dev        # http://localhost:5173 (Vite binds ::1; use `npm run dev -- --host 127.0.0.1` for the IP)
npm test           # vitest — read the current count from the output
npm run build      # → dist/index.html (single file) + dist/SHA256SUMS
npm run gates      # the full local chain; see the note below before trusting a red result
```

Four commands rewrite tracked files — run them on purpose, not in a read-only pass:
`npm run manual` (rebuilds and re-photographs every documented panel into `screenshots/`),
`npm run docs:education` (rewrites `docs/EDUCATION.md`), `npm run evidence` (rewrites
`LATEST-UPDATE.md`), and `node scripts/shipped-audit.mjs` (rewrites `docs/STATUS.md`).

**Known red at HEAD:** `npm run gates` fails at the bundle-budget step (the raw page is over its
800 KB ceiling) and `node scripts/tap-audit.mjs <url>` reports a few controls under the 44px floor.
Those are measured facts about the tree, not something you broke.

Browser suites need the built file served, not the dev server:

```bash
npx vite preview --port 4181 --strictPort --host 127.0.0.1 &
node tests/e2e/run-all.mjs "http://127.0.0.1:4181/"   # 33 suites; the URL argument is required
```

Stop that preview by PID (`echo $!` when you launch it) — never `pkill -f "vite preview"`, whose
pattern also matches the shell that runs it.

`npm run build` prints the size and SHA-256 of `dist/index.html`. Verify a downloaded
release against the published `SHA256SUMS` before you trust it with your till.

## Guarantees, in plain language

- No seed phrase, private key or WIF is ever accepted — pasting one is rejected and wiped.
- Works offline after first load: catalog, cart, tax, addresses, QR, history, reports.
- A manual payment is your statement, not an observation by slip. Offline, check your wallet before handing over goods.
- Every payment method carries a verification badge (auto-verified / third-party / manual).
- No analytics, no telemetry, no cookies, no third-party scripts at runtime.

## Licence

MIT. See `LICENSE`.

slip is open source so a merchant can read exactly what it does with their keys — the answer is
"nothing". Contributions are welcome: open an issue before anything larger than a fix. Please
report anything security-shaped privately rather than in a public issue (see `SECURITY.md`).
