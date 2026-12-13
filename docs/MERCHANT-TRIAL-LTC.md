# The Litecoin trial — a stranger's hands

Everything slip knows about itself was measured by the person who built it. This is the script for the
first trial where the hands are somebody else's, and the answer we want is not "it worked" but the list
of moments a shopkeeper hesitated.

Scope: **Litecoin and Litecoin testnet only.** Nothing here touches Bitcoin, Silent Payments, Fedimint
or Lightning — Litecoin has no Lightning in slip, and the trial must not blur that.

## Prepare without touching the participant's phone

Use a fresh browser profile, not the shop's books. Prepare a receiving **Litecoin testnet** wallet
that can show its public account code and first address (0/0), and a **separate funded testnet
payer** with enough for the fee. Have a printer ready. No real coins. Never use an example address
from a document. If funding or printing is unavailable, mark that part **blocked**.

## The unaided run

Give the participant <https://slip.giveabit.io> and this task: “Set up a shop for Litecoin testnet,
sell me a coffee, give me a receipt and close the day on paper.” Agree a coffee price in shop
currency and a practice rate per whole LTC. Let them use the in-app help. Don't read them the
checklist. Stop for a secret, wrong network or address mismatch. Log any help as **assisted**.

| Observer only | What counts |
|---|---|
| Setup | Starts from a blank phone, selects **Litecoin testnet (test)** and compares the complete 0/0 address with the receiving wallet before saving and finishing. |
| Sale | **Sell** shows the intended price and rate. **Charge** produces the request. Check the payer's network, address and amount before approving. |
| Before sending | Say “I've paid” without sending. The participant checks rather than marking paid, handing over goods or requesting a second payment. |
| Funded step | Pay the displayed request once from the test payer. Record only states actually seen. A fast confirmation can skip a visible pending state. A manual mark, demo or rehearsal doesn't count. |
| Receipt | Compare the confirmed payment in the receiving wallet with the till and **Books**. Use **Print receipt**. Check the [receipt proof](PROOF.md) separately from the payment QR. |
| Close | Reconcile the LTC total, download the CSV and encrypted backup, confirm the close and **Print on A4**. Compare paper to Books. See [day close](MERCHANT_GUIDE.md#3j-close-the-day) after the run. |

If checks stall, keep the original sale open and compare the wallet before retrying **Check now**.
Never send again to force a result. A PDF tests layout, not paper. A funded testnet run doesn't
prove mainnet or Lightning. Record questions verbatim and pauses longer than three seconds.

## What the rehearsal already found (2026-11-10, before a human was involved)

Run on a real browser against the shipped build, with a **Litecoin testnet** key and a price source
pointed at a dead address:

- The wizard derived `my6RhGaMEf8v9yyQKqiuUYniJLfyU4gzqe` — a correct Litecoin testnet address, `m…`,
  version byte 0x6f — from a testnet key, first try.
- The **failure block appeared on a real Litecoin shop** and read as designed: what happened, what is
  safe ("Nothing was taken. A rate is only a number for the receipt"), what to do.
- **Bug found and fixed:** it said *"slip does not know what a Bitcoin is worth"* on a Litecoin till.
  The block now takes the chain from the wallet; a test pins it (`tests/failure.test.tsx`).
- **Bug found and fixed:** the last setup button used `disabled`, so a blocked shopkeeper could not
  focus it and never learned why it was blocked. It now keeps focus and says which tick is missing
  (D-83).
- **Not yet proven:** a real phone, a real camera scan, and a real Litecoin payment seen by the
  till's own engine. Those need the trial itself.

## After the trial

Use the [trial kit](TRIAL-KIT.md). Attach redacted notes to [NEXT-TEN §1.3](NEXT-TEN.md) only after a run.
Keep assisted attempts, simulated results and hardware blockers separate. No public wallet codes,
addresses, QR images, PINs, passphrases or customer records in shared notes.
