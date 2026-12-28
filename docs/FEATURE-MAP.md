# Feature map

Every capability, its honest status, and where it lives. "Live" means it works in this build and
is covered by tests. "Core only" means the module exists and is tested but no screen reaches it — see
[`STATUS.md`](STATUS.md), which computes that for you. Nothing on this page is aspirational.

Paths are relative to the repo root, but older rows were written against `/root/slip` and still read
`core/…` instead of `src/core/…`; both resolve to the same file.

| Area | What it does | Status | Code |
|---|---|---|---|
| Save recovery | Per-record warnings, conflict-aware async retry, encrypted failed-record/cart recovery export | live, v0.31.62+ | `src/core/storage.ts`, `src/core/save-state.ts`, `src/ui/SaveWarning.tsx` |
| Durable shift coordination | Web Locks plus IndexedDB witness; retry/restore/wipe/demo exit coordinated; unsupported writes reject | live, v0.31.63 | `src/core/shift-store.ts`, `tests/e2e/shifts.mjs` |
| Browser persistence | Requests protection, reports the actual answer; backup remains necessary | live | `src/core/persist.ts` |
| Wallets | xpub, BIP-380 descriptor (multisig included), single public key, plain address. Colour, purpose and note for identification. | live | `core/accounts.ts`, `ui/Counters.tsx` |
| Derivation gate | A wallet stays disabled until address 0/0 is confirmed against the owner's wallet | live | `core/accounts.ts` |
| Staff hand-off | Named holder, PBKDF2 PIN, counter switching requires the PIN | live | `core/pin.ts` |
| Shift log | Hash-chained record of add/check/hand-off/return/PIN; printable day sheet | live | `core/shifts.ts` |
| Encrypted backup | `.slip` file (AES-GCM + PBKDF2) carrying accounts, PIN, staff log **and the books**; restore says whether the file had them | live | `core/backup.ts`, `ui/Backup.tsx` |
| Restore dry-run | Header preview + explicit confirm before replacing anything | live | `ui/Backup.tsx` |
| Price maths | Integer-only, 165 ISO currencies, tax in/out, tips, cash rounding, round-up to sats | live | `core/money.ts` |
| Catalog | Items, categories, search, three starter templates | live | `core/catalog.ts` |
| Till | Cart, charge, invoice, QR, receipt; tip jar; custom amount | live | `core/orders.ts`, `ui/Till.tsx` |
| Index discipline | Reserve at invoice creation, burn when the address reaches a payer, release on abandon | live | `core/indexes.ts` |
| Payment detection | Esplora poll while a payment screen is open; `seen` (mempool) is never `paid` (mined) | live | `providers/esplora.ts` |
| Manual confirmation | "I have the money" — recorded as manual, never dressed as an observation | live | `core/orders.ts` |
| Receipts | On-screen receipt with proof QR + print/PDF (white, ink-light) | live | `ui/Till.tsx` |
| Receipt proofs | A `SLIP1\|…` record the customer keeps; the Check-a-receipt panel verifies it against the local books | live | `core/proof.ts`, `ui/Verify.tsx` |
| Standing requests | Rent/subscriptions: wallet, amount, cadence, due date, request QR, mark paid | live | `core/requests.ts`, `ui/Requests.tsx` |
| Budget clock | 30-day in vs committed out, runway days (labelled a sanity check) | live | `core/requests.ts` |
| **Lightning** | LNURL-pay against the merchant's own Lightning address; settlement only when the wallet's `verify` URL says so; no verify URL = labelled unverifiable | live | `providers/lnurl.ts`, `ui/Lightning.tsx` |
| **Day anchoring** | SHA-256 day digest computed locally; optional submission of the digest to a public OpenTimestamps calendar. Never claims a Bitcoin confirmation | live | `core/anchor.ts`, `ui/AnchorPanel.tsx` |
| **Pairing** | Wallet material moved between devices as a QR/text code; imports arrive **unchecked** | live | `core/pair.ts`, `ui/Pair.tsx` |
| **Watchlist** | Any address, labelled, checked on demand with the read time shown | live | `ui/Watchlist.tsx` |
| **Customer screen** | `?display=1` window showing only the QR, amount and status, over BroadcastChannel | live | `ui/CustomerDisplay.tsx` |
| **Rate feed** | Timestamped BTC and LTC quotes refreshed every minute, expire after three minutes; explicit manual fallback | live | `core/providers/market.ts`, `ui/useMarketRate.ts` |
| Explorer choice | Public defaults per network; own Esplora endpoint in Settings | live | `providers/esplora.ts` |
| Offline behaviour | Invoices can be created offline; detection pauses and says so | live | `ui/Till.tsx` |
| Agent surface | `window.slip` read-only: wallets, invoices, requests, today's takings, events | live | `main.tsx` |
| Themes | Dark / light / high-contrast, follows the OS first | live | `core/theme.ts` |
| Version stamping | Every deploy carries a version; `deploy.sh` proves it live | live | `scripts/deploy.sh` |
| Sales history | Every completed sale for a day, split by rail, refunds subtracted | live | `core/history.ts`, `ui/History.tsx` |
| Day close & CSV | Printable Z-report (plain text) and an RFC-4180 CSV with integer sats and a BTC column | live | `core/history.ts` |
| Refunds | Recorded against a sale, capped at what was received, with method and reference. slip moves nothing | live | `core/refunds.ts` |
| Split payment | One sale billed across two wallets, each with its own address; the receipt waits for both legs | live | `ui/Till.tsx` |
| Offline reconciliation | Open sales re-checked on load and whenever the network returns, with what changed | live | `core/reconcile.ts` |
| Camera & wedge scanning | BarcodeDetector where the browser has it, keyboard-wedge buffer for USB scanners, paste everywhere else | live | `core/scanner.ts`, `ui/Scan.tsx` |
| Printable receipts | A white, black-text receipt sheet in its own window (ink economy), not the dark UI | live | `ui/print.ts` |
| Demo shop | `?demo=1` — a seeded café in its own storage drawer, simulated explorer, auto-confirming sales; reachable from the Manual and mentioned in onboarding | live | `demo/scenario.ts`, `demo/fakeExplorer.ts`, `ui/DemoBanner.tsx` |
| Live 10,000 sat test | An invoice for 10,000 sats on Lightning (your own address) or signet (faucet coins), watched to settlement | live (opt-in) | `ui/LiveTest.tsx` |
| Quiet clock | A big clock with today's takings and the last sale, for the hours between customers | live (opt-in) | `ui/WallClock.tsx` |
| Find a sale | Search by amount, address ending, time, wallet or invoice id | live | `core/findsale.ts` |
| Customer page | `?explain=1` — one plain page for a customer; QR printed from the Manual | live | `ui/Explainer.tsx` |
| Weekly letter | A week's takings written as sentences, printable; never emailed | live (opt-in) | `core/letter.ts`, `ui/WeeklyLetter.tsx` |
| Credit line | A signature (default `giveabit.io`) riding on the BIP-21 payment label, plus a quiet footer mark | live | `core/brand.ts` |
| Assistance switches | Twelve toggles in four groups (plain language, teaching, quiet the counter, records and testing) so a busy counter can be silent | live | `core/settings.ts`, `ui/Settings.tsx` |
| Explain a number | Tap a figure for one plain sentence plus its caveat, sourced from `core/explain.ts` | live | `core/explain.ts`, `ui/Explain.tsx` |
| Rehearsal | A whole sale practised with a real QR, no index reserved, no books written, receipt stamped REHEARSAL | live | `ui/Till.tsx` |
| Self test | Five fixed vectors (derivation, amount, sats, QR, proof) run in the browser, no network | live | `core/selftest.ts`, `ui/SelfTest.tsx` |
| Handover note | Three generated lines for whoever takes the till: parked sales, open payments, refunds, stale rate | live | `core/handover.ts`, `ui/Counters.tsx` |
| Counter card | A4 white/black sheet of the three rules and the never-list, for the wall | live | `ui/counterCard.ts` |
| In-app manual | Every panel declares its own card (why, one sentence, tap path, numbered steps, limit, video script); `docs:audit` fails when a panel has none | live | `src/manual/entries.ts`, `ui/Manual.tsx` |
| Day sequence | Every sale numbered within its day ("sale 14 of 2026-12-12") on the roll, the A4 close and the CSV; cancelled sales numbered and marked; unclosed-day reminder on first open | live | `core/day-sequence.ts` |
| Customer receipt copy | A QR on the receipt opens the customer's own page: the sale, its proof code, and what slip did not observe | live | `core/digital-receipt.ts`, `ui/History.tsx` |
| Range report | From/To dates → one CSV for a week or a month, quiet days included by name | live | `core/report-range.ts`, `ui/History.tsx` |
| Day handoff | `slip-day-YYYY-MM-DD.json` carried to a second phone and adopted there; conflicts listed, never merged | live | `core/handoff.ts`, `ui/History.tsx` |
| Refund ask | A recorded refund with method and reference, plus a BIP-21 link to the merchant's own wallet; slip never sends | live | `core/refund.ts`, `ui/History.tsx` |
| Docs gate | `npm run docs:audit` fails on a panel with no card, a card pointing at a missing file, or a FEATURE-MAP path that no longer exists | live | `scripts/docs-audit.mjs` |
| Manual screenshots | `npm run manual` photographs every documented panel at 2× from the built app | live | `scripts/manual-shot.mjs` |
| Freshness ring | Every fetched number carries an age ring driven by the same rule that refuses a stale rate | live | `core/freshness.ts`, `ui/FreshnessRing.tsx` |
| Sound on payment | Three synthesised cues (seen, paid, needs-you), no audio files, switchable, deduped so one sale chimes once | live | `core/sound.ts`, `ui/Till.tsx`, `ui/Watcher.tsx` |
| Next sale | A finished sale ends on one primary action that clears the cart and keeps the shift | live | `ui/Till.tsx` |
| Open and close the till | One line to start the day (who is on, float counted) and one to end it, both hashed into the shift log | live | `ui/OpenTill.tsx`, `core/shifts.ts` |
| Waiting strip | Open sales above the counter, oldest first, with age; tap to pick one back up | live | `core/awaiting.ts`, `ui/AwaitingStrip.tsx` |
| Scan into the cart | Wedge scanner, camera QR or a typed code resolved against the catalog — exact match only | live | `ui/ScanToCart.tsx` |
| Counter shortcuts | `/` search, `c` charge, `n` next sale, `p` print — never while a field has focus | live | `ui/Till.tsx` |
| Explainer clips | Six short videos behind an (i) on the hero and on five cards; nothing downloads until tapped, credited where they play | live | `ui/InfoVideo.tsx`, `public/videos/` |
| Tamper-evident footer | Today's completed-sales digest in the footer, changing as sales land | live | `ui/BookSeal.tsx` |
| Parked tabs | Up to five half-built sales parked and resumed; no address is reserved until charged | live | `core/tabs.ts` |
| Repeat last sale | One tap to reload the previous order | live | `core/tabs.ts` |
| Install prompt | "Add to device" only when the browser offers a real prompt; says so when already installed | live | `ui/Install.tsx` |
| Installable app | A real manifest + wordmark icons on black; Chromium reports zero installability errors, tested through CDP | live | `public/manifest.webmanifest`, `scripts/make-icons.mjs`, `tests/e2e/installable.mjs` |
| **Till lock** | A 4–8 digit PIN (PBKDF2-SHA256, 120k iterations, salt only — the PIN is never stored) locks the whole app on open and after N quiet minutes; the screen says it is a curtain, not encryption | live | `core/lock.ts`, `ui/Lock.tsx`, `ui/Settings.tsx` |
| **Overpayment note** | What arrived above the ask is recorded and named — receipt, Books row, printed day close, printed receipt, CSV — while the sale still counts at the ask and no total moves | live | `core/orders.ts`, `core/history.ts`, `ui/History.tsx` |
| Day close on A4 | The day's takings as one A4 sheet (fixed columns, footer, one page proved by PDF page count) | live | `ui/History.tsx` |
| Customer sheet | The manual's counter QR opens a one-page A4 sheet at paper size — wordmark, shop name, code at 95mm, what you pay / who holds it / your receipt | live | `ui/Manual.tsx`, `ui/print.ts` |
| The limits lesson | A panel behind More that says what slip cannot do, in the shopkeeper's words, beside the short guide | live | `ui/Limits.tsx` |
| Keyboard and screen reader | Every money path reachable without a mouse, blocked actions stay focusable, sales announced once | live | `ui/Till.tsx`, `ui/Wizard.tsx` |
| **Silent Payments** | `sp1…`/`tsp1…` validated and shown with a BIP-21 QR; every sale recorded as a manual confirmation, because detection needs a scan key slip will never hold | live (display + manual) | `core/silentpay.ts`, `ui/SilentPay.tsx` |
| **Fedimint** | request mode against a federation | planned — needs a federation + gateway to test against | — |
| **Multi-language** | translation as data | planned | — |
## The three rules that make every row above safe

