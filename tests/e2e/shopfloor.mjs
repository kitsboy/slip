#!/usr/bin/env node
/**
 * The shop-floor batch: options, age prompt, stock badges, table and order fields, line edits,
 * closing nudge, daily target, bulk menu edits and the old-day archive panel.
 *
 * Everything here is what a cashier sees — the numbers behind it are covered in tests/batch20.test.ts.
 *
 * Usage: node tests/e2e/shopfloor.mjs [baseUrl]
 */
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 430, height: 1400 } });
await context.addInitScript(
  ([zpub]) => {
    const stamp = new Date().toISOString();
    const wallet = {
      id: 'w1',
      label: 'Front counter',
      xpub: zpub,
      coin: 'btc',
      networkId: 'btc-mainnet',
      scriptType: 'p2wpkh',
      source: 'xpub',
      colour: 'blue',
      purpose: 'till',
      note: '',
      fingerprintHex: '7ef32bdb',
      prefix: 'zpub',
      firstAddress: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu',
      acknowledgedAt: stamp,
      createdAt: stamp,
      staffName: null,
      nextIndex: 1,
    };
    localStorage.setItem(
      'slip.accounts.v1',
      JSON.stringify({ version: 1, accounts: [wallet], activeAccountId: 'w1', pinHash: null, savedAt: stamp }),
    );
    localStorage.setItem(
      'slip.settings.v1',
      JSON.stringify({
        businessName: 'Café Nord',
        currency: 'CAD',
        taxBps: 0,
        taxInclusive: false,
        tipPresetsBps: [0],
        receiptFooter: 'Thank you',
        explorerUrl: '',
        rateEndpoint: '',
        autoRate: false,
        staff: [],
        language: 'en',
        onboardedAt: stamp,
        signature: 'giveabit.io',
        tableService: true,
        closingTime: '00:00',
        dailyTargetSats: 100000,
        discountPresets: [{ label: 'Staff', bps: 1000 }],
        receiptMessages: ['Thanks — see you soon'],
        assist: {
          explainNumbers: false,
          rehearsal: false,
          hints: false,
          freshnessRings: false,
          bookSeal: false,
          handoverNote: false,
          counterCard: false,
          wallClock: false,
          weeklyLetter: false,
          liveTest: false,
        },
      }),
    );
    localStorage.setItem(
      'slip.ledger.v1',
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'i1',
            name: 'Flat white',
            priceMinor: '500',
            priceCurrency: 'FIAT',
            category: 'Drinks',
            emoji: '☕',
            taxBps: 0,
            sort: 1,
            template: 'cafe',
            stock: 1,
            lowStockThreshold: 2,
            options: [
              { name: 'Oat milk', deltaMinor: '50' },
              { name: 'Extra shot', deltaMinor: '80' },
            ],
          },
          {
            id: 'i2',
            name: 'House lager',
            priceMinor: '700',
            priceCurrency: 'FIAT',
            category: 'Bar',
            emoji: '🍺',
            taxBps: 0,
            sort: 2,
            template: 'cafe',
            ageRestricted: true,
          },
          {
            id: 'i3',
            name: 'Croissant',
            priceMinor: '400',
            priceCurrency: 'FIAT',
            category: 'Bakery',
            emoji: '🥐',
            taxBps: 0,
            sort: 3,
            template: 'cafe',
          },
        ],
        invoices: [],
        requests: [],
        books: {},
        watches: [],
        anchors: [],
        refunds: [],
      }),
    );
  },
  [ZPUB],
);

