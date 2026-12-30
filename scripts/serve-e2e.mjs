// Serves a copy of the build without saved prices, so the browser tests do not depend on the day's market.
import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { preview } from 'vite';

const outDir = 'test-results-site';
rmSync(outDir, { recursive: true, force: true });
cpSync('dist', outDir, { recursive: true });
writeFileSync(`${outDir}/prices.json`, '{}\n');
await preview({ build: { outDir }, preview: { port: 4174, strictPort: true } });
