// The séance: run the old program and a modern port on the same generated inputs
// and report every place they disagree, shrunk to the simplest example.
import { R, makeRunner } from './interp.js';

/** @typedef {import('./parser.js').Program} Program */
/** @typedef {Record<string, string>} RawInput  decimal strings / text, keyed by JS name */
/**
 * @typedef {{ field: string, cobolName: string, kind: string, cobol: string, port: string, detail?: string }} Diff
 * @typedef {{ input: RawInput, diffs: Diff[] }} Mismatch
 * @typedef {{ signature: string, count: number, example: Mismatch, shrunk: Mismatch }} Ghost
 * @typedef {{
 *   cases: number, mismatches: number, ghosts: Ghost[], seed: number,
 *   coverage: { hit: number, total: number, missed: { label: string, line: number }[] },
 *   portErrors: number, ms: number
 * }} Report
 */

/** Statements one run may execute before we call it an infinite loop. */
export const STEP_LIMIT = 20000;

/** @param {number} seed */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Largest value a numeric PIC can hold, as a Dec. @param {any} pic */
export function picMax(pic) {
  return { v: 10n ** BigInt(pic.digits + pic.scale) - 1n, s: pic.scale };
}

/**
 * Boundary and random values for every ACCEPTed field.
 * @param {Program} program
 */
export function inputSpace(program) {
  return program.accepts.map((js) => {
    const f = program.fields[js];
    if (f.pic.kind === 'alpha') {
      const len = f.pic.length;
      const lits = program.strLiterals.filter((s) => s.length <= len);
      const special = [...new Set([' '.repeat(len), ...lits.map((s) => s.padEnd(len, ' '))])];
      return { js, kind: 'alpha', len, special };
    }
    const pic = f.pic;
    const ulp = { v: 1n, s: pic.scale };
    const max = picMax(pic);
    /** @type {any[]} */ const cand = [R.ZERO, max, ulp, { v: 1n, s: 0 }];
    if (pic.signed) cand.push(R.neg(max), R.neg(ulp));
    for (const l of program.numLiterals) {
      const d = R.parse(l);
      cand.push(d, R.add(d, ulp), R.sub(d, ulp));
    }
    /** @type {Set<string>} */ const special = new Set();
    for (const d of cand) {
      const r = R.fit(d, pic, false);
      if (!r.overflow && (pic.signed || R.cmp(d, R.ZERO) >= 0)) special.add(R.format(r.value));
    }
    return { js, kind: 'num', pic, special: [...special] };
  });
}

/** @param {any} f @param {() => number} rnd */
function randomValue(f, rnd) {
  if (f.kind === 'alpha') {
    const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 ';
    return Array.from({ length: f.len }, () => abc[Math.floor(rnd() * abc.length)]).join('');
  }
  const { digits, scale, signed } = f.pic;
  const intLen = digits === 0 ? 0 : 1 + Math.floor(rnd() * digits);
  let int = '';
  for (let i = 0; i < intLen; i++) int += Math.floor(rnd() * 10);
  let frac = '';
  for (let i = 0; i < scale; i++) frac += Math.floor(rnd() * 10);
  const s = `${int || '0'}${scale ? `.${frac}` : ''}`;
  return R.format(R.fit(R.parse(signed && rnd() < 0.3 ? `-${s}` : s), f.pic, false).value);
}

/** @param {Program} program @param {number} seed */
export function* generateInputs(program, seed) {
  const space = inputSpace(program);
  const rnd = mulberry32(seed);
  const pick = (/** @type {any} */ f) => (rnd() < 0.3 ? f.special[Math.floor(rnd() * f.special.length)] : randomValue(f, rnd));
  /** @type {(fn: (f: any) => string) => RawInput} */
  const build = (fn) => Object.fromEntries(space.map((f) => [f.js, fn(f)]));
  yield build((f) => f.special[0]);
  yield build((f) => (f.kind === 'alpha' ? f.special[f.special.length - 1] : R.format(picMax(f.pic))));
  for (const f of space) for (const v of f.special) yield build((g) => (g === f ? v : pick(g)));
  for (;;) yield build(pick);
}

/** Inputs as a JavaScript port sees them: numbers for numeric fields. @param {Program} program @param {RawInput} raw */
export function toPortInput(program, raw) {
  /** @type {Record<string, number | string>} */ const out = {};
  for (const [k, v] of Object.entries(raw)) out[k] = program.fields[k].pic.kind === 'num' ? Number(v) : v;
  return out;
}

