# Litecoin regtest funded-sale proof

One real sale, end to end, against a live `litecoind -regtest` — no stubs, no mocks, no mainnet.

```
node scripts/regtest-ltc/run-funded-sale.mjs
```

It starts the node on a fresh local datadir (`scripts/regtest-ltc/.run/datadir`), creates a
wallet, mines 101 blocks, mints a BIP-44 `m/44'/2'/0'` merchant account key and imports its ranged
`pkh` descriptor into that wallet, starts a Litecoin Esplora-compatible shim over the node's RPC,
serves the built app with `vite preview`, and runs `tests/e2e/funded-sale-ltc.mjs`, which:

1. adds the account's public **ttub** (SLIP-132 Litecoin testnet, `p2pkh`) to slip through Setup
   as a Litecoin Testnet counter;
2. points slip at the shim through Settings;
3. rings up 25.00 USD at 100,000 USD/LTC — 25,000 litoshis — and proves the address slip showed is
   the address litecoind derives from the same key, and that the wallet holds the key for it
   (`ismine`);
4. pays it from the regtest wallet with `sendtoaddress`;
5. **asserts the till says "seen on its way" and never "Paid — seen on chain" while the payment is
   only in the mempool**;
6. mines one block, checks again, and only then asserts status `complete` and the receipt label
   `Paid — seen on chain`.

Exit code is 0 only if every check printed `PASS`. If `litecoind` is missing the harness fails
loudly with the install step rather than skipping.

## Installing litecoind (cold machine, no apt, no systemd)

The task named `litecoin-0.21.4.1`, but **that release does not exist on the download server**:
`https://download.litecoin.org/litecoin-0.21.4.1/` answers HTTP 404 (the 0.21 line went 0.21.4 →
0.21.5 → … → 0.21.5.8). This harness uses the newest published Linux release at the time of
writing, **0.21.5.8**, from the official site:

```bash
mkdir -p ~/.local/litecoin-dl && cd ~/.local/litecoin-dl
curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/linux/litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz
curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/linux/litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz.asc
curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/SHA256SUMS.asc
curl -sSLO https://download.litecoin.org/litecoin-0.21.5.8/davidburkett38-key.pgp

grep 'litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz$' SHA256SUMS.asc | sha256sum -c -

# Optional but checked once while building this harness:
gpg --import davidburkett38-key.pgp
gpg --verify SHA256SUMS.asc
gpg --verify litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz.asc litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz

tar -xzf litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz -C ~/.local
mkdir -p ~/.local/bin
ln -sf ~/.local/litecoin-0.21.5.8/bin/litecoind    ~/.local/bin/litecoind
ln -sf ~/.local/litecoin-0.21.5.8/bin/litecoin-cli ~/.local/bin/litecoin-cli
```

Published hash for the tarball, and what the download produced:

```
43200c9f9d65ebc126ea5833ca9429e144c4b3273da6bb9f4e89fd7450ab1be9  litecoin-0.21.5.8-x86_64-linux-gnu.tar.gz
```

Both the clearsigned `SHA256SUMS.asc` and the detached tarball signature verified as a good
signature from `David Burkett <davidburkett38@gmail.com>`, fingerprint
`D356 21D5 3A1C C6A3 4567 58D0 3620 E9D3 87E5 5666`. GPG reports that key as *unknown trust*,
because the key itself was downloaded from the same host; that is verification against the site's
published signature, not against a web-of-trust path. Report it as such.

`LITECOIND=/path/to/litecoind` overrides discovery. The node runs as a child process on
`127.0.0.1:19453` (RPC) and `127.0.0.1:19454` (P2P, not listening), never as a system service, and
is stopped at the end of the run.

## Files

- `lib.mjs` — litecoind discovery, cookie-authenticated JSON-RPC, `litoshis → LTC` without floats,
  and the Litecoin public-key version bytes (`tpub`/`ttub`).
