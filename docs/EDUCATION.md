# Education pack — slip

_Generated from `src/manual/entries.ts` and `src/core/explain.ts`. Regenerate with `npm run docs:education`; `npm run docs:audit` fails if a card is missing here._

## The four lessons (14 minutes total)

| # | Lesson | Minutes | Cards used |
|---|---|---|---|
| 1 | What slip is (and is not) | 3 | wallets, demo-link, explainer, glossary |
| 2 | Take a sale, honestly | 4 | till, lightning, livetest |
| 3 | Close the day and keep proof | 4 | history, anchor, verify, letter |
| 4 | Hand it over and keep it safe | 3 | pair, backup, assist, selftest |

## Lesson 1 — What slip is (and is not) (3 min)

**Say:**
- slip is a Give A Bit till. No sign-up. Your own wallet receives the money.
- A public wallet code lets slip make receiving addresses. Keep it private: it can reveal sales.
- If anything ever asks for a seed phrase, it is not slip.

**Show:**
- `wallets` — Your wallets: Check that the first sale will go to the right account.
- `demo-link` — The demo shop: A pretend café so a stranger can take a sale before owning a wallet.
- `explainer` — The customer page: One plain page for a customer who has never used bitcoin.
- `glossary` — The words, in English: Every term on the till has a plain meaning, and the exact name for whoever wants it.

**Check before moving on:**
- [ ] They can say where the money lands.
- [ ] They know slip cannot refund or move funds.

## Lesson 2 — Take a sale, honestly (4 min)

**Say:**
- Seen means the payment is still in the queue. Paid means it is inside a block.
- For an on-chain payment, check both the amount and the confirmation. Never rely on a customer screenshot.
- A manual confirmation records your word, not a network check.

**Show:**
- `till` — Take a payment: Avoid charging twice when the customer says they paid but the payment is not showing.
- `lightning` — Lightning payments: Coffee-sized sales belong on Lightning, and they can still land in your own wallet.
- `livetest` — Live test: signet or real Lightning: Check a fresh payment without risking a customer’s money.

**Check before moving on:**
- [ ] They can explain seen vs paid without notes.
- [ ] They know the exact-amount warning matters.

## Lesson 3 — Close the day and keep proof (4 min)

**Say:**
- The day close counts completed sales only, split by how the money arrived.
- A digest is a fingerprint of your books. Sending it for a timestamp is not yet proof.
- A receipt proof is a record the customer keeps; you can check one in seconds.

**Show:**
- `history` — History and the day close: The sheet your accountant asks for, produced from the sales you actually took.
- `anchor` — Day book and proof: Check for changes without sharing the full list of sales.
- `verify` — Check a receipt: Check what was recorded when a customer returns.
- `letter` — Weekly letter: A week of takings written as sentences you can print and keep.

**Check before moving on:**
- [ ] They can read a day close aloud.
- [ ] They know stamped is not the same as confirmed.

## Lesson 4 — Hand it over and keep it safe (3 min)

**Say:**
- A handover note tells the next person what is in flight.
- Test your encrypted backup before you need it. It cannot restore the wallet that spends your coins.
- Use Assistance to choose how much help appears on screen.

**Show:**
- `pair` — Pair another device: Move a counter without typing its public details again.
- `backup` — Backups: Keep your books if this device is lost or cleared.
- `assist` — Assistance switches: Keep the counter simple and reveal extra tools when needed.
- `selftest` — Prove it works: Check that the copy of slip on this device still does its arithmetic correctly.

**Check before moving on:**
- [ ] They can hand over and read the note.
- [ ] They know where backups live and what is inside.

## Every card, in its own words

### The words, in English  `glossary`

Every term on the till has a plain meaning, and the exact name for whoever wants it.

**Say:** Look up a word from the till before deciding what to do.

**Tap:** Learn → Plain words → Search

1. Type the word in Search under Plain words.
1. Read its everyday meaning.
1. Use Exact term to look it up in your wallet’s help.

**Limit:** Definitions cannot tell you whether a customer paid.

