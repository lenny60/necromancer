// Tree-walking interpreter: runs the original COBOL program exactly.
import { makeMachine, makeRuntime } from './runtime.js';

/** @typedef {import('./parser.js').Program} Program */
/** @typedef {import('./parser.js').Expr} Expr */
/** @typedef {import('./parser.js').Cond} Cond */
/** @typedef {import('./parser.js').Stmt} Stmt */
/**
 * @typedef {{
 *   outputs: Record<string, string>,
 *   lines: string[],
 *   steps: number,
 *   abend: { code: string, message: string } | null,
 *   hits: Set<number>
 * }} RunResult
 */

export const R = makeRuntime();

/** @param {Program} program */
export function makeRunner(program) {
  /** @param {Record<string, string | number>} input @param {{ stepLimit?: number }} [opts] @returns {RunResult} */
  return function run(input, opts = {}) {
    const M = makeMachine(R, program.fields, program.conds, opts);
    /** @type {Set<number>} */ const hits = new Set();

    /** @param {Expr} e @returns {any} */
    const num = (e) => {
      switch (e.e) {
        case 'num': return R.parse(e.v);
        case 'ref': return M.num(e.js);
        case 'neg': return R.neg(num(e.x));
        case 'bin': {
          const l = num(e.l), r = num(e.r);
          return e.op === '+' ? R.add(l, r) : e.op === '-' ? R.sub(l, r) : e.op === '*' ? R.mul(l, r) : e.op === '/' ? R.div(l, r) : R.pow(l, r);
        }
        case 'fig': return R.ZERO;
        default: throw new Error(`Text used as a number: ${e.e}`);
      }
    };
    /** @param {Expr} e */
    const value = (e) => (e.e === 'str' ? e.v : e.e === 'fig' ? { fig: e.v } : e.e === 'ref' ? M.get(e.js) : num(e));
    /** @param {Cond} c @returns {boolean} */
    const test = (c) => {
      switch (c.c) {
        case 'rel': {
          const r = M.compare(value(c.l), value(c.r));
          return c.op === '=' ? r === 0 : c.op === '<>' ? r !== 0 : c.op === '<' ? r < 0 : c.op === '>' ? r > 0 : c.op === '<=' ? r <= 0 : r >= 0;
        }
        case 'and': return test(c.l) && test(c.r);
        case 'or': return test(c.l) || test(c.r);
        case 'not': return !test(c.x);
        case 'cond88': return M.cond88(c.js);
        case 'sign': return M.sign(num(c.x), c.kind);
        default: return false;
      }
    };
    /** @param {Stmt[] | null} list */
    const execAll = (list) => { if (list) for (const s of list) exec(s); };
    /** @param {number} from @param {number} thru */
    const range = (from, thru) => { for (let i = from; i <= thru; i++) execAll(program.paragraphs[i].body); };

    /** @param {Stmt} s */
    function exec(s) {
      M.tick();
      switch (s.k) {
        case 'move':
          for (const d of s.dst) {
            if (s.src.e === 'ref') M.moveFrom(s.src.js, d.js);
            else M.move(value(s.src), d.js);
          }
          return;
        case 'assign': {
          const guarded = !!(s.onSize || s.notOnSize);
          const err = M.arith(() => s.targets.map((/** @type {any} */ t) => ({ name: t.js, value: num(t.expr), rounded: t.rounded })), guarded);
          if (guarded) execAll(err ? s.onSize : s.notOnSize);
          return;
        }
        case 'if': {
          const ok = test(s.cond);
          hits.add(ok ? s.thenId : s.elseId);
          execAll(ok ? s.then : s.else);
          return;
        }
        case 'evaluate': {
          const subj = s.subject === 'TRUE' || s.subject === 'FALSE' ? null : value(s.subject);
          for (const w of s.whens) {
            const match = w.tests.some((/** @type {any} */ t) => {
              if (t.any) return true;
              if (t.cond) return test(t.cond) === (s.subject === 'TRUE');
              if (t.thru) return M.compare(subj, value(t.val)) >= 0 && M.compare(subj, value(t.thru)) <= 0;
              return M.compare(subj, value(t.val)) === 0;
            });
            if (match) { hits.add(w.id); execAll(w.body); return; }
          }
          hits.add(s.otherId);
          execAll(s.other);
          return;
        }
        case 'perform': {
          const body = () => { hits.add(s.loopId); if (s.body) execAll(s.body); else range(s.from, s.thru ?? s.from); };
          if (s.times) {
            const n = Number(R.format(R.fit(num(s.times), { digits: 18, scale: 0, signed: true }, false).value));
            for (let i = 0; i < n; i++) { M.tick(); body(); }
          } else if (s.varying) {
            const v = s.varying;
            M.arith(() => [{ name: v.js, value: num(v.from), rounded: false }], false);
            while (!test(s.until)) {
              M.tick();
              body();
              M.arith(() => [{ name: v.js, value: R.add(M.num(v.js), num(v.by)), rounded: false }], false);
            }
          } else if (s.until) {
            while (!test(s.until)) { M.tick(); body(); }
          } else if (s.body) execAll(s.body);
          else range(s.from, s.thru ?? s.from);
          return;
        }
        case 'display':
          M.display(s.items.map((/** @type {Expr} */ i) => (i.e === 'ref' ? { ref: i.js } : { lit: i.e === 'num' ? { t: 'num', v: i.v } : i.e === 'str' ? { t: 'str', v: i.v } : { t: 'fig', v: i.e === 'fig' ? i.v : 'ZERO' } })));
          return;
        case 'accept': M.accept(s.target.js, input); return;
        case 'init': for (const t of s.targets) M.initialize(t.js); return;
        case 'stop': throw R.HALT;
        default: return;
      }
    }

    /** @type {RunResult['abend']} */ let abend = null;
    M.init();
    try {
      range(0, program.paragraphs.length - 1);
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (err !== R.HALT) {
        if (err && err.name === 'Abend') abend = { code: err.code, message: err.message };
        else throw e;
      }
    }
    return { ...M.result(), abend, hits };
  };
}
