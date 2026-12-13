# Privacy

Short version: **Your books stay local. Online prices and payment checks contact outside services.**

## What is stored, and where

Shop records live in your browser's localStorage on the device you are using.
Shift writes also keep a durable coordination witness (including the shift log) in
IndexedDB database `slip-shift-coordination-v1`, object store `drawers`. This is local
browser storage, not a server or cross-device sync. Real and demo drawers are separate.
Failed records and unsaved-cart recovery context can remain in memory until retry or
encrypted export; an exported recovery note does not automatically become a recorded sale.
Clearing all site data removes both storage systems; take an encrypted backup first.

| Stored | Why | Sensitive because |
|---|---|---|
| Counter accounts (labels, xpubs or descriptors, first address, index) | so the till knows which wallet each counter pays into | an xpub reveals **every past and future address** of that wallet |
| Staff PIN **hash** (PBKDF2-SHA256, 200k iterations, per-PIN salt) | to name who is holding the device | not sensitive on its own; it gates people, not money |
| Till-lock **salt and hash** (PBKDF2-SHA256, 120k iterations) — never the PIN | to keep a passer-by out of the day's takings | not sensitive on its own, and nothing else is encrypted: the books stay readable to anyone with the device and developer tools |
| Shift log (hash-chained hand-off records) | so a shop can tell who held which counter and when | reveals staffing times |
| Settings, catalog, prices | to run the till | commercial information |

There is **no** account, no email, no phone number, no device identifier, and no
cross-device sync. Nothing is uploaded anywhere by slip. Backups are files **you** create and
**you** store, encrypted with a passphrase that never leaves your device.

## What leaves the device

The landing page does not need price data. The demo and new guided setups offer automatic market prices. Existing real shops keep their choice. When enabled, the visible app checks roughly every minute. CoinGecko receives a fixed BTC and LTC table request for USD, CAD, JPY, EUR, GBP and AUD. If necessary slip tries mempool.space (BTC) or litecoinspace.org (LTC). Providers see your IP and timing, not a wallet address, cart or selected fiat in the default price request. The footer counts outside requests.

Payment detection needs a chain data provider (an explorer), and **you** choose it — a public default
per network, or your own Esplora / Electrs / mempool instance in Settings. The trade-off, plainly: **a
public explorer learns which addresses you ask about, and your IP address.** What the build offers
instead:

- point slip at your own Esplora / Electrs / mempool instance in Settings;
- invoices can be created with no network at all; detection simply pauses and says so;
- turn off **Fetch the rate for me** and save to use manual prices. A custom price URL replaces the public feeds outside demo. Only use a feed for the coin you sell.

Demo payments, explorer, calendar and Lightning calls stay simulated. The only external API requests permitted by the demo are the fixed price tables. No demo code should be paid.

## Third parties in the delivery path

slip is a static file served by Cloudflare Pages. That means Cloudflare's edge sees the
request (as any web host would) and records standard access data. Two details worth knowing:

1. The zone currently injects Cloudflare's bot-detection script into the page. **slip's own
   Content-Security-Policy refuses to execute it**, so it never runs — but the bytes arrive.
   The same file served from `slip-6d6.pages.dev` carries no injection.
2. A merchant who wants none of that can host the single `index.html` anywhere, including
   from a USB stick. It works from `file://`.

## Data you should treat carefully

- **An xpub is not public.** Anyone holding it can see every address and every payment of
  that wallet, forever. That is why the backup file is encrypted even though it holds no keys.
- **The shift log** reveals when your shop is staffed. Encrypt the backup.
- **Your PIN** is only stored as a hash. If you forget it, no one can recover it — and no one
  needs to: it protects nothing but the hand-off, and a device reset re-enrols counters from
  your xpubs.

## Deleting your data

Clear the site's storage in your browser (Settings → Privacy → Site data), or use a private
window. Nothing is retained anywhere else, so there is nothing else to delete.