- `litecoin-esplora-shim.mjs` — read-only Esplora shim: `GET /address/:addr`,
  `/address/:addr/utxo`, `/tx/:txid`, `/blocks/tip/height`, backed by `getblock` /
  `getrawtransaction` / `getrawmempool`.
- `run-funded-sale.mjs` — the orchestrator described above.
- `tests/e2e/funded-sale-ltc.mjs` — the assertions, run by the orchestrator. It is not part of
  `tests/e2e/run-all.mjs`.

## What differs from the Bitcoin harness (`scripts/regtest/`)

The structure is deliberately the same; five things are genuinely different.

1. **No `ltc-regtest` network in slip.** slip ships `ltc-mainnet` and `ltc-testnet` only. Litecoin
   Core's regtest chainparams are the same as testnet4 for the parts that matter here: p2pkh
   version `0x6f`, p2sh `0x3a`, bech32 HRP `rltc` (confirmed against `getnewaddress` on this
   node). So the counter is added as `ltc-testnet` with `p2pkh`, exactly the way the BTC harness
   uses `btc-testnet4` p2pkh against Bitcoin regtest. The honest mapping is documented, not hidden.
2. **No descriptor wallets, so no `listdescriptors`.** Litecoin Core 0.21.5.8 answers
   `createwallet … descriptors=true` with `Descriptor wallets not supported`. The BTC harness reads
   the wallet's own BIP-44 `tpub`; here the harness mints the account key, imports its ranged
   `pkh(tprv/0/*)` descriptor (`0..200`) into the node's legacy wallet, and hands slip only the
   public `ttub`. The node therefore derives and owns every address slip shows (`ismine` is true),
   while slip still sees public material only.
3. **Two spellings of the same key.** litecoind's descriptor parser accepts Bitcoin-testnet `tpub`
   (`0x043587cf`) and rejects SLIP-132 `ttub` (`0x0436f6e1`); slip wants the `ttub`. The harness
   re-encodes the same 74-byte payload under both prefixes and the suite asserts the version bytes
   differ while the payload is identical — then that slip's address equals litecoind's.
4. **RPC shape.** Litecoin Core 0.21 returns `scriptPubKey.addresses: [addr]`, not
   `scriptPubKey.address`, so the shim reads all known shapes.
5. **Ports and build fallback.** RPC/P2P `19453/19454`, shim `3013`, preview `4184`, so both
   harnesses can run side by side. Because `npm run build` type-checks `tests/` as well as `src/`,
   the runner falls back to `vite build` **only** when every `tsc` error is under `tests/`, and
   still runs `check-csp` and `scan-bundle` on the fresh bundle. A `src/` type error is a hard stop.

## What this does and does not prove

Proves: a sale created in the real UI is watched through the configured explorer, a payment in the
mempool is reported as **seen** only, and the sale becomes **complete** with the receipt label the
app actually ships (`Paid — seen on chain`) only after the transaction is mined. The invoice address
is the node wallet's own derived address for the reserved index, the amount is exact litoshis, and
slip consulted only the local shim — no public Litecoin explorer.

Does not prove: anything about Litecoin mainnet, MWEB, Lightning, or a merchant's hardware wallet.
Regtest coins have no value.

## Copy defects observed on the Litecoin lane (not fixed, not blocking)

These are cosmetic and outside this task's "only touch `src/` if it blocks the flow" rule:

- The till's charge preview uses `formatSats` unconditionally, so an LTC till shows
  `Charge 25,000 sats` (`src/ui/Till.tsx`, the `chargeSats` block).
- The receipt's big amount is `formatSats(receipt.amountAtoms)`, so a paid LTC sale prints
  `25,000 sats` while the payment screen correctly shows `0.00025 LTC`.
- The rate line under the charge button says `Bitcoin price not set` / `… per Bitcoin` on an LTC
  counter, and the payment screen's small print says "Scan with any Bitcoin wallet".

The flow itself is correct: amounts, derivation, status transitions and the honesty label are
right; only the units/coin words are wrong in those three places.
