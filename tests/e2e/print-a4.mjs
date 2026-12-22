#!/usr/bin/env node
/**
 * The A4 day close is a printed artefact, so it is checked by a robot at a printer, not by a human.
 *
 * The closed day opens in its own window (a Blob URL from ui/print.ts), not in the app's DOM, so
 * the only honest way to prove what a shopkeeper gets on paper is to print that window to PDF and
 * measure the bytes: one A4 page, `%PDF-`, the day's own numbers, no fixed bar over the paper, ink
 * dark enough to read, and the same document both times it is printed.
 *
 * Usage: node tests/e2e/print-a4.mjs [baseUrl]
 */

import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { showPanel } from './_nav.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4181/';
const CHROME = chromePath();
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const context = await browser.newContext({ viewport: { width: 430, height: 1400 } });
const page = await context.newPage(); await marketFixture(page);

let failures = 0;
const check = (n, ok, d = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures++;
};

const errs = [];
page.on('pageerror', (e) => errs.push(String(e)));

// --- the demo shop, at the till ------------------------------------------------------
await page.goto(`${BASE}${BASE.includes('?') ? '&' : '?'}demo=1`, {
  waitUntil: 'domcontentloaded',
});
await page.waitForSelector('#tl-charge');
await page.waitForTimeout(900);

const panel = page.locator('[data-panel="history"]');
await showPanel(page, 'history');
await panel.waitFor({ state: 'visible' });

// What the screen says, so the sheet can be held to it. A demo day is five sales (the seed puts
// every eighth sale on the same UTC day), and the screen publishes its own count and net as
// data attributes — the printed sheet has to agree with those, not with a number typed here.
const dayCount = await panel.getAttribute('data-close-count');
const screenTotals = (await panel.locator('[data-books-totals]').innerText())
  .replace(/\s+/g, ' ')
  .trim();
const screenNet = /Net\s+([^·]+?)\s+Refunded/.exec(`${screenTotals} Refunded`)?.[1]?.trim() ?? '';
check('the demo day has sales to close', Number(dayCount) > 0, `count=${dayCount}`);
check('the screen publishes a day total', /sats/.test(screenNet), screenTotals);

// --- open the A4 sheet (its own window, as ui/print.ts opens it) ----------------------
const printButton = page.getByRole('button', { name: 'Print on A4' });
check('the books offer an A4 close to print', (await printButton.count()) === 1);

const [sheet] = await Promise.all([
  page.waitForEvent('popup', { timeout: 10_000 }),
  printButton.first().click(),
]);
await sheet.waitForLoadState('domcontentloaded');
await sheet.waitForTimeout(400);

const sheetErrs = [];
sheet.on('pageerror', (e) => sheetErrs.push(String(e)));

// Print media, the way the paper sees it. Anything that only exists on screen, or that a fixed bar
// would paint over the sheet, has to be caught here rather than at the printer.
await sheet.emulateMedia({ media: 'print' });

