// Exact COBOL-style decimal runtime and data "machine".
// Both functions are self-contained (no imports, no outer variables) so the transpiler
// can embed their source text into the generated JavaScript port with Function#toString.
// The interpreter and the generated port therefore share one definition of COBOL arithmetic.

/** @typedef {{ v: bigint, s: number }} Dec  value = v / 10^s */
/** @typedef {{ kind: 'num', digits: number, scale: number, signed: boolean, text: string } | { kind: 'alpha', length: number, text: string }} Pic */
/** @typedef {{ t: 'num' | 'str' | 'fig', v: string }} Lit */

export function makeRuntime() {
  const P = (n) => 10n ** BigInt(n);
  const HALT = { halt: true };
  const ZERO = { v: 0n, s: 0 };

  const abend = (code, message) => Object.assign(new Error(message), { name: 'Abend', code });

  function parse(str) {
    const m = /^\s*([+-])?(\d*)(?:\.(\d*))?\s*$/.exec(String(str));
    if (!m || (m[2] === '' && (m[3] || '') === '')) throw abend('S0C7', `"${str}" is not a number.`);
    const frac = m[3] || '';
    const v = BigInt((m[2] || '0') + frac);
    return { v: m[1] === '-' ? -v : v, s: frac.length };
  }

  function fromNumber(n) {
    if (typeof n === 'string') return parse(n);
    if (typeof n === 'bigint') return { v: n, s: 0 };
    if (typeof n !== 'number' || !Number.isFinite(n)) throw new Error(`Not a finite number: ${String(n)}`);
    if (Math.abs(n) >= 1e21) return { v: BigInt(Math.trunc(n)), s: 0 };
    let str = String(n);
    if (/e/i.test(str)) str = n.toFixed(20);
    return parse(str);
  }

  function trim(a) {
    let { v, s } = a;
    while (s > 0 && v % 10n === 0n) { v /= 10n; s--; }
    return { v, s };
  }
  const scaleTo = (a, s) => (a.s === s ? a : a.s < s ? { v: a.v * P(s - a.s), s } : { v: a.v / P(a.s - s), s });
  function align(a, b) {
    const s = Math.max(a.s, b.s);
    return [scaleTo(a, s), scaleTo(b, s)];
  }
  const add = (a, b) => { const [x, y] = align(a, b); return trim({ v: x.v + y.v, s: x.s }); };
  const sub = (a, b) => { const [x, y] = align(a, b); return trim({ v: x.v - y.v, s: x.s }); };
  const mul = (a, b) => trim({ v: a.v * b.v, s: a.s + b.s });
  const neg = (a) => ({ v: -a.v, s: a.s });
  // Division keeps 18 decimal places beyond the operands before storing. Real compilers differ here.
  function div(a, b) {
    if (b.v === 0n) throw abend('S0CB', 'Divide by zero.');
    const S = Math.max(a.s, b.s) + 18;
    return trim({ v: (a.v * P(b.s + S)) / (b.v * P(a.s)), s: S });
  }
  function pow(a, e) {
    if (e.v % P(e.s) !== 0n) throw abend('U4038', 'Only whole-number exponents are supported.');
    const n = Number(e.v / P(e.s));
    if (Math.abs(n) > 64) throw abend('U4038', 'Exponent too large.');
    let r = { v: 1n, s: 0 };
    for (let i = 0; i < Math.abs(n); i++) r = mul(r, a);
    return n < 0 ? div({ v: 1n, s: 0 }, r) : r;
  }
  function cmp(a, b) {
    const [x, y] = align(a, b);
    return x.v < y.v ? -1 : x.v > y.v ? 1 : 0;
  }
  /** Store into a numeric PIC: cut or round to its decimals, drop high-order digits, drop sign if unsigned. */
  function fit(a, pic, rounded) {
    let q;
    if (a.s <= pic.scale) q = a.v * P(pic.scale - a.s);
    else {
      const d = P(a.s - pic.scale);
      q = a.v / d;
      if (rounded) {
        const r = a.v % d;
        if ((r < 0n ? -r : r) * 2n >= d) q += a.v < 0n ? -1n : 1n;
      }
    }
    const mod = P(pic.digits + pic.scale);
    const overflow = (q < 0n ? -q : q) >= mod;
    let v = q % mod;
    if (!pic.signed && v < 0n) v = -v;
    return { value: { v, s: pic.scale }, overflow };
  }
  function format(a) {
    const negative = a.v < 0n;
    let d = (negative ? -a.v : a.v).toString();
    if (a.s > 0) {
      d = d.padStart(a.s + 1, '0');
      d = `${d.slice(0, -a.s)}.${d.slice(-a.s)}`;
    }
    return (negative ? '-' : '') + d;
  }
  return { parse, fromNumber, add, sub, mul, div, pow, neg, cmp, fit, format, abend, HALT, ZERO };
}

/**
 * Working storage for one run of a program.
 * @param {ReturnType<typeof makeRuntime>} R
 * @param {Record<string, { cobol: string, pic: Pic, value?: Lit }>} FIELDS
 * @param {Record<string, { cobol: string, parent: string, values: Lit[] }>} CONDS
 * @param {{ stepLimit?: number }} [opts]
 */
