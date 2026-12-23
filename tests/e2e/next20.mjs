#!/usr/bin/env node
/** Shop extras: logo controls, paper extras, settings file, float desk, reprint button. */
import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4181/';
let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};
const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await context.newPage();
await marketFixture(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}?demo=1#sell`, { waitUntil: 'domcontentloaded' });

await showPanel(page, 'settings');
check('logo upload exists', (await page.locator('#st-logo').count()) === 1);
check('backup reminder toggle exists', (await page.locator('#st-backup-reminder').count()) === 1);
check('paper extras section exists', (await page.locator('[data-paper-extras]').count()) === 1);
await page.locator('[data-paper-extras] summary').click();
check('price list button exists', (await page.locator('[data-print-price-list]').count()) === 1);
check('settings export button exists', (await page.locator('[data-settings-export]').count()) === 1);
const downloadPromise = page.waitForEvent('download');
await page.locator('[data-save-alignment]').click();
const download = await downloadPromise;
check('alignment test downloads', download.suggestedFilename() === 'slip-alignment-test.bin');

// Price list opens a popup window with the shop's items.
const popupPromise = context.waitForEvent('page');
await page.locator('[data-print-price-list]').click();
const popup = await popupPromise;
await popup.waitForLoadState('domcontentloaded');
const popupText = await popup.locator('body').innerText();
check('price list popup has a heading', /Price list/i.test(popupText));
await popup.close();

await showPanel(page, 'history');
check('cash float desk exists', (await page.locator('[data-float-box]').count()) === 1);
await page.locator('#float-opening').fill('50.00');
await page.locator('#float-expected').fill('100.00');
await page.locator('#float-counted').fill('95.50');
await page.locator('[data-save-float]').click();
const floatNote = await page.locator('[data-float-note]').innerText();
check('float desk reports a short drawer', /short.*4\.50/i.test(floatNote), floatNote);
check('no page errors', errs.length === 0, errs.join('; '));

await browser.close();
if (failures > 0) {
  console.error(`\nnext20: ${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nnext20: all checks passed.');
