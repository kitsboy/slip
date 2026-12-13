# What slip is for, and what "finished" means

This is the document that answers *why does this exist* and *when is v1 done*. Everything else in
`docs/` describes a part; this describes the whole. If a change does not serve this page, say so
before making it.

## The merchant

One person behind one counter — a café, a market stall, a barber, a repair shop — who already holds
their own bitcoin and wants to be paid in it without renting a payment processor, opening an account,
or trusting a company with the money. They have a phone or a tablet and a browser. They do not have a
server, an API key, a developer, or a business relationship with anyone in this repo.

## The three sentences

1. **The merchant keeps the money.** slip watches public wallet material and shows a code; the sale
   lands in the merchant's own wallet. slip holds no key and has no send function, so it cannot move,
   freeze, reverse or lose a coin — not by bug, not by breach, not by request.
2. **The record is honest.** A status is only shown when slip observed it. `seen` is never `paid`,
   `submitted` is never `confirmed`, a manual confirmation says it was manual, and a rehearsal says it
   was a rehearsal. A day's books can be closed, printed, exported, backed up and stamped.
3. **Nothing phones home.** No account, no analytics, no cookie, no CDN, no third-party script at
   runtime. The merchant can read the code that handles their keys and see that it does nothing with
   them.

## What v1 means — the definition of done

v1 is done when **a stranger with a wallet and a phone can take a real sale and close the day without
help, and can prove afterwards that the day was not edited.**

That decomposes into five conditions, each testable:

| # | Condition | How it is proven |
|---|---|---|
| 1 | A shopkeeper installs slip and sets up a counter **unaided**, from the in-app guide and manual | `docs/MERCHANT-TRIAL-LTC.md` run by someone outside the project, start to finish |
| 2 | A **funded** sale settles on-chain and over Lightning, with the money arriving in the merchant's own wallet | `scripts/regtest/run-funded-sale.mjs` and `scripts/regtest-ltc/run-funded-sale.mjs` (BTC/LTC regtest), plus one real-wallet sale |
| 3 | The day closes: totals by rail, refunds subtracted, CSV, A4 sheet, camera-scanned proof | `docs/TRIAL-KIT.md` sheet ticked by hand on paper |
| 4 | The day can be **proved** later: local digest, optional OpenTimestamps, customer-kept proof verified | `tests/anchor.test.ts`, `tests/proof.test.ts`, in-app Verify |
| 5 | The merchant can lose the phone and keep the business: encrypted backup restores the books on a new device | `tests/backup.test.ts`, `tests/backup-recovery.test.tsx`, `tests/backup-drill.test.ts` |

Conditions 2, 3 and 5 need a human, a funded wallet or a printer. Nothing in this repo can close them
by itself, and no document should claim they are closed until they are ticked on
[`TRIAL-KIT.md`](TRIAL-KIT.md).

## Deliberately out of scope for v1

- **Custody of any kind.** Not a wallet, not a hosted node, not a "we'll hold it for you" rail.
- **An account, a login, a cloud sync or a dashboard.** Two phones are two tills; a day can be carried
  between them as a file, and that is the end of it.
- **Refunds that send money.** slip writes the ask and records the fact; the merchant sends.
- **Accounting, payroll, inventory or tax filing.** It produces the sheet an accountant reads, not a
  ledger of its own.
- **Price speculation or holding.** A rate is typed or fetched; it is never a position.
- **Multi-tenant anything.** One device, one shop, one set of books.

Deferred beyond v1 (built or planned, not required to call v1 done): Liquid, BCH, DOGE, Cashu,
EVM/stablecoins, own-node REST, NWC, Fedimint cards (built, switched off), 19 further languages, an
iOS App Store build, thermal printing over a real printer, kiosk mode, peer sync.

## The invariant that outranks everything

If a feature cannot be built without either holding a key or claiming something slip did not observe,
it is not built. Both are refusals, not trade-offs — see [`SECURITY.md`](../SECURITY.md) and the
"Guarantees" section of the [README](../README.md).

## How to tell where the project stands

- **What ships, right now:** [`LATEST-UPDATE.md`](../LATEST-UPDATE.md) — generated from the release
  evidence, not typed by hand.
- **What is open, with a "done when":** [`NEXT-TEN.md`](NEXT-TEN.md).
- **What exists per capability and where it lives:** [`FEATURE-MAP.md`](FEATURE-MAP.md).
- **Session history, newest first:** [`SESSION-LOG.md`](SESSION-LOG.md).