1. **No spend path.** There is no key material in the app that could move a coin. A total bug can
   at worst misdisplay an address.
2. **No invented status.** `seen`, `submitted`, `manual` and `unknown` are distinct words on
   screen, and each one is a tested state rather than a label someone typed.
3. **No silent network.** Every request is to an endpoint the merchant chose or the public default
   named in Settings — and the footer counts requests from the app itself.

## Decisions carried into the UI

| Decision | Where it shows | What it settled |
|---|---|---|
| D-79 plain language | every panel | one plain sentence on screen, the exact term behind a switch (`<Tech>`), developer panels grouped under `<Advanced>` |
| D-79 three-step first screen | hero, Sell | "Add your wallet · Ring up the sale · They pay you" — one orange action |
| D-79 next-step strip | Sell | reads the device (no wallet / ready / trading) and names the one useful action |
| D-79 show technical names | Settings → Plain language | brings back xpub, LNURL, mempool, descriptor, BIP-85; nothing is ever deleted |
| D-80 glossary | Learn | everyday terms, each meaning one sentence; exact names behind the technical switch |
| D-80 try before you paste | hero | "See it with pretend sales" opens the demo in a new tab |
| D-81 demo covers every pipe | `?demo=1` | public prices online; Lightning, settlement, day stamp and explorer simulated locally |
| D-82 the demo tells the truth | `?demo=1` | no invented balances, split legs registered, simulated stamp labelled, pretend invoice labelled |
| D-83 a blocked action stays focusable | Till, wizard | `aria-disabled`, not `disabled`, so a keyboard reaches the action and hears why |
| D-84 which wallet do you use | Setup → Wallets | eight guides, Lightning-only wallets routed to the Lightning card |
| D-84 text size and spacing | Setup → Settings | `normal/large`, `comfortable/compact`, applied to `<html>` |
| A till you can leave | Settings → Till lock | a PIN locks the whole app, not a drawer; the copy says it is a curtain, not encryption |
| A sale above the ask | receipt, Books, day close, CSV | named in words; the totals stay at the amount asked for |

