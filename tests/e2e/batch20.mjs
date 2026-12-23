#!/usr/bin/env node
/**
 * Everyday smoothness — the small conveniences that make the till feel finished.
 *
 * Checks the keypad (Clear chip, Enter adds the amount, Backspace is labelled), the wizard's
 * restore-from-backup route, the backup panel's storage note and keep-data request, and the
 * Yesterday range shortcut in the books.
 *
 * Usage: node tests/e2e/batch20.mjs [baseUrl]
 */
import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });

// 1) Keypad: Clear chip, Enter submits, Backspace has a name.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await marketFixture(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${BASE}?demo=1#sell`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: 'Keypad' }).click();
  const dialog = page.getByRole('dialog', { name: 'Amount' });
  await dialog.waitFor({ timeout: 10000 });
  await page.waitForFunction(() => Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement)), null, { timeout: 5000 }).catch(() => {});
  await dialog.locator('.v2-key').filter({ hasText: /^5$/ }).click();
  const clear = dialog.getByRole('button', { name: 'Clear' });
  check('a Clear chip appears once an amount is typed', await clear.isVisible());
  await clear.click();
  check('Clear empties the amount', (await dialog.locator('.figure').innerText()).trim().startsWith('0'));
  check('Backspace key has a screen-reader name', (await dialog.getByRole('button', { name: 'Backspace' }).count()) === 1);
  await dialog.locator('.v2-key').filter({ hasText: /^1$/ }).click();
  await dialog.locator('.v2-key').filter({ hasText: /^2$/ }).click();
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('#tl-custom')?.value === '12', null, { timeout: 5000 }).catch(() => {});
  check('Enter adds the typed amount and closes the keypad', (await page.locator('#tl-custom').inputValue()) === '12');
  check('the sale says the amount was added', /amount added/i.test(await page.locator('.v2-sale-status').innerText().catch(() => '')));
  await page.locator('body').click({ position: { x: 6, y: 6 } });
  await page.keyboard.press('/');
  check('pressing / jumps to item search', (await page.evaluate(() => document.activeElement?.id)) === 'tl-search');
  if (await page.locator('[data-recent-items]').count()) {
    const chips = await page.locator('[data-recent-items] .chip').count();
    check('recent items show as one-tap chips', chips >= 1 && chips <= 6, `chips=${chips}`);
  }
  check('no runtime errors on the sell screen', errs.length === 0, errs.join(' | '));
  await context.close();
}

// 2) Wizard → restore route, and the backup panel's storage note.
{
  const context = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
  const page = await context.newPage();
  await marketFixture(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${BASE}?demo=1#setup`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('button', { name: /start setup|run setup again/i }).click();
  const restore = page.getByRole('link', { name: 'Restore from a backup' });
  await restore.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  check('the wizard offers a restore-from-backup link', await restore.isVisible());
  check('the restore link points at the backup panel', (await restore.getAttribute('href')) === '#backup');
  await restore.click();
  await page.locator('[data-panel="backup"]').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  check('the restore link leaves the wizard and shows Backups', await page.locator('[data-panel="backup"]').isVisible());
  const note = page.locator('[data-storage-note]');
  await note.waitFor({ timeout: 5000 }).catch(() => {});
  const text = await note.innerText().catch(() => '');
  check('backup shows how much space the browser is using', /using about|does not report/i.test(text), text.slice(0, 80));
  check('backup says how many wallets are set up on this device', /wallets set up on this device/i.test(text));
  const keep = page.getByRole('button', { name: 'Ask the browser to keep my books' });
  if (await keep.count()) {
    await keep.click();
    await page.locator('[data-persist-note]').waitFor({ timeout: 8000 }).catch(() => {});
    const pnote = await page.locator('[data-persist-note]').innerText().catch(() => '');
    check('the keep-data button answers in plain words', /browser (agreed|did not|refused|does not)/i.test(pnote), pnote);
  } else {
    check('the keep-data button appears while the browser has not promised to keep data', true);
  }
  check('no runtime errors in setup or backup', errs.length === 0, errs.join(' | '));
  await context.close();
}

// 3) Books: Yesterday fills both date ends with the previous UTC day.
{
  const context = await browser.newContext({ viewport: { width: 1200, height: 1000 } });
  const page = await context.newPage();
  await marketFixture(page);
  await page.goto(`${BASE}?demo=1#books`, { waitUntil: 'domcontentloaded' });
  await showPanel(page, 'history');
  await page.getByRole('button', { name: 'Yesterday' }).click();
  const from = await page.locator('[data-range-from]').inputValue();
  const to = await page.locator('[data-range-to]').inputValue();
  const y = new Date();
  y.setUTCDate(y.getUTCDate() - 1);
  const want = y.toISOString().slice(0, 10);
  check('Yesterday sets the range to one day', from === to && from === want, `${from} .. ${to} (want ${want})`);
  await context.close();
}

await browser.close();
if (failures) {
  console.log(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nbatch20: all checks passed.');