const printed = await sheet.evaluate(() => {
  const root = document.querySelector('.page') ?? document.body;
  const text = root.innerText.replace(/[ \t]+/g, ' ').trim();
  const css = [...document.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n');
  const box = root.getBoundingClientRect();

  // v0.31.73 bug class: a position:fixed bar painted across the paper. Count them inside the print
  // root, and any fixed element whose box lands on it from outside.
  const all = [...document.querySelectorAll('*')];
  const fixedInside = all.filter(
    (el) => root.contains(el) && getComputedStyle(el).position === 'fixed',
  ).length;
  const fixedOverlapping = all.filter((el) => {
    if (getComputedStyle(el).position !== 'fixed') return false;
    const r = el.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      r.left < box.right &&
      r.right > box.left &&
      r.top < box.bottom &&
      r.bottom > box.top
    );
  }).length;

  // Contrast of the money total against the paper it sits on. Walk up for the first painted
  // background, because the sheet paints text, not cells.
  const rgba = (value) => {
    const m = /rgba?\(([^)]+)\)/.exec(value) ?? /^([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(value);
    if (!m) return [0, 0, 0, 1];
    const parts = (m[1] ?? value).split(',').map((p) => parseFloat(p));
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts.length > 3 ? parts[3] : 1];
  };
  const lum = ([r, g, b]) => {
    const f = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const netRow = [...document.querySelectorAll('tr')].find(
    (tr) => tr.querySelector('th')?.textContent?.trim() === 'Net',
  );
  const moneyCell = netRow?.querySelector('td') ?? null;
  let contrast = 0;
  let fg = '';
  let bg = '';
  if (moneyCell) {
    const style = getComputedStyle(moneyCell);
    let bgEl = moneyCell;
    let bgStyle = style;
    while (bgEl && rgba(bgStyle.backgroundColor)[3] === 0) {
      bgEl = bgEl.parentElement;
      bgStyle = bgEl ? getComputedStyle(bgEl) : null;
    }
    fg = style.color;
    bg = bgStyle ? bgStyle.backgroundColor : '';
    contrast = ratio(rgba(fg).slice(0, 3), rgba(bg).slice(0, 3));
  }

  return {
    text,
    a4: /@page\s*\{[^}]*size:\s*A4/.test(css),
    fixedInside,
    fixedOverlapping,
    moneyText: moneyCell?.textContent?.trim() ?? '',
    moneyFound: Boolean(moneyCell),
    contrast,
    fg,
    bg,
    saleRows: document.querySelectorAll('tr.sale').length,
  };
});

check('the sheet is set for A4 paper, not for a window', printed.a4);
check('the day total is on the printed sheet', printed.moneyFound, printed.text.slice(0, 160));
// Crypto totals must never acquire a fiat suffix.
check(
  'the printed total is the screen total',
  printed.moneyText.replace(/\s+/g, ' ').trim() === screenNet,
  `"${printed.moneyText}" vs "${screenNet}"`,
);
check(
  'the printed sheet lists every sale of the day',
  printed.saleRows === Number(dayCount),
  `${printed.saleRows} rows vs ${dayCount} sales`,
);
check(
  'no fixed bar sits inside the printed sheet',
  printed.fixedInside === 0,
  `${printed.fixedInside} fixed element(s)`,
);
check(
  'no fixed bar lands on the sheet from outside',
  printed.fixedOverlapping === 0,
  `${printed.fixedOverlapping} overlapping fixed element(s)`,
);
check(
  'the printed total is readable ink on paper',
  printed.contrast >= 4.5,
  `${printed.contrast.toFixed(2)}:1 — ${printed.fg} on ${printed.bg}`,
);

// --- the artefact itself: real PDF bytes, one A4 page --------------------------------
const pdfA = await sheet.pdf({ format: 'A4', printBackground: true });
const bytes = pdfA.toString('latin1');
check(
  'printing produces a PDF, not a screenshot',
  bytes.startsWith('%PDF-'),
  JSON.stringify(bytes.slice(0, 8)),
);

// Count page objects, not the /Pages tree node. One page is right for this fixture: the demo day
// is five sales, so the totals table (eight rows), the five-row sales table and the footer all fit
// inside 182mm of A4, and the sheet's own `break-inside: avoid` only pushes a row to page two on a
// day busy enough to overflow it.
// `/Type /Pages` contains `/Type /Page`, so counting every page mark and subtracting the tree
// nodes is what yields the number of actual pages.
const pageObjects = (bytes.match(/\/Type\s*\/Page/g) ?? []).length;
const pageTreeNodes = (bytes.match(/\/Type\s*\/Pages/g) ?? []).length;
const pages = pageObjects - pageTreeNodes;
check(
  'the day close prints on one page of A4',
  pages === 1,
  `${pages} page(s) — ${pageObjects} /Page, ${pageTreeNodes} /Pages`,
);
check('the PDF carries real content', pdfA.length > 1000, `${pdfA.length} bytes`);

// A second print in the same session must be the same document, or "print it again" is a lottery.
const pdfB = await sheet.pdf({ format: 'A4', printBackground: true });
check(
  'printing twice gives the same-size document',
  pdfB.length === pdfA.length,
  `${pdfA.length} vs ${pdfB.length} bytes`,
);
// Chrome stamps CreationDate/ModDate (and a document ID that hashes them) when the PDF is made,
// so two prints a second apart are the same page with different metadata. Compare the document
// itself: strip those timestamp fields and the byte streams must match exactly.
const undated = (buf) =>
  Buffer.from(
    buf
      .toString('latin1')
      .replace(/\/(CreationDate|ModDate)\s*\([^)]*\)/g, '')
      .replace(/\/ID\s*\[[^\]]*\]/g, ''),
    'latin1',
  );
check(
  'printing twice gives the same document',
  Buffer.compare(undated(pdfA), undated(pdfB)) === 0,
  `${pdfA.length} vs ${pdfB.length} bytes, document differs beyond timestamps`,
);

check('the printed sheet had no runtime errors', sheetErrs.length === 0, sheetErrs.join(' | '));
check('no runtime errors from slip', errs.length === 0, errs.join(' | '));

await sheet.close();
await browser.close();
console.log(failures === 0 ? '\nA4 print checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
