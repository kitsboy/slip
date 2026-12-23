#!/usr/bin/env node
/**
 * Offline first-paint timing: install the service worker online, cut the network, reload,
 * and measure first contentful paint. Budget: 1000 ms.
 *
 * Usage: node tests/e2e/offline-timing.mjs [baseUrl]
 */
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4181/';
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) failures++;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ viewport: { width: 430, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'load' });
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('service worker unsupported');
    await navigator.serviceWorker.ready;
  });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 });
  await context.setOffline(true);
  const started = Date.now();
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#tl-search, [data-panel="till"], main', { timeout: 5000 }).catch(() => {});
  const wallMs = Date.now() - started;
  const fcp = await page.evaluate(() => {
    const entry = performance.getEntriesByName('first-contentful-paint')[0];
    return entry ? entry.startTime : null;
  });
  check('offline reload painted content', fcp !== null, `no FCP entry, wall ${wallMs} ms`);
  check('offline first contentful paint under 1 s', fcp !== null && fcp <= 1000, `FCP ${fcp?.toFixed(0)} ms`);
  check('offline shell shows the till', (await page.locator('#tl-search, main').count()) > 0);
  check('no page errors while offline', errors.length === 0, errors.join(' | '));
  await context.setOffline(false);
} finally {
  await browser.close();
}
if (failures > 0) {
  console.error(`offline-timing: ${failures} check(s) failed.`);
  process.exit(1);
}
console.log('offline-timing: all checks passed.');
