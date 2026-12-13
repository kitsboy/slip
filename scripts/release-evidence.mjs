#!/usr/bin/env node
/**
 * Release evidence, measured instead of typed.
 *
 * Every release note in this repo carried numbers a human copied out of a terminal: raw bytes, gzip
 * bytes, the short SHA, the test totals, the browser-suite count. They were right when typed and wrong
 * by the next commit — and a wrong number in a release note is worse than no number, because it looks
 * checked.
 *
 * This script measures them and writes them between two markers in LATEST-UPDATE.md:
 *
 *     <!-- evidence:start -->
 *     ...
 *     <!-- evidence:end -->
 *
 * Custom documents retain text outside the markers, and the block body is a pure function of
 * (build file, git HEAD, test run, version, date), so a second run on the same day rewrites nothing.
 *
 * It refuses to write when it cannot measure a number — no dist/index.html, no git, no parsable vitest
 * summary, no version, half a marker pair. A placeholder defeats the whole point, so every miss is a
 * non-zero exit with the reason, and the document is not touched.
 *
 * Usage:
 *   node scripts/release-evidence.mjs                       # run vitest, then write the block
 *   node scripts/release-evidence.mjs --tests "745 passed | 1 skipped" --test-files 66
 *   node scripts/release-evidence.mjs --dry-run             # print the block, write nothing
 *   node scripts/release-evidence.mjs --check               # exit 1 if the block on disk is stale
 *
 * Options:
 *   --doc <path>        markdown file to update            (default LATEST-UPDATE.md)
 *   --dist <path>       the built single page               (default dist/index.html)
 *   --tests <line>      reuse a vitest "Tests" summary instead of running vitest
 *   --test-files <n>    file count, when --tests does not carry it
 *   --browser <path>    JSON evidence from the browser suites
 *                       (default: test-results/browser.json, else test-results/installable.json)
 *   --date <YYYY-MM-DD> pin the date instead of reading the clock
 *   --dry-run           print the block, write nothing
 *   --check             write nothing; exit 1 if the document's block differs
 *
 * Exit codes: 0 written or already current, 1 unmeasurable or drift under --check, 2 bad usage.
 * No npm dependency is used or added: fs, zlib and child_process are enough.
 */

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const START = '<!-- evidence:start -->';
const END = '<!-- evidence:end -->';

const HELP = `release-evidence — measure the release block in LATEST-UPDATE.md

  node scripts/release-evidence.mjs [--doc PATH] [--dist PATH] [--tests LINE] [--test-files N]
                                    [--browser PATH] [--date YYYY-MM-DD] [--dry-run] [--check]

Every number is measured. If one cannot be measured the script exits non-zero and writes nothing.`;

/** Anything we could not put a real number to. Never caught to write a placeholder. */
class Unmeasurable extends Error {}

// ── options ───────────────────────────────────────────────────────────────────────────────────────
const opts = {
  doc: 'LATEST-UPDATE.md',
  dist: 'dist/index.html',
  tests: null,
  testFiles: null,
  browser: null,
  date: null,
  dryRun: false,
  check: false,
};

const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  const arg = argv[i];
  const value = () => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Unmeasurable(`${arg} needs a value`);
    i += 1;
    return v;
  };
  switch (arg) {
    case '--doc':
      opts.doc = value();
      break;
    case '--dist':
      opts.dist = value();
      break;
    case '--tests':
      opts.tests = value();
      break;
    case '--test-files':
      opts.testFiles = value();
      break;
    case '--browser':
      opts.browser = value();
      break;
    case '--date':
      opts.date = value();
      break;
    case '--dry-run':
      opts.dryRun = true;
      break;
    case '--check':
      opts.check = true;
      break;
    case '--help':
    case '-h':
      console.log(HELP);
      process.exit(0);
      break;
    default:
      console.error(`release-evidence: unknown option ${arg}\n\n${HELP}`);
      process.exit(2);
  }
}

// ── formatting ───────────────────────────────────────────────────────────────────────────────────
const num = (n) => n.toLocaleString('en-US');
const kb = (n) => (n / 1024).toFixed(1);

function localDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// ── measurements ─────────────────────────────────────────────────────────────────────────────────
function measureBuild(path) {
  if (!existsSync(path))
    throw new Unmeasurable(`${path} does not exist — run \`npm run build\` first`);
  const raw = statSync(path).size;
  if (!Number.isInteger(raw) || raw <= 0) throw new Unmeasurable(`${path} is empty (${raw} bytes)`);
  const gzip = gzipSync(readFileSync(path)).length;
  if (!Number.isInteger(gzip) || gzip <= 0)
    throw new Unmeasurable(`gzip of ${path} produced ${gzip} bytes`);
  return { path, raw, gzip };
}

function git(...args) {
  try {
    const out = execFileSync('git', args, {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (!out) throw new Error('empty output');
    return out;
  } catch (err) {
    const detail = (err.stderr ?? err.message ?? '').toString().trim();
    throw new Unmeasurable(`git ${args.join(' ')} failed in ${ROOT}: ${detail || 'no output'}`);
  }
}

function measureGit() {
  const sha = git('rev-parse', '--short', 'HEAD');
  if (!/^[0-9a-f]{7,40}$/.test(sha))
    throw new Unmeasurable(`git rev-parse --short HEAD returned "${sha}"`);
  const commits = Number(git('rev-list', '--count', 'HEAD'));
  if (!Number.isInteger(commits) || commits <= 0)
    throw new Unmeasurable(`git rev-list --count HEAD returned "${commits}"`);
  return { sha, commits };
}

function measureVersion() {
  const pkgPath = join(ROOT, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  } catch (err) {
    throw new Unmeasurable(`cannot read ${pkgPath}: ${err.message}`);
  }
  if (typeof pkg.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-+].+)?$/.test(pkg.version)) {
    throw new Unmeasurable(`package.json version is not a version: ${JSON.stringify(pkg.version)}`);
  }
  return pkg.version;
}

function measureDate() {
  const date = opts.date ?? localDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Unmeasurable(`--date wants YYYY-MM-DD, got "${date}"`);
  return date;
}

/** Vitest prints only the non-zero buckets, so an absent bucket is a measured zero, not a missing number. */
function parseBuckets(line, where) {
  const out = { passed: 0, failed: 0, skipped: 0, todo: 0 };
  let seen = false;
  for (const m of line.matchAll(/(\d+)\s+(passed|failed|skipped|todo)\b/g)) {
    out[m[2]] = Number(m[1]);
    seen = true;
  }
  if (!seen) throw new Unmeasurable(`cannot read ${where} from "${line}"`);
  return out;
}

function stripAnsi(s) {
  // The escape is built from its character code: a literal control character (even escaped) trips
  // the lint rule that keeps control characters out of regexes, and that rule is worth keeping.
  // vitest colours its summary whenever it thinks it has a tty, and a coloured "758" parses as junk.
  return s.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
}

function measureTests() {
  let output;
  let status = 0;
  let origin = 'vitest';
  if (opts.tests) {
    origin = '--tests';
    // Accept the bare summary ("745 passed | 1 skipped") as well as a pasted "Tests 745 passed (746)" line.
    output = /^\s*Tests\s+/m.test(opts.tests) ? opts.tests : `Tests  ${opts.tests}`;
  } else {
    const bin = join(
      ROOT,
      'node_modules',
      '.bin',
      process.platform === 'win32' ? 'vitest.cmd' : 'vitest',
    );
    if (!existsSync(bin))
      throw new Unmeasurable(`${bin} is missing — run \`npm ci\`, or pass --tests`);
    process.stderr.write('release-evidence: running vitest…\n');
    const run = spawnSync(bin, ['run'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 20 * 60 * 1000,
      env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0' },
    });
    if (run.error) throw new Unmeasurable(`vitest could not run: ${run.error.message}`);
    output = `${run.stdout ?? ''}\n${run.stderr ?? ''}`;
    status = run.status ?? 1;
  }

  const text = stripAnsi(output);
  const testsLine = text.match(/^\s*Tests\s+(.+)$/m)?.[1]?.trim();
  if (!testsLine) {
    const tail = text.trim().split('\n').slice(-12).join('\n');
    throw new Unmeasurable(`${origin} carried no "Tests" summary line. Tail:\n${tail}`);
  }
  const buckets = parseBuckets(testsLine, 'the vitest Tests line');

  const filesLine = text.match(/^\s*Test Files\s+(.+)$/m)?.[1]?.trim();
  let files;
  if (opts.testFiles !== null) {
    files = Number(opts.testFiles);
    if (!Number.isInteger(files) || files <= 0)
      throw new Unmeasurable(`--test-files wants a positive integer, got "${opts.testFiles}"`);
  } else if (filesLine) {
    const fileBuckets = parseBuckets(filesLine, 'the vitest Test Files line');
    // Total files, so a skipped file is counted as a file rather than dropped from the total.
    files = fileBuckets.passed + fileBuckets.failed + fileBuckets.skipped;
    if (files <= 0)
      throw new Unmeasurable(`the vitest Test Files line has no files: "${filesLine}"`);
  } else {
    throw new Unmeasurable(`${origin} carried no "Test Files" line — pass --test-files <n>`);
  }

  if (buckets.passed + buckets.failed + buckets.skipped + buckets.todo <= 0) {
    throw new Unmeasurable(`the vitest Tests line has no counts: "${testsLine}"`);
  }
  if (status !== 0)
    process.stderr.write(
      `release-evidence: note — vitest exited ${status}; the block will report failed tests\n`,
    );
  return { ...buckets, files };
}

