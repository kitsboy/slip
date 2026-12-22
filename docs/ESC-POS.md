# ESC/POS receipts (58 mm thermal)

> **Developer note — not a merchant feature yet.** `printWhenPaid` exists and is wired to Settings,
> but no real thermal printer has produced these bytes. Treat this page as the specification for the
> module, not as a promise that printing works on any particular printer. Default browser printing at
> 80 mm remains the supported path.

`src/core/escpos.ts` turns a `SaleRow` and the shop settings into a raw ESC/POS byte stream for a
58 mm thermal receipt printer. It is a pure function: the same sale and settings always produce
the same bytes, and nothing in it touches the network, the DOM, or a float.

```ts
import { escposReceipt, escposText, type EscposOptions } from './core/escpos';

const bytes: Uint8Array = escposReceipt(sale, settings, { timeZone: 'Europe/Berlin' });
const proof: string = escposText(sale, settings, { timeZone: 'Europe/Berlin' });
```

`escposText` is the plain-text fallback: the same words, the same 32-column wrapping, no control
bytes. It is what the paper will say, so a merchant can check it in a terminal before printing.

## What the bytes are

| Bytes | Command | Meaning |
| --- | --- | --- |
| `1B 40` | `ESC @` | Reset the printer to power-on defaults. Always first. |
| `1B 74 10` | `ESC t 16` | Select code page 16, WPC1252 / Windows-1252. |
| `1B 61 01` | `ESC a 1` | Centre the shop-name heading. |
| `1B 61 00` | `ESC a 0` | Back to left alignment for the body. |
| `0A` | `LF` | One printed line. |
| `1D 56 01` | `GS V 1` | Partial cut, one point left uncut. Last, after two blank lines. |

Between those commands the stream is plain text encoded in CP1252. The amount comes from
`formatCoinAmount` on BigInt atoms, so `12,345 sats` or `1.00000001 LTC` is exact — no float ever
touches the number.

The receipt contains, in order: shop name (centred), sale reference (`receiptNumber`, else the
invoice id), local date and time, the coin amount, the honesty label and its fuller sentence,
wallet label, rail, the sale id when it differs from the printed reference, the shop's footer (or
`Thank you`), and `slip · watch-only · no keys, no server`.

### The honesty labels

The words are the ones the app already ships, exported as `RECEIPT_STATUS_LABEL` and
`RECEIPT_STATUS_DETAIL` so the paper cannot drift from the screen:

| Sale | Label | Detail |
| --- | --- | --- |
| Observed on chain | `Paid — seen on chain` | `Payment observed by slip` |
| Marked paid by the merchant | `Marked paid by you` | `Marked paid by merchant — not observed by slip` |
| Rehearsal | `REHEARSAL — nothing was charged` | `Simulated — no real payment` |
| Cancelled | `Sale cancelled — no payment` | `No payment was observed.` |

A manual sale never prints `Paid — seen on chain`. That is enforced by the function and pinned by
the tests.

## Printer classes this works with

| Model (family) | Paper | Columns | Cutter | Notes |
| --- | --- | --- | --- | --- |
| Epson TM-T20III | 58 mm | 32 | partial | the reference target for `escposReceipt` |
| Epson TM-T88VI | 80 mm | 48 | partial | set `columns: 48` |
| Generic POS-58 / 58 mm clones | 58 mm | 32 | often partial, sometimes none | pass `{ cut: false }` if cutter is absent; `{ asciiOnly: true }` if accents are garbled |
| Star TSP100 / TSP143 | 58/80 mm | 32/48 | partial | must be switched to **ESC/POS emulation**; Star Line Mode ignores these bytes |
| Network printers with a raw port | any | per model | per model | `nc <ip> 9100 < receipt.bin` from a shell, never from the browser |

Choosing settings: `columns` 16–48 (32 is Font A on 58 mm), `cut` true/false, `asciiOnly`
true when the printer maps page 16 differently or the shop name has characters CP1252 lacks.

- **58 mm ESC/POS thermal printers**, USB, serial, or Ethernet: Epson TM-T20/TM-T88 family,
  Star Micronics models running in ESC/POS emulation, and the generic "POS-58" / 58 mm clones.
- **Width:** 32 characters per line at Font A, which is what 58 mm paper fits. The `columns`
  option accepts 16–48 for other paper; 80 mm printers are usually 48 at Font A.
