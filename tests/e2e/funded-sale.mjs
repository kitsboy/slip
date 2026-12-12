/**
 * A REAL funded sale on regtest: slip's till against a live bitcoind, no stubs anywhere.
 *
 * The chain is a fresh -regtest node started by scripts/regtest/run-funded-sale.mjs. slip is
 * pointed at a local Esplora-compatible shim over that node's RPC. The merchant wallet is the
 * node's own descriptor wallet, watched read-only through its BIP-44 tpub. The suite:
 *
 *   1. adds that tpub to slip through the real Setup screen (testnet4, p2pkh);
 *   2. points slip at the shim through the real Settings screen;
 *   3. rings up a 25,000-sat sale and reads the address + amount slip showed;
 *   4. proves the node's wallet derives that exact address (it is payable, not a fabrication);
 *   5. pays the exact invoice amount with `sendtoaddress`, then asserts the till says **seen**,
 *      and never "Paid — seen on chain", while the transaction is only in the mempool;
 *   6. mines one block, checks again, and only then asserts the receipt's honesty label
 *      "Paid — seen on chain" and status complete.
 *
 * Usage: run via `node scripts/regtest/run-funded-sale.mjs`, which supplies SLIP_BASE, SLIP_SHIM,
 * SLIP_DATADIR, SLIP_RPC_PORT, SLIP_CLI, SLIP_TPUB and SLIP_WALLET.
 */

import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = (process.env.SLIP_BASE ?? '').replace(/\/$/, '');
const SHIM = (process.env.SLIP_SHIM ?? '').replace(/\/$/, '');
const DATADIR = process.env.SLIP_DATADIR ?? '';
const RPC_PORT = process.env.SLIP_RPC_PORT ?? '19443';
const CLI = process.env.SLIP_CLI ?? '';
const TPUB = process.env.SLIP_TPUB ?? '';
const WALLET = process.env.SLIP_WALLET ?? 'merchant';

const missing = Object.entries({
  SLIP_BASE: BASE,
  SLIP_SHIM: SHIM,
  SLIP_DATADIR: DATADIR,
  SLIP_CLI: CLI,
  SLIP_TPUB: TPUB,
})
  .filter(([, v]) => !v)
  .map(([k]) => k);
if (missing.length) {
  console.error(
    `FAIL  missing harness environment: ${missing.join(', ')} — run node scripts/regtest/run-funded-sale.mjs`,
  );
  process.exit(2);
}

let failures = 0;
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
}

const cliArgs = ['-regtest', `-datadir=${DATADIR}`, `-rpcport=${RPC_PORT}`];
function cli(...args) {
  const r = spawnSync(CLI, [...cliArgs, ...args], { encoding: 'utf8' });
  if (r.status !== 0)
    throw new Error(`bitcoin-cli ${args.join(' ')} failed: ${r.stderr || r.stdout}`);
  return r.stdout.trim();
}
function walletCli(...args) {
  return cli(`-rpcwallet=${WALLET}`, ...args);
}
const sats = (atoms) => `${new Intl.NumberFormat('en').format(atoms)} sats`;
const btc = (atoms) => {
  const v = BigInt(atoms);
  return `${v / 100_000_000n}.${(v % 100_000_000n).toString().padStart(8, '0')}`;
};

async function addrStats(address) {
  const res = await fetch(`${SHIM}/address/${encodeURIComponent(address)}`);
  if (!res.ok) throw new Error(`shim answered ${res.status} for ${address}`);
  return res.json();
}

const before = cli('getblockcount');
console.log(`regtest node height before sale: ${before}`);
const chain = JSON.parse(cli('getblockchaininfo')).chain;
check('the node under test is regtest, not mainnet', chain === 'regtest', chain);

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
  await page.locator('#ct-label').fill('Regtest counter');
  await page.selectOption('#ct-network', 'btc-testnet4');
  await page.selectOption('#ct-script', 'p2pkh');
  await page.locator('#ct-xpub').fill(TPUB);
  await page.waitForSelector('ol li code', { timeout: 5000 });
  const firstShown = (await page.locator('ol li code').first().innerText()).trim();
  await page.getByLabel(/I opened my wallet/).check();
  await page.getByRole('button', { name: 'Save counter' }).click();
  await page.waitForTimeout(500);

  const wallet = await page.evaluate(() => (window.slip ? window.slip.wallets()[0] : null));
  check(
    'slip accepted the regtest wallet as a testnet4 p2pkh counter',
    Boolean(wallet) && wallet.networkId === 'btc-testnet4' && wallet.scriptType === 'p2pkh',
  );

  // The address slip previewed must be one the node's wallet actually owns.
  const derived0 = JSON.parse(
    cli(
      'deriveaddresses',
      `pkh(${TPUB}/0/*)#${JSON.parse(cli('getdescriptorinfo', `pkh(${TPUB}/0/*)`)).checksum}`,
      '[0,0]',
    ),
  )[0];
  const info0 = JSON.parse(walletCli('getaddressinfo', derived0));
  check(
    'slip derives the same first address as the regtest wallet',
    firstShown === derived0,
    `${firstShown} vs ${derived0}`,
  );
  check(
    'the node wallet recognises that address as its own (ismine)',
    info0.ismine === true,
    JSON.stringify(info0.ismine),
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
    'the charge figure is 25,000 sats at the typed rate',
    /25,000 sats/.test(chargeLabel),
    chargeLabel,
  );

  await page.getByRole('button', { name: /^Charge/ }).click();
  await page.waitForSelector('text=Pay exactly', { timeout: 8000 });

  const invoice = await page.evaluate(() => (window.slip ? window.slip.invoices().at(-1) : null));
  if (!invoice) throw new Error('the till did not record an invoice');
  const amountAtoms = BigInt(invoice.amountAtoms);
  check('the sale starts as awaiting, not paid', invoice.status === 'awaiting', invoice.status);
  check(
    'the invoice asks for 25,000 sats (no float drift)',
    amountAtoms === 25_000n,
    invoice.amountAtoms,
  );
  check(
    'the payment screen shows the exact amount and index',
    new RegExp(`Pay exactly[\\s\\S]*${sats(amountAtoms)}`).test(
      await page.locator('#tl-pay').innerText(),
    ) && /Address #0/.test(await page.locator('#tl-pay').innerText()),
  );

  // The address on screen is the regtest wallet's own derived address for that index.
  const descriptor = `pkh(${TPUB}/0/*)#${JSON.parse(cli('getdescriptorinfo', `pkh(${TPUB}/0/*)`)).checksum}`;
  const expectedAt = JSON.parse(
    cli('deriveaddresses', descriptor, `[${invoice.index},${invoice.index}]`),
  )[0];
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
  const txid = walletCli('sendtoaddress', invoice.address, btc(amountAtoms));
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
  check(
    'the app does not claim it observed a confirmed payment',
    !/Receipt/.test(seenBody) || !/Paid — seen on chain/.test(seenBody),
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
  const mineTo = walletCli('getnewaddress');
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

  const out = join(process.cwd(), 'scripts', 'regtest', '.run');
  mkdirSync(out, { recursive: true });
  const shot = join(out, 'funded-sale-receipt.png');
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
  failures === 0 ? '\nFunded-sale proof passed on regtest.' : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