const page = await context.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(`${BASE}#sell`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
await page.waitForTimeout(500);

// --- stock badge -----------------------------------------------------------------------------
const flatTile = page.getByRole('button', { name: /Flat white/i }).first();
const flatText = await flatTile.innerText();
check('a low-stock item says Low on its tile', /Low/i.test(flatText), flatText.replace(/\s+/g, ' '));

// --- options dialog --------------------------------------------------------------------------
await flatTile.click();
const options = page.locator('[data-options-dialog]');
check('tapping an item with options asks which one', (await options.count()) === 1);
const optionText = await options.innerText();
check('an option with a surcharge shows the little price', /Oat milk/i.test(optionText) && /0\.50/.test(optionText), optionText.replace(/\s+/g, ' '));
await options.getByLabel(/Oat milk/i).check();
await options.getByRole('button', { name: /Add to sale/i }).click();
await page.waitForTimeout(200);
const cartText = await page.locator('.v2-cart-lines').innerText();
check('the cart line carries the chosen option', /Oat milk/.test(cartText), cartText.replace(/\s+/g, ' '));
check('the cart line charges the surcharge', /5\.50|\$5\.50|5\.50/.test(cartText), cartText.replace(/\s+/g, ' '));

// --- age prompt ------------------------------------------------------------------------------
const lagerTile = page.getByRole('button', { name: /House lager/i }).first();
await lagerTile.click();
const ageDialog = page.locator('[data-age-dialog]');
check('an age-restricted item asks for a check before it joins the sale', (await ageDialog.count()) === 1);
const ageText = await ageDialog.innerText();
check('the age prompt promises no ID details are stored', /does not store ID/i.test(ageText), ageText.replace(/\s+/g, ' '));
await ageDialog.locator('[data-age-confirm]').click();
await page.waitForTimeout(200);
check('the cart marks the line ID checked', /ID checked/.test(await page.locator('.v2-cart-lines').innerText()));

// --- line editor -----------------------------------------------------------------------------
await page.locator('.v2-cart-lines li', { hasText: 'House lager' }).getByRole('button', { name: 'edit' }).click();
const editor = page.locator('[data-line-editor]');
check('a line can be edited from the cart', (await editor.count()) === 1);
await editor.locator('input').first().fill('no sugar');
// Apply a fixed discount of 1.00 and save.
const fixedInput = editor.locator('input').nth(2);
await fixedInput.fill('1.00');
await editor.getByRole('button', { name: /Save/i }).click();
await page.waitForTimeout(300);
const afterEdit = await page.locator('.v2-cart-lines').innerText();
check('the saved line shows its note', /no sugar/.test(afterEdit), afterEdit.replace(/\s+/g, ' '));
check('the saved line shows its discount', /discount/i.test(afterEdit), afterEdit.replace(/\s+/g, ' '));

// --- table, order note, receipt message, nudge, target --------------------------------------
check('table service puts a table box on the sale', (await page.getByPlaceholder('12 or patio').count()) === 1);
check('an order note field is offered', (await page.getByPlaceholder('for the kitchen').count()) === 1);
check('a saved receipt message can be picked', (await page.locator('select option', { hasText: 'Thanks — see you soon' }).count()) >= 1);
check('the closing nudge shows when the day is past closing time', (await page.locator('[data-closing-nudge]').count()) === 1);
check('the daily target bar is on the sale', (await page.locator('[data-target]').count()) === 1);

// --- kitchen ticket button exists once a receipt is on screen (covered by unit tests) ---------

// --- Settings: bulk menu and archive ----------------------------------------------------------
await page.goto(`${BASE}#settings`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
await page.waitForTimeout(400);
const bulk = page.locator('[data-bulk-menu]');
check('Settings offers a bulk menu block', (await bulk.count()) === 1);
await page.locator('[data-menu-csv] summary').first().click();
await page.waitForTimeout(200);
await page.locator('[data-bulk-menu] select').selectOption('hide');
await page.locator('[data-bulk-apply]').click();
await page.waitForTimeout(400);
const hidden = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
  return (raw.items ?? []).every((i) => i.active === false);
});
check('bulk hide takes every item off the till', hidden);
await page.locator('[data-bulk-menu] select').selectOption('show');
await page.locator('[data-bulk-apply]').click();
await page.waitForTimeout(400);
const shown = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
  return (raw.items ?? []).every((i) => i.active !== false);
});
check('bulk show brings them all back', shown);

await page.locator('[data-menu-csv-text]').fill('name,price,category,emoji,tax_percent,currency\nE2E Toast,3.50,Snacks,,0,CAD');
await page.locator('[data-menu-import]').click();
await page.waitForTimeout(300);
check('menu CSV import previews the change before writing', (await page.locator('[data-menu-diff-added]').count()) === 1);
const beforeImport = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
  return (raw.items ?? []).some((i) => i.name === 'E2E Toast');
});
check('preview alone writes nothing to the menu', !beforeImport);
await page.locator('[data-menu-import]').click();
await page.waitForTimeout(400);
const afterImport = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
  return (raw.items ?? []).some((i) => i.name === 'E2E Toast');
});
check('confirming the preview imports the item', afterImport);

await page.locator('#st-menu-append').check();
await page.locator('[data-menu-csv-text]').fill(
  'name,price,category,emoji,tax_percent,currency\nE2E Toast,4.25,Snacks,,0,CAD\nE2E Bagel,2.75,Bakery,,0,CAD',
);
await page.locator('[data-menu-import]').click();
await page.waitForTimeout(300);
check('append preview reports the changed item', (await page.locator('[data-menu-diff-changed]').count()) === 1);
await page.locator('[data-menu-import]').click();
await page.waitForTimeout(400);
const merged = await page.evaluate(() => {
  const raw = JSON.parse(localStorage.getItem('slip.ledger.v1') ?? '{}');
  const items = raw.items ?? [];
  return {
    toasts: items.filter((i) => i.name === 'E2E Toast').length,
    toastPrice: items.find((i) => i.name === 'E2E Toast')?.priceMinor,
    bagel: items.some((i) => i.name === 'E2E Bagel'),
  };
});
check('appending updates a matching name in place instead of duplicating it', merged.toasts === 1 && merged.toastPrice === '425');
check('appending still adds the new item', merged.bagel);

await page.goto(`${BASE}#archive`, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('h1');
await page.waitForTimeout(400);
const archive = page.locator('[data-panel="archive"]');
check('the old-day archive panel is on screen', (await archive.count()) === 1);
check('trim is locked until an archive file is saved', await page.locator('[data-archive-trim]').isDisabled());
check('the archive cutoff date is offered', (await page.locator('[data-archive-cutoff]').count()) === 1);

check('no page errors along the way', errs.length === 0, errs.join(' | '));

await browser.close();
if (failures) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll shop-floor checks passed.');
