# Lightning verify-link coverage (LUD-21)

slip cannot trust an invoice to mean "paid". When the wallet that issued the invoice also offers a
**verify URL** (LNURL spec LUD-21), slip asks that wallet. When there is no verify URL, or the
link does not answer, slip says so on the till and the sale can only be marked by hand.

## What slip does with a verify link

1. **Reads `verify` from the LNURL-pay invoice response.** An absolute `https://` URL is kept.
   A relative path (or protocol-relative URL) is resolved against the callback URL, per the spec.
   Anything that resolves to non-https is refused — the whole response fails with
   "the lightning service offered a verify link that is not https".
2. **Probes it once before showing the QR** (`probeVerify` in `src/core/providers/lnurl.ts`).
   A valid answer is JSON with a string `status` and a boolean `settled`. If the link 404s,
   returns HTML, answers `{status:'ERROR'}`, or repeats a malformed body, the till shows the
   invoice with a warning: *"this wallet's verify link did not answer … check the payment in your
   wallet; slip cannot auto-confirm this sale."* It does not show "waiting" for a link that will
   never settle.
3. **Polls every 5 seconds** while the invoice is on screen. Only `settled: true` marks it
   settled. Two consecutive network failures stop the polling and flip the card to the
   check-it-by-eye wording.
4. **No `verify` field at all** → "No verify URL from this wallet: mark the sale by eye, and the
   receipt will say it was manual."

The invoice is still shown when the link is missing or broken: the customer can pay, and the
merchant marks the sale by eye. slip never converts an unverified invoice into a "paid" line.

## Observed coverage

Coverage belongs to the wallet that serves the Lightning address, not to slip. This table records
only runs a person actually did against slip. **Rows without a date have not been measured — a
blank is not a "no".** Do not cite a row as working without the date and response.

| Wallet / service | Verify link offered | probeVerify result | Checked on | Notes |
| --- | --- | --- | --- | --- |
| slip test fixture (pending) | yes | ready | CI (`tests/lnurl.test.ts`) | `{status:'OK', settled:false}` then `true` |
| slip test fixture (broken link) | yes | broken | CI (`tests/lnurl.test.ts`) | 404 and `{status:'ERROR'}` both caught before payment |
| Alby | — | — | — | not measured |
| Phoenix | — | — | — | not measured |
| Blink | — | — | — | not measured |
| Wallet of Satoshi | — | — | — | not measured |
| Zeus | — | — | — | not measured |
| Breez | — | — | — | not measured |
| LNbits LNURL-pay | — | — | — | not measured (needs a real merchant instance test) |
| BTCPay Server Lightning address | — | — | — | not measured |

## How to add a row (10 minutes)

1. On a phone or desktop, open slip → **Sell → Lightning**.
2. Enter your Lightning address from the wallet being measured and a small amount.
3. Tap **Request invoice**.
4. On the invoice card, read the line under the status:
   - *"Waiting. slip asks the wallet every 5 seconds…"* → the link answered the probe (ready).
   - *"No verify URL from this wallet…"* → the wallet did not offer one.
   - *"this wallet's verify link did not answer (…)"* → offered but broken; copy the reason.
5. Optional: open the verify URL the wallet returned in a browser and paste its JSON in Notes.
6. Pay the invoice from a second wallet and watch the card flip to **Settled**. If it does not
   flip within a minute while the receiving wallet shows paid, record that as a failure with the
   time.
7. Fill the row above with the date and what you saw. Never fill it from documentation claims —
   only from the till.

## Limits

- slip only learns what the wallet answers. A wallet that answers `settled: true` without
  checking its own books is beyond slip's reach.
- Overpaid or underpaid amounts are still judged against the invoice amount slip asked for, and
  underpayment wording comes from the chain check, not the verify link.
- A verify link does not prove the sender's identity and never does.
