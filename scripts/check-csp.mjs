#!/usr/bin/env node
/**
 * The CSP is hash-pinned: the shipped page allows exactly the inline script it contains, by SHA-256.
 * Two things can go wrong silently, and both did on 2026-12-12:
 *
 *  1. The policy lands in the wrong place. The app builds a print document as a JS template string
 *     containing its own `</head>`, and the injection used the FIRST occurrence — so the real page
 *     shipped with no CSP meta and no `slip-version` meta, while both strings existed in the bundle
 *     and every grep-based check passed.
 *  2. The hash drifts from the artifact: the browser then refuses the inline script outright, or the
 *     policy allows a script that no longer exists.
 *
 * So this gate reads the page the way a parser does: script bodies are blanked first, then the head is
 * inspected. A grep for the string is not evidence; a meta element inside <head> is.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const file = process.argv[2] ?? 'dist/index.html';
const html = readFileSync(file, 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .map((m) => ({ attrs: m[1] ?? '', body: m[2] ?? '' }))
  .filter((s) => !/\bsrc=/i.test(s.attrs) && s.body.trim().length > 0);

// Blank every script body so a `</head>` or a `<meta>` inside a JS string cannot fool the parse.
const bare = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>');
const headEnd = bare.indexOf('</head>');
const head = headEnd >= 0 ? bare.slice(0, headEnd) : bare;

const problems = [];

const csp = head.match(/<meta\b[^>]*http-equiv=["']Content-Security-Policy["'][^>]*>/i)?.[0];
if (!csp) {
  problems.push('no Content-Security-Policy meta inside <head> — the page ships unprotected');
}
const version = head.match(/<meta\b[^>]*name=["']slip-version["'][^>]*content=["']([^"']+)["']/i)?.[1];
if (!version) problems.push('no slip-version meta inside <head> — a deploy cannot be proved from the page');
else if (version !== pkg.version) problems.push(`head says version ${version}, package.json says ${pkg.version}`);

if (csp) {
  // The policy itself is full of single quotes ('self', 'sha256-…'), so a [^"'] class stops at the
  // first one and silently compares against a truncated policy. Match the quote style, not either.
  const policy = (csp.match(/content="([^"]*)"/i) ?? csp.match(/content='([^']*)'/i))?.[1] ?? '';
  const scriptSrc = policy.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src')) ?? '';
  const allowed = new Set([...scriptSrc.matchAll(/'(sha256-[A-Za-z0-9+/=]+)'/g)].map((m) => m[1]));
  const seen = new Set();

  scripts.forEach((script, index) => {
    // A browser hashes the element's raw text as UTF-8 — no normalisation, no trim.
    const digest = `sha256-${createHash('sha256').update(script.body, 'utf8').digest('base64')}`;
    seen.add(digest);
    if (!allowed.has(digest)) {
      problems.push(
        `inline script #${index} (${script.body.trim().slice(0, 40)}…) hashes to ${digest}, not allowed by the policy`,
      );
    }
  });

  for (const hash of allowed) {
    if (!seen.has(hash)) problems.push(`policy allows ${hash}, but no inline script hashes to it`);
  }
}

if (problems.length) {
  for (const p of problems) console.error(`csp: ${p}`);
  process.exit(1);
}

console.log(
  `csp: clean — policy in <head>, version ${version}, ${scripts.length} inline script(s) hash-matched, no stale hash`,
);
