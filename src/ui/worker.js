// Runs the séance off the main thread so a port with an infinite loop can't freeze the page.
import { parseProgram } from '../cobol/parser.js';
import { seance, explain } from '../cobol/check.js';
import { compilePort } from '../cobol/transpile.js';

self.onmessage = (/** @type {MessageEvent} */ ev) => {
  const { cobol, port, cases, seed } = ev.data;
  try {
    const program = parseProgram(cobol);
    const fn = compilePort(port);
    const report = seance(program, fn, {
      cases,
      seed,
      onProgress: (done, total) => self.postMessage({ type: 'progress', done, total }),
    });
    for (const g of report.ghosts) {
      for (const d of g.shrunk.diffs) /** @type {any} */ (d).why = explain(program, d);
    }
    const labels = Object.fromEntries(Object.entries(program.fields).map(([js, f]) => [js, f.cobol]));
    self.postMessage({ type: 'done', report, labels });
  } catch (e) {
    self.postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e) });
  }
};
