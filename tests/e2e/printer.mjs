#!/usr/bin/env node
/**
 * Printer test slip and phone install help — the human-facing edges of print and install.
 *
 * Proves three things a merchant can rely on without owning a printer: the ESC/POS test slip is
 * built from the same bytes as a receipt and says TEST SLIP — no sale; the chosen paper width and
 * page survive Save settings; and the footer tells iPhone users the only route Safari offers
 * (Share → Add to Home Screen), while an installed app offers the offline-copy check.
 *
 * What stays a human trial: paper actually coming out of a real thermal printer, and a phone
 * accepting the launcher icon.
 *
 * Usage: node tests/e2e/printer.mjs [baseUrl]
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

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });

// 1) Settings → test slip, download, and persistence.
{
  const context = await browser.newContext({ viewport: { width: 1200, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  await marketFixture(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${BASE}?demo=1#settings`, { waitUntil: 'domcontentloaded' });
  await showPanel(page, 'settings');
  const box = page.locator('[data-escpos-test]');
  check('settings shows the thermal printer test block', await box.isVisible());
  check('the printer test block starts folded', (await box.evaluate((el) => el.open)) === false);
  await box.locator('summary').click();
  const previewText = await box.locator('[data-escpos-preview]').innerText();
  check('the on-screen preview shows the same test slip words', /TEST SLIP/.test(previewText) && /no sale/i.test(previewText));
  check('the preview says the printer width and that it is only a test', previewText.includes('32') && /same\s+bytes/i.test(previewText));

  await page.selectOption('#st-escpos-columns', '48');
  await page.check('#st-escpos-ascii');
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    box.getByRole('button', { name: 'Save test slip' }).click(),
  ]);
  const file = await download.path();
  const bytes = await readFile(file);
  const text = new TextDecoder('windows-1252').decode(bytes);
  check('the saved test slip is named .bin', download.suggestedFilename() === 'slip-escpos-test.bin', download.suggestedFilename());
  check('the slip says TEST SLIP and no sale', text.includes('TEST SLIP') && /no sale/i.test(text));
  check('the slip carries the chosen width and page', text.includes('48') && text.includes('ASCII only'));
  check('the slip opens with ESC/POS init bytes', bytes[0] === 0x1b && bytes[1] === 0x40, `${bytes[0]},${bytes[1]}`);
  check('the action reports where it went', /test slip saved/i.test(await page.locator('[data-printer-note]').innerText().catch(() => '')));

  await page.getByRole('button', { name: 'Save settings', exact: true }).click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await showPanel(page, 'settings');
  check('paper width survives Save settings', (await page.locator('#st-escpos-columns').inputValue()) === '48');
  check('ASCII-only survives Save settings', await page.locator('#st-escpos-ascii').isChecked());
  await box.locator('summary').click();
  await page.selectOption('#st-escpos-columns', '24');
  await page.check('#st-escpos-copies');
  await page.uncheck('#st-escpos-ascii');
  const preview24 = await box.locator('[data-escpos-preview]').innerText();
  check('preview follows the 24-column small slip', preview24.includes('24') && preview24.split('\n').slice(0, 6).some((line) => line.trim().length > 0 && line.length <= 24));
  check('preview shows both copies, the second headed COPY', /COPY — TEST SLIP/.test(preview24) && preview24.split('TEST SLIP').length >= 3);
  const [download2] = await Promise.all([
    page.waitForEvent('download', { timeout: 15000 }),
    box.getByRole('button', { name: 'Save test slip' }).click(),
  ]);
  const text2 = new TextDecoder('windows-1252').decode(await readFile(await download2.path()));
  check('the saved two-copy slip carries a COPY heading', text2.includes('COPY') && text2.includes('TEST SLIP'));
  check('no runtime errors in settings', errs.length === 0, errs.join(' | '));
  await context.close();
}

// 2) iPhone Safari: no install prompt exists, so the footer gives the Share menu route.
{
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  });
  const page = await context.newPage();
  await marketFixture(page);
  await page.goto(`${BASE}?demo=1`, { waitUntil: 'domcontentloaded' });
  const foot = page.locator('[data-foot-more]');
  await foot.waitFor({ timeout: 10000 }).catch(() => {});
  if ((await foot.count()) && !(await foot.evaluate((el) => el.open))) {
    await foot.locator('summary').first().click();
  }
  const hint = page.locator('[data-install="ios-hint"]');
  await hint.waitFor({ timeout: 10000 }).catch(() => {});
  check('iPhone gets the Add to Home Screen hint', (await hint.count()) === 1 && (await hint.innerText()).includes('Add to Home Screen'));
  await context.close();
}

// 3) Installed app: the footer offers the offline-copy check and reports an honest status.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      if (q !== '(display-mode: standalone)') return real(q);
      return {
        matches: true,
        media: q,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
      };
    };
  });
  const page = await context.newPage();
  await marketFixture(page);
  await page.goto(`${BASE}?demo=1`, { waitUntil: 'domcontentloaded' });
  const foot = page.locator('[data-foot-more]');
  await foot.waitFor({ timeout: 10000 }).catch(() => {});
  if ((await foot.count()) && !(await foot.evaluate((el) => el.open))) {
    await foot.locator('summary').first().click();
  }
  const installed = page.locator('[data-install="installed"]');
  await installed.waitFor({ timeout: 10000 }).catch(() => {});
  check('standalone launch shows the installed state', (await installed.count()) === 1);
  await installed.getByRole('button', { name: 'check offline copy' }).click();
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-offline-note]');
    return el && el.textContent && !/checking/i.test(el.textContent);
  }, null, { timeout: 10000 }).catch(() => {});
  const note = (await page.locator('[data-offline-note]').innerText().catch(() => '')).trim();
  check('offline check reports a result, not a dead button', note.length > 0 && !/checking/i.test(note), note);
  await context.close();
}

await browser.close();
if (failures) {
  console.error(`\n${failures} printer/install check(s) failed`);
  process.exit(1);
}
console.log('\nprinter and install checks passed (paper and launcher icon remain human trials).');