### Your wallets  `wallets`

Check that the first sale will go to the right account.

**Say:** Give slip a public code so it can show customers where to pay without being able to spend your money.

**Tap:** Setup → Add a wallet

1. In your wallet, copy the account’s extended public key, not a single address. Never enter recovery words or a private key.
1. Name the counter, match Network and Script to your wallet’s network and address type, then paste the code.
1. Compare every character of 0/0 with the first receiving address for that account, not the next unused one.
1. Mismatch? Stop. Recheck the account, network and address type. Only if identical, tap They match, then Save counter.

**Limit:** A wallet is unusable until you confirm address 0/0 yourself — slip will not do it for you.

### Take a payment  `till`

Avoid charging twice when the customer says they paid but the payment is not showing.

**Say:** Show the sale code once and wait for a confirmed payment before handing over the goods.

**Tap:** Sell → Till

1. For a real first sale, leave the demo and turn off rehearsal in Setup → Settings → Assistance. Save settings.
1. Check source and age. Tap Refresh if needed. Automatic quotes expire after three minutes. Choose your checked wallet. Check the rate: the price of one whole BTC or LTC in your shop currency, not the sale price.
1. Tap items or enter Custom amount. It adds to any items already selected. Recent chips add things you sold before in one tap. Or tap Keypad: big keys, a Clear chip once you have typed, Backspace deletes, and Enter adds the amount. On a keyboard, press / to jump to item search. Check the total, then tap Charge.
1. At Pay exactly, have the customer scan with their wallet and check the coin and amount. Keep the sale open.
1. Seen on its way means wait. Check the receipt for Paid — seen on chain, then tap Next sale. In Chrome or Edge on a desktop, Print on thermal sends the receipt straight to a USB printer; after you pick the printer once, it remembers it until this tab closes.
1. Still waiting, offline, expired or underpaid? Reconnect and compare the address and amount in your own wallet. Check Books → Day close checklist before asking for another payment.

**Limit:** I have the money (manual) records your decision, not a network check. Never use it to clear a delay or a short payment.

### Lightning payments  `lightning`

Coffee-sized sales belong on Lightning, and they can still land in your own wallet.

**Say:** Ask your Lightning wallet for a payment code and wait for it to confirm the money arrived.

**Tap:** Sell → Lightning

1. Enter your Lightning address, such as name@wallet.example.
1. Enter the sale amount and check the rate per 1 BTC, then tap Request invoice.
1. Show the QR and keep the screen open until it says Settled.
1. If the wallet offers a verify link, slip tests it before showing the QR — a link that does not answer is flagged straight away.
1. No verify URL? Check the matching invoice in your own wallet before handing anything over.

**Limit:** Without a verify link — or when the offered link does not answer — slip cannot check settlement. An invoice alone is not a payment.

### Rent and standing requests  `requests`

Money that arrives on a schedule still needs a due date and an address.

**Say:** Save a regular bill and show a payment code each time it comes due.

**Tap:** Money in → New standing request

1. Enter a name, wallet, amount and schedule, then tap add request.
1. When due, check the rate and tap show request QR.
1. Check your wallet before tapping mark paid to update the schedule.

**Limit:** Mark paid updates the reminder; it does not collect money or verify a transfer.

### History and the day close  `history`

The sheet your accountant asks for, produced from the sales you actually took.

**Say:** Check each coin separately, save the day’s records and close only when every sale is accounted for.

**Tap:** Books → History & day close

