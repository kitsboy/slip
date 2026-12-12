# Refunds

slip is watch-only. It holds no keys, has no server, and can never send funds. A refund therefore
has two halves that happen in two places: **slip records it; your wallet sends it.** Every screen
and every sentence in the app keeps those apart on purpose.

## The flow, for a merchant

1. **The sale is paid.** slip watched your address and saw the money arrive, or you marked the sale
   paid by hand. Either way the sale is in Books.
2. **Find the sale in Books.** slip works out the refund state from what it recorded — nothing yet,
   part of it, or all of it — and shows the amount still outstanding.
3. **Ask the customer where to return the money.** slip has no customer record and will not invent
   an address. Until you type one it can show the amount and the reference, but it builds no
   wallet link.
4. **slip builds the instruction.** The amount in atoms, the coin, a short memo (`refund S-0007`),
   and a BIP-21 link — `bitcoin:…?amount=…&label=…` or `litecoin:…` — carrying that amount and
   memo. This is the whole of what slip contributes to the payment.
5. **Open the link in your own wallet app.** Check the address and the amount on the wallet's own
   screen, then approve. The wallet signs and broadcasts. slip cannot sign, cannot broadcast, and
   does not watch for outgoing transactions — it will not see this payment.
6. **Record the refund in slip.** Enter the amount, how it went back (on-chain, Lightning, cash out
   of the drawer, or written off), a reference (txid or name) and a reason. slip caps the record at
   what was actually received and prints the new state.

## What slip can and cannot prove

**slip can prove, from its own records:** which address and amount a sale named; what the explorer
reported arriving at that address; every refund the merchant recorded, with its method, reference,
reason and time; and, when the day was anchored, which day digest the record belongs to.

**slip cannot prove:** that money left the wallet, where it went, that the address typed at the
counter belonged to the customer, or that a refund transaction exists. It has no keys and no view
of outgoing payments. A recorded refund is the merchant's statement, backed by the books — not a
chain observation.

## The wording of every status

The core module returns these as data (`label` and `detail`), so the UI prints them verbatim.

| State | Heading | Sentence |
| --- | --- | --- |
| `owed` | **Refund owed** | `Nothing recorded yet — 12,000 sats still to refund.` |
| `partly-recorded` | **Refund partly recorded** | `30,000 sats of 120,000 sats recorded — 90,000 sats still to refund.` |
| `fully-recorded` | **Refund fully recorded** | `All 120,000 sats of this sale is recorded as refunded. slip did not move any money.` |
| `over-refund-refused` | **Over-refund refused** | `Nothing new was recorded — 30,000 sats of 120,000 sats stays on the books.` plus the refusal: `Refused: 130,000 sats is more than the 120,000 sats received on this sale. 120,000 sats can still be recorded.` |
| `not-payable` | **Not refundable** | `This sale was not paid (awaiting), so there is nothing to refund.` |

A Litecoin sale prints the same sentences in LTC — `0.0012 LTC`, never "sats", because no Litecoin
merchant or customer says sats. A manual sale carries one extra line wherever the request is shown:
`Marked paid by merchant — not observed by slip`.

## The honest limit

**slip records; the wallet sends.** No screen may imply money left. Nothing in this layer says a
refund was "sent", "paid back", or performed by slip, because slip performed none of it — and a shop
that cannot tell a record from a payment has a story it cannot prove at audit.

Refunds are capped at what was received, never trimmed to fit and never rounded. An over-refund is
refused with the received amount in the message, and a zero refund is refused outright: a wallet
link asking for zero is not a refund.

## For developers

`src/core/refund.ts` is pure — no storage, no network, no clock.

- `refundRequest(sale, settings, destination?)` — the instruction. Throws on an unpaid sale, a sale
  with nothing received, or one already fully recorded. Without `destination` it returns
  `uri: null` and a `uriNote` saying why; it never fabricates an address. A destination on the
  other chain is refused.
- `applyRefund(sale, atoms, opts?)` — a new `SaleRow` with the refund folded in, capped by refusal
  at the amount received (`opts.receivedAtoms` may lower the ceiling after a fresh wallet check,
  never raise it). Never mutates the row it is given.
- `refundStatus(sale, attemptAtoms?)` — the state, heading, sentence and tone. An amount above the
  ceiling yields `over-refund-refused` without changing anything, so a UI can warn before saving.
- Helpers: `isPaidSale`, `receivedAtomsOf`, `refundBaseAtoms`, `remainingAtoms`, `refundableAtoms`.
