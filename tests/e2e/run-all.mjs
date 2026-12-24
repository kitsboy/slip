#!/usr/bin/env node
/**
 * One runner for the browser suites, so CI, `npm run test:e2e` and a human all run the same list.
 *
 * Usage: node tests/e2e/run-all.mjs [baseUrl]
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const BASE = process.argv[2] ?? 'http://[::1]:4181/';
const SUITES = ['till', 'features', 'ops', 'guide', 'assist', 'demo', 'polish', 'onboarding', 'states', 'watcher', 'workflow', 'info', 'offline', 'a11y', 'wizard', 'installable', 'lock', 'overpaid', 'storefail', 'shifts', 'ledger', 'upgrades', 'review-blockers', 'payment-qr', 'site-polish', 'round2-polish', 'next8', 'print-a4', 'console-check', 'scan-camera', 'customer-copy', 'handoff', 'range-refund', 'learn-journey','market', 'printer', 'batch20', 'shopfloor', 'care', 'offline-timing', 'next20'];

const failed = [];
for (const s of SUITES) {
  console.log(`\n=== ${s} ===`);
  const r = spawnSync(process.execPath, [`tests/e2e/${s}.mjs`, BASE], { stdio: 'inherit' });
  if (r.status !== 0) failed.push(s);
}

// The release note quotes how many suites ran and how many passed, so it is measured here rather than
// counted by hand. Written on a red run too: the count is evidence either way.
mkdirSync('test-results', { recursive: true });
const evidence = {
  suites: SUITES.length,
  passed: SUITES.length - failed.length,
  failed,
  base: BASE,
  at: new Date().toISOString(),
};
writeFileSync('test-results/browser.json', `${JSON.stringify(evidence, null, 2)}\n`);

if (failed.length) {
  console.error(`\nFAILED: ${failed.join(', ')}`);
  process.exit(1);
}
console.log(`\nAll ${SUITES.length} browser suites passed.`);