1. Pick the Day. Check each unresolved payment against your wallet in the Day close checklist.
1. Cancel unpaid sale only if nothing arrived. Accept as manually paid counts the full price, even for a partial payment.
1. For a refund, find the sale, return the money yourself, then record refund. Check totals after refunds for each coin separately.
1. Tick the totals review, download the current CSV and check the file. Use Back up now and verify the encrypted download too.
1. Confirm the backup in the checklist, then tap Confirm day closed. Later changes can reopen the day.
1. For a longer report set From and To, or tap Yesterday / This month / Last month / This year → Download this range, Summary CSV, or Range summary for a per-month table. Save thermal summary makes a small till-roll version of the day close for a USB printer; it says it is not a receipt. For other tills use Hand this day to another phone → Adopt a day file on the master phone; pick several files from the same day and they merge in one go. Counted a day and want to keep it untouched? Tap Lock this day. A locked day refuses refunds until you unlock it — with your till PIN if you set one. To freeze every earlier day with sales at once, tap Lock every earlier day. Save mid-day X report makes a small till-roll sheet of the day so far for a mid-shift count; it is headed not a receipt. It is a curtain, not a vault: good against a rushed tap, not against someone who knows their way around a browser. Refund forms have reason chips (Wrong order, Damaged, Goodwill, Changed mind) to fill the note in one tap. At the bottom of Books, Recent changes on this device lists refunds, locked days, backups, restores, merges and settings saves — a local memory aid, not tamper-proof evidence — and Download activity as CSV gives your accountant the same list. Cash float desk records an opening float, expected cash and counted cash for the day and tells you the difference; it is a note on this device and never counts coins for you. Every sale row has reprint, which saves a thermal copy headed REPRINT — COPY with the same figures, plus blank tip and total lines for a customer copy.

**Limit:** Only completed sales count as takings; a manual line is stated separately from an observed one.

### Check a receipt  `verify`

Check what was recorded when a customer returns.

**Say:** Compare the receipt text with the sale saved on this device.

**Tap:** More → Check a receipt

1. Copy the text under the receipt QR, or scan it with your phone.
1. Paste it into Receipt text and tap check receipt.
1. No match? Check the text and try the device that took the sale.

**Limit:** A proof is a record, not a signature: it cannot prove who wrote it, only what was recorded.

### Day book and proof  `anchor`

Check for changes without sharing the full list of sales.

**Say:** Save a fingerprint of the day’s sales so you can check later whether they changed.

**Tap:** Books → Day book & proof

1. Choose a day with completed sales.
1. Tap stamp with a calendar to send the fingerprint to a public service.
1. Later, tap re-hash my books to compare the current records with the saved fingerprint.

**Limit:** Submitted is not confirmed, and a match cannot prove each customer paid.

### Watchlist  `watchlist`

A supplier or a landlord, watched without being touched.

**Say:** You can keep an eye on an address that is not yours — a supplier’s, a landlord’s — without having any power over its money.

**Tap:** More → Show the technical tools if hidden → Watchlist

1. Enter the name, address and network.
1. Tap add to watchlist, then check.
1. Read the balance and time together. Check again if the reading is old.

**Limit:** A watched address can never be spent from: there is no key here.

### Pair another device  `pair`

Move a counter without typing its public details again.

**Say:** Copy a wallet’s public details to another device without copying its sales.

**Tap:** More → Show the technical tools if hidden → Pairing

1. Select the wallet under Show a code for. Share the code only with the intended device.
1. On that device paste the code, tap read code and check the network and wallet.
1. Tap import (unchecked). In Setup, compare 0/0 with your own wallet before confirming.

**Limit:** An imported wallet arrives UNCHECKED: that device must confirm address 0/0 before taking money.

### Silent Payments  `silentpay`

A private receive address your customer’s wallet can pay to a fresh one-time address.

**Say:** A compatible wallet can pay your reusable code without showing the same receiving address each time.

**Tap:** More → Show the technical tools if hidden → Silent Payments

1. Paste your public silent payment address, never a scan key.
1. Enter the amount and rate, then tap show payment QR.
1. Check your receiving wallet for the full payment before tapping record as paid (manual).

**Limit:** slip cannot watch an sp1 address: detection needs your scan key, which slip will never hold.

### The demo shop  `demo-link`

A pretend café so a stranger can take a sale before owning a wallet.

**Say:** Practise a sale with pretend money without changing your real books.

**Tap:** Learn → Manual → open the demo shop

