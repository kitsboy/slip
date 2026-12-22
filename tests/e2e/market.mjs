import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { chromePath } from './_chrome.mjs';
import { marketFixture } from './_market.mjs';
const real = process.argv.includes('--live');
const browser = await chromium.launch({ executablePath: chromePath() });
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (!real) await marketFixture(page);
  const responses = [];
  page.on('response', async (res) => {
    if (res.ok() && /api.coingecko.com|mempool.space/.test(res.url())) {
      const data = await res.json();
      responses.push(data.bitcoin ?? data);
    }
  });
  await page.goto(new URL('?demo=1#sell', process.argv[2]).href);
  const bar = page.locator('[data-market=current]');
  await bar.waitFor();
  const go = async (hash) => {
    await page.evaluate((h) => {
      location.hash = h;
    }, hash);
  };
  const select = async (code) => {
    await go('settings');
    await page.locator('#st-currency').selectOption(code);
    await page
      .locator('#settings')
      .getByRole('button', { name: 'Save settings', exact: true })
      .click();
    await go('sell');
    await bar.filter({ hasText: `BTC · ${code}` }).waitFor();
  };
  for (const code of ['USD', 'CAD', 'JPY', 'EUR', 'GBP', 'AUD', 'CHF', 'NZD', 'SEK', 'PLN', 'SGD', 'BRL', 'INR', 'ZAR']) {
    if (code !== 'USD') await select(code);
    const text = await page.locator('#tl-rate').inputValue();
    assert.match(text, code === 'JPY' ? /^\d+$/ : /^\d+\.\d{2}$/);
    const stamp = await bar.getAttribute('data-quote-time');
    const row = responses.find((r) => (r.last_updated_at ?? r.time) * 1000 === Date.parse(stamp));
    assert.ok(row, `No provider response matching ${stamp}`);
    assert.equal(
      text,
      Number(row[code.toLowerCase()] ?? row[code]).toFixed(code === 'JPY' ? 0 : 2),
    );
    for (const id of ['#ln-rate', '#rq-rate', '#sp-rate', '#pc-rate']) {
      if (await page.locator(id).count())
        assert.equal(await page.locator(id).inputValue(), text, id);
    }
    assert.equal(await bar.getAttribute('data-price-minor'), text.replace('.', ''));
    assert.ok(Date.now() - Date.parse(stamp) <= 180000);
    console.log(code, text, stamp);
  }
  if (!real) {
    await page.locator('.v2-tile').first().click();
    await page.locator('#tl-charge').click();
    await page
      .getByText(/Locked price:/)
      .first()
      .waitFor();
    const locked = await page
      .getByText(/Locked price:/)
      .first()
      .innerText();
    await page.route('https://api.coingecko.com/**', (route) =>
      route.fulfill({ json: { bitcoin: { aud: 12345, last_updated_at: 1 } } }),
    );
    await page.route('https://mempool.space/**', (route) => route.fulfill({ status: 503 }));
    await bar.getByRole('button', { name: 'Refresh', exact: true }).click();
    await page.locator('[data-market=waiting]').waitFor();
    assert.equal(
      await page
        .getByText(/Locked price:/)
        .first()
        .innerText(),
      locked,
    );
    await page.locator('.v2-receipt').waitFor({ timeout: 30000 });
    await page
      .getByRole('button', { name: /Next sale/i })
      .first()
      .click();
    assert.equal(await page.locator('#tl-rate').inputValue(), '');
  }
  if (!real) {
    await page.unrouteAll({ behavior: 'wait' });
    await marketFixture(page);
    await page.goto(process.argv[2]);
    await page.getByRole('button', { name: 'Use live prices', exact: true }).click();
    await bar.waitFor();
    assert.equal(await page.locator('#st-auto-rate').isChecked(), true);
    assert.equal(await bar.getAttribute('data-price-minor'), '5123456');
    assert.match(await page.locator('[data-readiness]').textContent(), /51234\.56 USD/);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
