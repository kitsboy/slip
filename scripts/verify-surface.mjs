import { chromium } from 'playwright';
import { chromePath } from '../tests/e2e/_chrome.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const expected = digest(readFileSync('dist/index.html'));
const browser = await chromium.launch({ executablePath: chromePath() });
try {
  for (const base of process.argv.slice(2)) {
    for (const width of [390, 1280]) {
      const mobile = width === 390;
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        hasTouch: mobile,
        isMobile: mobile,
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      const response = await page.goto(new URL(mobile ? '/' : '/?demo=1', base).href, {
        waitUntil: 'networkidle',
      });
      assert.equal(response.status(), 200);
      assert.equal(digest(await response.body()), expected);
      assert.equal(
        await page.locator('meta[name="slip-version"]').getAttribute('content'),
        JSON.parse(readFileSync('package.json', 'utf8')).version,
      );
      await page
        .locator(mobile ? 'h1' : '.v2-demo')
        .first()
        .waitFor({ timeout: 8000 });
      const text = await page.locator('body').innerText();
      await page.screenshot({ path: join(tmpdir(), `slip-${width}.png`) });
      console.log(base, width, expected, text.slice(0, 100));
      assert.match(text, mobile ? /give a bit/i : /pretend shop/i);
      assert.ok(
        await page.evaluate(
          () => globalThis.document.documentElement.scrollWidth <= globalThis.innerWidth,
        ),
      );
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