1. Open the Manual and press “open the demo shop”.
1. Take a sale: it becomes paid on its own after a few seconds, because the explorer is simulated.
1. Try the Lightning card too: the address is pre-filled and settles in about four seconds.
1. Press exit demo when you are done. Your real books are untouched — the demo has its own drawer.

**Limit:** Market prices come from public feeds. Demo history and payments are simulated. Never pay a demo code.

### Find a sale  `findsale`

Match a receipt even if the customer lost the invoice number.

**Say:** If someone comes back and you cannot remember which sale it was, type whatever you do remember and the day’s list narrows to it.

**Tap:** Books → Find a sale

1. Choose the sale’s Day in Books.
1. Under Find a sale, try the invoice ID, time, amount or last characters of the address.
1. Compare the matching rows. The totals still cover the whole day.

**Limit:** It searches this device’s books only — another till’s sales are not here.

### Quiet clock mode  `wallclock`

Between customers, the till should look like a shop, not a spreadsheet.

**Say:** See the time and last sale at a glance between customers.

**Tap:** More → Show the technical tools if hidden → Quiet clock mode

1. In Setup → Settings → Assistance enable Quiet clock mode and tap Save settings.
1. Open More and reveal the technical tools if hidden. The clock uses UTC, not local time.
1. Return to Sell for the next customer.

**Limit:** Use Books for totals by coin and refunds, not the clock display.

### Live test: signet or real Lightning  `livetest`

Check a fresh payment without risking a customer’s money.

**Say:** Use signet practice coins to check for a new payment without spending real bitcoin.

**Tap:** More → Show the technical tools if hidden → Live test

1. In Setup → Settings → Assistance enable the live test and tap Save settings.
1. In More, show the technical tools. Choose signet and enter your own signet address.
1. Request the testnet invoice. Wait for the starting balance check before sending 10,000 test sats from a signet wallet.
1. Keep this tab open until it reports a new confirmed increase. Old payments do not count.

**Limit:** Lightning requests 10,000 real sats, not 100. Check the invoice amount and never use Lightning for practice.

### Weekly letter  `letter`

A week of takings written as sentences you can print and keep.

**Say:** Print a short summary of sales and refunds for the week.

**Tap:** Books → Weekly letter

1. In Setup → Settings → Assistance enable Weekly letter and tap Save settings.
1. Open Books and read the Weekly letter.
1. Tap print the letter for a paper copy.

**Limit:** Nothing is emailed: there is no server to email from.

### The customer page  `explainer`

One plain page for a customer who has never used bitcoin.

**Say:** Give customers a code that explains how to pay without asking them for money.

**Tap:** Learn → Manual → Print the sheet

1. Open the customer sheet by tapping its QR in the manual.
1. Choose Print the sheet. Test the printed code with another phone before displaying it.
1. For payment, show the separate code from Sell.

**Limit:** It explains; it does not take a payment. The payment QR is on the till.

### Assistance switches  `assist`

Keep the counter simple and reveal extra tools when needed.

**Say:** Choose which tips and tools appear, and turn off rehearsal before a real sale.

**Tap:** Setup → Settings → Assistance

1. Open Assistance and choose the switches you need.
1. Enable Show technical names to reveal hidden tools in More.
1. Tap Save settings. Before selling, check that Rehearsal mode is off.

**Limit:** Rehearsal can display a real payment QR. Do not pay it: slip will not watch or record that sale.

### Prove it works  `selftest`

Check that the copy of slip on this device still does its arithmetic correctly.

**Say:** Check that slip gives the expected answers to sample problems on this device.

**Tap:** More → Show the technical tools if hidden → Prove it works

1. Tap run the check.
1. Look for a pass on each check.
1. If one fails, stop taking payments on this device until you understand why.

**Limit:** Passing examples cannot certify the whole app or your wallet setup.

### This manual  `manual`

Find the next tap without leaving the app.

**Say:** Search for a task, follow the taps under Where to go and check the limit before you start.

**Tap:** Learn → Manual

1. Search for a button name or describe the problem.
1. Follow Where to go, then the numbered steps.
1. Read Limit before you act. Open Video script for a spoken explanation.

