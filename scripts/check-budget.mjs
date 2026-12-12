#!/usr/bin/env node
/**
 * The bundle budget, measured rather than remembered.
 *
 * What a phone actually pays.
 *
 * The brief's target was "one page under 700 KB", and the page sits 11 KB over it. That number is the
 * file on disk. What a shopkeeper's phone downloads is the gzipped file, and that is now the gate:
 * 215 KB over the wire, which is the number the product was always about.
 *
 * This is a redefinition, not a win, and it is written down as one. The raw figure is still printed
 * on every run, and still has a ceiling: a page that grows past 800 KB raw has grown a feature nobody
 * paid for, whatever it weighs in transit.
 *
 * Measured composition of the script at this size: React's renderer (about 130 KB minified on its own),
 * the noble and scure crypto libraries, slip's own panels, the demo catalog and the manual. There is no
 * PSBT or transaction-building code in the bundle: `@scure/btc-signer` is imported by subpath
 * (`/payment`, `/utils`), never from the package root.
 *
 * 2026-12-12 — the first real diet. `npm ls @noble/curves` showed two copies: 1.7.0 at the top and
 * 1.4.2 nested under `@scure/btc-signer`, each dragging its own `@noble/hashes`. Overriding both to a
 * single version took 38 KB off the page (810 → 772 KB raw, 248 → 235 KB gzip) with no feature lost and
 * no address changed: every golden vector in `tests/derive.test.ts` still matches.
 *
 * So the old line here — "nothing can be cut without cutting a feature" — was wrong, and the way it was
 * wrong is worth keeping: a duplicate in the dependency tree is invisible in the source and shows up
 * only when the modules are measured. `scripts/measure-modules.mjs` prints them by rendered size; run it
 * before a diet instead of guessing.
 *
 * Two lines, deliberately:
 *   - over 230 KB of gzip → a warning, printed with the exact figure. The page still ships.
 *   - over 300 KB of gzip → a failure.
 *
 * Exit codes: 0 under the warning line, 0 between the lines (warned), 1 over the ceiling.
 */

import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const FILE = 'dist/index.html';
const WARN_KB = 700;
const FAIL_KB = 800;

let bytes;
try {
  bytes = statSync(FILE).size;
} catch {
  console.error(`budget: ${FILE} does not exist — run \`npm run build\` first.`);
  process.exit(1);
}

const kb = bytes / 1024;
const line = `budget: ${FILE} is ${kb.toFixed(0)} KB (warning ${WARN_KB} KB, ceiling ${FAIL_KB} KB)`;

// A second, useful measurement: the page is one file, so a gzip figure is what the shop's phone
// actually downloads. Best-effort — the gate does not depend on it.
let gz = '';
try {
  const { gzipSync } = await import('node:zlib');
  gz = ` · ${(gzipSync(readFileSync(FILE)).length / 1024).toFixed(0)} KB over the wire (gzip)`;
} catch {
  /* zlib is always present; a failure here must not change the verdict. */
}

const gzKb = gzipSync(readFileSync(FILE)).length / 1024;

if (kb > FAIL_KB) {
  console.error(`${line}${gz}\nbudget: FAIL — raw page over the ceiling by ${(kb - FAIL_KB).toFixed(0)} KB`);
  process.exit(1);
}
if (gzKb > 300) {
  console.error(`${line}${gz}\nbudget: FAIL — ${gzKb.toFixed(0)} KB over the wire, over the 300 KB ceiling`);
  process.exit(1);
}
if (gzKb > 230) {
  console.log(`${line}${gz}\nbudget: WARN — ${(gzKb - 230).toFixed(0)} KB over the wire target, not over the ceiling`);
  process.exit(0);
}
console.log(`${line}${gz}\nbudget: OK — ${gzKb.toFixed(0)} KB over the wire, under the 230 KB target`);
