# Regtest funded-sale proof

One real sale, end to end, against a live `bitcoind -regtest` — no stubs, no mocks, no mainnet.

```
node scripts/regtest/run-funded-sale.mjs
```

It starts the node on a fresh local datadir (`scripts/regtest/.run/datadir`), mines 101 blocks, creates
a descriptor wallet, serves an Esplora-compatible shim over the node's RPC, serves the built app with
`vite preview`, and runs `tests/e2e/funded-sale.mjs`, which:

1. adds the node wallet's BIP-44 **tpub** to slip through Setup (testnet4, p2pkh);
2. points slip at the shim through Settings;
3. rings up 25,000 sats and proves the address slip showed is the wallet's own derived address;
4. pays it from the regtest wallet with `sendtoaddress`;
5. **asserts the till says "seen" and never "Paid — seen on chain" while the payment is only in the mempool**;
6. mines one block, checks again, and only then asserts status `complete` and the receipt label
   `Paid — seen on chain`.

Exit code is 0 only if every check printed `PASS`. If `bitcoind` is missing the harness fails loudly
with the install step rather than skipping.

## Installing bitcoind (cold machine, no apt, no systemd)

Official Linux x86_64 tarball, ~94 MB for 32.1 (~50 MB for 29.0):

```bash
mkdir -p ~/.local/bitcoin-dl && cd ~/.local/bitcoin-dl
curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/bitcoin-32.1-x86_64-linux-gnu.tar.gz
curl -O https://bitcoincore.org/bin/bitcoin-core-32.1/SHA256SUMS
sha256sum -c <(grep 'bitcoin-32.1-x86_64-linux-gnu.tar.gz' SHA256SUMS)
tar -xzf bitcoin-32.1-x86_64-linux-gnu.tar.gz -C ~/.local
mkdir -p ~/.local/bin
ln -sf ~/.local/bitcoin-32.1/bin/bitcoind    ~/.local/bin/bitcoind
ln -sf ~/.local/bitcoin-32.1/bin/bitcoin-cli ~/.local/bin/bitcoin-cli
```

`BITCOIND=/path/to/bitcoind` overrides discovery. The node is started as a child process on
`127.0.0.1:19443`, never as a system service, and is stopped at the end of the run.

## Files

- `lib.mjs` — bitcoind discovery, cookie-authenticated JSON-RPC, `atoms → BTC` without floats.
- `esplora-shim.mjs` — read-only Esplora shim: `GET /address/:addr`, `/address/:addr/utxo`,
  `/tx/:txid`, `/blocks/tip/height`, backed by `getblock` / `getrawtransaction` / `getrawmempool`.
- `run-funded-sale.mjs` — the orchestrator described above.

## What this does and does not prove

Proves: a sale created in the real UI is watched through the configured explorer, a payment in the
mempool is reported as **seen** only, and the sale becomes **complete** with the receipt label the app
actually ships (`Paid — seen on chain`) only after the transaction is mined. Amounts are exact atoms.

Does not prove: anything about mainnet, Lightning, or a merchant's hardware wallet. Regtest coins have no
value; the address encoding is testnet (`m…`/`n…` p2pkh), which regtest shares.