**Limit:** Search finds instructions, not your transactions. Use Books → Find a sale for those.

### Backups  `backup`

Keep your books if this device is lost or cleared.

**Say:** Save a locked copy of the shop’s records somewhere other than this phone.

**Tap:** Setup → Backups & staff record

1. Choose a passphrase and keep it separate from the file. Tap Export encrypted backup.
1. Check that the .slip file downloaded. Keep an off-device copy.
1. Look at the storage note. It shows how much space this browser uses and how many wallets are set up here. Tap Ask the browser to keep my books so it will not clear your records for space if it can help it.
1. Choose the file, enter the same passphrase and tap Test my backup — no changes.
1. To restore, first back up the destination. Check the preview, confirm replacement twice, then verify the restored records.

**Limit:** No server copy or passphrase reset. This file cannot recover your coins. A failed restore may replace only some records.

### Till lock  `lock`

A PIN that keeps a passer-by out of the day’s takings when the phone is left on the counter.

**Say:** Ask for a PIN whenever the till opens or locks after a quiet spell.

**Tap:** Setup → Settings → Till lock

1. Enter the same 4–8 digit PIN twice and tap Set the PIN.
1. Choose the idle time under Lock the till.
1. Tap Lock now and unlock with the PIN. Keep the PIN safe.

**Limit:** No PIN reset. Restoring a backup can restore the same lock, not reveal the forgotten PIN.

### A payment above the ask  `overpaid`

What slip says when more money arrives than the sale asked for — and what it does not do.

**Say:** When slip flags an overpayment, only the price you asked for counts towards sales.

**Tap:** Sell → Receipt → Books

1. The receipt says how much arrived and by how much it exceeded the ask.
1. Books marks the row "over by …", and the printed day close names it in one line.
1. Check with the customer; refund from your own wallet if it was a mistake.

**Limit:** The sale still counts at the amount asked for, never at the excess — the extra is named, not added to the day’s totals. slip cannot send anything back.

### Settings  `settings`

The shop’s name, currency, tax, explorer and rate source in one place.

**Say:** Choose your shop name, currency and tax rate before entering the first price.

**Tap:** Setup → Settings

1. Enter your shop details, currency and tax rate.
1. Turn on Fetch the rate for me. Leave the URL empty for public prices. Pick your shop currency from the 20 live ones. Recheck menu prices after switching.
1. Tap Save settings, then check the currency on Sell.
1. Own a thermal printer? Under Print on payment, open Test a thermal printer. Pick the paper — 24 columns for a small slip, 32 for 58 mm, 48 for 80 mm — tick Two copies if you want a second one headed COPY, then read the preview. Tap Save test slip for a file, or send it over USB in Chrome or Edge on a desktop. The slip says TEST SLIP — no sale. The same paper and copy choices apply when you tap Print on thermal on a real receipt. Tick Kick the cash drawer to send the drawer-open pulse after each thermal receipt (only if your drawer is plugged into the printer). Tick Print paid sales on USB by itself to send a paid sale straight to the remembered printer with no tap — it never fires for a rehearsal sale, and only in a browser that can reach USB printers. In Backups, the newest seven encrypted copies you make stay on this device and can be downloaded again with the passphrase; a wiped phone loses them too. Under Menu table you can export your item list as CSV, edit it in a spreadsheet, and paste it back to replace the menu — tick Add to the existing menu to keep the old items — bad rows are named by line number and nothing is imported until every row reads cleanly. Tick up to eight items in the same place to pin them as Favourites at the top of Sell. Tax is already included in my prices switches inclusive pricing on. The Page picker sends WPC1252, CP437 or CP850 to the printer and the test slip prints the same page. In the role box at the top, Switch to cashier mode closes Settings and day closing for a busy hand while selling and refunds keep working; leaving needs the owner PIN if you set one. It is a tab session flag, not an account. Under Saved encrypted copies on this device, Use to restore loads an old encrypted snapshot straight into the restore check without downloading it first. Above Shop name you can add a small shop logo (PNG, JPEG or WebP under 28 KB): it prints in black at the top of thermal slips and A4 day sheets. Tick Remind me at day close if no backup was made in 24 h to see a Note in the Day close checklist when the newest encrypted backup on this device is over a day old. Open Paper, shop extras and settings file for one-tap printing: a price list, shelf labels, an open/closed shop sign, a Pay here standee, paper ten-stamp cards (a paper card, not an account), and an alignment test sheet for the thermal printer. Save settings file writes shop settings only — no keys, PIN, books or shift log; Load a settings file cleans the file before applying it. On a browser that offers Bluetooth printers, Send test slip over Bluetooth picks one and prints the test slip. A network printer on port 9100 can be reached with the optional helper in scripts/print-bridge.mjs using a token; slip itself never talks to the internet printer.

