# Merchant guide

Use **Sell** to take a payment, **Books** to check it and **Setup** to protect your records.
Tap **?** for help, or use the [glossary](GLOSSARY.md). New here? Choose **See it with pretend sales**,
tap an item and **Charge**. Never pay a demo code. Find the simulated sale in **Books**, then **exit demo**.

## 0. The guided path

1. **Set up my shop → Continue**. Enter your shop name, currency and tax. Use a separate browser profile for practice so test sales stay out of your real books.
2. Choose the same network as your wallet. Paste only the **public account code** (see §2). In your wallet find the **first receiving address**, branch 0, number 0. An already-used wallet may show the *next* address instead.
3. Compare every character. Different or unsure? Choose **They don't match**. Check the account, network and address type. Don't guess. If identical, choose **They match → Save wallet → Continue**.
4. Set a staff hand-off PIN with **Set PIN**, or continue without one. This is separate from the screen lock in §3s.
5. Check the address again on the final screen before **Finish setup**. If interrupted, use **start setup** or **run setup again**. Check existing counters in **Setup** before adding another.

### Saving safely

If slip says a write was not saved, stop taking new payments. Keep the tab open;
use the warning's **Retry unsaved changes** control or export an encrypted recovery backup. Exporting
does not clear the warning. Unsaved-cart notes in that backup are information for
recovery, not sales automatically added to the books. An unrelated successful save
does not mean the failed record is safe. Browser storage protection is helpful,
but is never a substitute for your own backup file.

Once all changes are saved, close old slip tabs after an update. Shift writes need a browser with working Web
Locks and IndexedDB; if coordination is unavailable or interrupted, slip refuses
the write rather than risk replacing another tab's log. Reload and use explicit
backup restore if needed. Settings wipe deliberately destroys local shop data;
take a backup first. Two devices still keep separate books.

If a save warning is still visible, protect the unsaved work **before** closing tabs or reloading.

## 1. What you need before you start

- A phone, tablet or laptop with a modern browser (Chrome, Safari, Edge, Firefox, Brave).
- A Bitcoin or Litecoin wallet **you control** — one that can export an `xpub` or a
  default descriptor. Good choices: Sparrow, BlueWallet, Coldcard, Krux, Jade, Electrum.
- For Lightning later: your own Lightning address (Alby Hub, LNbits, Phoenix).

> **The one rule.** Never paste a seed phrase, an `xprv`, or a private key into slip. It
> will refuse them, wipe the field, and tell you why — but the safest habit is to never
> copy them anywhere except your own signer.

## 2. Get your wallet's public key

**Sparrow (desktop):** open your wallet → **Settings → Keystore** (or the wallet's
**Receive** tab → *Export*) → copy the **account xpub** or the **default descriptor**.
Sparrow shows descriptors like `wpkh([a1b2c3d4/84'/0'/0']xpub…/0/*)#checksum`.

**BlueWallet (phone):** open the wallet → **⋯ → Wallet Info → XPUB** → copy.

**Coldcard:** *Advanced → Address Explorer* shows addresses; for the key itself use
**MicroSD → Export Wallet → Generic JSON** and locate the **account xpub** in the
exported file. For a BIP-85 child account see §6.

