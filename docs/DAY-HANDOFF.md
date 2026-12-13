# Two phones, one closing sheet

Choose one phone to close the day. You can add missing sales from the other phone, but nothing
syncs back. Each till should have its own receiving account. Pairing or restoring a wallet doesn't
coordinate the next address between devices.

## Move the sales

1. Stop taking sales on both phones. Check the same shop date, resolve pending payments and keep each phone's CSV and [encrypted backup](MERCHANT_GUIDE.md#5-back-up-and-actually-keep-the-file).
2. On the sending phone: **Books → select the date → Hand this day to another phone**. Find `slip-day-YYYY-MM-DD.json`.
3. Transfer it privately to the closing phone. **This JSON file isn't encrypted.** The invoice list is filtered by day, but the file can contain other ledger data. Don't post it or treat it as a customer receipt.
4. On the closing phone: **Books → Adopt a day file**. Choose only a trusted file for the intended date. Read the result and check that date in Books.

## Read the result

| Message | What to do |
|---|---|
| Added | Check the new sales against the sending phone. Adoption adds invoices, not refund records, wallet setup or day closures. |
| Already here and identical | The fields slip compares agree. Don't count that sale twice. This isn't a full audit of both records. |
| Differ and were left alone | The local copy stayed. Compare both CSVs by invoice ID with wallet history and manual notes. Re-importing doesn't choose a winner. |
| Another day or unreadable file | Check dates on both phones. Export the intended day again from the original phone. Don't edit the JSON. |

## Before closing

Compare the combined sale count and amounts **by coin**, including manual payments and refunds,
against both source reports. Check coin labels especially if the receiving phone lacks a wallet.
A refund on the sending phone doesn't automatically reduce the receiving total. Don't send it again.
If anything differs, keep both originals and reconcile outside slip before relying on a combined sheet.
Only when the records agree, [close once](MERCHANT_GUIDE.md#3j-close-the-day) on the chosen phone.

[Glossary](GLOSSARY.md) · [Refunds](REFUNDS.md)
