# Plain words for the counter

Generated from the same words you can search in slip. Edit `src/manual/words.ts`, then run `npm run docs:sync`.

[Set up a wallet](MERCHANT_GUIDE.md) · [Practice a sale](TRIAL-KIT.md) · [Teach a teammate](EDUCATION.md)

## sats

The pennies of Bitcoin — small enough to price a coffee.

**In detail:** Satoshis. 100,000,000 to one bitcoin; the smallest unit.

## wallet code · xpub

Your shop’s public wallet key. It lets slip see where money goes — never move it.

**In detail:** xpub: BIP-32 extended public key: a public key plus chain code. Derives addresses; cannot sign.

## wallet rules · descriptor (BIP-380)

These public rules tell slip how to turn wallet keys into addresses.

**In detail:** Output descriptor (BIP-380–386): script type plus derivation path.

## Lightning address · LNURL

An email-shaped Lightning address. Check your wallet before handing anything over.

**In detail:** LNURL-pay asks for an invoice. Not every provider supports LNURL-verify.

## seen / spotted

The payment is on its way but not final. slip will not call this paid.

**In detail:** A valid, unconfirmed transaction in a node’s mempool.

## paid

The payment is confirmed by the network and the amount is right.

**In detail:** Mined, with the observed amount inside the configured tolerance.

## private repeat address

Customers can pay the same code without sharing a receiving address. Check your wallet yourself.

**In detail:** BIP-352: a Silent Payment code; the sender derives a unique output per payment.

## day stamp

A timestamp request for a fingerprint of your books. Submission alone is not proof.

**In detail:** OpenTimestamps: the day digest committed to Bitcoin through a Merkle tree.

## test network

Practice Bitcoin with no value, for learning the till safely.

**In detail:** A separate Bitcoin network (signet, testnet4, LTC testnet) with worthless coins.

## the thing slip will never ask for

Your seed phrase or private key. Anyone who asks for one can take your money — including us, which is why we never do.

**In detail:** A BIP-39 mnemonic or WIF/xprv private key. slip refuses these and wipes the field.

## first address · 0/0

Compare every character with the first receiving address in the same wallet account. Stop if they differ.

**In detail:** External branch 0, index 0. Your next unused address may be different.

## SLIP-132

Letters like zpub can tell an app which kind of address to make. Do not edit the letters yourself.

**In detail:** Version bytes for extended wallet keys. A prefix alone cannot prove ownership.

## NWC

A connection that can give an app wallet permissions. Never paste a connection secret into the wallet code box.

**In detail:** Nostr Wallet Connect. A connection string is not an xpub.

## Fedimint

A group runs a shared mint. Its tokens depend on that group, unlike coins in your own wallet.

**In detail:** Federated electronic cash. A mint invite is not a Bitcoin receiving address.

## PBKDF2

A slow way to turn a password into a key. Choose a long, unique password and keep it safe.

**In detail:** Password-based key derivation. It cannot recover a forgotten password.

## manual confirmation

A person says the money arrived. Check the amount in your wallet first.

**In detail:** A manual record is not an independent network check.

## thermal printer

A small shop printer that prints line by line on a paper roll. In Chrome or Edge on a desktop, slip can send a test slip, a real receipt, or the day close straight to it over USB. Pick the printer once and it is remembered for that tab.

**In detail:** A receipt printer using ESC/POS control bytes over USB, serial or network. A test slip is always headed TEST SLIP — no sale.

## test slip

A practice print that says TEST SLIP — no sale. It never counts as a receipt.

**In detail:** A check built with the same ESC/POS renderer as a sale, optionally printed in two copies with the second headed COPY.

## keep my books

A request asking the browser not to clear your shop’s records if the device runs low on space. It is a request, not a promise — keep backups.

**In detail:** The Storage API persist() permission for this origin, shown in Setup → Backups with the browser’s usage estimate.

## offline copy

The app stored in your browser so it opens without a signal. Check it once after installing; a fresh page can still need one load.

**In detail:** Service-worker precache entries for the app shell. Sales still need a connection to watch for payment.
