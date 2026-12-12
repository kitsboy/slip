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
    say: 'Any word on screen you do not know is written out in normal English here, with the technical name underneath in case you need it.',
    where: ['Learn', 'the word that stopped you'],
    steps: [
      'Open Learn.',
      'Scroll to the word that stopped you.',
      'Read the plain meaning first; the exact name and its definition sit underneath it.',
      'Nothing here is required reading — it is a reference, not a step.',
    ],
    script:
      'This is the dictionary. Every strange word on the till is here in plain English, with the technical name underneath if you need to look it up somewhere else. Nothing on this page takes money or changes a setting. If a word confuses you mid-sale, open Learn, read one line, and go back.',
    limit: 'A glossary can explain a word; it cannot make slip hold money. The no-custody limits are unchanged.',
    code: ['src/ui/Glossary.tsx'],
    tests: ['tests/app.test.tsx'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'wallets',
    title: 'Your wallets',
    why: 'slip never holds money, so a wallet here is only a public address slip watches for you.',
    say: 'slip does not keep your money. You paste in the public code from your own wallet app, and slip watches that code to see whether customers paid.',
    where: ['Wallets', 'Add a wallet'],
    steps: [
      'Open your own wallet app first and find its receive code — one public code, never a seed phrase.',
      'Not sure where it is? Pick your wallet app at the top of Setup and slip names the exact taps for it.',
      'Paste that code into slip as a new wallet.',
      'Compare address 0/0 — the first address slip shows — with the same first address in your own wallet.',
      'Tick the box only when the two match, then save. If they do not match, stop and start again.',
    ],
    script:
      'slip is not a wallet. It never holds a coin, so there is nothing here for a thief to take. What you paste in is the public half of your wallet — the half that can only look. slip uses it to watch for money and to show customers where to pay. Before a wallet can be used, you check one thing yourself: the first address slip shows must be the same first address your own wallet shows. Tick that box only when you have seen both.',
    limit: 'A wallet is unusable until you confirm address 0/0 yourself — slip will not do it for you.',
    code: ['src/core/accounts.ts', 'src/ui/Counters.tsx'],
    tests: ['tests/accounts.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'till',
    title: 'Take a payment',
    why: 'Ring up a sale in four taps and show a QR that pays your wallet directly.',
    say: 'Tap what you sold, press Charge, show the code, and watch the screen until it says paid.',
    where: ['Till'],
    steps: [
      'Pick the wallet taking this sale and type the rate you were quoted — the price of one whole coin in your money.',
      'Tap the items, or type a custom amount, or use tip jar mode if the customer decides the amount.',
      'Press Charge. The QR now names the exact amount and an address nobody else has used.',
      'Let the customer pay. The screen says “seen” when the payment is on its way and “paid” when it has landed.',
      'Wait for “paid” before handing anything over. “Seen” is not “paid”.',
    ],
    script:
      'This is the counter. Ring up what the customer is buying — tap an item, or type an amount. Press Charge. The code on screen asks for exactly that amount, at an address reserved for this one sale. Now watch the status word. Seen means the payment exists but is not in a block yet — do not hand over the coffee. Paid means it has landed in a block. And if the screen says marked paid by you, that is your own word, not the chain’s, and slip says so on every record it keeps.',
    limit: 'slip can only check a payment while the payment screen is open, or at the next launch.',
    code: ['src/core/orders.ts', 'src/ui/Till.tsx'],
    tests: ['tests/till.test.ts'],
    group: 'sell',
    status: 'live',
  },
  {
    id: 'lightning',
    title: 'Lightning payments',
    why: 'Coffee-sized sales belong on Lightning, and they can still land in your own wallet.',
    say: 'For small, fast sales: slip asks your Lightning wallet for an invoice, shows it as a code, then asks again every few seconds whether it was paid.',
    where: ['Lightning'],
    steps: [
      'Enter your Lightning address — the name@wallet.example your wallet app gave you.',
      'Type the amount and the rate, then press request an invoice.',
      'Show the QR to the customer.',
      'Leave the screen open: slip asks your wallet every five seconds whether it settled.',
    ],
    script:
      'Lightning is the fast rail, for amounts that should not wait for a block. You type the Lightning address your wallet gave you, and slip asks that wallet for an invoice for this sale. The customer scans it and pays. slip then asks your wallet every five seconds whether that invoice was settled. If your wallet cannot be asked, slip will not pretend the payment is confirmed — it says the sale can only be confirmed by eye.',
    limit: 'If your wallet gives no verify link, the sale can only be confirmed by eye — and slip says so.',
    code: ['src/core/providers/lnurl.ts', 'src/ui/Lightning.tsx'],
    tests: ['tests/lnurl.test.ts'],
    group: 'sell',
    status: 'live',
  },
  {
    id: 'requests',
    title: 'Rent and standing requests',
    why: 'Money that arrives on a schedule still needs a due date and an address.',
    say: 'For regular money — rent, a subscription, a running tab — you set up the ask once with an amount and a due date, then show its code when it falls due.',
    where: ['Requests'],
    steps: [
      'Name the request, choose the wallet, the amount and how often it repeats.',
      'When it falls due, open it and show the QR.',
      'When the money has arrived, press mark paid — that rolls it forward to the next due date.',
    ],
    script:
      'Some money arrives on a schedule: rent, a subscription, a running tab. A request stores the ask — who, which wallet, how much, how often. When the date comes round you open it, show the code, and the customer pays your wallet as usual. When the money has landed, you press mark paid and it rolls forward. A request is a reminder, not a payment: only a completed sale proves the money arrived.',
    limit: 'A request is an ask, not a payment: only a completed invoice proves money arrived.',
    code: ['src/core/requests.ts', 'src/ui/Requests.tsx'],
    tests: ['tests/till.test.ts'],
    group: 'money',
    status: 'live',
  },
  {
    id: 'history',
    title: 'History and the day close',
    why: 'The sheet your accountant asks for, produced from the sales you actually took.',
    say: 'Every sale you took, one day at a time: the totals, the CSV for a spreadsheet, the sheet you can print, a range when you need a week, and the file that carries a day to your other phone.',
    where: ['Books'],
    steps: [
      'Pick a day at the top. The list and the totals belong to that day only.',
      'Read the totals by rail — on-chain, Lightning, manual — with recorded refunds already subtracted.',
      'Download the CSV for a spreadsheet, or press Print on A4 for the sheet a person signs.',
      'Need a week or a month? Set From and To, then press Download this range. Days with no sales stay in the file, so a quiet day is visible instead of missing.',
      'Second phone taking sales too? Press Hand this day to another phone, carry the file over, and press Adopt a day file there. Both counters then agree about the day.',
      'Refund to give? Press refund on the sale. slip writes the ask — amount, memo, and a payment link for your own wallet — and records the refund after you send it yourself.',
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
    why: 'A customer can prove a sale happened without asking you for anything.',
    say: 'A receipt carries a short code. Paste or scan that code here and slip checks it against the day’s books and tells you what it finds.',
    where: ['Books', 'Verify'],
    steps: [
      'Open Verify.',
      'Paste the proof text that sits under the receipt QR — or press Camera and point it at the code.',
      'Read the verdict: this sale is on this device, the amounts match, or the code is not from these books.',
    ],
    script:
      'A customer can walk away with a receipt, and later prove the sale happened without asking you for anything. The receipt carries a short line of text under its QR. Paste it into Verify, or use the camera. slip compares it against its own books and answers in one sentence: this sale is here and matches, or it is not from this device. A proof is a record, not a signature — it proves what was written down, not who wrote it.',
    limit: 'A proof is a record, not a signature: it cannot prove who wrote it, only what was recorded.',
    code: ['src/core/proof.ts', 'src/ui/Verify.tsx'],
    tests: ['tests/proof.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'anchor',
    title: 'Day book and proof',
    why: 'Stamping a day proves the books existed then, without trusting anyone.',
    say: 'A stamp puts a fingerprint of one day’s books into a public calendar, so later you can prove nobody edited that day afterwards.',
    where: ['Books', 'Anchor'],
    steps: [
      'Choose the day and read the digest — one long string that stands for every sale that day.',
      'Press stamp to submit that digest to a public calendar.',
      'Keep the receipt file. Later, re-hash the same day and compare: if the digest is identical, nothing changed.',
    ],
    script:
      'A stamp is how you prove a day’s books have not been edited since. slip turns the whole day into one long fingerprint, then hands that fingerprint to a public calendar that writes it into Bitcoin. Anyone can check it later without trusting you or us. Stamped is not confirmed: the calendar confirms in its own time, and slip tells you which of the two you are looking at.',
    limit: 'Stamped is not confirmed: the Bitcoin attestation arrives in the calendar’s own time.',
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
    where: ['Watchlist'],
    steps: [
      'Add a name, the address, and which network it is on.',
      'Press check.',
      'Read the balance and the moment it was read. The timestamp is the point: a number without a time is a rumour.',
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
    why: 'Move a wallet to a second till with a QR, because public material needs no secrecy.',
    say: 'This copies a watch-only wallet to a second phone with a QR code, so both counters watch the same wallet.',
    where: ['Wallets', 'Pair'],
    steps: [
      'Choose the wallet and show its code.',
      'On the second device, open Pair, scan or paste the code, and import.',
      'On that device, confirm address 0/0 before it is allowed to take money.',
    ],
    script:
      'A second till can watch the same wallet. You show a QR from the first device, the second one scans it, and now both can take sales into the same addresses. Nothing secret crosses the gap — the code is the public half only. But the imported wallet arrives unchecked, so the second device must compare address 0/0 with your own wallet before it takes a single sale.',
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
    say: 'One public address you can give out forever. A wallet that understands silent payments makes a fresh address for each customer, so nobody can link your sales together.',
    where: ['Lightning', 'Silent Payments'],
    steps: [
      'Paste your sp1 or tsp1 address — the receiving half, never a scan key.',
      'Enter the amount and the rate, then show the QR.',
      'When the customer pays, mark the sale as a manual confirmation, and say so honestly.',
    ],
    script:
      'A silent payment address is one address you can give out forever. Your customer’s wallet quietly makes a new one-time address from it, so two customers cannot be linked by looking at the chain. The trade is this: slip can show the request, but it cannot watch for the payment, because watching needs your private scan key — and slip will never hold a key.',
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
    say: 'A practice shop with pretend money. Take a sale, watch how it settles, then leave without touching your real books.',
    where: ['Manual', 'open the demo shop'],
    steps: [
      'Open the Manual and press “open the demo shop”.',
      'Take a sale: it becomes paid on its own after a few seconds, because the explorer is simulated.',
      'Try the Lightning card too: the address is pre-filled and settles in about four seconds.',
      'Press exit demo when you are done. Your real books are untouched — the demo has its own drawer.',
    ],
    script:
      'Before you buy anything or paste a real wallet, use the demo shop. It is a pretend café with pretend money: ring up a coffee, watch it settle in seconds, try the Lightning card, and see what a sale looks like when it is paid, seen, or marked by hand. The demo keeps its own drawer, so nothing you practise here appears in your real books.',
    limit: 'Demo money is pretend and the explorer is simulated. Nothing leaves the device.',
    code: ['src/demo/scenario.ts', 'src/demo/fakeExplorer.ts'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'findsale',
    title: 'Find a sale',
    why: 'A customer comes back with a receipt and no invoice number.',
    say: 'If someone comes back and you cannot remember which sale it was, type whatever you do remember and the day’s list narrows to it.',
    where: ['Books', 'Find a sale'],
    steps: [
      'Type the amount, the end of the address, the time, or the invoice id.',
      'Watch the day’s list narrow; the day’s totals stay visible beside it.',
      'Open the match to see the whole record.',
    ],
    script:
      'A customer comes back with a receipt and no invoice number. Type what you do remember — an amount, the last few characters of an address, a rough time — and the day’s list narrows to the matches. The totals do not change while you search: finding a sale must never look like changing one.',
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
    say: 'When nobody is buying, the screen shows the time, today’s total and the last sale — nothing that invites a tap.',
    where: ['Settings', 'Assistance', 'quiet clock'],
    steps: [
      'Switch it on in Settings → Assistance.',
      'The till now shows the time, today’s takings and the last sale.',
      'Touch it to go back to the till when a customer arrives.',
    ],
    script:
      'Between customers the screen does not need to look like a spreadsheet. Quiet clock shows the time, what you have taken today, and the last sale — big and calm, with nothing to press by accident. It is display only: nobody can ring up a sale through it.',
    limit: 'It is display only: nothing is taken while it is showing.',
    code: ['src/ui/WallClock.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'livetest',
    title: 'Live 100 sat test',
    why: 'Prove a rail works with real money before a real price depends on it.',
    say: 'Spend a tiny real amount — about a hundred sats — to prove that payments actually arrive before you trust the rail with a real sale.',
    where: ['Settings', 'Assistance', 'live 100 sat test'],
    steps: [
      'Switch it on in Settings → Assistance.',
      'Choose Lightning and paste your own Lightning address, or signet and paste a signet address.',
      'Scan with a phone and pay 100 sats.',
      'Watch slip report that it settled — that is the proof, not the promise.',
    ],
    script:
      'Before a real price depends on a rail, spend a hundred sats on it. This test creates a tiny real invoice to your own address and waits for it to settle, so you find out now whether your wallet and your explorer agree, instead of finding out in front of a customer. Signet coins come from a faucet and are worth nothing on purpose.',
    limit: 'It spends your money, not slip’s — slip has none. Test coins on signet come from a faucet.',
    code: ['src/ui/LiveTest.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'letter',
    title: 'Weekly letter',
    why: 'A week of takings written as sentences you can print and keep.',
    say: 'A short written summary of the week — how much came in, on which rail, and which days were quiet — that you can print and keep.',
    where: ['Settings', 'Assistance', 'weekly letter'],
    steps: [
      'Switch it on in Settings → Assistance.',
      'Read the week: takings, rails, refunds, and the days with nothing.',
      'Press print if you want it on paper for a folder.',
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
    say: 'One page you print and stand by the till, so a customer who has never used bitcoin can read what happens when they pay.',
    where: ['Manual', 'A QR for your customers', 'Print the sheet'],
    steps: [
      'Press Print the sheet on this page.',
      'Stand it beside the till so it can be scanned from a metre away.',
      'A customer scans it and reads what happens when they pay — before they pay.',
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
    why: 'Every helper on screen can be turned off, so a busy counter can stay quiet.',
    say: 'Everything helpful can be switched off. If a hint, a ring or a rehearsal mode gets in your way at a busy counter, turn it off in one place.',
    where: ['Settings', 'Assistance'],
    steps: [
      'Open Settings and scroll to Assistance.',
      'Switch off anything that reads as noise — explanations, rings, the footer digest, rehearsal.',
      'Press Save settings.',
      'If rehearsal is on, remember: a rehearsed sale is never written to the books and never watched.',
    ],
    script:
      'This app talks a lot, on purpose, because a first-time merchant needs it to. When you no longer need it, silence it here. None of these switches changes how money is handled — they only change how much slip explains itself while you work.',
    limit: 'Rehearsal is a practice mode: a rehearsed sale is never written to the books and never watched.',
    code: ['src/core/settings.ts', 'src/ui/Settings.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'selftest',
    title: 'Prove it works',
    why: 'Check that the copy of slip on this device still does its arithmetic correctly.',
    say: 'Five checks you can run in a few seconds that prove the copy of slip on this phone still does its maths correctly.',
    where: ['Settings', 'Prove it works'],
    steps: [
      'Press run the check.',
      'Read five ticks: address, amount, sats, QR, proof.',
      'If one fails, stop taking payments on this device until you understand why.',
    ],
    script:
      'If you are suspicious of an app, make it prove itself. This check recomputes the five things slip does that must never be wrong: turning a public code into addresses, converting a price, writing sats without losing a hundredth, drawing a QR, and hashing a receipt. Five ticks mean the copy on this device has not been altered. It does not mean the app is perfect, and it does not mean slip holds keys — it never does.',
    limit: 'It proves the maths has not been altered — not that the whole app is safe. slip still holds no keys.',
    code: ['src/core/selftest.ts', 'src/ui/SelfTest.tsx'],
    tests: ['tests/assist.test.ts'],
    group: 'trust',
    status: 'live',
  },
  {
    id: 'manual',
    title: 'This manual',
    why: 'Every panel explains itself here, in the same words the build checks.',
    say: 'The page you are on: every part of slip in plain English, with where to tap, what happens, and the one limit you must not forget.',
    where: ['Manual'],
    steps: [
      'Search for the plain word you would use — cash, rent, proof, refund.',
      'Read Where to go, then the numbered steps in order.',
      'Read the limit line before relying on a feature. It is there because something is genuinely not possible.',
      'Press Video script on any card to read the narration for that section — the same words the short videos use.',
    ],
    script:
      'This page is written from the same list the build checks, so it cannot describe a feature that no longer exists. Each card says what the panel is for, where to find it, the steps in order, the honest limit, and the script for its video. If a card is missing here, the panel is missing from the app.',
    limit: 'If a panel is missing from this page, it is missing from the app — the build fails otherwise.',
    code: ['src/manual/entries.ts', 'src/ui/Manual.tsx'],
    tests: ['tests/guide.test.ts'],
    group: 'start',
    status: 'live',
  },
  {
    id: 'backup',
    title: 'Backups',
    why: 'One encrypted file holds your wallets, your PIN, your staff log and your books.',
    say: 'One file, locked with a passphrase you choose, that holds your wallets, your PIN, your staff log and your books — so a lost phone is not a lost day.',
    where: ['Backup'],
    steps: [
      'Choose a passphrase you will remember. slip cannot recover it for you.',
      'Press export and keep the file somewhere you would keep a bank statement — not only on the same phone.',
      'To restore on a new device, open the file there, preview it first, then confirm.',
      'Preview is non-mutating: nothing is replaced until you confirm.',
    ],
    script:
      'A phone can be lost, dropped or stolen. One file fixes that, if you make it today rather than the day before you need it. The file is locked with a passphrase you choose, and it holds the public side of your wallets, your PIN, your staff log and every sale. Restoring shows you a preview first, so you can look before you replace anything.',
    limit: 'The file holds public wallet material only. If you lose it, your money is still safe — only the records are lost.',
    code: ['src/core/backup.ts', 'src/ui/Backup.tsx'],
    tests: ['tests/backup.test.ts'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'lock',
    title: 'Till lock',
    why: 'A PIN that keeps a passer-by out of the day’s takings when the phone is left on the counter.',
    say: 'A four-digit PIN that asks for itself whenever the page is opened, so a passer-by cannot read the day’s takings off a phone left on the counter.',
    where: ['Settings', 'Till lock'],
    steps: [
      'Settings → Till lock → type a PIN twice → Set the PIN.',
      'Choose how long the till may sit untouched before it locks, or press Lock now.',
      'It asks for the PIN every time the page is opened.',
      'Forgotten PIN? Recover from your backup file on a fresh device — there is no reset.',
    ],
    script:
      'A phone left on the counter is a phone a stranger can pick up. The till lock puts a PIN in front of the books. It is a curtain, not a safe: anyone with the device and the right tools can still open the browser storage, so keep the backup file, and keep the phone with you. A forgotten PIN is recovered from that backup, and only from that backup.',
    limit:
      'It is a curtain, not encryption: the books live in this browser, and anyone with the device and its own tools can read them. A forgotten PIN is recovered from the backup file on a fresh device — slip cannot reset it for you.',
    code: ['src/core/lock.ts', 'src/ui/Lock.tsx'],
    tests: ['tests/e2e/lock.mjs'],
    group: 'records',
    status: 'live',
  },
  {
    id: 'overpaid',
    title: 'A payment above the ask',
    why: 'What slip says when more money arrives than the sale asked for — and what it does not do.',
    say: 'If a customer pays more than the price, slip says so plainly and adds only the price to the day’s takings — the extra is named, never counted.',
    where: ['Till', 'the receipt', 'Books'],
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
    say: 'Your shop’s name, your money, your tax rate, and which explorer slip asks about payments all live here.',
    where: ['Settings'],
    steps: [
      'Change a value.',
      'Press save — nothing is applied until you do.',
      'Leave the rate endpoint empty unless you want slip to fetch a price: typing the rate yourself is the safest default.',
    ],
    script:
      'Settings is where your shop stops being generic. Your name goes on the receipts and the day close. Your currency and tax rate decide what the totals say. The explorer is the service slip asks whether a payment has arrived — a public one by default, your own if you run one. None of this touches your money; all of it touches how honest the paperwork looks.',
    limit: 'The rate endpoint is optional: leaving it empty means you type the rate, which is the safest default.',
    code: ['src/core/settings.ts', 'src/ui/Settings.tsx'],
    tests: ['tests/settings.test.ts'],
    group: 'start',
    status: 'live',
  },
];

export const MANUAL_GROUPS: ReadonlyArray<{ id: ManualEntry['group']; label: string; why: string }> = [
  { id: 'start', label: 'Start here', why: 'The two things to do before your first sale.' },
  { id: 'sell', label: 'Selling', why: 'Taking money on-chain and over Lightning.' },
  { id: 'money', label: 'Money in', why: 'Sales that arrive on a schedule.' },
  { id: 'trust', label: 'Proof', why: 'Showing that a sale, and a day, really happened.' },
  { id: 'records', label: 'Records', why: 'The books, the backups and the sheet for your accountant.' },
  { id: 'advanced', label: 'When you need more', why: 'Watching, pairing, privacy rails.' },
];

export function manualFor(id: string): ManualEntry | null {
  return MANUAL.find((e) => e.id === id) ?? null;
}

export function searchManual(query: string): ManualEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...MANUAL];
  return MANUAL.filter((e) =>
    [e.title, e.why, e.say, e.limit, ...e.where, ...e.steps].join(' ').toLowerCase().includes(q),
  );
}
