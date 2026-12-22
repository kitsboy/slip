import { defineConfig } from 'vitest/config';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version: string;
};

export default defineConfig({
  // Same renderer the bundle ships (see vite.config.ts): tests exercise Preact's React-compatible
  // entry points so a passing suite means the shipped app behaves, not just a different build.
  resolve: {
    alias: [
      { find: /^react-dom\/server$/, replacement: 'preact/compat/server' },
      { find: /^react-dom\/client$/, replacement: 'preact/compat/client' },
      { find: /^react-dom\/test-utils$/, replacement: 'preact/test-utils' },
      { find: /^react-dom$/, replacement: 'preact/compat' },
      { find: /^react\/jsx-runtime$/, replacement: 'preact/jsx-runtime' },
      { find: /^react\/jsx-dev-runtime$/, replacement: 'preact/jsx-dev-runtime' },
      { find: /^react$/, replacement: new URL('./tests/react-shim.mjs', import.meta.url).pathname },
    ],
  },
  // Same build identity the production bundle gets, so tests exercise real strings.
  define: {
    __SLIP_VERSION__: JSON.stringify(pkg.version),
    __SLIP_COMMIT__: JSON.stringify('test'),
    __SLIP_BUILT__: JSON.stringify('test'),
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    coverage: { include: ['src/core/**', 'src/adapters/**'] },
  },
});