const BROWSER_CANDIDATES = [
  'test-results/browser.json',
  'test-results/installable.json',
  'dist/browser-evidence.json',
];

function measureBrowser() {
  let file = opts.browser ? resolve(ROOT, opts.browser) : null;
  let source = '--browser';
  if (!file) {
    for (const candidate of BROWSER_CANDIDATES) {
      const full = join(ROOT, candidate);
      if (existsSync(full)) {
        file = full;
        source = candidate;
        break;
      }
    }
  }
  if (!file) return null; // optional: the unit suite alone is a complete measurement of what ran
  if (!existsSync(file)) throw new Unmeasurable(`--browser ${opts.browser} does not exist`);

  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Unmeasurable(`${source} is not readable JSON: ${err.message}`);
  }

  if (typeof data?.suites === 'number' && typeof data?.passed === 'number' && data.suites > 0) {
    const failed = Array.isArray(data.failed) ? data.failed.filter(Boolean) : [];
    const red = failed.length ? ` — FAILED: ${failed.join(', ')}` : '';
    return { text: `${data.passed}/${data.suites} suites passed${red}`, source };
  }
  if (typeof data?.checks === 'number' && data.checks > 0) {
    const failed = typeof data.failed === 'number' ? data.failed : 0;
    return {
      text: `${num(data.checks - failed)}/${num(data.checks)} checks passed (${data.suite ?? 'browser'})`,
      source,
    };
  }
  throw new Unmeasurable(
    `${source} has neither {suites, passed} nor {checks, failed} — cannot read a count from it`,
  );
}

// ── the block ────────────────────────────────────────────────────────────────────────────────────
function renderBlock(m) {
  const tests = `${num(m.tests.passed)} passed`;
  const extras = [];
  if (m.tests.failed) extras.push(`${num(m.tests.failed)} failed`);
  if (m.tests.skipped) extras.push(`${num(m.tests.skipped)} skipped`);
  if (m.tests.todo) extras.push(`${num(m.tests.todo)} todo`);

  const rows = [
    ['version', `v${m.version}`],
    ['measured', m.date],
    ['build, raw', `${num(m.raw)} bytes (${kb(m.raw)} KB)`],
    ['build, gzip', `${num(m.gzip)} bytes (${kb(m.gzip)} KB)`],
    ['git', `${m.sha}, ${num(m.commits)} commits`],
    [
      'unit tests',
      `${tests}${extras.length ? `, ${extras.join(', ')}` : ''}, ${num(m.tests.files)} files`,
    ],
  ];
  if (m.browser) rows.push(['browser suites', m.browser.text]);

  return [
    START,
    '<!-- generated by `node scripts/release-evidence.mjs` — every number is measured; do not hand-edit -->',
    '',
    '| measured | value |',
    '| --- | --- |',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    END,
  ].join('\n');
}

