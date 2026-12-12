# Two phones, one day — the handoff

slip has no server. Two phones therefore keep two sets of books, and nothing here changes that.
What changed is that a day can now be **handed over**, so the two counters agree about the day they
shared instead of quietly disagreeing at closing time.

## What it is not

- **Not a sync.** Nothing happens in the background, no network is used, and the two phones never see
  each other live. A human carries a file.
- **Not a merge of your books.** Only the chosen day's sales travel. The rest of the ledger on the
  receiving phone — catalogue, wallets, watches, closures — is untouched.
- **Not a restore.** No file replaces the books on this phone; sales the bundle has and this phone
  does not are *added*, everything else is left exactly as it is.

## The flow

1. On the phone that took the sales: **Books → the day → Hand this day to another phone.** You get a
   file, `slip-day-YYYY-MM-DD.json`. It is the day's sales in the ledger's own backup format.
2. Carry it (AirDrop, email to yourself, a USB stick — anything that moves a file).
3. On the second phone: **Books → Adopt a day file** → choose the file.
4. slip answers in one sentence: how many sales it added, how many it already had and agreed with,
   how many differ, and how many belonged to a different day.
5. Close the day on one phone. Both now number the day the same way, because numbering is derived
   from the records, not stored.

## The three answers, and what each means

| answer | meaning |
| --- | --- |
| **added** | This phone never saw that sale. It is now in the books. |
| **already here and identical** | Both phones recorded the same sale, same amount, same status. Nothing to do. |
| **differ between the two phones and were left alone** | Both phones know a sale with that id and describe it differently — a different amount, a manual confirmation on one side, a different receipt number. slip does **not** pick one. The local record stays; the human decides which is right, and edits by hand. |

A conflict is not a bug in the file. It is the only honest answer: there is no way for a phone to know
which of two records saw the real payment, and a guess would put a wrong number on the closing sheet —
the one number the day close exists to make trustworthy.

## What a conflict looks like in practice

Two phones ringing up sales at the same time is fine: ids are unique per sale, so they simply add up.
A conflict needs the *same sale* to exist on both phones — which happens after a restore, a duplicated
browser profile, or a handoff adopted twice and then edited. The sentence on screen names the count;
the sale ids are visible in Books, and the fix is a manual edit, not a re-import.

## Limits worth saying out loud

- An adopted sale is *this phone's copy* of a sale it did not watch. It is not proof: only the wallet's
  own history is.
- A closure is never adopted. A day closed on one phone is closed on that phone; adopting it would let
  one device sign for another.
- Two phones still cannot close a shared day simultaneously and have slip reconcile it. Hand the day
  over, then close once.
