// Build a single HTML file that runs offline from disk (the worker is inlined as a blob).
// Usage: node scripts/bundle.mjs [outFile]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const strip = (/** @type {string} */ f) => readFileSync(f, 'utf8')
  .replace(/^import[^;]+;\s*$/gm, '')
  .replace(/^export (?=(const|function|async|let|class))/gm, '');
const core = ['src/cobol/runtime.js', 'src/cobol/parser.js', 'src/cobol/interp.js', 'src/cobol/check.js', 'src/cobol/transpile.js', 'src/cobol/spec.js'].map(strip).join('\n;\n');
const worker = `${core}\n;\n${strip('src/ui/worker.js')}`;
const app = `${core}\n;\n${strip('src/samples.js')}\n;\nglobalThis.NECROMANCER_WORKER_URL = URL.createObjectURL(new Blob([${JSON.stringify(worker)}], { type: 'text/javascript' }));\n${strip('src/ui/app.js')}`;
const icon = `data:image/svg+xml;base64,${Buffer.from(readFileSync('assets/ghost.svg')).toString('base64')}`;
const html = readFileSync('index.html', 'utf8')
  .replace('<link rel="stylesheet" href="src/styles.css" />', () => `<style>${readFileSync('src/styles.css', 'utf8')}</style>`)
  .replace('<script type="module" src="src/ui/app.js"></script>', () => `<script type="module">${app.replace(/<\/script/g, '<\\/script')}</script>`)
  .replaceAll('assets/ghost.svg', icon);
const out = process.argv[2] ?? 'dist/necromancer.html';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Wrote ${out} (${(html.length / 1024).toFixed(0)} KB)`);
