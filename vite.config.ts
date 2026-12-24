import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

/** Build identity — one source of truth: package.json + git. */
const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, 'package.json'), 'utf8')) as {
  version: string;
};
const VERSION = pkg.version;
const COMMIT = (() => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'untracked';
  }
})();
const BUILT_AT = process.env.SOURCE_DATE_EPOCH
  ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString()
  : new Date().toISOString();

/**
 * CSP is injected at BUILD time, and the inline bundle is authorised by HASH.
 *
 * Two constraints forced this shape:
 *  - a policy in the source `index.html` breaks `npm run dev` (Vite injects inline
 *    scripts, so `script-src 'self'` blanks the dev page);
 *  - a single-file build has NO external script to allow — the whole app is one
 *    inline <script>, which `script-src 'self'` blocks. `script-src 'unsafe-inline'`
 *    would work and would also re-open XSS.
 *
 * So the hashes are computed from the FINAL written HTML and baked into the policy:
 * exactly the shipped bytes execute, anything injected later does not.
 */
function cspPlugin(): Plugin {
  return {
    name: 'slip-csp',
    apply: 'build' as const,
    enforce: 'post' as const,
    writeBundle({ dir }) {
      if (!dir) throw new Error('Missing output directory');
      let html: string;
      try {
        html = readFileSync(resolve(dir, 'index.html'), 'utf8');
      } catch {
        return; // build failed earlier; nothing to harden
      }

      const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
        (m) =>
          `'sha256-${createHash('sha256')
            .update(m[1] ?? '')
            .digest('base64')}'`,
      );

      const csp = [
        "default-src 'none'",
        `script-src 'self' ${hashes.join(' ')}`.trim(),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        // The six explainer clips are same-origin files, never a CDN or an embed.
        "media-src 'self'",
        "font-src 'self' data:",
        // A merchant's own explorer / rate endpoints cannot be enumerated in a static
        // policy; the provider layer enforces the chosen allow-list (DECISIONS D-07).
        'connect-src https: http: ws: wss:',
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'none'",
        // frame-ancestors is ignored in a meta element — set as a real header in
        // public/_headers, which Cloudflare Pages serves.
      ].join('; ');

      // Insert before the document's own head end — the LAST `</head>` in the file, not the first.
      // The app builds a print document as a JS template string, and that string contains a `</head>`
      // of its own; replacing the first occurrence put the policy and the version metas inside that
      // template, so the shipped page carried no CSP and no `slip-version` at all.
      const at = html.lastIndexOf('</head>');
      if (at < 0) return;
      html =
        html.slice(0, at) +
        [
          `  <meta http-equiv="Content-Security-Policy" content="${csp}" />`,
          `  <meta name="slip-version" content="${VERSION}" />`,
          `  <meta name="slip-commit" content="${COMMIT}" />`,
          `  <meta name="slip-built" content="${BUILT_AT}" />`,
          '',
        ].join('\n') +
        html.slice(at);
      writeFileSync(resolve(dir, 'index.html'), html, 'utf8');
    },
  };
}

/**
 * The service worker must be named for the build it belongs to.
 *
 * A worker only reinstalls when its own bytes change. A constant `slip-v1` cache name meant
 * `sw.js` never changed between releases, so a device that installed slip early kept its
 * first-cached `index.html` forever — a merchant read v0.8 in the header while v0.25 was
 * live. Replacing `__BUILD__` with `<version>-<commit>` makes every release look new to the
 * browser, which then installs the worker and deletes the old cache on activate.
 */
function swPlugin(): Plugin {
  return {
    name: 'slip-sw-version',
    apply: 'build' as const,
    enforce: 'post' as const,
    writeBundle({ dir }) {
      if (!dir) throw new Error('Missing output directory');
      const src = resolve(import.meta.dirname, 'public/sw.js');
      const out = resolve(dir, 'sw.js');
      try {
        const worker = readFileSync(src, 'utf8').replaceAll('__BUILD__', `${VERSION}-${COMMIT}`);
        writeFileSync(out, worker, 'utf8');
      } catch {
        /* build failed earlier; nothing to version */
      }
    },
  };
}