- **Not Star Line Mode.** A Star printer left in its native Star Line Mode will print garbage or
  ignore the cut. Switch it to ESC/POS emulation first.
- **No driver is needed for raw mode.** CUPS still needs a queue; a raw queue is enough.

## Sending a downloaded `.bin` to the printer

The app produces the bytes; it does not open a printer socket. Download the `.bin`, then from a
terminal on the machine the printer is attached to:

```sh
# 1. Find the CUPS queue name (the first column is the queue).
lpstat -p -d

# 2. Send the bytes untouched. `-o raw` is the important part: no text filter,
#    no newline translation, no added page description.
lp -d POS58 -o raw receipt.bin
```

If there is no CUPS queue yet, create a raw one (USB example; use `lpinfo -v` to find the URI):

```sh
lpadmin -p POS58 -E -v usb://EPSON/TM-T20III -m raw
lp -d POS58 -o raw receipt.bin
```

Alternatives that bypass CUPS entirely:

```sh
# USB printer device
cat receipt.bin > /dev/usb/lp0

# Network printer on the usual raw port, from a shell (not from a browser)
nc 192.168.1.50 9100 < receipt.bin
```

macOS uses the same `lp` commands. On Windows, use a raw-capable tool or
`copy /b receipt.bin \\?\USB...` only if the printer is exposed as a raw device; printing the file
through a normal application will mangle the control bytes.

Inspect the bytes before sending:

```sh
xxd receipt.bin | head -20      # starts with 1b40 1b74 10
xxd receipt.bin | tail -3       # ends with 1d56 01
```

## The honest caveat: this is download-and-print, not one-click

A browser **cannot open a raw TCP socket** to a printer on port 9100. JavaScript has no `net` or
`dgram`; a WebSocket is not raw TCP; and WebUSB/WebSerial require a user permission prompt and an
explicit implementation that slip does not have. So the flow today is:

1. generate `receipt.bin`,
2. download it,
3. run `lp -d POS58 -o raw receipt.bin` (or `cat`/`nc`) on the machine that can reach the printer.

That is deliberate and truthful: the page is serverless and the printer is not addressable from
the page's sandbox. The existing **Print receipt** button is a different path — it opens the
browser's print dialog with an HTML receipt, where the browser and the operating system's print
stack do the work.

One-click ESC/POS for a *sale* from the page would need a local helper process (a small
HTTP/WebSocket bridge on the till) or WebUSB support; neither is in this change.

What is in the app: **Settings → Test a thermal printer** (folded closed so the settings page stays
quiet). It builds the same control bytes a receipt uses (paper width 24/32/48 columns, ASCII-only,
cut, one or two copies — the second is headed `COPY`), shows a plain-text preview of exactly the
words it will print, and either saves a `.bin` test slip or, in Chrome or Edge on a desktop, sends
it straight over a USB cable with WebSerial (`baudRate 9600`, request-port picker). The slip says
`TEST SLIP — no sale`, so a test can never be mistaken for a customer receipt. A real sale also
goes straight over USB: the receipt screen's **Print on thermal** button (Chrome or Edge on a
desktop) sends the same ESC/POS bytes with the shop's paper width and two-copy setting, and the
port chosen once is remembered for the tab. The day close has **Save thermal summary** (.bin) and
**Print day close on thermal**, headed as not a receipt. Elsewhere a sale still goes through
download-and-`lp`/`nc`, or the browser's **Print receipt** button.

## Non-ASCII and code pages

The stream selects **CP1252 (code page 16)** so the em dash in `Paid — seen on chain`, the middle
dot, and ordinary Latin accents (`é`, `ü`, `ñ`) print as themselves. Characters CP1252 cannot
represent are handled before encoding:

- accented letters with no CP1252 form are decomposed (`é` → `e`);
- common symbols are spelled out (`€` → `EUR`, `…` → `...`);
- emoji, CJK, and anything else with no sensible Latin spelling are removed;
- runs of spaces are collapsed, so a removed glyph does not leave a hole.

If a printer ignores `ESC t 16` (some clones map page numbers differently), pass
`{ asciiOnly: true }`. Everything is then transliterated to printable ASCII and the em dash
becomes a hyphen. It is less pretty and never mojibake.

The cutter command is `GS V 1` (partial). A printer without a cutter should be called with
`{ cut: false }`; one that wants a full cut needs `GS V 0` instead, which is a one-line change in
`escposReceipt`.
