import { readFileSync, writeFileSync } from 'node:fs';
export function publishGuide(name, lines) {
  const file = new URL(`../docs/${name}.md`, import.meta.url);
  const text = lines.join('\n').trimEnd() + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(file, 'utf8') !== text) throw new Error(`${name} is stale. Run npm run docs:sync`);
  } else {
    writeFileSync(file, text);
    console.log(`Updated docs/${name}.md`);
  }
}
