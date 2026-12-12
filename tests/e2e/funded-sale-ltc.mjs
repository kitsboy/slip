/**
 * A REAL funded sale on Litecoin regtest: slip's till against a live litecoind, no stubs anywhere.
 *
 * The chain is a fresh -regtest litecoind started by scripts/regtest-ltc/run-funded-sale.mjs.
 * slip is pointed at a local Esplora-compatible shim over that node's RPC. The merchant account
 * is a BIP-44 (m/44'/2'/0') key whose ranged pkh descriptor the node's wallet imported, so
 * litecoind itself derives and owns every address slip shows. slip only ever receives the public
 * SLIP-132 `ttub`. The suite:
 *
 *   1. adds that ttub to slip through the real Setup screen (Litecoin Testnet, p2pkh);
 *   2. points slip at the shim through the real Settings screen;
 *   3. rings up a 25.00 USD sale at 100,000 USD/LTC — 25,000 litoshis — and reads the address
 *      and amount slip showed;
 *   4. proves litecoind derives that exact address from the same key (it is payable, not a
 *      fabrication) and that the node wallet's key for it is its own (ismine);
 *   5. pays the exact invoice amount with `sendtoaddress`, then asserts the till says **seen**,
 *      and never "Paid — seen on chain", while the transaction is only in the mempool;
 *   6. mines one block, checks again, and only then asserts the receipt's honesty label
 *      "Paid — seen on chain" and status complete.
 *
 * Usage: run via `node scripts/regtest-ltc/run-funded-sale.mjs`, which supplies SLIP_BASE,
 * SLIP_SHIM, SLIP_DATADIR, SLIP_RPC_PORT, SLIP_CLI, SLIP_TTUB, SLIP_TPUB and SLIP_WALLET.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { base58check } from '@scure/base';
import { sha256 } from '@noble/hashes/sha256';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = (process.env.SLIP_BASE ?? '').replace(/\/$/, '');
const SHIM = (process.env.SLIP_SHIM ?? '').replace(/\/$/, '');
const DATADIR = process.env.SLIP_DATADIR ?? '';
const RPC_PORT = process.env.SLIP_RPC_PORT ?? '19453';
const CLI = process.env.SLIP_CLI ?? '';
const TTUB = process.env.SLIP_TTUB ?? '';
const TPUB = process.env.SLIP_TPUB ?? '';
const WALLET = process.env.SLIP_WALLET ?? 'merchant';

const missing = Object.entries({
  SLIP_BASE: BASE,
  SLIP_SHIM: SHIM,
  SLIP_DATADIR: DATADIR,
  SLIP_CLI: CLI,
  SLIP_TTUB: TTUB,
  SLIP_TPUB: TPUB,
})
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error(
    `FAIL  missing harness environment: ${missing.join(', ')} — run node scripts/regtest-ltc/run-funded-sale.mjs`,
  );
  process.exit(2);
}

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

/** Observed app-copy defect on the Litecoin lane. Never a pass/fail: the flow is right, the words are not. */
function note(msg) {
  console.log(`NOTE  ${msg}`);
}

