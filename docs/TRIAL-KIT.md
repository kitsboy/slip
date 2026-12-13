# The trial kit — four truths only a human can settle

Everything in this file is something **no automated suite can prove**, and each one is cheap for a
person to check. Do them in this order; each takes minutes and each either passes or produces a
bug report. Fill in the boxes as you go and keep the sheet — an unticked box is information.

Print this page, or keep it open on the phone you are testing with.

---

## 1. A printed QR, scanned by a real phone camera (~5 min)

Why it cannot be automated: the browser suite feeds Chrome a real video stream of a real QR, but the
*decode* is stubbed — no Linux Chromium ships `BarcodeDetector`, so no machine here has ever read a
QR off paper.

1. On the shop laptop: ring up a $5 sale in **Till** and press Charge so the customer copy is on screen.
2. Print the customer copy (or show it at full size).
3. On an Android phone, open slip in the browser → **More → Verify** → Camera.
4. Point it at the printed copy.

- [ ] ARMED — the camera button appears on the phone at all
- [ ] DONE — the field fills itself with `SLIP1|…` and the panel gives a verdict without the customer pasting anything
- [ ] NOT DONE — camera refused, or "this browser cannot read a code" on a phone that can

Record: phone model, browser, what the panel said. A refusal that explains itself is a pass for honesty
and a fail for the feature — note both.

---

## 2. Installing to the home screen (~3 min, Android + iPhone)

1. Open `slip.giveabit.io` in the phone's browser.
2. Android Chrome: menu → **Install app** / **Add to Home screen**. iPhone Safari: Share → **Add to Home Screen**.
3. Launch it from the icon. Add a sale. Lock the phone, unlock, open the icon again.

- [ ] it installs from the icon without a store
- [ ] it opens without browser chrome (no address bar)
- [ ] the sale rung up before locking is still there after unlocking
- [ ] it still opens with the network off (airplane mode) and can ring up a sale

---

## 3. The A4 close on paper (~5 min)

1. **Books → today → Print on A4.**
2. Print on plain A4, no scaling ("Actual size", not "Fit to page").
3. Compare the paper to the screen: same sale count, same net, same refund line.

- [ ] one page, nothing clipped at the right edge
- [ ] totals on paper equal totals on screen
- [ ] the honesty lines survive printing (manual sales still say they were not observed)
- [ ] the barcode/QR on the sheet (if present) is legible at arm's length

Keep the sheet. If a number differs between paper and screen, that is the most serious bug this kit can
find — a closing sheet is the document a merchant hands to someone else.

---

## 4. A stranger's unaided trial (~15 min, one person who has never seen slip)

Give them the phone with slip open on **Till**, and this sentence only: *"Ring up two coffees and take
payment."* Say nothing else. Watch, do not help.

- [ ] they found how to add an item without being told
- [ ] they understood what to do with the QR (or said they did not, out loud)
- [ ] they could tell whether the sale was paid — and were right
- [ ] they could find today's total afterwards
- [ ] nothing they tried made the screen lie about money

Write down every place they hesitated. Hesitation is the finding; a completed sale is not proof the
app explained itself.

---

## What is already proven, so you do not need to re-check it

- The payment path against **real Bitcoin regtest** and **real Litecoin regtest**, including "seen but
  not confirmed is not paid" and "the receipt carries the honesty label" — `node scripts/regtest/run-funded-sale.mjs` and
  `node scripts/regtest-ltc/run-funded-sale.mjs`.
- Camera *plumbing* with a real stream and a stubbed decoder — `node tests/e2e/scan-camera.mjs`.
- Print layout in the DOM at A4 dimensions — `node tests/e2e/print-a4.mjs`.
- Installability manifest and service worker — `node tests/e2e/installable.mjs`.

## What to do with the results

Photograph the A4 sheet and the phone screen; note the phone model and browser. Hand the sheet back
with the boxes ticked. Anything unticked becomes a task, not a bug hunt — the difference between "we do
not know" and "we know it fails" is the whole point of this page.