**Electrum:** **Wallet → Information → Master Public Key** (this is the account xpub in
Electrum's format).

You want an **account-level** key — one that sits at `m/84'/0'/0'` (or `m/44'`, `m/49'`,
`m/86'`). If slip warns *"this key sits at depth N, not 3"*, you have grabbed a key from a different level; go back and copy the account key.

## 3. Add your first counter

A **counter** is one till. A shop with one counter has one; a shop with a front counter and
a food truck has two, each paid into its own account.

1. Open **Setup** and find the counter form. Skip this if you saved the wallet during setup.
2. Give it a name — *Front counter*.
3. Pick the coin and network. **Start on a test network** (Signet for Bitcoin, LTC testnet
   for Litecoin) until you have seen a full cycle work.
4. Paste your xpub **or** descriptor into **Your wallet’s public code**.
5. slip derives the first five addresses. Compare **0/0** with the Receive tab of your
   wallet. If they are identical, tick the confirmation box and **Save counter**.

If they differ, **stop**. Check the wallet and network as in §0.

## 3b. Take a payment

1. In **Sell**, check the receiving wallet and network. Check the rate: what **one whole coin** is worth in your shop currency, not the price of the coffee. If needed, type a current rate you trust.
2. Tap items **or** enter **Custom amount** in shop currency. A custom amount adds to any items already selected. Check the total before **Charge**. **Rehearse** means practice only.
3. Show the payment QR. Ask the customer to check the network, address and exact coin amount in their wallet before sending **once**.
4. Keep the request open. **Check now** checks again; it doesn't charge again. Wait for the full amount to confirm, then compare with your receiving wallet. Offer **Print receipt** before **Next sale**.

| If you see… | What to do |
|---|---|
| Waiting, offline or a failed check | Keep the original request. Reconnect and check your own wallet. Don't ask for a second payment. |
| Seen but not confirmed | Wait. The network has heard about the payment but hasn't included it in a block yet. |
| Short, expired or interrupted | Find the original request in **Books**. Match its address and amount to the wallet, including late arrivals. Leave it unresolved if unsure. |
| **I have the money (manual)** | Use only after independent verification. This records your word, not a network confirmation. Never use it just to clear a queue. |

## 3c. Take a Lightning payment

1. Put your Lightning address (`shop@yourwallet.example`) in **Sell → Take a Lightning payment**.
2. Type the amount and the rate, then **request invoice**.
3. Show the QR. If your wallet returns a `verify` link, slip asks it every five seconds and only
   its answer turns the sale into *settled*.
4. If your wallet returns no verify link, slip says so: check your wallet and keep a separate record. Don’t assume a sale appeared in Books.

Nothing here needs a node, a channel or a credential — and nothing here can spend.

### Two coins on one sale

Under **Tools**, select **Split this sale across two wallets**, choose the second wallet and enter its percentage. If the coins differ, check both prices. The second share is rounded to the nearest cent (or yen), then each share rounds up to the smallest unit of its coin (sats for Bitcoin, litoshis for Litecoin). Do not ask either customer to pay the full total. Check both payments before handing over the goods.

## 3d. Let slip fetch the rate

On **Sell**, tap **Use live prices** for one-step setup. If you see a price already, **Refresh** requests another check. The provider may still return the same update. A manual edit overrides the automatic price for that form; choose **Use live price** or refresh the form to resume.

1. **Setup → Settings → Currency**. Choose USD (default), CAD, JPY, EUR, GBP or AUD. Finish an open sale first. Check the menu again after changing: prices are not automatically exchanged. Yen has no cents.
2. Turn on **Fetch the rate for me**, leave the custom URL empty, then **Save settings**. Demo uses public prices by default. Existing shops keep their choice.
3. In **Sell**, check the BTC price, currency, source and time. The till uses the coin of your receiving wallet. A quote is a snapshot, not a guaranteed exchange price. The app checks each minute while open and rejects prices older than three minutes. Already issued payments keep the original price.
4. **Price unavailable?** Check your connection and clock. Tap **Refresh**. If you must use a manual price, verify the coin and currency yourself, then type the price per whole coin. Never reuse an old price blindly. Never pay a demo code.


## 3e. A second screen for the customer

Press **customer screen** in the till. A window opens showing only the QR, the amount and the
status — no takings, no wallet names, no staff. It talks to the till over the device itself, so
nothing is sent anywhere. If your browser blocks the window, allow pop-ups for slip.

## 3f. Prove the day

**Books → Prove what you rang up** → pick the date → slip shows how many sales completed and the **day digest** it
computed (on this device, with no network). Press **stamp with a calendar** to submit that digest to
a public OpenTimestamps calendar. The screen then says *submitted* — which is not the same as
*confirmed on Bitcoin*: the calendar upgrades it in its own time, and slip refuses to pretend
otherwise. **re-hash my books** re-computes the digest and tells you if the books no longer match.

## 3g. Check a receipt

**More → Check a receipt** → paste the text under a customer's receipt QR → **check receipt**. slip compares the
invoice id, address and amount against the books on this device and says *matches* or *do not treat
it as checked*. See [what a match proves](PROOF.md).

## 3h. Move a wallet to another device

**More → Show the technical tools** (if hidden) → pairing → choose the wallet → a QR (and a text code) appear. On the other device paste the
code and press **import (unchecked)**. The wallet arrives **UNCHECKED** on purpose: that device has
not compared address 0/0 against your wallet. Open your wallet, confirm, then take money.

## 3i. Watch addresses you do not own

**More → Watchlist** (show technical tools if hidden) → name + address + network → **add**. **check** asks your explorer and shows the
balance with the exact minute it was read. A watch entry can never spend: it is a label and an
address, nothing else.

## 3j. Close the day

1. In **Books** select the date. Check each sale, especially near midnight. Compare BTC and LTC separately against your wallets. Check manual entries and refunds against your own records. With two phones, [reconcile first](DAY-HANDOFF.md).
2. Review unresolved payments. **Cancel unpaid sale** only when offered and you have checked nothing arrived. **Accept as manually paid** records your decision. If unsure, leave the day open.
3. Review and tick the per-coin totals. Choose **download CSV**, then **Back up now** and export an encrypted `.slip` file (§5). Verify both downloads finished. The CSV is a report, not a backup.
4. Return to **Books**, confirm the backup checkbox and choose **Confirm day closed**. If the records changed, repeat the checks and downloads. **Close the day** opens the print path; **Print on A4** makes the larger sheet. Neither replaces confirmation.

### When more money arrives than you asked for

It happens: a customer types an extra zero, or pays for two coffees by mistake. slip records what the
source reported arriving, so the receipt says *"a little more arrived than asked"* with both numbers,
the sale is marked **· over by N sats** in History, the printed receipt carries a `Received …` line,
the printed day close names it in one sentence, and the CSV has an `overpaid_atoms` column.

The sale still counts **at the amount you asked for** — the extra is named, never added to the day's
totals — and slip cannot send anything back. A refund is something you do from your own wallet, then
record here (see below).

## 3k. Refund something

**Books → sale → refund**. Read [Refunds](REFUNDS.md) before sending anything, especially a partial refund. Your wallet sends; **record refund** only updates the books.

## 3l. Split one sale across two wallets

Tick **split this sale** in the till, choose the second wallet and the percentage. Each leg gets its
own address and its own QR; the receipt appears only when both legs are paid.

## 3m. Silent Payments

**More → Silent Payments** (show technical tools if hidden) → your `sp1…` (or `tsp1…`) address → amount and rate → **show payment QR**.
Then **record as paid (manual)**, because detecting a Silent Payment needs your wallet's scan key,
which slip will never hold. Your wallet is the authority; slip is the record.

## 3n. Scanning

Any field with a **camera** button can scan a QR where the browser supports it; anywhere else, a USB
keyboard-wedge scanner just types into the field. If a browser has no barcode reader, the button is
absent rather than dead.

## 3o. Turn the noise down

Settings → **Assistance**. Twelve switches in four groups, all off-able. Nothing here changes what
slip does with money; every switch adds words or widgets to the screen.

| Group | Switch | What it adds |
|---|---|---|
| Plain language | Show technical names | The exact technical wording instead of the plain sentence — off by default |
| Teaching | Explain a number when I tap it | One plain sentence about a figure, plus its catch |
| Teaching | Show hints | Short helper lines under fields |
| Teaching | Rehearsal mode | Practise a sale; nothing is written and nothing is watched |
| Quiet the counter | Show age rings | A ring that drains as a rate or balance gets older |
| Quiet the counter | Show the day digest in the footer | Today's book hash |
| Quiet the counter | Quiet clock mode | A big clock with today's takings between customers |
| Quiet the counter | Note when the till changes hands | Three lines for the next person |
| Quiet the counter | Offer the printable counter card | The A4 rules sheet |
| Quiet the counter | Chime when money lands | A tone when a sale settles; a duller one when money is seen but not mined |
| Records and testing | Weekly letter | A week of takings written as sentences you can print |
| Records and testing | Live 10,000 sat test | Signet uses test coins. Lightning asks for 10,000 real sats. Use Demo for practice. |

Press **Save settings** — the till updates immediately, no reload.

## 3p. Rehearse before a customer is waiting

Switch rehearsal on, then press **rehearse** instead of charge. You get the real QR and the real
flow, and the receipt says **REHEARSAL — nothing was charged**. No address is reserved and nothing
is written to the books.

## 3q. Prove the copy works

Self test panel → **run the check**. Five ticks: address derivation, amount parsing, sats pricing,
QR encoding, receipt proof. It proves the maths has not been altered — not that the whole app is
safe. There is still nowhere to paste a key.

## 3r. The counter card

Settings → Assistance → **print the counter card**. One A4 sheet, black on white: the three rules,
what to do on shift, and the never-list. Tape it behind the till.

## 3s. Lock the till when you step away

Settings → **Till lock**. Type a PIN twice (4–8 digits) → **set the PIN**. Choose how long the till
may sit untouched before it locks itself — 1, 5, 10 or 30 minutes, or never — and use **lock now** at
any time.

A till with a PIN is locked **every time the page is opened**, not only when you ask. When locked there
is no header, no tabs and no books: the lock screen replaces the whole app. Entering the PIN opens it;
a wrong one slows successive tries.

What this is, plainly: **a curtain, not a safe.** The PIN is never stored — only a random salt and a
hash of it — and nothing in your books is encrypted. Anyone with the phone and the browser's own tools
can still read the data. What the lock buys is the ordinary thing: the next person at the counter
cannot open your till.

**Forgotten PIN:** there is no reset. A backup can carry the lock settings too. Don't wipe the only copy of your books or assume restoring removes a lock. Preserve the file and any accessible records.

## 4. Hand the till to a member of staff

1. In **Setup**, set a **staff hand-off PIN** (4–8 digits) once. Only a hash of it is stored on the device — the PIN
   itself is never kept, and it can never move money.
2. Choose the counter, type the person's name, enter the PIN, **Hand over**.
3. The till now shows **Held by <name> · <counter>**. Switching to another counter mid-shift
   needs the PIN again, so one person cannot quietly reassign the day's takings.
4. When the shift ends, **Return till**.

Every one of those actions is written into the **shift log** with the hash of the event
before it, so an edited or reordered line is detectable. It is tamper-*evident*, not
tamper-proof: whoever holds the device can rewrite the whole chain. There is no server to
prevent that, and slip will not pretend otherwise.

## 5. Back up, and actually keep the file

1. In **Setup**, find **Backup passphrase**. Use a unique long phrase (20 or more characters). Keep it separately from the file. There's no reset.
2. Choose **Export encrypted backup**. Find the downloaded `.slip` file and keep a copy off the till. It contains sensitive shop records and public wallet codes, not spending keys. Back up your wallet separately.
3. **Test or restore a .slip file** → choose that file → enter its original passphrase → **Test my backup — no changes**. Read the result. Stop here for a routine check. If it fails, check the file and phrase or try an older copy. Never enter wallet recovery words.
4. To move devices, back up anything already on the destination first. Repeat the test there. Only if you intend to replace records, press **Confirm restore** and confirm again. Restore is not a merge. Older files may lack books or settings; recovery notes are not imported as sales.
5. Check counters, first addresses, PIN access, settings, staff log and the latest sale and totals in **Books** before selling. If interrupted, some records may have changed. Stop, keep both files and check what restored. Don't run two tills from the same restored account.

## 6. Separate accounts for separate tills (BIP-85)

BIP-85 lets one seed produce independent child wallets — *Front counter*, *Food truck*,
*Market stall* — with no visible link between them. **slip cannot do this for you**, and
that is deliberate: BIP-85 needs your master private key, which this app must never see.

What you do instead, on your own signer:

1. **Coldcard**: *Advanced → Derive BIP-85 Child Seed* → choose an index (e.g. 0 for the
   front counter, 1 for the truck) → it prints a fresh 12/24-word seed.
2. Import that child seed into a wallet (Sparrow, BlueWallet, or a second Coldcard account).
3. Export **that** wallet's account xpub.
4. Paste it into slip as a new counter.

Each counter then has its own addresses, its own index and its own report — but anyone who can read both counter records can see both labels and public codes.

## 7. Test before real money

The order that costs nothing to get wrong:

1. **Signet** (Bitcoin) or **LTC testnet**: add a counter with a test key, take a test
   payment, watch it confirm.
2. **Mainnet, small amount**: one real sale you can afford to learn from.
3. Then normal business.

Testnet coins are worthless by design — that is the point of them.

## 8. What slip will never do

- It will not ask for a seed phrase, an `xprv`, a WIF or a private key, and it refuses them.
- It will not hold, move, sign for, recover or reverse your money.
- It will not call a server of ours, because we do not have one.
- It will not turn your manual confirmation into an observed payment.
- It will not claim a method is auto-verified when it cannot see that method.

## 9. If something looks wrong

| What you see | What it means |
|---|---|
| *"slip did not start"* | The page loaded but its script was blocked — usually a stale cached copy. Hard-reload with Ctrl/Cmd + Shift + R. |
| *"Several test networks share this encoding"* | Signet and the Bitcoin testnets use identical addresses. Pick the network you actually mean. |
| *"this address belongs to Bitcoin, not Litecoin"* | You are about to pay into the wrong chain. Nothing was sent. |
| *"needs your check"* on a counter | You have not confirmed address 0/0 against your wallet, so hand-off is blocked. |
| The counter will not hand over | The PIN is wrong, or the account was never checked. |

Nothing in slip can be "reset" by us. If you lose the device and have no backup, you lose
local records. Your funds depend on access to your own wallet, not on slip.

## 10. Table service, stock, options and discounts

- **Tables.** Turn on table service in Settings. A small table box appears on the sale screen; the label prints on the receipt and the kitchen ticket. It is a label, not a table plan.
- **Kitchen ticket.** A sale of items prints a second ticket with only what to make — items, options, notes, table. No prices, no payment details. Send it to the kitchen printer.
- **Stock.** Put a count on an item in Settings → Menu table. Sold items take one off; refunding a line puts it back. At 0 the tile says Sold out; at the low mark it says Low. Stock is a reminder on this device, not a warehouse system.
- **Options.** Give an item choices (Small, Large, Oat milk) with a price change each. The till asks which one when you tap the item, and the choice prints on the receipt.
- **Age-restricted items.** Mark the item. Tapping it asks the counter to confirm ID; slip records only that the check was done on this sale, never any ID details.
- **Discounts and new prices.** Tap a cart line to give it a note, a new price, or a percent or fixed discount. If a manager PIN is set, those changes ask for it first. The same PIN guards menu import, bulk menu edits and wipe.
- **Order notes and receipt messages.** One note for the whole order, and one saved message (from Settings) picked per sale.

## 11. What sold, the drawer, and old days

- **Best sellers and busy hours.** Books shows what sold on a day and which hours were busiest. It is counted from the records on this device.
- **Mid-shift X report.** A printable list of sales, refunds, net, open payments and drawer movements. Reading it changes nothing and does not close the day.
- **Pay-in and pay-out.** Cash added to or taken from the drawer, with a reason. They sit beside the float and show on the X report and day close.
- **Refund by item.** In Books, open a sale, tap Refund, tick the lines that came back. slip suggests the amount; you can still type your own. A refunded line puts stock back.
- **Bulk menu edits.** In Settings, raise or lower every price by a percent, set a category, hide or show all items, or set a stock count for everything at once.
- **Closing nudge and daily target.** Set a closing time and the till gently reminds you when the day is still open past it. Set a daily target in sats and the till shows a bar of takings against it.
- **Old days archive.** Setup → Backups → Old days on this device. Pick a date, save an encrypted .sliparchive file, and only then trim those days from the phone. Restoring the file merges the days back in. No server copy exists — the file is the only copy.