/** First line of the H1, and the blank line after it, so the block sits where a reader looks. */
function insertionIndex(text) {
  if (!text.startsWith('# ')) return text.length;
  const lineEnd = text.indexOf('\n');
  if (lineEnd === -1) return text.length;
  let at = lineEnd + 1;
  if (text[at] === '\n') at += 1;
  return at;
}

/**
 * Replace the marker-delimited region, or add one. Every byte outside the region is carried through
 * untouched; the only bytes that can change are the block's own.
 */
function splice(text, block, docPath) {
  const start = text.indexOf(START);
  const end = text.indexOf(END);
  if (start === -1 && end === -1) {
    const at = insertionIndex(text);
    const head = text.slice(0, at);
    const rest = text.slice(at);
    const lead = head === '' || head.endsWith('\n\n') ? '' : '\n';
    return `${head}${lead}${block}\n\n${rest}`;
  }
  if (start === -1 || end === -1) {
    throw new Unmeasurable(
      `${docPath}: found only one of ${START} / ${END}; refusing to guess where the block ends`,
    );
  }
  if (end < start) throw new Unmeasurable(`${docPath}: ${END} appears before ${START}`);
  const afterEnd = text.indexOf('\n', end);
  const suffix = afterEnd === -1 ? '\n' : text.slice(afterEnd);
  return `${text.slice(0, start)}${block}${suffix}`;
}

// ── run ─────────────────────────────────────────────────────────────────────────────────────────
function fail(err) {
  const detail = err instanceof Unmeasurable ? err.message : (err?.stack ?? String(err));
  console.error(`release-evidence: FAIL — ${detail}`);
  console.error('release-evidence: nothing was written.');
  process.exit(1);
}

try {
  const docPath = resolve(ROOT, opts.doc);
  if (!existsSync(docPath)) throw new Unmeasurable(`${docPath} does not exist`);
  const original = readFileSync(docPath, 'utf8');

  const build = measureBuild(resolve(ROOT, opts.dist));
  const g = measureGit();
  const version = measureVersion();
  const date = measureDate();
  const tests = measureTests();
  const browser = measureBrowser();

  const block = renderBlock({ ...build, ...g, version, date, tests, browser });
  const measured = splice(original, block, docPath);
  const updated = docPath === resolve(ROOT, 'LATEST-UPDATE.md') ? `# Latest update — ${date}

${block.trimEnd()}

Generated by \`npm run evidence\`. The commit is the checkout at measurement, before recording this report.

- [What you can use](docs/FEATURE-MAP.md) · [Code reachability](docs/STATUS.md)
- [Start at the counter](docs/MERCHANT_GUIDE.md) · [Plain words](docs/GLOSSARY.md) · [Teach a teammate](docs/EDUCATION.md)
- [Release history](CHANGELOG.md) · [What still needs a human](docs/TRIAL-KIT.md) · [Open work](docs/NEXT-TEN.md)

Browser results describe software checks. They cannot certify a funded sale, real phone, printer or merchant trial.
` : measured;

  if (opts.dryRun) {
    console.log(block);
    console.log(
      `\nrelease-evidence: dry run — ${docPath} not written (${updated === original ? 'block already current' : 'block would change'})`,
    );
    process.exit(0);
  }
  if (opts.check) {
    if (updated !== original) {
      console.error(
        `release-evidence: FAIL — the evidence block in ${docPath} is stale; run without --check to rewrite it`,
      );
      process.exit(1);
    }
    console.log(`release-evidence: ${docPath} is current`);
    process.exit(0);
  }

  if (updated === original) {
    console.log(`release-evidence: ${docPath} already carries this block; nothing to change`);
  } else {
    writeFileSync(docPath, updated);
    console.log(`release-evidence: wrote the block to ${docPath}`);
  }
  console.log(
    `release-evidence: ${num(build.raw)} bytes raw / ${num(build.gzip)} bytes gzip · ${g.sha}, ${num(g.commits)} commits · ` +
      `${num(tests.passed)} passed, ${num(tests.failed)} failed, ${num(tests.skipped)} skipped in ${num(tests.files)} files` +
      `${browser ? ` · ${browser.text}` : ' · no browser evidence file'}`,
  );
} catch (err) {
  fail(err);
}
