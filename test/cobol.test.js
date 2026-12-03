import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseProgram, CobolSyntaxError } from '../src/cobol/parser.js';
import { makeRunner, R } from '../src/cobol/interp.js';
import { seance, generateInputs, compareOne, shrink, explain } from '../src/cobol/check.js';
import { transpile, compilePort } from '../src/cobol/transpile.js';
import { generateSpec } from '../src/cobol/spec.js';
import { SAMPLES } from '../src/samples.js';
import { forAll, gen } from './pbt.js';

const sample = (/** @type {string} */ id) => {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) throw new Error(id);
  return { ...s, program: parseProgram(s.cobol) };
};
const runOf = (/** @type {string} */ id, /** @type {Record<string, string>} */ input) => makeRunner(sample(id).program)(input);

// ---------- Hand-checked results ----------

test('payroll: overtime, tax bracket and union dues', () => {
  assert.deepEqual(runOf('payroll', { hoursWorked: '45.00', hourlyRate: '20.00', unionMember: 'N' }).outputs, { grossPay: '950.00', taxAmount: '209.00', netPay: '741.00' });
  assert.equal(runOf('payroll', { hoursWorked: '45.00', hourlyRate: '20.00', unionMember: 'Y' }).outputs.netPay, '728.50');
});

test('payroll: COMPUTE without ROUNDED truncates (415.56515 -> 415.56)', () => {
  assert.equal(runOf('payroll', { hoursWorked: '41.01', hourlyRate: '10.01', unionMember: 'N' }).outputs.grossPay, '415.56');
});

test('payroll: GROSS-PAY PIC 9(5)V99 silently drops high-order digits', () => {
  assert.equal(runOf('payroll', { hoursWorked: '400.00', hourlyRate: '800.00', unionMember: 'N' }).outputs.grossPay, '64000.00');
});

test('shipping: EVALUATE with stacked WHENs and ROUNDED', () => {
  assert.equal(runOf('shipping', { region: 'US', weightKg: '10.0' }).outputs.charge, '45.00');
  assert.equal(runOf('shipping', { region: 'MX', weightKg: '30.0' }).outputs.charge, '199.38');
});

test('loan: schedule, and the PIC 999 counter that never ends at 999 months', () => {
  assert.deepEqual(runOf('loan', { principal: '1200.00', annualRate: '12.000', termMonths: '12' }).outputs, { payment: '100.00', totalInterest: '78.00', balance: '0.00' });
  assert.equal(makeRunner(sample('loan').program)({ principal: '1000.00', annualRate: '5.000', termMonths: '999' }, { stepLimit: 20000 }).abend?.code, 'LOOP');
});

test('unsupported features fail with a line number', () => {
  const src = 'PROCEDURE DIVISION.\n    GO TO X.\n';
  assert.throws(() => parseProgram(src), (e) => e instanceof CobolSyntaxError && /Line 2: GO TO/.test(e.message));
  assert.throws(() => parseProgram('DATA DIVISION.\nWORKING-STORAGE SECTION.\n01 A PIC 9(3) OCCURS 5.\nPROCEDURE DIVISION.\n'), /Line 3: OCCURS/);
});

test('ON SIZE ERROR leaves the target unchanged and runs the handler', () => {
  const p = parseProgram(`DATA DIVISION.
WORKING-STORAGE SECTION.
01 A PIC 99.
01 B PIC 99.
01 FLAG PIC X VALUE "N".
PROCEDURE DIVISION.
    ACCEPT A
    MOVE 7 TO B
    COMPUTE B = A * 10 ON SIZE ERROR MOVE "Y" TO FLAG END-COMPUTE
    DISPLAY B FLAG
    STOP RUN.`);
  assert.deepEqual(makeRunner(p)({ a: '42' }).outputs, { b: '7', flag: 'Y' });
  assert.deepEqual(makeRunner(p)({ a: '5' }).outputs, { b: '50', flag: 'N' });
});

test('PERFORM THRU, TIMES and UNTIL', () => {
  const p = parseProgram(`DATA DIVISION.
WORKING-STORAGE SECTION.
01 N PIC 9(4) VALUE 0.
01 K PIC 99.
PROCEDURE DIVISION.
MAIN.
    ACCEPT K
    PERFORM STEP-A THRU STEP-B 3 TIMES
    PERFORM UNTIL N > 100
        ADD 50 TO N
    END-PERFORM
    DISPLAY N
    STOP RUN.
STEP-A.
    ADD K TO N.
STEP-B.
    ADD 1 TO N.`);
  assert.equal(makeRunner(p)({ k: '2' }).outputs.n, '109');
});

// ---------- The demo story: naive ports are haunted, raised ports are laid to rest ----------

