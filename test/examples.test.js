import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseProgram } from '../src/cobol/parser.js';
import { compilePort } from '../src/cobol/transpile.js';
import { seance } from '../src/cobol/check.js';

const expected = {
  discount: { inputs: 2, outputs: 2, branches: 2 },
  shipping: { inputs: 2, outputs: 1, branches: 5 },
  overtime: { inputs: 2, outputs: 3, branches: 2 },
  inventory: { inputs: 2, outputs: 2, branches: 2 },
  tax: { inputs: 2, outputs: 2, branches: 6 },
};

for (const [name, shape] of Object.entries(expected)) {
  test(`example pair ${name} parses, covers every branch, and exposes a difference`, () => {
    const cobol = readFileSync(new URL(`../examples/${name}.cbl`, import.meta.url), 'utf8');
    const source = readFileSync(new URL(`../examples/${name}-port.js`, import.meta.url), 'utf8');
    const program = parseProgram(cobol);
    assert.equal(program.accepts.length, shape.inputs);
    assert.equal(program.outputs.length, shape.outputs);
    assert.equal(program.branches.length, shape.branches);
    const report = seance(program, compilePort(source), { cases: 500, seed: 1 });
    assert.ok(report.mismatches > 0, 'the intentionally naive port should differ');
    assert.equal(report.coverage.hit, report.coverage.total, `missed: ${report.coverage.missed.map((m) => m.label).join(', ')}`);
  });
}
