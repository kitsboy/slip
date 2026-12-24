/**
 * The manual, declared next to the code it describes.
 *
 * Every panel the merchant can see has an entry here: what it is for, where to tap, the steps, the
 * words that matter, and the narration for the short video that explains it. The manual page is
 * generated from this list, and `npm run docs:audit` fails when an entry points at a file, a test or a
 * screenshot that does not exist — so a feature cannot quietly ship undocumented.
 *
 * Three voices live in each entry, and they are not the same voice:
 *  - `why`    — the reason a shopkeeper would care, never a feature name.
 *  - `say`    — the same thing for a sixteen-year-old who has never used a wallet: one sentence, no jargon.
 *  - `script` — what Kimi says in the section's video: one idea per sentence, written to be read aloud.
 *
 * Rule for writing an entry: if it cannot be said in one plain sentence, the feature is not ready to
 * document.
 */

export interface ManualEntry {
  /** Matches the panel's `data-panel` attribute, so the screenshot script can find it. */
  readonly id: string;
  readonly title: string;
  readonly why: string;
  /** The sixteen-year-old sentence: what this is, in words that need no prior knowledge. */
  readonly say: string;
  /** Where the merchant goes to find it, in the order they tap. */
  readonly where: readonly string[];
  readonly steps: readonly string[];
  /** Narration for the section's video. Read aloud, present tense, one idea per sentence. */
  readonly script: string;
  /** The honest limit of the feature — the sentence that stops a merchant expecting too much. */
  readonly limit: string;
  readonly code: readonly string[];
  readonly tests: readonly string[];
  readonly group: 'start' | 'sell' | 'money' | 'trust' | 'records' | 'advanced';
  readonly status: 'live' | 'planned';
}