export function makeMachine(R, FIELDS, CONDS, opts) {
  const limit = (opts && opts.stepLimit) || 200000;
  /** @type {Record<string, any>} */
  const ws = {};
  /** @type {Record<string, string>} */
  const out = {};
  /** @type {string[]} */
  const lines = [];
  let steps = 0;
  const isDec = (x) => typeof x === 'object' && x !== null && typeof x.v === 'bigint';
  const pad = (s, n) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
  const lit = (l) => (l.t === 'num' ? R.parse(l.v) : l.t === 'str' ? l.v : { fig: l.v });

  function toDec(x, where) {
    if (isDec(x)) return x;
    if (x && x.fig === 'ZERO') return R.ZERO;
    if (typeof x === 'string' && /^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(x)) return R.parse(x.trim());
    const shown = typeof x === 'string' ? `"${x.trimEnd()}"` : 'SPACES';
    throw R.abend('S0C7', `Data exception: ${where} holds ${shown}, which is not a number.`);
  }
  function move(x, name) {
    const f = FIELDS[name];
    if (f.pic.kind === 'alpha') {
      let s;
      if (typeof x === 'string') s = x;
      else if (x && x.fig === 'SPACE') s = '';
      else if (x && x.fig === 'ZERO') s = '0'.repeat(f.pic.length);
      else s = (x.v < 0n ? -x.v : x.v).toString();
      ws[name] = pad(s, f.pic.length);
    } else {
      ws[name] = R.fit(toDec(x, f.cobol), f.pic, false).value;
    }
  }
  function moveFrom(src, name) {
    const sf = FIELDS[src];
    if (sf.pic.kind === 'num' && FIELDS[name].pic.kind === 'alpha') {
      const d = ws[src];
      ws[name] = pad((d.v < 0n ? -d.v : d.v).toString().padStart(sf.pic.digits + sf.pic.scale, '0'), FIELDS[name].pic.length);
    } else move(ws[src], name);
  }
  function init() {
    for (const k of Object.keys(FIELDS)) {
      const f = FIELDS[k];
      ws[k] = f.pic.kind === 'alpha' ? ' '.repeat(f.pic.length) : { v: 0n, s: f.pic.scale };
      if (f.value) move(lit(f.value), k);
    }
  }
  function initialize(name) {
    move(FIELDS[name].pic.kind === 'alpha' ? { fig: 'SPACE' } : R.ZERO, name);
  }
  const get = (name) => ws[name];
  const num = (name) => toDec(ws[name], FIELDS[name].cobol);
  /** Evaluate all targets first, then store. Returns true when a size error happened. */
  function arith(thunk, guarded) {
    let targets;
    try {
      targets = thunk();
    } catch (e) {
      if (guarded && e && e.code === 'S0CB') return true;
      throw e;
    }
    let err = false;
    for (const t of targets) {
      const r = R.fit(t.value, FIELDS[t.name].pic, t.rounded);
      if (r.overflow) {
        err = true;
        if (guarded) continue;
      }
      ws[t.name] = r.value;
    }
    return err;
  }
  function compare(a, b) {
    const resolve = (x, other) => {
      if (!x || !x.fig) return x;
      if (x.fig === 'ZERO') return isDec(other) ? R.ZERO : '0'.repeat(typeof other === 'string' ? other.length : 1);
      if (isDec(other)) throw R.abend('S0C7', 'SPACES compared with a number.');
      return '';
    };
    const x = resolve(a, b);
    const y = resolve(b, a);
    if (isDec(x) && isDec(y)) return R.cmp(x, y);
    if (isDec(x) || isDec(y)) {
      const s = String(isDec(x) ? y : x);
      if (/^\s*[+-]?(\d+(\.\d*)?|\.\d+)\s*$/.test(s)) return R.cmp(isDec(x) ? x : R.parse(s.trim()), isDec(y) ? y : R.parse(s.trim()));
    }
    const sx = isDec(x) ? R.format(x) : String(x);
    const sy = isDec(y) ? R.format(y) : String(y);
    const n = Math.max(sx.length, sy.length);
    const px = pad(sx, n), py = pad(sy, n);
    return px < py ? -1 : px > py ? 1 : 0;
  }
  function sign(d, kind) {
    const c = R.cmp(d, R.ZERO);
    return kind === 'POSITIVE' ? c > 0 : kind === 'NEGATIVE' ? c < 0 : c === 0;
  }
  function cond88(name) {
    const c = CONDS[name];
    return c.values.some((v) => compare(ws[c.parent], lit(v)) === 0);
  }
  function display(parts) {
    lines.push(parts.map((p) => {
      if (p.ref) {
        const v = ws[p.ref];
        const text = isDec(v) ? R.format(v) : v;
        out[p.ref] = text;
        return text;
      }
      const v = lit(p.lit);
      return isDec(v) ? R.format(v) : typeof v === 'string' ? v : v.fig === 'ZERO' ? '0' : ' ';
    }).join(''));
  }
  function accept(name, input) {
    const raw = input[name];
    if (raw === undefined || raw === null) throw R.abend('INPUT', `No input given for ${FIELDS[name].cobol}.`);
    move(FIELDS[name].pic.kind === 'alpha' ? String(raw) : R.fromNumber(raw), name);
  }
  function tick() {
    steps += 1;
    if (steps > limit) throw R.abend('LOOP', `Still running after ${limit.toLocaleString('en-US')} steps, so it probably never ends.`);
  }
  /** Outputs for a JavaScript caller: numbers when they fit a double exactly, else decimal strings. */
  function portOutputs() {
    /** @type {Record<string, number | string>} */
    const r = {};
    for (const k of Object.keys(out)) {
      const f = FIELDS[k];
      r[k] = f.pic.kind === 'num' && f.pic.digits + f.pic.scale <= 15 ? Number(out[k]) : out[k];
    }
    return r;
  }
  const result = () => ({ outputs: { ...out }, lines: [...lines], steps });
  return { ws, init, initialize, get, num, move, moveFrom, arith, compare, sign, cond88, display, accept, tick, portOutputs, result, lit };
}
