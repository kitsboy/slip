#!/usr/bin/env node
/**
 * The documentation gate.
 *
 * The manual is data (src/manual/entries.ts), so it can be checked like code. This script fails
 * when the manual points at a file that does not exist, when a panel on screen has no entry, or
 * when a FEATURE-MAP row names a code path that has been renamed or deleted. Run it in CI: stale
 * docs become a red build instead of a nice paragraph nobody can trust.
 *
 * Usage: node scripts/docs-audit.mjs [--strict]
 *   --strict also fails when a panel screenshot is missing (CI after `npm run manual`).
 */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync, execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');
const problems = [];
const warnings = [];
for (const file of ['education.mjs', 'manual-scripts.ts']) {
  execFileSync(process.execPath, [join(ROOT, 'scripts', file), '--check'], {cwd: ROOT, stdio: 'inherit'});
}

const entriesSource = readFileSync(join(ROOT, 'src/manual/entries.ts'), 'utf8');
const ids = [...entriesSource.matchAll(/^\s*id: '([a-z0-9-]+)',/gm)].map((m) => m[1]);
const codePaths = [...entriesSource.matchAll(/'((?:src|tests)\/[^']+)'/g)].map((m) => m[1]);

if (ids.length === 0) problems.push('the manual has no entries — src/manual/entries.ts did not parse');

for (const p of codePaths) {
  if (!existsSync(join(ROOT, p))) problems.push(`manual refers to a missing file: ${p}`);
}

// Every panel that renders must be documented: the attribute is the contract.
const uiDir = join(ROOT, 'src/ui');
const panels = new Set();
for (const file of readdirSync(uiDir)) {
  if (!file.endsWith('.tsx')) continue;
  const src = readFileSync(join(uiDir, file), 'utf8');
  for (const m of src.matchAll(/data-panel="([a-z0-9-]+)"/g)) panels.add(m[1]);
}
for (const panel of panels) {
  if (!ids.includes(panel)) problems.push(`panel "${panel}" is on screen but has no manual entry`);
}

// FEATURE-MAP rows must name real code. Older rows use the pre-migration shorthand
// (`core/x.ts`, `ui/x.tsx`), which resolves under src/ the same way the tests do.
const mapPath = join(ROOT, 'docs/FEATURE-MAP.md');
if (existsSync(mapPath)) {
  const map = readFileSync(mapPath, 'utf8');
  for (const m of map.matchAll(/`((?:src|tests|core|ui|demo)\/[^`]+)`/g)) {
    const raw = m[1];
    const anchors = raw.split(/[`,\s]+/).filter(Boolean);
    for (const a of anchors) {
      if (/[…*<>]/.test(a)) continue; // prose placeholders like `core/…`, not paths
      const file = /^(?:src|tests)\//.test(a) ? a : `src/${a.replace(/^\.\//, '')}`;
      if (!existsSync(join(ROOT, file))) problems.push(`FEATURE-MAP refers to a missing file: ${a}`);
    }
  }
}

// One page owns each measured number. A README that types a version goes stale silently; the
// generated LATEST-UPDATE.md is the only place a release number is allowed to live.
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const latest = existsSync(join(ROOT, 'LATEST-UPDATE.md')) ? readFileSync(join(ROOT, 'LATEST-UPDATE.md'), 'utf8') : '';
if (!latest) problems.push('LATEST-UPDATE.md is missing — run npm run evidence');
else if (!latest.includes(`v${pkg.version}`)) {
  problems.push(`LATEST-UPDATE.md does not name the current version v${pkg.version} — run npm run evidence`);
}
const readme = existsSync(join(ROOT, 'README.md')) ? readFileSync(join(ROOT, 'README.md'), 'utf8') : '';
if (/\bv\d+\.\d+\.\d+\b/.test(readme)) {
  problems.push('README.md names a version; release numbers belong to LATEST-UPDATE.md, which is generated');
}
const changelog = existsSync(join(ROOT, 'CHANGELOG.md')) ? readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8') : '';
if (changelog && !changelog.includes(`v${pkg.version}`)) {
  problems.push(`CHANGELOG.md has no entry for v${pkg.version}`);
}

// Relative links must resolve. A dead link is a doc that lies about where the answer is.
const linkDocs = ['README.md', 'AGENTS.md', 'SECURITY.md', 'DEV-RUNBOOK.md', 'LATEST-UPDATE.md', 'CHANGELOG.md'];
if (existsSync(join(ROOT, 'docs'))) {
  for (const f of readdirSync(join(ROOT, 'docs'))) {
    if (f.endsWith('.md')) linkDocs.push(`docs/${f}`);
  }
}
for (const rel of linkDocs) {
  const abs = join(ROOT, rel);
  if (!existsSync(abs)) {
    problems.push(`${rel} is linked as the front door but does not exist`);
    continue;
  }
  const text = readFileSync(abs, 'utf8');
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = m[1].split('#')[0];
    if (!target || /^(?:https?:|mailto:|data:)/.test(target)) continue;
    const resolved = join(dirname(abs), target);
    if (!resolved.startsWith(ROOT)) {
      warnings.push(`${rel} links outside the repo: ${target} (fine locally, unresolvable in CI)`);
      continue;
    }
    if (!existsSync(resolved)) problems.push(`${rel} links to a missing file: ${target}`);
  }
}

// The generated structure map must actually list every source file.
const structurePath = join(ROOT, 'docs/STRUCTURE-MAP.md');
if (!existsSync(structurePath)) problems.push('docs/STRUCTURE-MAP.md is missing — run node scripts/structure-map.mjs');
else {
  const structure = readFileSync(structurePath, 'utf8');
  const tracked = execSync('git ls-files src', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  const missing = tracked.filter((f) => !structure.includes(f));
  if (missing.length) {
    problems.push(
      `docs/STRUCTURE-MAP.md is behind the tree by ${missing.length} file(s), e.g. ${missing[0]} — run node scripts/structure-map.mjs`,
    );
  }
}

// The education pack is generated; it must mention every card that exists.
const educationPath = join(ROOT, 'docs/EDUCATION.md');
if (!existsSync(educationPath)) {
  problems.push('docs/EDUCATION.md is missing — run npm run docs:education');
} else {
  const education = readFileSync(educationPath, 'utf8');
  for (const id of ids) {
    if (!education.includes('`' + id + '`')) problems.push(`education pack has no card for "${id}"`);
  }
}

// Screenshots prove the manual matches what ships.
const shotsDir = join(ROOT, 'screenshots/manual');
for (const id of ids) {
  const shot = join(shotsDir, `${id}.png`);
  if (!existsSync(shot)) {
    const line = `no screenshot for "${id}" — run npm run manual`;
    if (strict) problems.push(line);
    else warnings.push(line);
  }
}

console.log(`manual entries: ${ids.length}`);
console.log(`documented panels: ${[...panels].join(', ') || 'none'}`);
if (warnings.length) {
  console.log('\nwarnings');
  for (const w of warnings) console.log(`  · ${w}`);
}
if (problems.length) {
  console.log('\nPROBLEMS');
  for (const p of problems) console.log(`  ✗ ${p}`);
  console.log(`\ndocs audit failed: ${problems.length} problem(s)`);
  process.exit(1);
}
console.log('\ndocs audit passed.');
