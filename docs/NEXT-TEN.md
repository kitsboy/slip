# What is actually open

**Current state lives in [`../LATEST-UPDATE.md`](../LATEST-UPDATE.md) and [`STATUS.md`](STATUS.md).**
This page is the queue: what is open, and what "done" would look like. Items marked **closed** keep
their text as acceptance history; do not re-open them without a reason and a new "done when".

As of 2026-12-12 nothing in Part 1 is blocked by code we have not written. Everything left needs a
human, a funded wallet, a printer or a phone: a real sale paid from a real wallet, the camera on a real
code, a first-run trial by a stranger, A4 on paper, a thermal printer, two counters, a launcher icon.
[`TRIAL-KIT.md`](TRIAL-KIT.md) is the tickable sheet for those.

**Print on payment / ESC/POS:** built in core and wired to a setting (`printWhenPaid`, off by default),
tested, but **not approved for release as a silent path** — nothing prints without the merchant turning
it on, and a real thermal printer has never been in a merchant's hands. Settings now carries a
**Test a thermal printer** block (paper width 32/48 columns, ASCII-only, cut) that saves a clearly
labelled TEST SLIP — no sale, or sends it over USB in Chrome/Edge desktop. The default browser print
window at 80 mm remains the supported way to print.

The queue below is ordered by what a merchant would notice, not by what is easiest.

Rewritten 2026-11-12 at v0.31.59, and extended the same day with the review's proposals. The old list
was written at v0.31.25 and had drifted: five of its ten items had shipped by the time anyone read it
again, and one pointed at a file that does not exist. A list that lies is worse than no list, because
the next person trusts it.

Two rules for this document:

- an item stays only while it is true;
- every item says how we would know it is finished, and whether a robot can finish it.

**Part 1** is what the build cannot yet do. **Part 2** is the proposal queue from the 2026-11-12 review,
in the order I would take it. Nothing in Part 2 is promised; it is a queue with reasons.

---

# Part 1 — open in the product

## 1.1 Prove the camera on a real phone — **blocked on a human thumb**

`public/_headers` ships `Permissions-Policy: camera=(self)` and the Scan button asks for
`facingMode: 'environment'`. Everything up to the permission prompt is right; only a phone can confirm
the rest.

**Done when:** a shopkeeper taps "Scan the zpub", allows the camera, and the public code lands in the
field. **A robot cannot finish this.**

## 1.2 A funded sale on a real chain — **blocked on a captcha**

Every sale so far has been a demo or a rehearsal. The LTC testnet faucet (`cypherfaucet.com`) sits
behind Cloudflare Turnstile, which needs fingers.

**Done when:** real testnet coins move to a counter address, slip reports `seen`, then `confirmed`, and
the day close carries the sale. Then the same again on mainnet, with money that matters.

## 1.3 A stranger runs the trial — **blocked on a person**

`docs/MERCHANT-TRIAL-LTC.md` has never been run by anyone who did not write it. Every "it works" so far
is the author with a robot browser.

**Done when:** one shopkeeper, unaided, gets from a blank phone to a printed day close, and the notes
from that run are attached to this file.

## 1.4 Print on payment — **shipped behind a setting; the printer is still unproven** (see 2.7)

A receipt prints through the browser's own print window at 80mm, which is fine. What is missing is
printing *by itself* when money lands, and a raw ESC/POS path for the printer many cafés already own
(no auto-cut, no second copy for the kitchen).

**Done when:** a setting exists and a real thermal printer produces a receipt without a tap.

## 1.5 The customer leaves with nothing — **closed 2026-12-12** (see 2.6)

**Shipped:** the receipt carries a QR that opens the customer's own copy (`?receipt=1&…`) — the sale,
its proof code, and a plain sentence about what slip did not observe. It is one self-contained page, no
account, no email, and it refuses to imply a signature. What remains is the human check: a real customer
scanning it off paper.

**Done when:** a customer can keep something, and that something says out loud what slip did **not**
observe. **Any version that implies a signature is refused** — slip holds no key.

## 1.6 Two counters, one set of books — **closed in the app, 2026-12-22** (see 2.8)

One browser is still one till, and there is still no server or account. But each till can hand the
day over as a file, and the master phone's History → **Adopt a day file** now takes several till
files from the same day and merges them in one go (`mergeDayBundles`): sales, refunds and day-close
notes land in one set of books, and a duplicate of the same sale is recognised, not double-counted.

**Done when:** either a two-device story exists that keeps the no-custody rule, or the site says plainly
that a shop with two counters keeps two tills. **Met by the file-merge story (multi-till merge at
close, v0.32.0); each till keeps its own keyless browser and the merge is explicit, not a sync.**

## 1.7 No real install on a phone since the icon fix — **blocked on a device**

