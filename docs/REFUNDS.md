# Refunds

slip is watch-only. It holds no keys, has no server, and can never send funds. A refund therefore
has two halves that happen in two places: **slip records it; your wallet sends it.** Every screen
and every sentence in the app keeps those apart on purpose.

## Record a refund once

1. **Books → choose the date → find the completed sale → refund**. Check the original receipt, wallet and earlier refunds. A [receipt match](PROOF.md) alone doesn't prove payment. If unsure, stop.
2. **Amount to refund** starts at the unrecorded balance. Enter a positive whole number in the smallest coin units (BTC sats or LTC litoshis), not shop currency or decimal coins. The form caps records at the original ask minus prior records. Check actual receipts separately, especially for manual sales. Extra money received is a separate note.
3. For an on-chain return, ask the customer for a fresh address on the right network. Verify it with them. Never assume the sending address is theirs. The optional **copy link** prepares a wallet request; it sends nothing.
4. **Partial refund?** The full-balance link disappears when the amount differs. Enter the agreed amount directly in your wallet instead. For any payment, verify the coin, network, destination and amount on the wallet screen before approving once.
5. Check the outgoing wallet entry or cash handover. In slip choose **How it went back**, add a reference and reason, then **record refund**. A write-off means nothing was sent. Check the refunded amount and net in Books and refresh the day's report and backup.

## If interrupted

**Don't send again.** Compare wallet history, cash notes and Books first. If money went back but the
record is missing, record only the missing amount. If the record exists but payment is uncertain,
keep the reference and resolve the discrepancy before closing. A save warning? Keep the tab open and
follow [saving safely](MERCHANT_GUIDE.md#saving-safely). slip cannot confirm outgoing transfers.

[Glossary](GLOSSARY.md) · [Back to the merchant guide](MERCHANT_GUIDE.md)

The following helper API describes core logic, not screen labels. The Books form uses
`src/core/refunds.ts` for recording and `src/core/refund.ts` for the optional request.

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
