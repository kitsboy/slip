# The trial kit — four truths only a human can settle

These are checks to perform, not results. Use test data only. For each check record:

`Date / build / device / browser / mode & network / task / expected / actual words / help given / pass, fail, blocked or not run`

Leave unobserved states blank. Keep sensitive details out of notes. [Glossary](GLOSSARY.md).

## 1. A receipt QR scanned by a real phone

1. Complete a test sale, then **Print receipt**. Use the **proof** code (`SLIP1|…`), not the payment request or a customer web link. You can also display a saved proof in **More → Check a receipt**.
2. In **More → Check a receipt → Scan the receipt**, choose **camera** if offered. Scan the printed proof. Record paper and screen tests separately.
3. Compare the result with [what a match means](PROOF.md). A second phone without the sale should not claim a match.

- [ ] Camera opens and reads the proof without typing.
- [ ] Verdict agrees with the records on the scanning device.

If unavailable or denied, note the message and try pasting the proof. A successful paste isn't a camera pass.

## 2. Installing to the home screen (~3 min, Android + iPhone)

1. Open `slip.giveabit.io` in the phone's browser.
2. Android Chrome: menu → **Install app** / **Add to Home screen**. iPhone Safari: Share → **Add to Home Screen**.
3. Launch it from the icon. Complete a testnet sale in the installed app and note its ID. Lock the phone, unlock, open the icon again.

- [ ] it installs from the icon without a store
- [ ] it opens without browser chrome (no address bar)
- [ ] the sale rung up before locking is still there after unlocking
- [ ] it reopens offline and lets you prepare a cart; reconnect before checking payment

---

## 3. The A4 close on paper (~5 min)

1. **Books → today → Print on A4.**
2. Print on plain A4, no scaling ("Actual size", not "Fit to page").
3. Compare the paper to the screen: same sale count, same net, same refund line.

- [ ] all rows present across the pages, nothing clipped at the right edge
- [ ] totals on paper equal totals on screen
- [ ] the honesty lines survive printing (manual sales still say they were not observed)
- [ ] the barcode/QR on the sheet (if present) is legible at arm's length

Keep the sheet. If a number differs between paper and screen, that is the most serious bug this kit can
find — a closing sheet is the document a merchant hands to someone else.

---

## 4. A stranger's unaided trial (~15 min, one person who has never seen slip)

Run the [Litecoin trial](MERCHANT-TRIAL-LTC.md) from a blank phone, not a preconfigured till.

- [ ] Participant compared the first receiving address without coaching.
- [ ] They distinguished an unpaid request from a confirmed test payment.
- [ ] Receipt, wallet and Books agree; the day was confirmed closed and printed on paper.
- [ ] Both downloads were found; the encrypted file passed **Test my backup — no changes**.

Optional recovery drill: on an empty spare profile, [restore the file](MERCHANT_GUIDE.md#5-back-up-and-actually-keep-the-file) and compare the last sale and totals. Don't sell from the spare. A file test alone is not a restore.

## Automated checks to consult separately

- The payment path against **real Bitcoin regtest** and **real Litecoin regtest**, including "seen but
  not confirmed is not paid" and "the receipt carries the honesty label" — `node scripts/regtest/run-funded-sale.mjs` and
  `node scripts/regtest-ltc/run-funded-sale.mjs`.
- Camera *plumbing* with a real stream and a stubbed decoder — `node tests/e2e/scan-camera.mjs`.
- Print layout in the DOM at A4 dimensions — `node tests/e2e/print-a4.mjs`.
- Installability manifest and service worker — `node tests/e2e/installable.mjs`.

## What to do with the results

Report where the participant paused, what they expected and what happened. Record any coaching.
A PDF, simulated payment or assisted setup must not be reported as an unaided paper close.
Keep original receipts and photos private; share only redacted evidence with permission.