/** @param {Record<string, any>} obj @param {string} js @param {string} cobol */
function lookup(obj, js, cobol) {
  if (js in obj) return obj[js];
  if (cobol in obj) return obj[cobol];
  const norm = (/** @type {string} */ s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const key = Object.keys(obj).find((k) => norm(k) === norm(js));
  return key === undefined ? undefined : obj[key];
}

/**
 * Compare one input on both sides.
 * @param {Program} program
 * @param {ReturnType<typeof makeRunner>} run
 * @param {(input: Record<string, number | string>) => any} port
 * @param {RawInput} raw
 * @returns {{ diffs: Diff[], hits: Set<number>, portError: boolean }}
 */
export function compareOne(program, run, port, raw, stepLimit = STEP_LIMIT) {
  const cob = run(raw, { stepLimit });
  /** @type {any} */ let res;
  /** @type {any} */ let err = null;
  try {
    res = /** @type {any} */ (port)(toPortInput(program, raw), { stepLimit });
    if (res === null || typeof res !== 'object') throw new Error('port() must return an object of outputs.');
  } catch (e) {
    err = e;
  }
  /** @type {Diff[]} */ const diffs = [];
  const first = program.outputs[0] ?? '';
  if (cob.abend && err) return { diffs, hits: cob.hits, portError: true };
  if (cob.abend) {
    diffs.push({ field: first, cobolName: program.fields[first]?.cobol ?? '', kind: 'abend-cobol', cobol: `crashed (${cob.abend.code})`, port: 'returned normally', detail: cob.abend.message });
    return { diffs, hits: cob.hits, portError: false };
  }
  if (err) {
    diffs.push({ field: first, cobolName: program.fields[first]?.cobol ?? '', kind: 'abend-port', cobol: 'returned normally', port: 'threw an error', detail: String(err && err.message ? err.message : err) });
    return { diffs, hits: cob.hits, portError: true };
  }
  for (const js of program.outputs) {
    if (!(js in cob.outputs)) continue;
    const f = program.fields[js];
    const want = cob.outputs[js];
    const got = lookup(res, js, f.cobol);
    const base = { field: js, cobolName: f.cobol, cobol: want };
    if (got === undefined) { diffs.push({ ...base, kind: 'missing', port: '(not returned)' }); continue; }
    if (f.pic.kind === 'alpha') {
      if (String(got).trimEnd() !== want.trimEnd()) diffs.push({ ...base, kind: 'other', port: JSON.stringify(got) });
      continue;
    }
    /** @type {any} */ let d;
    try { d = R.fromNumber(got); } catch { diffs.push({ ...base, kind: 'other', port: JSON.stringify(got), detail: 'not a number' }); continue; }
    const rounded = R.fit(d, { digits: 60, scale: f.pic.scale, signed: true }, true).value;
    const w = R.parse(want);
    if (R.cmp(rounded, w) === 0) continue;
    const portText = R.cmp(d, rounded) === 0 ? R.format(rounded) : `${R.format(rounded)} (raw ${String(got)})`;
    const gap = R.sub(rounded, w);
    const absGap = R.cmp(gap, R.ZERO) < 0 ? R.neg(gap) : gap;
    const absPort = R.cmp(rounded, R.ZERO) < 0 ? R.neg(rounded) : rounded;
    let kind = 'other';
    if (R.cmp(absPort, picMax(f.pic)) > 0) kind = 'overflow';
    else if (!f.pic.signed && R.cmp(rounded, R.ZERO) < 0) kind = 'sign';
    else if (R.cmp(absGap, { v: 1n, s: f.pic.scale }) === 0) kind = 'last-digit';
    diffs.push({ ...base, kind, port: portText });
  }
  return { diffs, hits: cob.hits, portError: false };
}

/** @param {string} v */
const complexity = (v) => [v.replace(/[^1-9]/g, '').length, Math.abs(Number(v)) || 0, v.trim().length];
const lessThan = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])));

/**
 * Shrink an input while `fails` stays true.
 * @param {Program} program @param {RawInput} input @param {(i: RawInput) => boolean} fails
 */
export function shrink(program, input, fails) {
  let cur = { ...input };
  const space = inputSpace(program);
  for (let round = 0; round < 60; round++) {
    let improved = false;
    for (const f of space) {
      const v = cur[f.js];
      /** @type {string[]} */ const cands = [];
      if (f.kind === 'alpha') cands.push(' '.repeat(f.len), ...f.special);
      else {
        const d = R.parse(v);
        const at = (/** @type {any} */ x) => R.format(R.fit(x, f.pic, false).value);
        cands.push(at(R.ZERO), at(R.fit(d, { digits: 60, scale: 0, signed: true }, false).value));
        for (let k = 1; k <= f.pic.scale; k++) cands.push(at(R.fit(d, { digits: 60, scale: f.pic.scale - k, signed: true }, false).value));
        cands.push(at(R.div(d, { v: 2n, s: 0 })), at(R.div(d, { v: 10n, s: 0 })));
        for (const s of f.special) cands.push(s);
      }
      for (const c of cands) {
        if (c === v || !lessThan(complexity(c), complexity(v))) continue;
        const trial = { ...cur, [f.js]: c };
        if (fails(trial)) { cur = trial; improved = true; break; }
      }
    }
    if (!improved) break;
  }
  return cur;
}

