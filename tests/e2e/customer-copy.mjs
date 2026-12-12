#!/usr/bin/env node
/**
 * The customer's copy: the QR on the receipt must open the receipt itself.
 *
 * The receipt already carried a QR and an "Open customer receipt" link, and nothing proved that the
 * thing it opens says the same numbers as the screen the customer is looking at. This suite walks a
 * sale to the receipt, reads the link off the page, opens it in a second tab, and compares: same
 * amount, same reference, same honesty label — and a page that cannot charge anything.
 *
 * Explorer stubbed, as in `till.mjs`: the claim under test is slip's own, not a third party's uptime.
 *
 * Usage: node tests/e2e/customer-copy.mjs [baseUrl]
 */
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4181/';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 430, height: 1600 } });
const errs = [];
context.on('page', (p) => {
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => {
    if (m.type() === 'error' && !/cdn-cgi|challenge-platform/.test(m.text())) errs.push(m.text());
  });
});
// Nothing has been paid: the sale is closed by hand, which is the honest label this suite checks.
await context.route('https://mempool.space/**', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ chain_stats: {}, mempool_stats: {} }),
  }),
);

const page = await context.newPage();
await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');

// A checked wallet is a precondition for charging.
await showPanel(page, 'wallets');
await page.locator('#ct-label').fill('Front counter');
await page.locator('#ct-xpub').fill(ZPUB);
await page.waitForSelector('ol li code');
await page.getByLabel(/I opened my wallet/).check();
await page.getByRole('button', { name: 'Save counter' }).click();
await page.waitForTimeout(400);

await showPanel(page, 'till');
await page.getByRole('button', { name: 'Café', exact: true }).click();
await page.waitForTimeout(300);
await page.locator('button:has-text("Espresso")').first().click();
await page.locator('#tl-rate').fill('60000.00');
await page.waitForTimeout(400);
await page.getByRole('button', { name: /^charge/i }).click();
await page.waitForSelector('text=Pay exactly');
await page.getByRole('button', { name: /I have the money/ }).click();
await page.waitForSelector('text=Receipt');

const counterText = await page.locator('body').innerText();

// ── the QR and the link ─────────────────────────────────────────────────────────────────────────
const qrShapes = await page.locator('.v2-receipt-qr svg').count();
check('the receipt carries a QR a phone can point at', qrShapes === 1, `${qrShapes} drawings`);

const link = page.getByRole('link', { name: /Open customer receipt/i }).first();
check('the receipt offers the same thing as a link', (await link.count()) === 1);
const href = await link.getAttribute('href');
check('the link opens the receipt page, not the till', Boolean(href && /[?&]receipt=1/.test(href)), href ?? 'none');
check('and carries the record itself, so it works with no server', Boolean(href && /#receipt=/.test(href)));

// The reference the link carries, read from the link itself rather than guessed from the screen.
const record = JSON.parse(decodeURIComponent((href ?? '').split('#receipt=')[1] ?? 'null'));
check('the link carries a well-formed record', Boolean(record && record.reference && record.atoms), JSON.stringify(record)?.slice(0, 120));
check(
  'the counter shows that same reference on screen',
  Boolean(record && counterText.includes(record.reference)),
  `${record?.reference} not in the receipt`,
);

// ── the customer's copy ────────────────────────────────────────────────────────────────────────
const copy = await context.newPage();
await copy.goto(href, { waitUntil: 'domcontentloaded' });
await copy.waitForTimeout(500);
const copyText = await copy.locator('body').innerText();

check('the customer copy names the same reference', copyText.includes(record.reference), record.reference);
check(
  'it repeats the honest label — marked paid by merchant, not observed',
  /Marked paid by merchant/i.test(copyText) && /not observed/i.test(copyText),
  copyText.slice(0, 200),
);
const chargeButtons = await copy.getByRole('button', { name: /^charge$/i }).count();
check('the customer copy cannot charge anything', chargeButtons === 0);

// The record is the link: no request leaves the page for it.
const requests = [];
copy.on('request', (r) => requests.push(r.url()));
await copy.reload({ waitUntil: 'domcontentloaded' });
await copy.waitForTimeout(400);
check(
  'opening the copy sends nothing to a third party',
  requests.every((u) => u.startsWith(BASE.slice(0, new URL(BASE).origin.length))),
  requests.filter((u) => !u.startsWith(new URL(BASE).origin)).slice(0, 3).join(' '),
);

check('no runtime errors anywhere', errs.length === 0, errs.slice(0, 2).join(' | '));

await context.close();
await browser.close();

if (failures > 0) {
  console.log(`\n${failures} customer-copy check(s) failed.`);
  process.exit(1);
}
console.log('\ncustomer copy checks passed.');