export const MANUAL: readonly ManualEntry[] = [
  {
    id: 'glossary',
    title: 'The words, in English',
    why: 'Every term on the till has a plain meaning, and the exact name for whoever wants it.',
    say: 'Look up a word from the till before deciding what to do.',
    where: ['Learn', 'Plain words', 'Search'],
    steps: [
      'Type the word in Search under Plain words.',
      'Read its everyday meaning.',
      'Use Exact term to look it up in your wallet’s help.',
    ],
    script:
      'This is the dictionary. Every strange word on the till is here in plain English, with the technical name underneath if you need to look it up somewhere else. Nothing on this page takes money or changes a setting. If a word confuses you mid-sale, open Learn, read one line, and go back.',
    limit: 'Definitions cannot tell you whether a customer paid.',
    code: ['src/ui/Glossary.tsx'],
    tests: ['tests/app.test.tsx'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'wallets',
    title: 'Your wallets',
    why: 'Check that the first sale will go to the right account.',
    say: 'Give slip a public code so it can show customers where to pay without being able to spend your money.',
    where: ['Setup', 'Add a wallet'],
    steps: [
      'In your wallet, copy the account’s extended public key, not a single address. Never enter recovery words or a private key.',
      'Name the counter, match Network and Script to your wallet’s network and address type, then paste the code.',
      'Compare every character of 0/0 with the first receiving address for that account, not the next unused one.',
      'Mismatch? Stop. Recheck the account, network and address type. Only if identical, tap They match, then Save counter.',
    ],
    script:
      'Your money stays in your wallet. Its public code lets slip work out receiving addresses. Keep that code private too: it can reveal your sales. Before saving, compare the first address in both places, character by character. If you cannot check it, stop.',
    limit: 'A wallet is unusable until you confirm address 0/0 yourself — slip will not do it for you.',
    code: ['src/core/accounts.ts', 'src/ui/Counters.tsx'],
    tests: ['tests/accounts.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'till',
    title: 'Take a payment',
    why: 'Avoid charging twice when the customer says they paid but the payment is not showing.',
    say: 'Show the sale code once and wait for a confirmed payment before handing over the goods.',
    where: ['Sell', 'Till'],
    steps: [
      'For a real first sale, leave the demo and turn off rehearsal in Setup → Settings → Assistance. Save settings.',
      'Check source and age. Tap Refresh if needed. Automatic quotes expire after three minutes. Choose your checked wallet. Check the rate: the price of one whole BTC or LTC in your shop currency, not the sale price.',
      'Tap items or enter Custom amount. It adds to any items already selected. Recent chips add things you sold before in one tap. Or tap Keypad: big keys, a Clear chip once you have typed, Backspace deletes, and Enter adds the amount. On a keyboard, press / to jump to item search. Check the total, then tap Charge.',
      'At Pay exactly, have the customer scan with their wallet and check the coin and amount. Keep the sale open.',
      'Seen on its way means wait. Check the receipt for Paid — seen on chain, then tap Next sale. In Chrome or Edge on a desktop, Print on thermal sends the receipt straight to a USB printer; after you pick the printer once, it remembers it until this tab closes.',
      'Still waiting, offline, expired or underpaid? Reconnect and compare the address and amount in your own wallet. Check Books → Day close checklist before asking for another payment.',
    ],
    script:
      'Check your wallet, the price of one coin and the sale total. Tap Charge and show the code. Seen on its way means wait, even if the customer shows you a screenshot. Check your own wallet before trying again. A manual receipt means you accepted the sale yourself.',
    limit: 'I have the money (manual) records your decision, not a network check. Never use it to clear a delay or a short payment.',
    code: ['src/core/orders.ts', 'src/ui/Till.tsx'],
    tests: ['tests/till.test.ts'],
    group: 'sell',
    status: 'live',
  },
  {
    id: 'lightning',
    title: 'Lightning payments',
    why: 'Coffee-sized sales belong on Lightning, and they can still land in your own wallet.',
    say: 'Ask your Lightning wallet for a payment code and wait for it to confirm the money arrived.',
    where: ['Sell', 'Lightning'],
    steps: [
      'Enter your Lightning address, such as name@wallet.example.',
      'Enter the sale amount and check the rate per 1 BTC, then tap Request invoice.',
      'Show the QR and keep the screen open until it says Settled.',
      'If the wallet offers a verify link, slip tests it before showing the QR — a link that does not answer is flagged straight away.',
      'No verify URL? Check the matching invoice in your own wallet before handing anything over.',
    ],
    script:
      'Lightning is the fast rail, for amounts that should not wait for a block. You type the Lightning address your wallet gave you, and slip asks that wallet for an invoice for this sale. The customer scans it and pays. slip then asks your wallet every five seconds whether that invoice was settled. If your wallet cannot be asked, slip will not pretend the payment is confirmed — it says the sale can only be confirmed by eye.',
    limit: 'Without a verify link — or when the offered link does not answer — slip cannot check settlement. An invoice alone is not a payment.',
    code: ['src/core/providers/lnurl.ts', 'src/ui/Lightning.tsx'],
    tests: ['tests/lnurl.test.ts'],
    group: 'sell',
    status: 'live',
  },
  {
    id: 'requests',
    title: 'Rent and standing requests',
    why: 'Money that arrives on a schedule still needs a due date and an address.',
    say: 'Save a regular bill and show a payment code each time it comes due.',
    where: ['Money in', 'New standing request'],
    steps: [
      'Enter a name, wallet, amount and schedule, then tap add request.',
      'When due, check the rate and tap show request QR.',
      'Check your wallet before tapping mark paid to update the schedule.',
    ],
    script:
      'Some money arrives on a schedule: rent, a subscription, a running tab. A request stores the ask — who, which wallet, how much, how often. When the date comes round you open it, show the code, and the customer pays your wallet as usual. When the money has landed, you press mark paid and it rolls forward. A request is a reminder. Check the payment in your wallet before updating the schedule.',
    limit: 'Mark paid updates the reminder; it does not collect money or verify a transfer.',
    code: ['src/core/requests.ts', 'src/ui/Requests.tsx'],
    tests: ['tests/till.test.ts'],
    group: 'money',
    status: 'live',
  },
  {
    id: 'history',
    title: 'History and the day close',
    why: 'The sheet your accountant asks for, produced from the sales you actually took.',
    say: 'Check each coin separately, save the day’s records and close only when every sale is accounted for.',
    where: ['Books', 'History & day close'],
    steps: [
      'Pick the Day. Check each unresolved payment against your wallet in the Day close checklist.',
      'Cancel unpaid sale only if nothing arrived. Accept as manually paid counts the full price, even for a partial payment.',
      'For a refund, find the sale, return the money yourself, then record refund. Check totals after refunds for each coin separately.',
      'Tick the totals review, download the current CSV and check the file. Use Back up now and verify the encrypted download too.',
      'Confirm the backup in the checklist, then tap Confirm day closed. Later changes can reopen the day.',
      'For a longer report set From and To, or tap Yesterday / This month / Last month / This year → Download this range, Summary CSV, or Range summary for a per-month table. Save thermal summary makes a small till-roll version of the day close for a USB printer; it says it is not a receipt. For other tills use Hand this day to another phone → Adopt a day file on the master phone; pick several files from the same day and they merge in one go. Counted a day and want to keep it untouched? Tap Lock this day. A locked day refuses refunds until you unlock it — with your till PIN if you set one. To freeze every earlier day with sales at once, tap Lock every earlier day. Save mid-day X report makes a small till-roll sheet of the day so far for a mid-shift count; it is headed not a receipt. It is a curtain, not a vault: good against a rushed tap, not against someone who knows their way around a browser. Refund forms have reason chips (Wrong order, Damaged, Goodwill, Changed mind) to fill the note in one tap. At the bottom of Books, Recent changes on this device lists refunds, locked days, backups, restores, merges and settings saves — a local memory aid, not tamper-proof evidence — and Download activity as CSV gives your accountant the same list. Cash float desk records an opening float, expected cash and counted cash for the day and tells you the difference; it is a note on this device and never counts coins for you. Every sale row has reprint, which saves a thermal copy headed REPRINT — COPY with the same figures, plus blank tip and total lines for a customer copy.',
    ],
    script:
      'This is the paper trail. Books shows one day at a time: what you took, by rail, with refunds already subtracted. The CSV opens in a spreadsheet, and the A4 sheet is what you sign and file. If you need a week, set the two dates and download the range — days where nothing happened are still in the file, because a quiet Tuesday is a fact about your shop. If two phones took sales, hand the day over as a file and adopt it on the other one: matching sales are counted once, and a sale the two phones describe differently is shown to you, never quietly merged.',
    limit: 'Only completed sales count as takings; a manual line is stated separately from an observed one.',
    code: ['src/core/history.ts', 'src/ui/History.tsx'],
    tests: ['tests/ops.test.ts'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'verify',
    title: 'Check a receipt',
    why: 'Check what was recorded when a customer returns.',
    say: 'Compare the receipt text with the sale saved on this device.',
    where: ['More', 'Check a receipt'],
    steps: [
      'Copy the text under the receipt QR, or scan it with your phone.',
      'Paste it into Receipt text and tap check receipt.',
      'No match? Check the text and try the device that took the sale.',
    ],
    script:
      'A receipt is a record, not a signature. Paste its text and check it against the books here. A missing record may simply be on another till.',
    limit: 'A proof is a record, not a signature: it cannot prove who wrote it, only what was recorded.',
    code: ['src/core/proof.ts', 'src/ui/Verify.tsx'],
    tests: ['tests/proof.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'anchor',
    title: 'Day book and proof',
    why: 'Check for changes without sharing the full list of sales.',
    say: 'Save a fingerprint of the day’s sales so you can check later whether they changed.',
    where: ['Books', 'Day book & proof'],
    steps: [
      'Choose a day with completed sales.',
      'Tap stamp with a calendar to send the fingerprint to a public service.',
      'Later, tap re-hash my books to compare the current records with the saved fingerprint.',
    ],
    script:
      'A fingerprint is a short way to compare two copies of a day. Submit it to a calendar, then check for changes later. Submission alone is not a Bitcoin confirmation.',
    limit: 'Submitted is not confirmed, and a match cannot prove each customer paid.',
    code: ['src/core/anchor.ts', 'src/ui/AnchorPanel.tsx'],
    tests: ['tests/anchor.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'watchlist',
    title: 'Watchlist',
    why: 'A supplier or a landlord, watched without being touched.',
    say: 'You can keep an eye on an address that is not yours — a supplier’s, a landlord’s — without having any power over its money.',
    where: ['More', 'Show the technical tools if hidden', 'Watchlist'],
    steps: [
      'Enter the name, address and network.',
      'Tap add to watchlist, then check.',
      'Read the balance and time together. Check again if the reading is old.',
    ],
    script:
      'Sometimes you want to see an address that is not yours — a supplier you pay, a landlord you owe. The watchlist shows its balance and the exact moment that balance was read. It is read-only in the strictest sense: there is no key here, so nobody using slip can spend from a watched address even if they wanted to.',
    limit: 'A watched address can never be spent from: there is no key here.',
    code: ['src/core/ledger.ts', 'src/ui/Watchlist.tsx'],
    tests: ['tests/ops.test.ts'],
    group: 'advanced',
    status: 'live',
  },
  {
    id: 'pair',
    title: 'Pair another device',
    why: 'Move a counter without typing its public details again.',
    say: 'Copy a wallet’s public details to another device without copying its sales.',
    where: ['More', 'Show the technical tools if hidden', 'Pairing'],
    steps: [
      'Select the wallet under Show a code for. Share the code only with the intended device.',
      'On that device paste the code, tap read code and check the network and wallet.',
      'Tap import (unchecked). In Setup, compare 0/0 with your own wallet before confirming.',
    ],
    script:
      'Pairing copies public details, not spending keys or live sales. Keep the code private because it reveals addresses. Check address 0/0 on the new device. Give simultaneous tills different accounts to avoid address reuse.',
    limit: 'An imported wallet arrives UNCHECKED: that device must confirm address 0/0 before taking money.',
    code: ['src/core/pair.ts', 'src/ui/Pair.tsx'],
    tests: ['tests/pair.test.ts'],
    group: 'advanced',
    status: 'live',
  },
  {
    id: 'silentpay',
    title: 'Silent Payments',
    why: 'A private receive address your customer’s wallet can pay to a fresh one-time address.',
    say: 'A compatible wallet can pay your reusable code without showing the same receiving address each time.',
    where: ['More', 'Show the technical tools if hidden', 'Silent Payments'],
    steps: [
      'Paste your public silent payment address, never a scan key.',
      'Enter the amount and rate, then tap show payment QR.',
      'Check your receiving wallet for the full payment before tapping record as paid (manual).',
    ],
    script:
      'Your customer needs a wallet that supports Silent Payments. It creates a new destination for each payment. Check your own wallet: slip cannot watch this address.',
    limit: 'slip cannot watch an sp1 address: detection needs your scan key, which slip will never hold.',
    code: ['src/core/silentpay.ts', 'src/ui/SilentPay.tsx'],
    tests: ['tests/ops.test.ts'],
    group: 'advanced',
    status: 'live',
  },
  {
    id: 'demo-link',
    title: 'The demo shop',
    why: 'A pretend café so a stranger can take a sale before owning a wallet.',
    say: 'Practise a sale with pretend money without changing your real books.',
    where: ['Learn', 'Manual', 'open the demo shop'],
    steps: [
      'Open the Manual and press “open the demo shop”.',
      'Take a sale: it becomes paid on its own after a few seconds, because the explorer is simulated.',
      'Try the Lightning card too: the address is pre-filled and settles in about four seconds.',
      'Press exit demo when you are done. Your real books are untouched — the demo has its own drawer.',
    ],
    script:
      'Before you buy anything or paste a real wallet, use the demo shop. It is a pretend café with pretend money: ring up a coffee, watch it settle in seconds, try the Lightning card, and see what a sale looks like when it is paid, seen, or marked by hand. The demo keeps its own drawer, so nothing you practise here appears in your real books.',
    limit: 'Market prices come from public feeds. Demo history and payments are simulated. Never pay a demo code.',
    code: ['src/demo/scenario.ts', 'src/demo/fakeExplorer.ts'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'findsale',
    title: 'Find a sale',
    why: 'Match a receipt even if the customer lost the invoice number.',
    say: 'If someone comes back and you cannot remember which sale it was, type whatever you do remember and the day’s list narrows to it.',
    where: ['Books', 'Find a sale'],
    steps: [
      'Choose the sale’s Day in Books.',
      'Under Find a sale, try the invoice ID, time, amount or last characters of the address.',
      'Compare the matching rows. The totals still cover the whole day.',
    ],
    script:
      'Match a receipt even if the customer lost the invoice number. Type what you do remember — an amount, the last few characters of an address, a rough time — and the day’s list narrows to the matches. The totals do not change while you search: finding a sale must never look like changing one.',
    limit: 'It searches this device’s books only — another till’s sales are not here.',
    code: ['src/core/findsale.ts', 'src/ui/History.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'wallclock',
    title: 'Quiet clock mode',
    why: 'Between customers, the till should look like a shop, not a spreadsheet.',
    say: 'See the time and last sale at a glance between customers.',
    where: ['More', 'Show the technical tools if hidden', 'Quiet clock mode'],
    steps: [
      'In Setup → Settings → Assistance enable Quiet clock mode and tap Save settings.',
      'Open More and reveal the technical tools if hidden. The clock uses UTC, not local time.',
      'Return to Sell for the next customer.',
    ],
    script:
      'Between customers the screen does not need to look like a spreadsheet. Quiet clock shows the time, what you have taken today, and the last sale — big and calm, with nothing to press by accident. It is display only: nobody can ring up a sale through it.',
    limit: 'Use Books for totals by coin and refunds, not the clock display.',
    code: ['src/ui/WallClock.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'livetest',
    title: 'Live test: signet or real Lightning',
    why: 'Check a fresh payment without risking a customer’s money.',
    say: 'Use signet practice coins to check for a new payment without spending real bitcoin.',
    where: ['More', 'Show the technical tools if hidden', 'Live test'],
    steps: [
      'In Setup → Settings → Assistance enable the live test and tap Save settings.',
      'In More, show the technical tools. Choose signet and enter your own signet address.',
      'Request the testnet invoice. Wait for the starting balance check before sending 10,000 test sats from a signet wallet.',
      'Keep this tab open until it reports a new confirmed increase. Old payments do not count.',
    ],
    script:
      'Signet uses test coins. First slip checks what the address already received. Then it looks for a new confirmed increase. The Lightning option spends real money instead. Check the amount before paying.',
    limit: 'Lightning requests 10,000 real sats, not 100. Check the invoice amount and never use Lightning for practice.',
    code: ['src/ui/LiveTest.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'letter',
    title: 'Weekly letter',
    why: 'A week of takings written as sentences you can print and keep.',
    say: 'Print a short summary of sales and refunds for the week.',
    where: ['Books', 'Weekly letter'],
    steps: [
      'In Setup → Settings → Assistance enable Weekly letter and tap Save settings.',
      'Open Books and read the Weekly letter.',
      'Tap print the letter for a paper copy.',
    ],
    script:
      'Once a week, it helps to read your takings as sentences instead of columns. The letter says how much came in, over which rails, what was refunded, and which days were quiet. It prints; it does not email, because there is no server here to send from.',
    limit: 'Nothing is emailed: there is no server to email from.',
    code: ['src/core/letter.ts', 'src/ui/WeeklyLetter.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'explainer',
    title: 'The customer page',
    why: 'One plain page for a customer who has never used bitcoin.',
    say: 'Give customers a code that explains how to pay without asking them for money.',
    where: ['Learn', 'Manual', 'Print the sheet'],
    steps: [
      'Open the customer sheet by tapping its QR in the manual.',
      'Choose Print the sheet. Test the printed code with another phone before displaying it.',
      'For payment, show the separate code from Sell.',
    ],
    script:
      'Some customers have never used bitcoin. This is one page, printed and standing by the till, that answers the four questions they actually ask: who gets the money, how much, what do I do, and where is my receipt. It explains; it does not take a payment. The payment code is on the till, not here.',
    limit: 'It explains; it does not take a payment. The payment QR is on the till.',
    code: ['src/ui/Explainer.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'assist',
    title: 'Assistance switches',
    why: 'Keep the counter simple and reveal extra tools when needed.',
    say: 'Choose which tips and tools appear, and turn off rehearsal before a real sale.',
    where: ['Setup', 'Settings', 'Assistance'],
    steps: [
      'Open Assistance and choose the switches you need.',
      'Enable Show technical names to reveal hidden tools in More.',
      'Tap Save settings. Before selling, check that Rehearsal mode is off.',
    ],
    script:
      'Use Assistance to choose which tips appear at the counter. Rehearsal is different: the code is real but the sale is not watched or saved. Never pay a rehearsal code.',
    limit: 'Rehearsal can display a real payment QR. Do not pay it: slip will not watch or record that sale.',
    code: ['src/core/settings.ts', 'src/ui/Settings.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'selftest',
    title: 'Prove it works',
    why: 'Check that the copy of slip on this device still does its arithmetic correctly.',
    say: 'Check that slip gives the expected answers to sample problems on this device.',
    where: ['More', 'Show the technical tools if hidden', 'Prove it works'],
    steps: [
      'Tap run the check.',
      'Look for a pass on each check.',
      'If one fails, stop taking payments on this device until you understand why.',
    ],
    script:
      'This checks a few known examples, including how slip works out an address and rounds a price. It runs on this device and does not send a payment.',
    limit: 'Passing examples cannot certify the whole app or your wallet setup.',
    code: ['src/core/selftest.ts', 'src/ui/SelfTest.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'manual',
    title: 'This manual',
    why: 'Find the next tap without leaving the app.',
    say: 'Search for a task, follow the taps under Where to go and check the limit before you start.',
    where: ['Learn', 'Manual'],
    steps: [
      'Search for a button name or describe the problem.',
      'Follow Where to go, then the numbered steps.',
      'Read Limit before you act. Open Video script for a spoken explanation.',
    ],
    script:
      'Start with a job like closing the day. Search for day close, then follow the steps under Where to go. Check the limit before you rely on a feature.',
    limit: 'Search finds instructions, not your transactions. Use Books → Find a sale for those.',
    code: ['src/manual/entries.ts', 'src/ui/Manual.tsx'],
    tests: ['tests/guide.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'backup',
    title: 'Backups',
    why: 'Keep your books if this device is lost or cleared.',
    say: 'Save a locked copy of the shop’s records somewhere other than this phone.',
    where: ['Setup', 'Backups & staff record'],
    steps: [
      'Choose a passphrase and keep it separate from the file. Tap Export encrypted backup.',
      'Check that the .slip file downloaded. Keep an off-device copy.',
      'Look at the storage note. It shows how much space this browser uses and how many wallets are set up here. Tap Ask the browser to keep my books so it will not clear your records for space if it can help it.',
      'Choose the file, enter the same passphrase and tap Test my backup — no changes.',
      'To restore, first back up the destination. Check the preview, confirm replacement twice, then verify the restored records.',
    ],
    script:
      'Make a backup before changing phones. Test the file while you still have the old phone. Restoring replaces records, so keep both copies until you have checked the result.',
    limit: 'No server copy or passphrase reset. This file cannot recover your coins. A failed restore may replace only some records.',
    code: ['src/core/backup.ts', 'src/ui/Backup.tsx'],
    tests: ['tests/backup.test.ts'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'lock',
    title: 'Till lock',
    why: 'A PIN that keeps a passer-by out of the day’s takings when the phone is left on the counter.',
    say: 'Ask for a PIN whenever the till opens or locks after a quiet spell.',
    where: ['Setup', 'Settings', 'Till lock'],
    steps: [
      'Enter the same 4–8 digit PIN twice and tap Set the PIN.',
      'Choose the idle time under Lock the till.',
      'Tap Lock now and unlock with the PIN. Keep the PIN safe.',
    ],
    script:
      'A PIN hides the till from passers-by. It does not encrypt the books. Protect the device itself and keep your PIN safe: a backup can carry the same lock.',
    limit: 'No PIN reset. Restoring a backup can restore the same lock, not reveal the forgotten PIN.',
    code: ['src/core/lock.ts', 'src/ui/Lock.tsx'],
    tests: ['tests/e2e/lock.mjs'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'overpaid',
    title: 'A payment above the ask',
    why: 'What slip says when more money arrives than the sale asked for — and what it does not do.',
    say: 'When slip flags an overpayment, only the price you asked for counts towards sales.',
    where: ['Sell', 'Receipt', 'Books'],
    steps: [
      'The receipt says how much arrived and by how much it exceeded the ask.',
      'Books marks the row "over by …", and the printed day close names it in one line.',
      'Check with the customer; refund from your own wallet if it was a mistake.',
    ],
    script:
      'Sometimes a customer pays more than the price — by mistake, or as a tip. slip will not hide it and will not inflate your day with it: the receipt says how much arrived and by how much over, the books mark the row, and the day close names it once. What you do about it is yours: slip cannot send anything back.',
    limit:
      'The sale still counts at the amount asked for, never at the excess — the extra is named, not added to the day’s totals. slip cannot send anything back.',
    code: ['src/core/orders.ts', 'src/core/history.ts'],
    tests: ['tests/overpaid.test.ts', 'tests/e2e/overpaid.mjs'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'settings',
    title: 'Settings',
    why: 'The shop’s name, currency, tax, explorer and rate source in one place.',
    say: 'Choose your shop name, currency and tax rate before entering the first price.',
    where: ['Setup', 'Settings'],
    steps: [
      'Enter your shop details, currency and tax rate.',
      'Turn on Fetch the rate for me. Leave the URL empty for public prices. Pick your shop currency from the 20 live ones. Recheck menu prices after switching.',
      'Tap Save settings, then check the currency on Sell.',
      'Own a thermal printer? Under Print on payment, open Test a thermal printer. Pick the paper — 24 columns for a small slip, 32 for 58 mm, 48 for 80 mm — tick Two copies if you want a second one headed COPY, then read the preview. Tap Save test slip for a file, or send it over USB in Chrome or Edge on a desktop. The slip says TEST SLIP — no sale. The same paper and copy choices apply when you tap Print on thermal on a real receipt. Tick Kick the cash drawer to send the drawer-open pulse after each thermal receipt (only if your drawer is plugged into the printer). Tick Print paid sales on USB by itself to send a paid sale straight to the remembered printer with no tap — it never fires for a rehearsal sale, and only in a browser that can reach USB printers. In Backups, the newest seven encrypted copies you make stay on this device and can be downloaded again with the passphrase; a wiped phone loses them too. Under Menu table you can export your item list as CSV, edit it in a spreadsheet, and paste it back to replace the menu — tick Add to the existing menu to keep the old items — bad rows are named by line number and nothing is imported until every row reads cleanly. Tick up to eight items in the same place to pin them as Favourites at the top of Sell. Tax is already included in my prices switches inclusive pricing on. The Page picker sends WPC1252, CP437 or CP850 to the printer and the test slip prints the same page. In the role box at the top, Switch to cashier mode closes Settings and day closing for a busy hand while selling and refunds keep working; leaving needs the owner PIN if you set one. It is a tab session flag, not an account. Under Saved encrypted copies on this device, Use to restore loads an old encrypted snapshot straight into the restore check without downloading it first. Above Shop name you can add a small shop logo (PNG, JPEG or WebP under 28 KB): it prints in black at the top of thermal slips and A4 day sheets. Tick Remind me at day close if no backup was made in 24 h to see a Note in the Day close checklist when the newest encrypted backup on this device is over a day old. Open Paper, shop extras and settings file for one-tap printing: a price list, shelf labels, an open/closed shop sign, a Pay here standee, paper ten-stamp cards (a paper card, not an account), and an alignment test sheet for the thermal printer. Save settings file writes shop settings only — no keys, PIN, books or shift log; Load a settings file cleans the file before applying it. On a browser that offers Bluetooth printers, Send test slip over Bluetooth picks one and prints the test slip. A network printer on port 9100 can be reached with the optional helper in scripts/print-bridge.mjs using a token; slip itself never talks to the internet printer.',
    ],
    script:
      'Settings is where your shop stops being generic. Your name goes on the receipts and the day close. Your currency and tax rate decide what the totals say. The explorer is the service slip asks whether a payment has arrived — a public one by default, your own if you run one. None of this touches your money; all of it touches how honest the paperwork looks.',
    limit: 'An empty rate endpoint does not turn off automatic prices. Use Fetch the rate for me to choose.',
    code: ['src/core/settings.ts', 'src/ui/Settings.tsx'],
    tests: ['tests/settings.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'archive',
    title: 'Old days on this device',
    why: 'Keep the books fast when a year of sales is sitting in the browser.',
    say: 'Pack old days into one locked file you keep, then take those days off this phone.',
    where: ['Setup', 'Backups & staff record', 'Old days on this device'],
    steps: [
      'Pick the date to keep from — everything before that date is packed.',
      'Enter a passphrase and tap Save archive file. Keep the .sliparchive file and the passphrase somewhere else.',
      'Only after the file is saved does “Trim archived days from this device” unlock. Tap it to take those days off this phone.',
      'To bring days back, choose the .sliparchive file, enter the same passphrase and tap Restore archive.',
    ],
    script:
      'Old days pile up on the phone. Pick a date, save one encrypted file, then trim those days from the device. Restoring merges the archive back in and never deletes what is already here. The file on your disk is the only copy, and nothing is trimmed until that file is saved first.',
    limit:
      'No server copy and no passphrase reset. A trimmed day lives only in the archive file — lose it and that day is gone from this device.',
    code: ['src/core/archive.ts', 'src/ui/Archive.tsx'],
    tests: ['tests/batch20.test.ts'],
    group: 'records',
    status: 'live',
  },
];

export const MANUAL_GROUPS: ReadonlyArray<{ id: ManualEntry['group']; label: string; why: string }> = [
  { id: 'start', label: 'Start here', why: 'Set up the counter or practise with pretend money.' },
  { id: 'sell', label: 'Selling', why: 'Taking money on-chain and over Lightning.' },
  { id: 'money', label: 'Money in', why: 'Sales that arrive on a schedule.' },
  { id: 'trust', label: 'Proof', why: 'Compare receipts and check for changes to the books.' },
  { id: 'records', label: 'Records', why: 'The books, the backups and the sheet for your accountant.' },
  { id: 'advanced', label: 'When you need more', why: 'Watch addresses, pair a device or check a payment.' },
];

export function manualFor(id: string): ManualEntry | null {
  return MANUAL.find((e) => e.id === id) ?? null;
}

// Index common counter language alongside the labels printed on the screen.
const synonyms: Record<string, string> = {
  wallets: 'first sale setup mismatch wrong address wallet not ready',
  till: 'first sale stuck pending missing payment not received charge disabled paid twice',
  history: 'end of day closing cash up partial payment unpaid',
  backup: 'back up restore lost phone recovery',
  lock: 'forgot pin password unlock',
  'demo-link': 'practice first sale try demo',
  overpaid: 'too much extra overpaid',
};

function words(text: string): string {
  return text.normalize('NFD').toLowerCase().replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

const index = MANUAL.map((entry) => ' ' + words([
  entry.title, entry.why, entry.say, ...entry.where, ...entry.steps, entry.limit,
  entry.script, synonyms[entry.id] ?? '',
].join(' ')));

export function searchManual(query: string): ManualEntry[] {
  const text = words(query);
  if (!text) return query.trim() ? [] : [...MANUAL];
  const terms = text.split(' ');
  return MANUAL.filter((_, i) => terms.every((term) => index[i]!.includes(` ${term}`)));
}