Chromium's own installability verdict is green locally and live, and the wordmark icon is on the
manifest. No Android or iOS launcher has been asked since.

**Done when:** a phone offers "Install" and the home-screen icon is the slip wordmark.

## 1.8 The printed A4 has never touched paper — **blocked on hardware**

The A4 day close is measured in Chromium's PDF output (one page, columns right, footer intact). Nobody
has printed it on a shop's printer.

**Done when:** a page comes off a real printer with no column shifted and the totals right.

## 1.9 The tap targets — **closed in browser checks, 2026-12-13**

Four scan fields now wrap their hints instead of shrinking the input. The file picker is measured at its clickable label and tested by tapping it. Keep checking on phones with a real keyboard and camera.

---

# Part 2 — the queue (proposals from the review, 2026-11-12)

Ordered by what costs the merchant most if we skip it. The first three are one small ship, and none of
them is a visible feature — they are about the shop's data surviving the week.

## 2.1 Ask the browser to keep the data — **do first, small**

`navigator.storage.persist()` is never called. Everything a shop owns lives in localStorage, and a
browser evicts site data under disk pressure — iOS is the worst offender, and a till that sits closed
for a week is exactly when it happens.

**Do:** call it once at boot, remember the answer, and say it plainly in Settings ("the browser has
agreed to keep this shop on this device" / "it has not — take a backup today"). When the answer is no,
that sentence is the prompt.

**Done when:** Settings shows a real answer read from `navigator.storage.persisted()`, and a supporting
phone reports persistent storage after first open.

## 2.2 A backup nudge with a date — **do first, small**

The encrypted `.slip` file is now the **only** recovery for a lost phone, a wiped browser, or a forgotten
till-lock PIN. Nothing on screen ever says when it was last taken.

**Do:** record the date of the last successful export; put *"Last backup: 12 days ago"* on the day close
with the button beside it; say "never" plainly when it is never.

**Done when:** the day close states the age of the last backup, and it changes after an export.

## 2.3 Say something when a save fails — **do first, small**

`save()` is a bare `setItem`. A full disk throws inside a click handler, and the sale looks taken but
was never stored. There is no `try/catch` and no quota handling anywhere in the codebase.

**Do:** wrap the store, keep one visible "not saved" state that cannot be missed (a banner, not a
toast), and stop the till looking settled while the last write failed.

**Done when:** a forced quota error produces a visible warning and the sale is not shown as recorded.

## 2.4 A receipt number the customer and the accountant can both use — **closed 2026-12-12**

**Shipped:** `src/core/day-sequence.ts` numbers every sale within its day ("sale 14 of 2026-12-12") and
prints that number on the roll, the A4 close and the CSV; cancelled sales are numbered and marked, not
skipped. The unbroken-number check is `tests/day-sequence.test.ts`.

**Do:** a per-day sequence ("sale 14 of the day") printed on the roll, the A4 close and the CSV, with
cancelled sales numbered and marked rather than skipped.

**Done when:** every completed sale in a day carries a number, the numbers are unbroken across the day,
and the printed close and the CSV agree with each other and with the screen.

## 2.5 "Yesterday was never closed" — **closed 2026-12-12**

**Shipped:** the first open of a new day puts one line above the till — *"Yesterday was not closed; its
takings are still open"* — with the button to close it. `tests/day-sequence.test.ts` covers the line
appearing and clearing.

**Do:** on the first open of a new day, one line above the till — *"Yesterday was not closed; its
takings are still open"* — with the button to close it.

**Done when:** a shop that skips a close is told on the next open, and the line goes when it is closed.

## 2.6 Something the customer keeps — the shape for 1.5

**Do:** a QR on the receipt that opens that customer's own copy (the sale, its proof code, and what slip
did not observe), built like `?explain=1`: one self-contained page, no account, no email.

**Done when:** a customer can keep their record on their own phone, and the page refuses to imply a
signature.

## 2.7 Print by itself, and a raw ESC/POS path — **built, waiting on a printer** (1.4, restated)

**Do:** a Setting ("print when money lands"), then an ESC/POS driver for the common 58/80mm printers,
documented per model, with the caveat that a printer is the one thing slip cannot verify.

**Done when:** a real thermal printer produces a receipt without a tap, and the model is named in the doc.

## 2.8 Two counters, one shop — decide, do not drift

**Do:** either the two-device story (a pairing code that merges two tills' books at close, no server;
design note first) or a plain sentence on the site and in the guide — two counters, two tills.

**Done when:** the answer is written, and the guide and the site say the same thing.

## 2.9 The bundle diet — **closed 2026-12-12, first real cut**

Wire size had reached 248 KB against the 230 KB target, and the raw page had crossed its 800 KB ceiling
(810 KB), which turned CI red on every push from v0.31.73.

