#!/usr/bin/env node
/**
 * Can a phone actually put slip on its home screen?
 *
 * A merchant reported that the browser only offered a *shortcut*, never "Install", and that the shortcut
 * wore the browser's own icon. The cause was the launcher contract, not the app: one icon, 300x220, all
 * wrong sizes, and no apple-touch-icon for iOS. This suite asks the browser itself rather than guessing —
 * Chromium exposes its installability verdict over DevTools, which is the same check the install prompt
 * uses.
 *
 * It then reads the bytes a launcher would actually download. Every icon the manifest and index.html
 * name is fetched from the server, its PNG header decoded here in Node, and its pixel size and byte
 * length compared with what the file declares and with the committed copy in public/. A file named
 * icon-512.png that is really 180x180, a manifest pointing at something nobody ships, or an icon that
 * arrives re-encoded all fail here instead of on a merchant's phone.
 *
 * Usage: node tests/e2e/installable.mjs [baseUrl]
 */

import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromePath } from './_chrome.mjs';

const BASE = process.argv[2] ?? 'http://127.0.0.1:4178/';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PUBLIC = join(ROOT, 'public');
const EVIDENCE = join(ROOT, 'test-results', 'installable.json');

let checks = 0;
let failures = 0;
const check = (n, ok, d = '') => {
  checks += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${!ok && d ? ` — ${d}` : ''}`);
  if (!ok) failures += 1;
};

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * A PNG's width and height are not in the pixels; they are in the first chunk. Reading the IHDR costs
 * 24 bytes and cannot be fooled by the file's name. The chunk walk also tells us whether the image
 * carries transparency, which iOS will composite onto black.
 */
function readPng(buf) {
  if (buf.length < 33) return { ok: false, why: `only ${buf.length} bytes` };
  if (!buf.subarray(0, 8).equals(PNG_SIG)) return { ok: false, why: 'no PNG signature' };
  if (buf.subarray(12, 16).toString('ascii') !== 'IHDR')
    return { ok: false, why: 'first chunk is not IHDR' };
  const colorType = buf[25];
  let hasTRNS = false;
  for (let off = 8; off + 12 <= buf.length; ) {
    const len = buf.readUInt32BE(off);
    const type = buf.subarray(off + 4, off + 8).toString('ascii');
    if (type === 'tRNS') hasTRNS = true;
    if (type === 'IEND') break;
    off += 12 + len;
  }
  return {
    ok: true,
    w: buf.readUInt32BE(16),
    h: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType,
    // Colour types 4 and 6 carry an alpha channel; a tRNS chunk adds transparency to 0 and 2.
    opaque: colorType !== 4 && colorType !== 6 && !hasTRNS,
  };
}

const fileSize = (path) => {
  try {
    return statSync(path).size;
  } catch {
    return null;
  }
};
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

// A throwaway *persistent* profile, not an incognito context: Chromium refuses to judge installability
// in incognito ("in-incognito"), so a normal profile is the only honest way to ask.
const profile = mkdtempSync(join(tmpdir(), 'slip-install-'));
const context = await chromium.launchPersistentContext(profile, {
  executablePath: chromePath(),
  args: ['--no-sandbox'],
  viewport: { width: 430, height: 1000 },
});
const page = context.pages()[0] ?? (await context.newPage());
const cdp = await context.newCDPSession(page);
await cdp.send('Page.enable');

await page.goto(`${BASE}?cb=${Date.now()}`, { waitUntil: 'networkidle' });
await page.waitForTimeout(1200);

// ── 1. The manifest the browser read ───────────────────────────────────────────────────────────────
const manifest = await cdp.send('Page.getAppManifest');
check('the browser found a manifest', Boolean(manifest.url), manifest.url ?? 'none');
check(
  'the manifest parsed without complaint',
  (manifest.errors ?? []).length === 0,
  JSON.stringify(manifest.errors ?? []),
);

// Read the same file the browser read, so the icon list is checked as served rather than as parsed.
const served = JSON.parse(
  await (
    await page.request.get(new URL(manifest.url ?? 'manifest.webmanifest', BASE).toString())
  ).text(),
);
const icons = Array.isArray(served.icons) ? served.icons : [];
check(
  'it arrives as manifest JSON, not as a text file',
  icons.length >= 2,
  `${icons.length} icons`,
);

// ── 2. Chromium's own verdict ──────────────────────────────────────────────────────────────────────
await page.waitForTimeout(500);
const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
check(
  'Chromium says slip is installable',
  installabilityErrors.length === 0,
  installabilityErrors
    .map((e) => `${e.errorId}: ${e.errorArguments?.map((a) => a.value ?? a).join(' ')}`)
    .join(' | '),
);

// ── 3. Every icon the manifest and index.html name, measured from the served bytes ────────────────
const purposeOf = (icon) => (icon.purpose ?? 'any').split(/\s+/).filter(Boolean);

for (const size of ['192x192', '512x512']) {
  const hit = icons.find((i) => i.sizes === size && purposeOf(i).includes('any'));
  check(
    `the manifest offers a ${size} "any" icon`,
    Boolean(hit),
    hit
      ? hit.src
      : `sizes offered: ${icons.map((i) => `${i.sizes}/${i.purpose ?? 'any'}`).join(', ') || 'none'}`,
  );
}
const maskables = icons.filter((i) => purposeOf(i).includes('maskable'));
check(
  'the manifest offers a maskable icon',
  maskables.length >= 1,
  'none — Android crops "any" art into its own shape and clips whatever is near the edge',
);

// One fetch per URL, so a file named twice is downloaded once but every reference is still checked.
const fetched = new Map();
async function fetchPng(href) {
  const url = new URL(href, BASE).toString();
  if (!fetched.has(url)) {
    fetched.set(
      url,
      (async () => {
        const res = await page.request.get(url);
        const body = await res.body();
        const servedPath = decodeURIComponent(new URL(url).pathname).replace(/^\/+/, '');
        // The committed file is the source of truth: preview and dev both serve public/ verbatim, so a
        // byte difference means the server is not shipping what the repo holds (a re-encode, a stale
        // dist, a redirect to a placeholder).
        let disk = fileSize(join(PUBLIC, servedPath));
        if (disk === null) disk = fileSize(join(PUBLIC, servedPath.split('/').pop()));
        return {
          url,
          status: res.status(),
          type: res.headers()['content-type'] ?? '',
          bytes: body.length,
          disk,
          png: readPng(body),
        };
      })(),
    );
  }
  return fetched.get(url);
}

const measured = [];
const record = (src, png, bytes, source, purpose) =>
  measured.push({
    src,
    actual: `${png.w}x${png.h}`,
    declared: `${png.w}x${png.h}`,
    bytes,
    source,
    purpose,
  });

function checkPng(label, f, declared) {
  check(
    `${label} is served as image/png`,
    f.status === 200 && /image\/png/i.test(f.type),
    `${f.status} ${f.type || 'no content-type'}`,
  );
  check(`${label} decodes as a PNG`, f.png.ok, f.png.why ?? '');
  if (!f.png.ok) return false;
  check(`${label} is square, as a launcher requires`, f.png.w === f.png.h, `${f.png.w}x${f.png.h}`);
  if (declared) {
    const [dw, dh] = declared.split('x').map(Number);
    check(
      `${label} is really ${declared} (header says ${f.png.w}x${f.png.h})`,
      f.png.w === dw && f.png.h === dh,
      `a ${declared} claim over a ${f.png.w}x${f.png.h} file sends the launcher the wrong art`,
    );
  }
  check(
    `${label} is served as committed, byte for byte (${f.bytes} bytes)`,
    f.disk === f.bytes,
    f.disk === null
      ? 'no committed copy in public/ to compare against'
      : `public/ copy is ${f.disk} bytes, server sent ${f.bytes}`,
  );
  return true;
}

for (const icon of icons) {
  const f = await fetchPng(icon.src);
  const label = `manifest ${icon.src} (${icon.sizes ?? 'no size'}, ${icon.purpose ?? 'any'})`;
  if (checkPng(label, f, icon.sizes))
    record(icon.src, f.png, f.bytes, 'manifest', icon.purpose ?? 'any');
}

for (const icon of maskables) {
  const f = await fetchPng(icon.src);
  check(
    `maskable ${icon.src} is at least 192x192`,
    f.png.ok && f.png.w >= 192 && f.png.h >= 192,
    f.png.ok ? `${f.png.w}x${f.png.h}` : f.png.why,
  );
}

// ── 4. iOS, which ignores all of the above ────────────────────────────────────────────────────────
const links = await page.evaluate(() =>
  [...document.querySelectorAll('link[rel]')].map((l) => ({
    rel: (l.getAttribute('rel') ?? '').trim().toLowerCase(),
    href: l.getAttribute('href') ?? '',
    sizes: (l.getAttribute('sizes') ?? '').trim(),
    type: (l.getAttribute('type') ?? '').trim(),
  })),
);
const iconLinks = links.filter((l) => l.rel === 'icon');
const appleLinks = links.filter((l) => l.rel === 'apple-touch-icon');

check(
  'index.html still links the manifest the browser read',
  links.some((l) => l.rel === 'manifest'),
  'no <link rel="manifest">',
);
check('index.html gives the tab an icon of its own', iconLinks.length >= 1, 'no <link rel="icon">');
check(
  'index.html gives iOS an apple-touch-icon of its own',
  appleLinks.length === 1,
  `${appleLinks.length} found`,
);

const byHref = new Map();
for (const link of [...iconLinks, ...appleLinks]) {
  const f = await fetchPng(link.href);
  byHref.set(link.href, f);
  const label = `<link rel="${link.rel}" href="${link.href}">`;
  if (checkPng(label, f, link.sizes)) record(link.href, f.png, f.bytes, 'index.html', link.rel);
}

const apple = appleLinks[0] ? byHref.get(appleLinks[0].href) : null;
check(
  'the apple-touch-icon is 180x180, the size iOS actually reads',
  Boolean(apple?.png.ok && apple.png.w === 180 && apple.png.h === 180),
  apple?.png.ok
    ? `${apple.png.w}x${apple.png.h}`
    : (apple?.png.why ?? 'no apple-touch-icon to measure'),
);
check(
  'the apple-touch-icon is opaque, because iOS composites transparency onto black',
  Boolean(apple?.png.ok && apple.png.opaque),
  apple?.png.ok
    ? `colour type ${apple.png.colorType}, tRNS ${apple.png.opaque ? 'absent' : 'present'}`
    : 'nothing to measure',
);

const favicon = iconLinks.find((l) => /favicon/.test(l.href)) ?? iconLinks[0];
const fav = favicon ? byHref.get(favicon.href) : null;
check(
  'the tab icon is the 32x32 favicon',
  Boolean(fav?.png.ok && fav.png.w === 32 && fav.png.h === 32),
  fav?.png.ok ? `${fav.png.w}x${fav.png.h}` : 'no <link rel="icon"> to measure',
);

// ── 5. The worker that lets it open with no network ───────────────────────────────────────────────
const sw = await page.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? 'registered' : 'none';
});
check('a service worker is registered, so slip opens offline', sw === 'registered', sw);

await context.close();
rmSync(profile, { recursive: true, force: true });

// ── 6. What was measured, and the evidence a release note can quote ───────────────────────────────
const seen = new Set();
console.log('\nicons measured from the served bytes:');
for (const m of measured) {
  if (seen.has(m.src)) continue;
  seen.add(m.src);
  console.log(
    `  ${m.src.padEnd(30)} ${m.actual.padEnd(9)} ${String(m.bytes).padStart(6)} bytes  ${kb(m.bytes).padStart(8)}  ${m.source} (${m.purpose})`,
  );
}

if (failures === 0) {
  mkdirSync(dirname(EVIDENCE), { recursive: true });
  writeFileSync(
    EVIDENCE,
    `${JSON.stringify({ suite: 'installable', checks, failed: 0, icons: measured, base: BASE, at: new Date().toISOString() }, null, 2)}\n`,
  );
  console.log(`\nevidence written to ${EVIDENCE}`);
} else {
  // Stale evidence from an earlier green run must not outlive a red one.
  rmSync(EVIDENCE, { force: true });
}

console.log(
  failures === 0
    ? `\nInstallability checks passed (${checks} checks).`
    : `\n${failures} of ${checks} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