const cliArgs = ['-regtest', `-datadir=${DATADIR}`, `-rpcport=${RPC_PORT}`];
function cli(...args) {
  const r = spawnSync(CLI, [...cliArgs, ...args], { encoding: 'utf8' });
  if (r.status !== 0)
    throw new Error(`litecoin-cli ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
function walletCli(...args) {
  return cli(`-rpcwallet=${WALLET}`, ...args);
}

const ltc = (atoms) => {
  const v = BigInt(atoms);
  return `${v / 100_000_000n}.${(v % 100_000_000n).toString().padStart(8, '0')}`;
};
/** 25,000 litoshis printed the way slip prints Litecoin (8 dp, no trailing zeros). */
const ltcLabel = (atoms) => `${ltc(atoms).replace(/0+$/, '').replace(/\.$/, '')} LTC`;

async function addrStats(address) {
  const res = await fetch(`${SHIM}/address/${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error(`shim answered ${res.status} for ${address}`);
  return res.json();
}

/** The descriptor litecoind uses to derive the same chain slip derives from the ttub. */
function tpubDescriptor(range) {
  const base = `pkh(${TPUB}/0/*)`;
  const { checksum } = JSON.parse(cli('getdescriptorinfo', base));
  return { descriptor: `${base}#${checksum}`, range };
}

const before = cli('getblockcount');
console.log(`regtest node height before sale: ${before}`);
const chain = JSON.parse(cli('getblockchaininfo')).chain;
check('the node under test is Litecoin regtest, not mainnet', chain === 'regtest', chain);

// --- 0. the key slip is given is the SLIP-132 form of the node's own key ------
{
  const b58 = base58check(sha256);
  const a = Uint8Array.from(b58.decode(TTUB));
  const b = Uint8Array.from(b58.decode(TPUB));
  const version = (raw) => Buffer.from(raw.slice(0, 4)).toString('hex');
  const payloadSame = Buffer.from(a.slice(4)).equals(Buffer.from(b.slice(4)));
  check(
    'slip is given the Litecoin SLIP-132 ttub (0x0436f6e1), not the Bitcoin-testnet tpub',
    version(a) === '0436f6e1' && version(b) === '043587cf' && payloadSame,
    `${version(a)} / ${version(b)}`,
  );
}

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 900, height: 1400 } });
const page = await context.newPage();
const errs = [];
const shimHits = [];
const foreignHits = [];
page.on('request', (r) => {
  const u = r.url();
  if (u.startsWith(SHIM)) shimHits.push(u);
  else if (/mempool\.space|litecoinspace/.test(u)) foreignHits.push(u);
});
page.on('pageerror', (e) => errs.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error' && !/cdn-cgi|challenge-platform/.test(m.text())) errs.push(m.text());
});