**Done:** `npm ls @noble/curves` showed two copies — 1.7.0 at the top, 1.4.2 nested under
`@scure/btc-signer`, each with its own `@noble/hashes`. `package.json` now overrides both to one version.
That is 38 KB off the page: **810 → 772 KB raw, 248 → 235 KB gzip**, 28 KB of raw headroom, no feature
removed and no address changed (every golden vector in `tests/derive.test.ts` still matches).

**2026-12-13:** The production build uses classic JSX and pools repeated strings without removing the parts bench. See [release evidence](../LATEST-UPDATE.md) for current measurements. Both ceilings remain unchanged. The smaller gzip target remains open.

**Standing rule now:** a dependency bump that adds a second copy of a crypto library is a bundle
regression. `scripts/measure-modules.mjs` prints every module by rendered size — run it before a diet.


## 2.10 Tap targets between 44 and 48 — **closed 2026-12-12**

`node scripts/tap-audit.mjs http://127.0.0.1:4181` now reports **0 under the 44px floor and 6 under the
48px target** across sell, books, money, setup, learn and more (it was about 164 in the 44–48 band). The
six are the same 98×44 "exit demo" button on every screen, which is deliberate: a demo escape hatch
should not grow into a primary control.


## 2.11 The proofs batch — **closed 2026-12-12, six items at once**

Picked for what they would catch, not what they would add. Measured after: 745 unit tests (was 710),
29 browser suites, build 773 KB raw / 236 KB gzip.

| Item | What it now proves |
| --- | --- |
| CSP drift gate | `scripts/check-csp.mjs` runs inside `npm run build`: the head must carry a policy, every inline script's SHA-256 must be allowed, no allowed hash may be stale, and the head version must match `package.json`. It found that the live page had **no CSP meta at all** — the injection matched a `</head>` inside the print template string. |
| Deploy proof | `scripts/head-meta.mjs <url> <ver>` blanks script bodies, reads the head, exits non-zero. `deploy.sh` uses it instead of grepping the bundle. |
| Key hygiene | `tests/key-hygiene.test.ts` (8): eight private formats refused by name at `validateAccountInput`, `parseDescriptor` and `assertNotSecret`; a key inside `wpkh(…)` gets the loud message, not a grammar complaint; no refusal echoes the material; a public xpub still passes. |
| Money maths | `tests/money-fuzz.test.ts` (17, seeded mulberry32 — no new dependency): inclusive tax, discount and rate round-trips across 2dp/0dp/8dp currencies. |
| Restore drill | `tests/backup-drill.test.ts` (10): export → wipe → restore returns the same shop, addresses re-derived from the restored keys. Found and fixed the real bug: the UI omitted `slip.settings.v1`. |
| A4 print | `tests/e2e/print-a4.mjs` (17 checks, in `SUITES`): one-page PDF, printed total equals the screen total, no fixed bar inside the sheet or overlapping it, ink measured for contrast, two prints byte-identical. |
| Gate parity | CI's `verify` job now runs `lint-tokens` and `contrast-audit --strict` (it never did); `npm run gates` runs the same chain locally. `console-check.mjs` repaired — it had been filling a renamed field and throwing into a file nobody read — and added to `SUITES`. |


---

## Closed since the old list (kept so nobody re-opens them)

| Item | Outcome |
| --- | --- |
| Setup reads as a path, not a form | Named steps, remaining count in words, and every blocked Continue still focusable (D-83). |
| Retire the v1 skin | `?skin=v1` is gone; `pre-v2-2026-11-10` is the rollback story. |
| One honest failure screen | `Failure.tsx` — what happened / what is safe / what to do next. |
| Find a sale again | Search over the day's rows in Books. |
| The four real failure paths | `states.mjs` and `boot-fallback.mjs` cover no rate, no network, wrong chain, wallet offline. |
| A one-page "what slip cannot do" | The limits panel in More, behind one 48px row. |
| Ship the Fable brief | There is no `BRIEF-FOR-FABLE-V3.md`; the V2 brief is the shipped one. |
| Keep the public repo small | Generated screenshots are untracked and ignored. |
| Navigation speed | Measured: every tab switch is about one frame of work, no long tasks. Unproven on a real phone, which is 1.7's kind of problem, not this list's. |
| Overpayment passes silently | `receivedAtoms` is recorded, Books marks the row, the printed day close names the extra, and the totals stay at the ask. |
| Anybody can open the till | Till lock: a 4–8 digit PIN, PBKDF2 hash, locks on open and after N quiet minutes. |
| A wizard suite that went red on a slower runner | It waited for `h1`, which the setup screens also have; it now waits for `#tl-charge`. Green on CI. |