for (const s of SAMPLES) {
  test(`${s.id}: the AI-style port disagrees with COBOL`, () => {
    const { program } = sample(s.id);
    const r = seance(program, compilePort(s.port), { cases: 400, seed: 3 });
    assert.ok(r.mismatches > 0);
    assert.equal(r.coverage.hit, r.coverage.total, `missed: ${r.coverage.missed.map((m) => m.label).join(', ')}`);
    for (const g of r.ghosts) assert.ok(explain(program, g.shrunk.diffs[0]).length > 20);
  });
}

// ---------- Property-based tests ----------

test('P1: the transpiled port agrees with the interpreter on every sample and many seeds', () => {
  for (const s of SAMPLES) {
    const { program } = sample(s.id);
    const port = compilePort(transpile(program));
    forAll(gen.record({ seed: gen.int(1, 1e6) }), ({ seed }) => {
      const r = seance(program, port, { cases: 60, seed });
      assert.equal(r.mismatches, 0, `${s.id} seed ${seed}: ${r.ghosts[0]?.signature}`);
    }, { runs: 5 });
  }
});

const pic = gen.record({ digits: gen.int(0, 9), scale: gen.int(0, 6), signed: gen.int(0, 1), v: gen.int(-1e9, 1e9), s: gen.int(0, 8), rounded: gen.int(0, 1) });

test('P2: storing into a PIC always fits it and moves at most one unit from truncation', () => {
  forAll(pic, ({ digits, scale, signed, v, s, rounded }) => {
    if (digits + scale === 0) return;
    const p = { digits, scale, signed: !!signed };
    const x = { v: BigInt(v), s };
    const r = R.fit(x, p, !!rounded).value;
    const t = R.fit(x, p, false).value;
    assert.equal(r.s, scale);
    assert.ok((r.v < 0n ? -r.v : r.v) < 10n ** BigInt(digits + scale));
    if (!signed) assert.ok(r.v >= 0n);
    if (!rounded) assert.deepEqual(r, t);
  });
});

test('P3: decimal arithmetic is exact (round trip, commutativity, a + b - b = a)', () => {
  forAll(gen.record({ a: gen.int(-1e9, 1e9), sa: gen.int(0, 6), b: gen.int(-1e9, 1e9), sb: gen.int(0, 6) }), ({ a, sa, b, sb }) => {
    const x = { v: BigInt(a), s: sa };
    const y = { v: BigInt(b), s: sb };
    assert.equal(R.cmp(R.parse(R.format(x)), x), 0);
    assert.equal(R.cmp(R.add(x, y), R.add(y, x)), 0);
    assert.equal(R.cmp(R.mul(x, y), R.mul(y, x)), 0);
    assert.equal(R.cmp(R.sub(R.add(x, y), y), x), 0);
  });
});

test('P4: generated inputs always fit their PIC clauses', () => {
  for (const s of SAMPLES) {
    const { program } = sample(s.id);
    const g = generateInputs(program, 9);
    for (let i = 0; i < 300; i++) {
      const input = /** @type {Record<string, string>} */ (g.next().value);
      for (const [js, v] of Object.entries(input)) {
        const f = program.fields[js];
        if (f.pic.kind === 'alpha') assert.equal(v.length, f.pic.length);
        else assert.equal(R.cmp(R.fit(R.parse(v), f.pic, false).value, R.parse(v)), 0, `${js}=${v}`);
      }
    }
  }
});

test('P5: shrinking keeps the failure and never makes the input more complex', () => {
  const { program, port } = sample('payroll');
  const run = makeRunner(program);
  const fn = compilePort(port);
  const g = generateInputs(program, 11);
  let checked = 0;
  for (let i = 0; i < 400 && checked < 10; i++) {
    const input = /** @type {Record<string, string>} */ (g.next().value);
    if (!compareOne(program, run, fn, input).diffs.length) continue;
    checked++;
    const small = shrink(program, input, (x) => compareOne(program, run, fn, x).diffs.length > 0);
    assert.ok(compareOne(program, run, fn, small).diffs.length > 0);
    const digits = (/** @type {Record<string, string>} */ o) => Object.values(o).join('').replace(/[^1-9]/g, '').length;
    assert.ok(digits(small) <= digits(input));
  }
  assert.ok(checked > 0);
});

test('spec: EARS requirements and the decimal traps are written down', () => {
  const md = generateSpec(sample('payroll').program);
  assert.match(md, /WHEN HOURS-WORKED is greater than 40 THE SYSTEM SHALL set REGULAR-HOURS to 40/);
  assert.match(md, /GROSS-PAY has more digits than 2 decimal places THE SYSTEM SHALL drop the extra digits without rounding/);
  assert.match(md, /larger than 99999.99 THE SYSTEM SHALL keep only its last 5 whole-number digits/);
});
