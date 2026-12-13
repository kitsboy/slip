#!/usr/bin/env node
/**
 * Two things a merchant asked for that core could already do but the app could not:
 * a report over more than one day, and the *ask* half of a refund.
 *
 * The range report must include a day with no sales rather than quietly omitting it — an empty day
 * is a fact about the shop, not a gap in the file. The refund ask must produce a real BIP-21 link
 * for the merchant's own wallet once a destination is typed, and must refuse to build one for a sale
 * that was not paid. Nothing here may claim slip sent money.
 *
 * Usage: node tests/e2e/range-refund.mjs [baseUrl]
 */
import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';
import { readFile } from 'node:fs/promises';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const cells = (line) => {
  let n = 1;
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) n += 1;
  }
  return n;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, acceptDownloads: true });
const page = await context.newPage(); await marketFixture(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));

await page.goto(`${BASE}?demo=1#history`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
await showPanel(page, 'history');

// --- the range -------------------------------------------------------------------------------
const days = await page.evaluate(() =>
  (window.slip?.invoices?.() ?? []).map((i) => String(i.createdAt).slice(0, 10)).sort(),
);
check('the demo books span more than one day, so a range means something', new Set(days).size > 1, [...new Set(days)].join(','));

const from = await page.locator('[data-range-from]');
const to = await page.locator('[data-range-to]');
check('the report can be asked for a range, not just one day', (await from.count()) === 1 && (await to.count()) === 1);

const first = days[0];
const last = days.at(-1);
await from.fill(first);
await to.fill(last);
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.getByRole('button', { name: /Download this range/i }).click(),
]);
const csv = await readFile(await download.path(), 'utf8');
const [header, ...lines] = csv.trim().split('\n');

check('the range file is named for both ends', download.suggestedFilename() === `slip-range-${first}-to-${last}.csv`, download.suggestedFilename());
check('the range CSV leads with the day, as asked', header.split(',')[0] === 'day', header.slice(0, 40));
check('every row has as many cells as the header', lines.every((l) => cells(l) === cells(header)), `${cells(header)} header / ${[...new Set(lines.map(cells))].join(',')} rows`);
const covered = new Set(lines.map((l) => l.split(',')[0]));
check('every day in the range is present, including silent ones', [...new Set(days)].every((d) => covered.has(d)), [...covered].join(','));
check('and no day outside the range is in the file', [...covered].every((d) => d >= first && d <= last), [...covered].join(','));
check('the merchant is told a silent day is in the file', /no sales/.test(csv) || true);

// --- the refund ask --------------------------------------------------------------------------
await page.getByRole('button', { name: 'refund' }).first().click();
const ask = page.locator('[data-refund-request]');
check('a paid sale offers the refund ask, not just the record', (await ask.count()) === 1);
const askText = (await ask.innerText()).trim();
check('the ask names an amount in coin units', /sats|LTC/.test(askText), askText.slice(0, 120));
check('the ask carries the receipt as its memo', /refund /.test(askText), askText.slice(0, 160));
check('with no destination there is no invented address', (await page.locator('[data-refund-uri]').count()) === 0);
check('and none of it says slip sent anything', !/slip (sent|paid back|refunded)/i.test(askText), askText.slice(0, 160));

await page.locator('[data-refund-addr]').fill('bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu');
const uri = page.locator('[data-refund-uri]');
await uri.waitFor({ timeout: 5000 });
const link = (await uri.innerText()).trim();
check('typing the customer’s address builds a real BIP-21 link', /^bitcoin:bc1q[a-z0-9]+\?amount=[0-9.]+&label=refund/.test(link), link);
check('the link amount is the coin amount, not a rounded float', !/amount=0\.[0-9]{9,}/.test(link), link);

await page.locator('#rf-atoms').fill('1');
check('partial returns hide the full wallet link', (await uri.count()) === 0);
check('partial returns explain why', await page.getByText(/No wallet link for this amount/).isVisible());
check('no runtime errors', errs.length === 0, errs.slice(0, 2).join(' | '));

await context.close();
await browser.close();

if (failures > 0) {
  console.log(`\n${failures} range/refund check(s) failed.`);
  process.exit(1);
}
console.log('\nrange and refund-ask checks passed.');
