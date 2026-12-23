#!/usr/bin/env node
/** Counter-care controls: shortcuts panel, tax inclusivity, code page, cashier role, day locks, activity log. */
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
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
await marketFixture(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}?demo=1#sell`, { waitUntil: 'domcontentloaded' });

await page.locator('body').click({ position: { x: 6, y: 6 } });
await page.keyboard.press('?');
check('? opens the shortcuts panel', await page.locator('[data-shortcuts-panel]').isVisible());
await page.keyboard.press('?');
check('? closes it again', (await page.locator('[data-shortcuts-panel]').count()) === 0 || !(await page.locator('[data-shortcuts-panel]').isVisible()));

await showPanel(page, 'settings');
check('tax inclusivity toggle exists', await page.locator('#st-tax-inclusive').count() === 1);
check('code page picker exists', await page.locator('#st-escpos-codepage').count() === 1);
check('cashier role control exists', await page.locator('[data-role-toggle]').count() === 1);
check('favourite picker exists', await page.locator('[data-favourite-picker]').count() === 1);

await showPanel(page, 'history');
check('day lock button exists', await page.locator('[data-day-lock]').count() === 1);
check('lock earlier days exists', await page.locator('[data-day-lock-before]').count() === 1);
check('X report button exists', await page.locator('[data-x-report]').count() === 1);
check('activity log exists', await page.locator('[data-audit-log]').count() === 1);
check('no page errors', errs.length === 0, errs.join('; '));

await browser.close();
if (failures > 0) {
  console.error(`\ncare: ${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\ncare: all checks passed.');
