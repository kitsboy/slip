import { marketFixture } from './_market.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
const browser = await chromium.launch({ executablePath: chromePath() });
try {
  const page = await browser.newPage({
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
  }); await marketFixture(page);
  page.setDefaultTimeout(5500);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(new URL('?demo=1&skin=v2#sell', process.argv[2]).href);
  await page.locator('.v2-demo').waitFor();
  await page.evaluate(() => {
    location.hash = 'learn';
  });
  await page.locator('#gl-search').fill('PBKDF2');
  assert.equal(await page.locator('#glossary dt:visible').count(), 1);
  await page.locator('#ls-q').fill('xpub');
  await page.locator('.v2-learn-search-hit').filter({ hasText: 'wallet code' }).first().click();
  await page.locator('#glossary dt:focus').waitFor();
  assert.match(await page.locator('#glossary dt:focus').innerText(), /wallet code/i);
  assert.equal(await page.locator('#gl-search').inputValue(), '');
  assert.equal(await page.evaluate(() => location.hash), '#learn');
  for (const section of ['more', 'books']) {
    await page.evaluate((s) => {
      location.hash = s;
    }, section);
    await page.locator(`#${section} [placeholder][id^="scan-"]`).first().waitFor();
    for (const el of await page.locator('input[id^="scan-"]:visible, #sp-addr:visible').all()) {
      const box = await el.boundingBox();
      assert.ok(box && box.width >= 120 && box.height >= 44, JSON.stringify(box));
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const choose = page.waitForEvent('filechooser');
  await page.getByText('Adopt a day file', { exact: true }).tap();
  assert.equal(await (await choose).element().getAttribute('data-adopt-day'), 'true');
  assert.deepEqual(errors, []);
  console.log('Learn cross-filter, scan fields and file picker passed');
} finally {
  await browser.close();
}
