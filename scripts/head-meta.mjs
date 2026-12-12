#!/usr/bin/env node
/**
 * Reads a shipped page's own build identity from its <head>, the way a browser sees it.
 *
 * `grep slip-version` is not proof: the app builds a print document as a JS template string, so the
 * same meta text can sit inside the bundle while the real head has none — which is exactly what
 * happened until 2026-12-12, and it made every "both origins serve the new version" claim hollow.
 *
 * Usage: node scripts/head-meta.mjs <url> [expected-version]
 * Prints the version, exits 1 when the head has no meta or the version is not the expected one.
 */
const [, , url, expected] = process.argv;
if (!url) {
  console.error('head-meta: give a url');
  process.exit(2);
}

const res = await fetch(url, { headers: { 'cache-control': 'no-cache' } });
if (!res.ok) {
  console.error(`head-meta: ${url} answered ${res.status}`);
  process.exit(1);
}
const html = await res.text();
const bare = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '<script></script>');
const head = bare.slice(0, Math.max(0, bare.indexOf('</head>')));
const version = head.match(/<meta\b[^>]*name=["']slip-version["'][^>]*content=["']([^"']+)["']/i)?.[1];
const csp = /http-equiv=["']Content-Security-Policy["']/i.test(head);

if (!version) {
  console.error(`head-meta: ${url} has no slip-version meta in <head> (csp: ${csp ? 'yes' : 'no'})`);
  process.exit(1);
}
if (expected && version !== expected) {
  console.error(`head-meta: ${url} serves v${version}, expected v${expected}`);
  process.exit(1);
}
console.log(`${csp ? 'csp+version' : 'version-only'} ${version}`);