/** Prints the SHA-256 of the finished artifact so merchants can verify a download. */
function hashReportPlugin(): Plugin {
  return {
    name: 'slip-hash-report',
    apply: 'build' as const,
    enforce: 'post' as const,
    writeBundle({ dir }) {
      if (!dir) throw new Error('Missing output directory');
      try {
        const buf = readFileSync(resolve(dir, 'index.html'));
        const sha = createHash('sha256').update(buf).digest('hex');
        writeFileSync(resolve(dir, 'SHA256SUMS'), `${sha}  index.html\n`, 'utf8');
        // eslint-disable-next-line no-console -- the build report IS the output here
        console.log(
          `\n  slip v${VERSION} (${COMMIT}) built ${BUILT_AT}` +
            `\n  ${dir}/index.html  ${(buf.byteLength / 1024).toFixed(1)} KB\n  sha256           ${sha}\n`,
        );
      } catch {
        /* build failed earlier; nothing to hash */
      }
    },
  };
}

/** Intern repeated string values before esbuild assigns short, scope-safe names.
 * Only edit literal nodes: never directives, keys, imports, regexes or template text.
 * The one output chunk is an ES module (already strict); no runtime decoder or eval.
 */
function poolStrings(): Plugin {
  return {
    name: 'slip-pool-strings',
    apply: 'build',
    renderChunk(code) {
      const uses = new Map<string, { start: number; end: number }[]>();
      function visit(node: unknown, key = ''): void {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach((item) => visit(item, key));
        const n = node as { type: string; value?: unknown; start: number; end: number };
        if (
          n.type === 'Literal' &&
          typeof n.value === 'string' &&
          n.value.length >= 3 &&
          key !== 'key' &&
          key !== 'expression' &&
          key !== 'source' &&
          key !== 'imported' &&
          key !== 'exported'
        ) {
          const raw = code.slice(n.start, n.end);
          if (!uses.has(raw)) uses.set(raw, []);
          uses.get(raw)!.push(n);
        }
        for (const [k, child] of Object.entries(node)) visit(child, k);
      }
      visit(this.parse(code));
      const edits: { start: number; end: number; name: string }[] = [];
      const declarations: string[] = [];
      if (code.includes('__slipStr')) throw new Error('Reserved string pool prefix');
      for (const [raw, nodes] of uses) {
        // Estimate a three-byte identifier and five bytes for its declaration.
        if ((raw.length - 3) * (nodes.length - 1) <= 5) continue;
        const name = `__slipStr${declarations.length}`;
        declarations.push(`${name}=${raw}`);
        for (const { start, end } of nodes) edits.push({ start, end, name });
      }
      if (!edits.length) return null;
      // Pad replacements so adjacent keywords (e.g. return) stay separate.
      let result = `const ${declarations.join(',')};\n`;
      let cursor = 0;
      for (const { start, end, name } of edits.sort((a, b) => a.start - b.start)) {
        result += code.slice(cursor, start) + ' ' + name + ' ';
        cursor = end;
      }
      return { code: result + code.slice(cursor), map: null };
    },
  };
}

export default defineConfig(({ command }) => ({
  // The renderer is Preact via its React-compatible entry points. The app's own source and tests
  // stay written against the React API (types and all); only the bytes that ship change. React's
  // renderer alone was 133 KB of the page — the largest single line item — and Preact's compat
  // layer implements the same hooks, JSX runtime and `createRoot` the app uses.
  resolve: {
    alias: [
      { find: /^react-dom\/server$/, replacement: 'preact/compat/server' },
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react-dom\/test-utils$/, replacement: 'preact/test-utils' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-dev-runtime' },
      { find: /^react$/, replacement: 'preact/compat' },
    ],
  },
  // Classic JSX avoids emitting a children property and array per element.
  // Keep the automatic runtime and Fast Refresh in development.
  ...(command === 'build'
    ? {
        esbuild: {
          jsxFactory: '__slipH',
          jsxFragment: '__slipFragment',
          jsxInject:
            "import ReactForSlip from 'react'; const __slipH = ReactForSlip.createElement, __slipFragment = ReactForSlip.Fragment",
        },
      }
    : {}),
  define: {
    __SLIP_VERSION__: JSON.stringify(VERSION),
    __SLIP_COMMIT__: JSON.stringify(COMMIT),
    __SLIP_BUILT__: JSON.stringify(BUILT_AT),
  },
  plugins: [
    react({ jsxRuntime: command === 'build' ? 'classic' : 'automatic' }),
    poolStrings(),
    viteSingleFile({ removeViteModuleLoader: true }),
    cspPlugin(),
    swPlugin(),
    hashReportPlugin(),
  ],
  build: {
    target: 'es2022',
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    reportCompressedSize: true,
    minify: 'terser',
    terserOptions: {
      compress: { passes: 2, toplevel: true, pure_getters: true, unsafe_arrows: true },
      mangle: { toplevel: true },
      format: { comments: false },
    },

  },
}));
