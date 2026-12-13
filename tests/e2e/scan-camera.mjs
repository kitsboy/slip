/**
 * The camera path, on a machine with no camera and a browser with no decoder.
 *
 * Two claims, both checked against the browser itself:
 *
 *  1. On a browser without `BarcodeDetector` (Chromium on Linux is one), the scan field must say so
 *     in words. For months it said nothing at all — no button, no reason — while the file's own
 *     header promised "an honest sentence rather than a dead control".
 *  2. With a decoder present, the whole path runs: Chrome opens a real `getUserMedia` stream (fed by
 *     `--use-file-for-fake-video-capture`, showing the actual QR this suite renders), the detector
 *     hands back the code, the field receives it, and the panel acts on it.
 *
 * The honest limit: the frame is real and the stream is real, but the *decode* is stubbed. Chromium
 * on this host ships no `BarcodeDetector`, so nothing here can prove that a phone's camera reads a
 * printed QR — that stays on the trial sheet for a human with paper.
 */
import { marketFixture } from './_market.mjs';
import { chromium } from 'playwright';
import { chromePath } from './_chrome.mjs';
import { encode } from 'uqr';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';
const PROOF =
  'SLIP1|inv_fake01|tb1qcr8te4kr5a4z3qj9v0m2wq7p1x8n6s4d2f9g3h|17084|2026-12-12T06:00:00.000Z|-';

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failures += 1;
};

// ── 1. A QR, as a real video file ────────────────────────────────────────────────────────────────
const cache = path.resolve('tests/e2e/.cache');
mkdirSync(cache, { recursive: true });
const ppm = path.join(cache, 'scan-camera.ppm');
const y4m = path.join(cache, 'scan-camera.y4m');

{
  // uqr returns rows of booleans (true = dark), not a flat array. Writing a PPM directly keeps this
  // suite free of an image library and of a browser screenshot step: the pixels are the QR.
  const { size, data } = encode(PROOF);
  const scale = 6;
  const quiet = 4; // modules of white, per the QR spec — a reader needs this to lock on
  const side = (size + quiet * 2) * scale;
  const pixels = Buffer.alloc(side * side * 3, 0xff);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!data[y][x]) continue;
      for (let dy = 0; dy < scale; dy += 1) {
        for (let dx = 0; dx < scale; dx += 1) {
          const px = (quiet * scale + x * scale + dx);
          const py = (quiet * scale + y * scale + dy);
          const at = (py * side + px) * 3;
          pixels[at] = 0;
          pixels[at + 1] = 0;
          pixels[at + 2] = 0;
        }
      }
    }
  }
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6\n${side} ${side}\n255\n`), pixels]));
  // ffmpeg is the only way to hand Chrome a y4m; two seconds of a still frame is enough for a
  // detector to hit it, and it is regenerated whenever this file is newer than the video.
  if (!existsSync(y4m) || statSync(ppm).mtimeMs > statSync(y4m).mtimeMs) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', ppm, '-t', '3', '-r', '15', '-pix_fmt', 'yuv420p', y4m]);
  }
}
check('a QR this suite can point a camera at exists', existsSync(y4m) && statSync(y4m).size > 10_000, `${statSync(y4m).size} bytes`);

const browser = await chromium.launch({
  executablePath: chromePath(),
  args: [
    '--no-sandbox',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-video-capture=${y4m}`,
  ],
});

// ── 2. No decoder: the field says so ────────────────────────────────────────────────────────────
{
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } }); await marketFixture(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${BASE}?demo=1#verify`, { waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-panel="verify"]');
  await panel.waitFor({ timeout: 15000 });

  const hasDecoder = await page.evaluate(() => 'BarcodeDetector' in window);
  check('this Chromium has no BarcodeDetector (so the sentence is the honest path)', hasDecoder === false, `BarcodeDetector present: ${hasDecoder}`);

  const hint = panel.locator('[data-no-camera-hint]');
  check('the scan field explains why there is no camera, in words', (await hint.count()) === 1);
  check(
    'the sentence says what to do instead',
    /paste/i.test((await hint.first().innerText().catch(() => '')) ?? ''),
  );
  check('and offers no dead camera button', (await panel.getByRole('button', { name: /^camera$/i }).count()) === 0);
  check('no runtime errors on the honest path', errs.length === 0, errs.join(' | '));
  await page.close();
}

// ── 3. With a decoder: camera opens, code lands, the panel acts ─────────────────────────────────
{
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  await context.grantPermissions(['camera'], { origin: new URL(BASE).origin });
  await context.addInitScript((code) => {
    // The decoder Chromium on Linux does not ship. It reports the code this suite rendered, but not
    // on the first three frames — so the stream has to stay open long enough to be measured, which is
    // also what a real reader does: empty frames, then a hit.
    let seen = 0;
    class FakeDetector {
      static getSupportedFormats() {
        return Promise.resolve(['qr_code']);
      }
      async detect() {
        seen += 1;
        return seen < 4 ? [] : [{ rawValue: code, format: 'qr_code' }];
      }
    }
    Object.defineProperty(window, 'BarcodeDetector', { value: FakeDetector, configurable: true });
  }, PROOF);

  const page = await context.newPage(); await marketFixture(page);
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${BASE}?demo=1#verify`, { waitUntil: 'domcontentloaded' });
  const panel = page.locator('[data-panel="verify"]');
  await panel.waitFor({ timeout: 15000 });

  const camera = panel.getByRole('button', { name: /^camera$/i });
  check('with a decoder present, the camera button is offered', (await camera.count()) === 1);
  await camera.first().click();

  const video = panel.locator('video');
  await video.waitFor({ timeout: 10000 });
  await page.waitForFunction(
    () => {
      const v = document.querySelector('[data-panel="verify"] video');
      return Boolean(v && v.srcObject && v.videoWidth > 0 && !v.paused);
    },
    { timeout: 15000 },
  );
  const frame = await video.evaluate((v) => `${v.videoWidth}x${v.videoHeight} live=${!v.paused}`);
  check('a real getUserMedia stream is playing frames', /^\d+x\d+ live=true$/.test(frame), frame);

  // The detector's answer must reach the field and the panel must then behave as if pasted.
  await page.waitForFunction(
    (code) => document.querySelector('#vf-in')?.value === code,
    PROOF,
    { timeout: 15000 },
  );
  check('the scanned code lands in the receipt field exactly', true);

  const said = await page
    .waitForFunction(
      () => {
        const panel = document.querySelector('[data-panel="verify"]');
        const hit = [...(panel?.querySelectorAll('p') ?? [])].find((p) =>
          /no sale on THIS device|Matches inv_/i.test(p.textContent ?? ''),
        );
        return hit?.textContent ?? '';
      },
      { timeout: 15000 },
    )
    .then((h) => h.jsonValue());
  check('the panel acts on the scan instead of just filling a box', /no sale on THIS device|Matches inv_/i.test(String(said)), String(said));
  check('no runtime errors on the camera path', errs.length === 0, errs.join(' | '));

  await context.close();
}

await browser.close();

if (failures > 0) {
  console.log(`\n${failures} camera check(s) failed.`);
  process.exit(1);
}
console.log('\ncamera checks passed (stream real, decoder stubbed — a printed QR on a phone is still a human trial).');
