interface Entry {
  readonly plain: string;
  readonly term: string;
  readonly technical: string;
}

export const WORDS: readonly Entry[] = [
  {
    term: 'sats',
    plain: 'The pennies of Bitcoin — small enough to price a coffee.',
    technical: 'Satoshis. 100,000,000 to one bitcoin; the smallest unit.',
  },
  {
    term: 'wallet code · xpub',
    plain: 'Your shop’s public wallet key. It lets slip see where money goes — never move it.',
    technical:
      'xpub: BIP-32 extended public key: a public key plus chain code. Derives addresses; cannot sign.',
  },
  {
    term: 'wallet rules · descriptor (BIP-380)',
    plain: 'These public rules tell slip how to turn wallet keys into addresses.',
    technical: 'Output descriptor (BIP-380–386): script type plus derivation path.',
  },
  {
    term: 'Lightning address · LNURL',
    plain: 'An email-shaped Lightning address. Check your wallet before handing anything over.',
    technical: 'LNURL-pay asks for an invoice. Not every provider supports LNURL-verify.',
  },
  {
    term: 'seen / spotted',
    plain: 'The payment is on its way but not final. slip will not call this paid.',
    technical: 'A valid, unconfirmed transaction in a node’s mempool.',
  },
  {
    term: 'paid',
    plain: 'The payment is confirmed by the network and the amount is right.',
    technical: 'Mined, with the observed amount inside the configured tolerance.',
  },
  {
    term: 'private repeat address',
    plain:
      'Customers can pay the same code without sharing a receiving address. Check your wallet yourself.',
    technical: 'BIP-352: a Silent Payment code; the sender derives a unique output per payment.',
  },
  {
    term: 'day stamp',
    plain: 'A timestamp request for a fingerprint of your books. Submission alone is not proof.',
    technical: 'OpenTimestamps: the day digest committed to Bitcoin through a Merkle tree.',
  },
  {
    term: 'test network',
    plain: 'Practice Bitcoin with no value, for learning the till safely.',
    technical: 'A separate Bitcoin network (signet, testnet4, LTC testnet) with worthless coins.',
  },
  {
    term: 'the thing slip will never ask for',
    plain:
      'Your seed phrase or private key. Anyone who asks for one can take your money — including us, which is why we never do.',
    technical: 'A BIP-39 mnemonic or WIF/xprv private key. slip refuses these and wipes the field.',
  },
  {
    term: 'first address · 0/0',
    plain:
      'Compare every character with the first receiving address in the same wallet account. Stop if they differ.',
    technical: 'External branch 0, index 0. Your next unused address may be different.',
  },
  {
    term: 'SLIP-132',
    plain:
      'Letters like zpub can tell an app which kind of address to make. Do not edit the letters yourself.',
    technical: 'Version bytes for extended wallet keys. A prefix alone cannot prove ownership.',
  },
  {
    term: 'NWC',
    plain:
      'A connection that can give an app wallet permissions. Never paste a connection secret into the wallet code box.',
    technical: 'Nostr Wallet Connect. A connection string is not an xpub.',
  },
  {
    term: 'Fedimint',
    plain:
      'A group runs a shared mint. Its tokens depend on that group, unlike coins in your own wallet.',
    technical: 'Federated electronic cash. A mint invite is not a Bitcoin receiving address.',
  },
  {
    term: 'PBKDF2',
    plain:
      'A slow way to turn a password into a key. Choose a long, unique password and keep it safe.',
    technical: 'Password-based key derivation. It cannot recover a forgotten password.',
  },
  {
    term: 'manual confirmation',
    plain: 'A person says the money arrived. Check the amount in your wallet first.',
    technical: 'A manual record is not an independent network check.',
  },
  {
    term: 'thermal printer',
    plain:
      'A small shop printer that prints line by line on a paper roll. In Chrome or Edge on a desktop, slip can send a test slip, a real receipt, or the day close straight to it over USB. Pick the printer once and it is remembered for that tab.',
    technical: 'A receipt printer using ESC/POS control bytes over USB, serial or network. A test slip is always headed TEST SLIP — no sale.',
  },
  {
    term: 'test slip',
    plain: 'A practice print that says TEST SLIP — no sale. It never counts as a receipt.',
    technical: 'A check built with the same ESC/POS renderer as a sale, optionally printed in two copies with the second headed COPY.',
  },
  {
    term: 'keep my books',
    plain:
      'A request asking the browser not to clear your shop’s records if the device runs low on space. It is a request, not a promise — keep backups.',
    technical: 'The Storage API persist() permission for this origin, shown in Setup → Backups with the browser’s usage estimate.',
  },
  {
    term: 'offline copy',
    plain:
      'The app stored in your browser so it opens without a signal. Check it once after installing; a fresh page can still need one load.',
    technical: 'Service-worker precache entries for the app shell. Sales still need a connection to watch for payment.',
  },
];