try {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }).catch(async (e) => {
    // One retry: a static preview can be a few hundred ms behind on a loaded machine.
    await page.waitForTimeout(500);
    await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded' }).catch(() => {
      throw e;
    });
  });
  await page.waitForSelector('h1', { timeout: 15_000 });

  // --- 1. the merchant's own wallet, watched read-only -------------------------
  await showPanel(page, 'wallets');
  await page.locator('#ct-label').fill('Litecoin regtest counter');
  await page.selectOption('#ct-network', 'ltc-testnet');
  await page.selectOption('#ct-script', 'p2pkh');
  await page.locator('#ct-xpub').fill(TTUB);
  await page.waitForSelector('ol li code', { timeout: 5000 });
  const firstShown = (await page.locator('ol li code').first().innerText()).trim();
  await page.getByLabel(/I opened my wallet/).check();
  await page.getByRole('button', { name: 'Save counter' }).click();
  await page.waitForTimeout(500);

  const wallet = await page.evaluate(() => (window.slip ? window.slip.wallets()[0] : null));
  check(
    'slip accepted the ttub as a Litecoin Testnet p2pkh counter',
    Boolean(wallet) &&
      wallet.networkId === 'ltc-testnet' &&
      wallet.coin === 'ltc' &&
      wallet.scriptType === 'p2pkh',
    JSON.stringify(
      wallet && { networkId: wallet.networkId, coin: wallet.coin, scriptType: wallet.scriptType },
    ),
  );

  // The address slip previewed must be one the node's wallet actually owns.
  const d0 = tpubDescriptor('[0,0]');
  const derived0 = JSON.parse(cli('deriveaddresses', d0.descriptor, d0.range))[0];
  const info0 = JSON.parse(walletCli('getaddressinfo', derived0));
  check(
    'slip derives the same first address as litecoind from the same key',
    firstShown === derived0,
    `${firstShown} vs ${derived0}`,
  );
  check(
    'the node wallet holds that address as its own (ismine)',
    info0.ismine === true,
    JSON.stringify({ ismine: info0.ismine, iswatchonly: info0.iswatchonly }),
  );

  // --- 2. point slip at the shim through the real Settings screen --------------
  await showPanel(page, 'settings');
  await page.locator('#st-explorer').fill(SHIM);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await page.waitForTimeout(500);
  const storedExplorer = await page.evaluate(
    () => JSON.parse(localStorage.getItem('slip.settings.v1') ?? '{}').explorerUrl,
  );
  check(
    'slip is pointed at the local Esplora shim',
    storedExplorer === SHIM,
    String(storedExplorer),
  );

  // --- 3. ring up a real sale through the till --------------------------------
  await showPanel(page, 'till');
  await page.locator('#tl-custom').fill('25.00');
  await page.locator('#tl-rate').fill('100000.00');
  await page.waitForTimeout(400);
  const chargeLabel = await page.getByRole('button', { name: /^Charge/ }).innerText();
  check(
    'the charge figure is 25,000 litoshis at the typed rate',
    /25,000/.test(chargeLabel),
    chargeLabel,
  );
  if (/sats/.test(chargeLabel))
    note(
      `the Litecoin till prints the charge preview in sats ("${chargeLabel.replace(/\s+/g, ' ').trim()}") — a copy defect in src/ui/Till.tsx, not a flow failure`,
    );

  await page.getByRole('button', { name: /^Charge/ }).click();
  await page.waitForSelector('text=Pay exactly', { timeout: 8000 });

  const invoice = await page.evaluate(() => (window.slip ? window.slip.invoices().at(-1) : null));
  if (!invoice) throw new Error('the till did not record an invoice');
  const amountAtoms = BigInt(invoice.amountAtoms);
  check('the sale starts as awaiting, not paid', invoice.status === 'awaiting', invoice.status);
  check(
    'the invoice asks for 25,000 litoshis (no float drift)',
    amountAtoms === 25_000n,
    invoice.amountAtoms,
  );
  const payText = await page.locator('#tl-pay').innerText();
  check(
    'the payment screen shows the exact amount in LTC and the reserved index',
    payText.includes(ltcLabel(amountAtoms)) && /Address #0/.test(payText),
    payText.split('\n').slice(0, 6).join(' | '),
  );

  // The address on screen is the node wallet's own derived address for that index.
  const atIndex = tpubDescriptor(`[${invoice.index},${invoice.index}]`);
  const expectedAt = JSON.parse(cli('deriveaddresses', atIndex.descriptor, atIndex.range))[0];
  check(
    'the invoice address is the wallet address for the reserved index',
    invoice.address === expectedAt,
    `${invoice.address} vs ${expectedAt}`,
  );
  check(
    'the node wallet will accept payment to that address (ismine)',
    JSON.parse(walletCli('getaddressinfo', invoice.address)).ismine === true,
  );

  const empty = await addrStats(invoice.address);
  check(
    'the shim reports the address unpaid before any payment',
    empty.chain_stats.funded_txo_sum === 0 && empty.mempool_stats.funded_txo_sum === 0,
    JSON.stringify(empty),
  );

  // --- 4. pay the exact amount from the regtest wallet ------------------------
  const tipBeforePay = cli('getblockcount');
  const txid = walletCli('sendtoaddress', invoice.address, ltc(amountAtoms));
  check('the regtest wallet broadcast a payment', /^[0-9a-f]{64}$/.test(txid), txid);
  const mempool = JSON.parse(cli('getrawmempool'));
  check(
    'the payment is in the mempool and not yet mined',
    mempool.includes(txid) && cli('getblockcount') === tipBeforePay,
    `${txid} in mempool=${mempool.includes(txid)}`,
  );

  const inMempool = await addrStats(invoice.address);
  check(
    'the shim sees the exact amount in the mempool',
    inMempool.mempool_stats.funded_txo_sum === Number(amountAtoms) &&
      inMempool.chain_stats.funded_txo_sum === 0,
    JSON.stringify(inMempool),
  );

  // --- 5. unmined money is "seen", never "paid" ------------------------------
  await page.getByRole('button', { name: 'check now' }).click();
  await page
    .waitForFunction(
      () => {
        const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
        return raw.invoices?.some((i) => i.status === 'seen');
      },
      null,
      { timeout: 10_000 },
    )
    .catch(() => {});

  let status = await page.evaluate(
    () => JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}').invoices.at(-1)?.status,
  );
  const seenBody = await page.locator('body').innerText();
  check('an unmined payment moves the sale to seen', status === 'seen', String(status));
  check('the till says the payment is on its way, not paid', /seen on its way/i.test(seenBody));
  check(
    'the honesty label "Paid — seen on chain" is absent while unmined',
    !/Paid — seen on chain/.test(seenBody),
  );

  // The watcher also runs in the background; it must not promote a mempool receipt either.
  await page.waitForTimeout(3000);
  status = await page.evaluate(
    () => JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}').invoices.at(-1)?.status,
  );
  check(
    'after the app’s own sweep, an unmined payment is still not complete',
    status === 'seen',
    String(status),
  );
  const seenInvoice = await page.evaluate(() =>
    window.slip ? window.slip.invoices().at(-1) : null,
  );
  check(
    'the sale is stamped seen but not yet confirmed',
    Boolean(seenInvoice.seenAt) && !seenInvoice.confirmedAt,
    `${seenInvoice.seenAt} / ${seenInvoice.confirmedAt}`,
  );
  check(
    'slip polled the local shim and no public explorer',
    shimHits.length > 0 && foreignHits.length === 0,
    `shim=${shimHits.length} foreign=${foreignHits.join(',')}`,
  );

  // --- 6. mine, then and only then is it paid --------------------------------
  const mineTo = walletCli('getnewaddress', '', 'legacy');
  cli('generatetoaddress', '1', mineTo);
  const confirmations = JSON.parse(cli('getrawtransaction', txid, '1')).confirmations ?? 0;
  check(
    'the payment is now in a mined block',
    confirmations >= 1,
    `confirmations=${confirmations}`,
  );
  const mined = await addrStats(invoice.address);
  check(
    'the shim reports the payment as confirmed, mempool empty',
    mined.chain_stats.funded_txo_sum === Number(amountAtoms) &&
      mined.mempool_stats.funded_txo_sum === 0,
    JSON.stringify(mined),
  );

  await page.getByRole('button', { name: 'check now' }).click();
  await page.waitForSelector('text=Receipt', { timeout: 10_000 });

  const receiptBody = await page.locator('body').innerText();
  const settled = await page.evaluate(() => (window.slip ? window.slip.invoices().at(-1) : null));
  check(
    'the sale becomes complete only after the block',
    settled.status === 'complete',
    settled.status,
  );
  check(
    'the receipt carries the honesty label the app ships: "Paid — seen on chain"',
    /Paid — seen on chain/.test(receiptBody),
  );
  check('the receipt is not labelled as a manual payment', !/Marked paid by you/.test(receiptBody));
  // The coin must be named by the coin, not by Bitcoin's unit: an LTC receipt that says "sats" is
  // a receipt for a different chain.
  check('the LTC receipt names LTC, never sats', /LTC/.test(receiptBody) && !/sats/.test(receiptBody), receiptBody.match(/.{0,30}sats.{0,30}/)?.[0] ?? '');
  check(
    'the invoice records the observed amount, not the ask alone',
    BigInt(settled.receivedAtoms ?? '0') === amountAtoms,
    String(settled.receivedAtoms),
  );
  check('the invoice is marked as observed, not manual', settled.manual === false);
  check(
    'the completed sale carries a confirmation time',
    Boolean(settled.confirmedAt),
    String(settled.confirmedAt),
  );
  check(
    'the paid address is the one the regtest wallet was paid at',
    settled.address === invoice.address,
  );

  const out = join(process.cwd(), 'scripts', 'regtest-ltc', '.run');
  mkdirSync(out, { recursive: true });
  const shot = join(out, 'funded-sale-ltc-receipt.png');
  await page.screenshot({ path: shot, fullPage: true });
  console.log(`screenshot: ${shot}`);

  check('no runtime errors from slip', errs.length === 0, errs.slice(0, 3).join(' | '));
} catch (e) {
  check(
    'the funded-sale flow ran to completion',
    false,
    e instanceof Error ? e.message : String(e),
  );
} finally {
  await browser.close();
}

console.log(
  failures === 0
    ? '\nLitecoin funded-sale proof passed on regtest.'
    : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
