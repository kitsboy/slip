// One-off measurement: which modules actually make up the single-file bundle.
// Not wired into the build; run it by hand before a diet so the cut is aimed, not guessed.
import { build } from 'vite';

let printed = false;
const measure = {
  name: 'slip-measure',
  enforce: 'post',
  generateBundle(_options, bundle) {
    if (printed) return;
    printed = true;
    for (const item of Object.values(bundle)) {
      if (item.type !== 'chunk' || !item.modules) continue;
      const rows = Object.entries(item.modules)
        .map(([id, m]) => [
          m.renderedLength ?? 0,
          id.replace(/^.*node_modules\//, 'nm/').replace(/^.*\/src\//, 'src/'),
        ])
        .sort((a, b) => b[0] - a[0]);
      const total = rows.reduce((n, r) => n + r[0], 0);
      console.log(`chunk ${item.fileName} modules ${rows.length} rendered ${total}`);
      for (const [len, id] of rows.slice(0, 22)) console.log(String(len).padStart(7), id.slice(0, 92));
    }
  },
};

await build({
  logLevel: 'silent',
  plugins: [measure],
  build: { write: false, reportCompressedSize: false, minify: 'esbuild' },
});