**Limit:** An empty rate endpoint does not turn off automatic prices. Use Fetch the rate for me to choose.

### Old days on this device  `archive`

Keep the books fast when a year of sales is sitting in the browser.

**Say:** Pack old days into one locked file you keep, then take those days off this phone.

**Tap:** Setup → Backups & staff record → Old days on this device

1. Pick the date to keep from — everything before that date is packed.
1. Enter a passphrase and tap Save archive file. Keep the .sliparchive file and the passphrase somewhere else.
1. Only after the file is saved does “Trim archived days from this device” unlock. Tap it to take those days off this phone.
1. To bring days back, choose the .sliparchive file, enter the same passphrase and tap Restore archive.

**Limit:** No server copy and no passphrase reset. A trimmed day lives only in the archive file — lose it and that day is gone from this device.

## Figures worth explaining on camera

| Figure | One sentence |
|---|---|
| The rate you entered | How many of your currency one whole bitcoin is worth right now. Every price on the till is worked out from this one number. slip can fetch it for you, but it will never quietly use an old one: automatic quotes expire after three minutes. |
| The amount to ask for | The price in satoshis, rounded up so you are never short by a fraction of a coin. Rounding up by less than a satoshi is not a fee slip takes — slip takes nothing. |
| Satoshis | The smallest unit of bitcoin: one hundred million of them make one bitcoin. A sat is money; treat the number with the same care as a bank balance. |
| Payment status | Seen means the money is in the queue. Paid means it is inside a block and cannot be taken back easily. Only a mined payment becomes a receipt. slip will not call a queued payment paid. |
| The day digest | A fingerprint of every completed sale today. If one number in the books changed, the fingerprint would not match. It proves the books have not changed since it was made — not who made them. |
| How the money arrived | On-chain is a normal bitcoin payment. Lightning is the instant one. Manual means a human confirmed it. A manual line is a person’s word, and the day close always says how much of the day was manual. |
| Address number | Each sale gets its own numbered address, so two customers can never pay the same place by accident. An address is used once. Paying a finished sale’s address again cannot be matched to a new sale. |
| The address | Where the money goes. It belongs to your wallet, not to slip — slip only watches it. Compare the first and last few characters if you copy it by hand. |
| The receipt proof | A short line of text naming the sale, the address, the amount and the time. Anyone can keep it and check it later. It is a record, not a signature: slip holds no key that could sign one. |
| Refund | A note that you gave money back, with the method and a reference. slip cannot send money anywhere. The refund records what you did, not what slip did. |
| Net | What you took after refunds are subtracted. Only completed sales count. Abandoned or expired sales are not takings. |

## Claims we can safely make

- “No slip account or spending keys. Online checks use outside services.”
- “Seen is not paid. Check your own wallet if you are unsure.”
- “The money goes to your wallet, not to slip.”
- “Stamped means the digest was submitted — the Bitcoin attestation arrives later.”
- “A manual line is a human's word, and the day close says how much of it was manual.”

## Claims we must never make

- That slip holds, moves, refunds or recovers money.
- That a mempool payment is confirmed.
- That a Silent Payment can be watched without the wallet's scan key.
- That a demo or a rehearsal involved real money.