## Shop floor: the 20-item counter batch

| Area | What it does | Status | Code |
|---|---|---|---|
| Table service | A table label on a sale, printed on the receipt and kept on the row | live | `src/core/orders.ts`, `src/ui/Till.tsx`, `src/core/history.ts` |
| Kitchen and bar tickets | Items, options and notes only — no prices — printed to a second printer | live | `src/core/kitchen.ts`, `src/ui/Till.tsx` |
| Stock counts | Stock taken off once per completed sale, put back on an item refund; low and sold-out badges | live | `src/core/ledger.ts`, `src/core/catalog.ts`, `src/ui/Till.tsx` |
| Item options | Sizes and add-ons per item, priced in minor units, chosen per line | live | `src/core/catalog.ts`, `src/core/catalog-csv.ts`, `src/ui/Till.tsx` |
| Age-restricted items | An age prompt on the line that records only that the check was done | live | `src/ui/Till.tsx`, `src/core/escpos.ts` |
| Per-line discounts and overrides | A note, a new price, a percent or fixed discount per line, with a manager PIN gate | live | `src/ui/Till.tsx`, `src/ui/ManagerGate.tsx`, `src/core/money.ts` |
| Order notes and receipt messages | One order note and one saved receipt message per sale | live | `src/core/settings.ts`, `src/core/orders.ts`, `src/ui/Till.tsx` |
| Cash helper | Change due, shortfall, and quick tender amounts in whole minor units | live | `src/core/cash.ts`, `src/ui/Till.tsx` |
| Five languages | English, French, Spanish, German and Portuguese interface strings | live (Till labels partial) | `src/core/i18n.ts`, `src/ui/Settings.tsx` |
| Mid-shift X report | Sales, refunds, net, open payments and float movements in one printable list | live | `src/core/reports.ts`, `src/ui/History.tsx` |
| Best sellers and busy hours | What sold and when, from the books on this device | live | `src/core/reports.ts`, `src/ui/History.tsx` |
| Pay-ins and pay-outs | Cash added to or taken from the drawer, with a reason, kept beside the float | live | `src/core/float.ts`, `src/ui/History.tsx` |
| Refund by item | Ticking lines suggests the refund share and records which lines came back | live | `src/core/refunds.ts`, `src/ui/History.tsx` |
| Manager PIN | Gates line price changes, discounts, menu import, bulk edits and wipe | live | `src/core/lock.ts`, `src/ui/ManagerGate.tsx`, `src/ui/Settings.tsx` |
| Bulk menu edits | Raise or lower every price by %, set a category, hide or show, set stock | live | `src/ui/Settings.tsx` |
| Menu CSV preview | A pasted CSV is shown as added, changed and removed items before anything is written; appending updates matching names in place and keeps the rest of the menu | live | `src/core/catalog-csv.ts`, `src/ui/Settings.tsx` |
| Cash count by denomination | Count notes and coins per value (USD, CAD, EUR, GBP lists), copy the total into counted cash, and carry it to tomorrow's opening float without overwriting one already set | live | `src/core/float.ts`, `src/ui/History.tsx` |
| Refunds by reason | Refunds recorded on a day, grouped by reason and coin; a refund of an earlier day's sale stays on the day it was recorded | live | `src/core/reports.ts`, `src/ui/History.tsx` |
| Double-entry journal CSV | Every sale and refund as balanced debit/credit rows in atoms, including refunds of an earlier day's sale | live | `src/core/reports.ts`, `src/ui/History.tsx` |
| Cash drawer kick | Opens a USB cash drawer behind the manager PIN, with an audit entry | live | `src/ui/Till.tsx`, `src/core/escpos.ts` |
| Below-stock flag | A sale that takes counted stock below zero still completes; the receipt is flagged in Books and on the day close | live | `src/core/orders.ts`, `src/core/ledger.ts`, `src/ui/History.tsx` |
| Closing nudge and daily target | A nudge past closing time while the day is open, and a sats-today bar against a target | live | `src/core/nudge.ts`, `src/ui/Till.tsx` |
| Old-day archive | Pack old days into one encrypted file, trim after saving, restore by merging | live | `src/core/archive.ts`, `src/ui/Archive.tsx` |
| Save to a chosen folder | Backups can be saved through the browser's folder picker | live | `src/ui/Backup.tsx` |
