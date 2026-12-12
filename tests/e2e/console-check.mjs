/**
 * Boots the built page, pastes a real account xpub into the setup wizard's wallet step, and requires
 * that the browser logs nothing. This suite checked nothing for months: it pointed at
 * `/root/slip/dist/index.html` and filled `#xpub`, a field the wizard renamed to `#wz-xpub`, so it
 * threw a TimeoutError into a file nobody read. It takes a URL like every other suite now, so
 * `run-all` can run it.
 */
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';
const ZPUB =
  'zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failures += 1;
};

const browser = await chromium.launch({ executablePath: chromePath(), args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(`pageerror: ${e}`));
page.on('console', (m) => {
  if (m.type() === 'error') errs.push(`console: ${m.text()}`);
});
const cspViolations = [];
page.on('console', (m) => {
  if (/Content Security Policy|Refused to/i.test(m.text())) cspViolations.push(m.text().slice(0, 160));
});

await page.goto(BASE, { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(600);

const setup = page.getByRole('button', { name: /set up my shop|start setup/i }).first();
if (await setup.count()) await setup.click();
await page.waitForSelector('text=step 1 of 5', { timeout: 15000 });
// Step 1 is Welcome, step 2 is the shop, step 3 is the wallet. The name lives on step 2.
await page.getByRole('button', { name: /^continue/i }).click();
await page.waitForSelector('text=step 2 of 5', { timeout: 10000 });
await page.locator('#wz-name').fill('Console Check');
await page.getByRole('button', { name: /^continue/i }).click();
await page.waitForSelector('text=step 3 of 5', { timeout: 10000 });

await page.locator('#wz-xpub').fill(ZPUB);
await page.waitForSelector('ol li code', { timeout: 15000 });
const addr = (await page.locator('ol li code').first().innerText()).trim();
check('the wallet step previews a real address', /^(bc1|tb1|ltc1)/.test(addr), addr);
check('no runtime errors on the way there', errs.length === 0, errs.slice(0, 2).join(' | '));
check('the shipped policy blocks nothing it should allow', cspViolations.length === 0, cspViolations.join(' | '));

await browser.close();
console.log(
  failures === 0
    ? `\nconsole checks passed (address ${addr.slice(0, 12)}…).`
    : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
