#!/usr/bin/env node
/**
 * Two phones, one day — carried by a file, not by a server.
 *
 * slip cannot sync devices, and this suite does not pretend otherwise. What it proves is the promise
 * the handoff makes: the day leaves one phone as a file, the second phone adopts it without
 * duplicating a single sale, and a sale the two copies describe differently is reported and left
 * exactly as it was. A quiet merge would put a wrong number on the closing sheet, so a conflict has
 * to be visible here.
 *
 * Usage: node tests/e2e/handoff.mjs [baseUrl]
 */
import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 1200, height: 1000 }, acceptDownloads: true });
const page = await context.newPage(); await marketFixture(page);
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));

await page.goto(`${BASE}?demo=1#history`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
await showPanel(page, 'history');

const hand = page.getByRole('button', { name: /Hand this day to another phone/i });
const adopt = page.locator('[data-adopt-day]');
check('the day offers to be handed over', (await hand.count()) === 1);
check('and the second phone can adopt a file', (await adopt.count()) === 1);

const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), hand.click()]);
const file = await download.path();
const text = await readFile(file, 'utf8');
const bundle = JSON.parse(text);

check('the file is named for its day', /^slip-day-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()), download.suggestedFilename());
check('it names the day it carries', /^\d{4}-\d{2}-\d{2}$/.test(bundle.day), bundle.day);
check('it carries sales, in the ledger’s own format', Array.isArray(bundle.wire?.invoices) && bundle.wire.invoices.length > 0, `${bundle.wire?.invoices?.length ?? 0} sales`);
check(
  'no sale in it belongs to another day',
  bundle.wire.invoices.every((i) => String(i.createdAt ?? '').slice(0, 10) === bundle.day),
);
check('it is not a whole-book backup', bundle.wire.items !== undefined && bundle.wire.invoices.length <= 50);

// Adopting the same file back must be a no-op, not a duplication.
await adopt.setInputFiles(file);
await page.waitForFunction(() => /identical|nothing to adopt/i.test(document.querySelector('[data-handoff-note]')?.textContent ?? ''), null, { timeout: 15000 }).catch(() => {});
const same = (await page.locator('[data-handoff-note]').innerText()).trim();
check('adopting what is already here says so', /identical|nothing to adopt/i.test(same), same);

const rowsAfterSame = await page.locator('[data-panel="history"] li, [data-panel="history"] tr').count();

// A sale both phones describe differently must be reported and left alone.
const tampered = {
  ...bundle,
  wire: {
    ...bundle.wire,
    invoices: bundle.wire.invoices.map((i, n) =>
      n === 0 ? { ...i, amountAtoms: String(Number(i.amountAtoms) + 1234) } : i,
    ),
  },
};
const tamperedPath = path.join(tmpdir(), 'tampered-day.json');
await writeFile(tamperedPath, JSON.stringify(tampered));
await adopt.setInputFiles(tamperedPath);
await page.waitForFunction(
  () => /left alone|differ/i.test(document.querySelector('[data-handoff-note]')?.textContent ?? ''),
  { timeout: 15000 },
);
const conflicted = (await page.locator('[data-handoff-note]').innerText()).trim();
check('a sale the two phones describe differently is reported, not merged', /differ between the two phones and were left alone/i.test(conflicted), conflicted);
check('and the local books did not gain a row', (await page.locator('[data-panel="history"] li, [data-panel="history"] tr').count()) === rowsAfterSame);
check('nothing on this path claims to be a sync', !/sync|synchronis/i.test(conflicted), conflicted);

check('no runtime errors', errs.length === 0, errs.slice(0, 2).join(' | '));

await context.close();
await browser.close();

if (failures > 0) {
  console.log(`\n${failures} handoff check(s) failed.`);
  process.exit(1);
}
console.log('\nhandoff checks passed.');