// Group by the first output that goes wrong: later outputs usually inherit the same root cause.
const signatureOf = (/** @type {Diff[]} */ diffs) => (diffs.length ? `${diffs[0].field}:${diffs[0].kind}` : '');

/**
 * Run the whole séance.
 * @param {Program} program
 * @param {(input: Record<string, number | string>) => any} port
 * @param {{ cases?: number, seed?: number, onProgress?: (done: number, total: number) => void }} [opts]
 * @returns {Report}
 */
export function seance(program, port, opts = {}) {
  const t0 = Date.now();
  const cases = opts.cases ?? 2000;
  const seed = opts.seed ?? 1;
  const run = makeRunner(program);
  const gen = generateInputs(program, seed);
  /** @type {Map<string, { count: number, example: Mismatch }>} */ const groups = new Map();
  /** @type {Set<number>} */ const hits = new Set();
  let mismatches = 0;
  let portErrors = 0;
  for (let i = 0; i < cases; i++) {
    const raw = /** @type {RawInput} */ (gen.next().value);
    const r = compareOne(program, run, port, raw);
    for (const h of r.hits) hits.add(h);
    if (r.portError) portErrors++;
    if (r.diffs.length) {
      mismatches++;
      const sig = signatureOf(r.diffs);
      const g = groups.get(sig);
      if (g) g.count++;
      else groups.set(sig, { count: 1, example: { input: raw, diffs: r.diffs } });
    }
    if (opts.onProgress && i % 100 === 0) opts.onProgress(i, cases);
  }
  const ghosts = [...groups.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 8)
    .map(([signature, g]) => {
      const input = shrink(program, g.example.input, (i) => signatureOf(compareOne(program, run, port, i).diffs) === signature);
      return { signature, count: g.count, example: g.example, shrunk: { input, diffs: compareOne(program, run, port, input).diffs } };
    });
  return {
    cases,
    mismatches,
    ghosts,
    seed,
    portErrors,
    coverage: { hit: hits.size, total: program.branches.length, missed: program.branches.filter((b) => !hits.has(b.id)).map((b) => ({ label: b.label, line: b.line })) },
    ms: Date.now() - t0,
  };
}

/**
 * Plain-English explanation of one disagreement.
 * @param {Program} program @param {Diff} d @param {Record<string, any>} [abend]
 */
export function explain(program, d, abend) {
  const f = program.fields[d.field];
  const name = d.cobolName;
  switch (d.kind) {
    case 'last-digit':
      return program.rounded.includes(d.field)
        ? `COBOL rounds ${name} on exact decimals (half away from zero). The port rounds a binary floating-point number, which can land on the other side of the half.`
        : `COBOL cuts ${name} to ${f.pic.kind === 'num' ? f.pic.scale : 0} decimal places without rounding (there is no ROUNDED). The port rounds instead.`;
    case 'overflow':
      return `${name} is PIC ${f.pic.text}, so COBOL can only hold up to ${f.pic.kind === 'num' ? R.format(picMax(f.pic)) : ''}. It silently dropped the leading digits. The port kept them. Which one is the bug is a business decision.`;
    case 'sign':
      return `${name} is unsigned (no S in its PIC), so COBOL stores the absolute value. The port kept the minus sign.`;
    case 'abend-cobol':
      return `The COBOL program crashed: ${d.detail ?? ''} The port returned a value instead.`;
    case 'abend-port':
      return `The port threw "${d.detail ?? ''}". COBOL produced a result.`;
    case 'missing':
      return `The port didn't return ${d.field} (${name}).`;
    default: {
      if (d.detail) return `The port returned something COBOL can't compare (${d.detail}).`;
      const cut = Object.values(program.fields).filter((x) => x.pic.kind === 'num' && x.cobol !== name && !program.accepts.includes(x.cobol)).map((x) => `${x.cobol} (PIC ${x.pic.text})`);
      return `COBOL and the port disagree on ${name} by more than one step. Usually an intermediate field cuts digits the port keeps${cut.length ? `. Check ${cut.slice(0, 3).join(', ')}` : ''}.${abend ? '' : ''}`;
    }
  }
}
