# The next 30 candidates

Written after the shop-floor batch (table service, kitchen tickets, stock, options, age prompt,
per-line discounts, manager PIN, bulk menu, archive, reports, X report, float movements, languages,
closing nudge, daily target). Nothing here is promised; each item says what "done" looks like.

## Counter

1. **Split payment** — two people pay one sale (two wallets or cash + coin). Done when one receipt shows both parts and the books never count the sale twice.
2. **Refund by card/cash mix** — record a refund split across methods. Done when the refund row stores each part and the day close reconciles both.
3. **Gift cards / store credit on the device** — sold and redeemed with a code. Done when balance, sale and redemption are append-only rows in the ledger.
4. **Tipping presets per sale** — pick a tip when paying, not only at settings time. Done when the receipt shows tip separately and the day close splits tips.
5. **Credit / tab for regulars** — "put it on my tab". Done when the tab is a visible open item on the till, not a hidden note.
6. **Item search box on the sell screen** — filter tiles by name. Done when typing narrows tiles and keyboard Enter adds the first match.
7. **Held orders list** — see all parked carts with their table labels, not one. Done when a table label on a parked cart can be resumed by tapping it.
8. **Customer display link** — a second screen showing the current cart and total. Done when it reads the same cart over a local channel and never stores a key.
9. **Receipt reprint by sale** — reprint any past receipt and kitchen ticket. Done when Books offers print with the original sale number and time.
10. **Cash drawer kick** — open the drawer from the till (ESC/POS pulse) behind a manager PIN. Done when it refuses without a PIN and logs who opened it.

## Menu and stock

11. **Stock history** — who changed a count and when. Done when each change is an audit row.
12. **Negative stock warning** — a sale that drives stock below zero still completes but is flagged. Done when Books shows the flag and the day close names it.
13. **Supplier / cost price per item** — margin on best sellers. Done when reports show margin only where cost is entered and never invent a cost.
14. **Option groups (pick one of many)** — required single-choice group vs optional add-ons. Done when the options dialog enforces the rule.
15. **Modifier stock** — oat milk runs out. Done when an option can carry its own count and a sold-out option is hidden.
16. **Catalog CSV import preview** — show what will change before replacing the menu. Done when a diff (added, changed, removed) is shown before the import button arms.

## Money and reports

17. **Z report saved as a file** — the closing-day report downloads as CSV/PDF. Done when the file matches the on-screen totals digit for digit.
18. **VAT/tax summary by rate** — a report grouping sales by tax rate. Done when the totals sum to the day's takings.
19. **Monthly and yearly summaries on screen** — not only CSV. Done when the range report has a readable summary panel.
20. **Cash reconciliation helper** — count notes and coins by denomination. Done when the count adds up in front of you and shows the variance.
21. **Float carry-over between days** — tomorrow's opening float suggested from today's counted cash. Done when it is one tap and never auto-edits a closed day.
22. **Refunds by reason over time** — a small trend panel. Done when it counts only recorded reasons and says "no reason given" honestly.

## Bookkeeping

23. **Double-entry export for accounting software** — a journal CSV (sales, refunds, taxes, cash). Done when a row per event balances to zero.
24. **Archive size and integrity check** — verify a .sliparchive opens and its chain checks before restoring. Done when the check is shown before any merge.
25. **Automatic weekly local backup reminder** — nudge on the same weekday. Done when it appears only while the last backup is older than a week.
26. **Multi-device day merge for the new fields** — table labels, notes and discounts survive a shift merge. Done when a merged day keeps both devices' line details without duplicates.

## Trust and people

27. **Per-staff PINs and audit trail** — who rang which sale, refund, discount. Done when each action carries a staff id the cashier cannot edit.
28. **Receipt signature line with public key fingerprint** — a short hash humans can compare. Done when the same fingerprint appears in the app and on paper.
29. **Language coverage in every panel** — finish the five languages beyond the till. Done when a language switch leaves no English-only buttons on Sell, Books and Settings.
30. **Screen reader pass on the sell screen** — labels for tiles, badges and dialogs. Done when the a11y suite walks Sell without an unnamed control.
