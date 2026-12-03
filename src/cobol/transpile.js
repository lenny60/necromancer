// Transpiler: COBOL subset -> standalone JavaScript with exact COBOL decimal semantics.
// The output embeds the same runtime the interpreter uses, so behavior is preserved by construction.
import { makeMachine, makeRuntime } from './runtime.js';

/** @typedef {import('./parser.js').Program} Program */
/** @typedef {import('./parser.js').Expr} Expr */
/** @typedef {import('./parser.js').Cond} Cond */
/** @typedef {import('./parser.js').Stmt} Stmt */

const q = (/** @type {string} */ s) => JSON.stringify(s);

/** @param {Expr} e @returns {string} */
function num(e) {
  switch (e.e) {
    case 'num': return `R.parse(${q(e.v)})`;
    case 'ref': return `M.num(${q(e.js)})`;
    case 'neg': return `R.neg(${num(e.x)})`;
    case 'fig': return 'R.ZERO';
    case 'bin': {
      const fn = { '+': 'add', '-': 'sub', '*': 'mul', '/': 'div', '**': 'pow' }[e.op];
      return `R.${fn}(${num(e.l)}, ${num(e.r)})`;
    }
    default: throw new Error('Text used as a number.');
  }
}
/** @param {Expr} e */
const value = (e) => (e.e === 'str' ? q(e.v) : e.e === 'fig' ? `{ fig: ${q(e.v)} }` : e.e === 'ref' ? `M.get(${q(e.js)})` : num(e));
/** @param {Cond} c @returns {string} */
function cond(c) {
  switch (c.c) {
    case 'rel': return `M.compare(${value(c.l)}, ${value(c.r)}) ${{ '=': '===', '<>': '!==', '<': '<', '>': '>', '<=': '<=', '>=': '>=' }[c.op]} 0`;
    case 'and': return `(${cond(c.l)}) && (${cond(c.r)})`;
    case 'or': return `(${cond(c.l)}) || (${cond(c.r)})`;
    case 'not': return `!(${cond(c.x)})`;
    case 'cond88': return `M.cond88(${q(c.js)})`;
    case 'sign': return `M.sign(${num(c.x)}, ${q(c.kind)})`;
    default: return 'false';
  }
}

/** @param {Program} program */
export function transpile(program) {
  /** @type {string[]} */ const out = [];
  const src = (/** @type {number} */ line) => (program.sourceLines[line - 1] ?? '').trim();
  /** @param {Stmt[] | null} list @param {string} ind */
  const block = (list, ind) => { if (list) for (const s of list) stmt(s, ind); };
  /** @param {number} from @param {number | null} thru */
  const calls = (from, thru) => program.paragraphs.slice(from, (thru ?? from) + 1).map((p) => `${p.fn}();`).join(' ');

  /** @param {Stmt} s @param {string} ind */
  function stmt(s, ind) {
    out.push(`${ind}// ${src(s.line)}`);
    out.push(`${ind}M.tick();`);
    switch (s.k) {
      case 'move':
        for (const d of s.dst) out.push(s.src.e === 'ref' ? `${ind}M.moveFrom(${q(s.src.js)}, ${q(d.js)});` : `${ind}M.move(${value(s.src)}, ${q(d.js)});`);
        return;
      case 'assign': {
        const guarded = !!(s.onSize || s.notOnSize);
        const tg = s.targets.map((/** @type {any} */ t) => `{ name: ${q(t.js)}, value: ${num(t.expr)}, rounded: ${t.rounded} }`).join(`,\n${ind}  `);
        const call = `M.arith(() => [\n${ind}  ${tg},\n${ind}], ${guarded})`;
        if (!guarded) { out.push(`${ind}${call};`); return; }
        out.push(`${ind}if (${call}) {`);
        block(s.onSize, `${ind}  `);
        out.push(`${ind}} else {`);
        block(s.notOnSize, `${ind}  `);
        out.push(`${ind}}`);
        return;
      }
      case 'if':
        out.push(`${ind}if (${cond(s.cond)}) {`);
        block(s.then, `${ind}  `);
        if (s.else && s.else.length) { out.push(`${ind}} else {`); block(s.else, `${ind}  `); }
        out.push(`${ind}}`);
        return;
      case 'evaluate': {
        const isBool = s.subject === 'TRUE' || s.subject === 'FALSE';
        out.push(`${ind}{`);
        if (!isBool) out.push(`${ind}  const subject = ${value(s.subject)};`);
        s.whens.forEach((/** @type {any} */ w, /** @type {number} */ i) => {
          const tests = w.tests.map((/** @type {any} */ t) => {
            if (t.any) return 'true';
            if (t.cond) return s.subject === 'TRUE' ? `(${cond(t.cond)})` : `!(${cond(t.cond)})`;
            if (t.thru) return `(M.compare(subject, ${value(t.val)}) >= 0 && M.compare(subject, ${value(t.thru)}) <= 0)`;
            return `M.compare(subject, ${value(t.val)}) === 0`;
          }).join(' || ');
          out.push(`${ind}  ${i ? '} else if' : 'if'} (${tests}) {`);
          block(w.body, `${ind}    `);
        });
        if (s.whens.length) {
          if (s.other && s.other.length) { out.push(`${ind}  } else {`); block(s.other, `${ind}    `); }
          out.push(`${ind}  }`);
        } else block(s.other, `${ind}  `);
        out.push(`${ind}}`);
        return;
      }
      case 'perform': {
        const body = (/** @type {string} */ i2) => { if (s.body) block(s.body, i2); else out.push(`${i2}${calls(s.from, s.thru)}`); };
        if (s.times) {
          out.push(`${ind}for (let i = 0, n = Number(R.format(R.fit(${num(s.times)}, { digits: 18, scale: 0, signed: true }, false).value)); i < n; i++) {`);
          out.push(`${ind}  M.tick();`);
          body(`${ind}  `);
          out.push(`${ind}}`);
        } else if (s.varying) {
          const v = s.varying;
          out.push(`${ind}M.arith(() => [{ name: ${q(v.js)}, value: ${num(v.from)}, rounded: false }], false);`);
          out.push(`${ind}while (!(${cond(s.until)})) {`);
          out.push(`${ind}  M.tick();`);
          body(`${ind}  `);
          out.push(`${ind}  M.arith(() => [{ name: ${q(v.js)}, value: R.add(M.num(${q(v.js)}), ${num(v.by)}), rounded: false }], false);`);
          out.push(`${ind}}`);
        } else if (s.until) {
          out.push(`${ind}while (!(${cond(s.until)})) {`);
          out.push(`${ind}  M.tick();`);
          body(`${ind}  `);
          out.push(`${ind}}`);
        } else body(ind);
        return;
      }
      case 'display': {
        const parts = s.items.map((/** @type {Expr} */ i) => (i.e === 'ref' ? `{ ref: ${q(i.js)} }` : `{ lit: ${JSON.stringify(i.e === 'num' ? { t: 'num', v: i.v } : i.e === 'str' ? { t: 'str', v: i.v } : { t: 'fig', v: i.e === 'fig' ? i.v : 'ZERO' })} }`));
        out.push(`${ind}M.display([${parts.join(', ')}]);`);
        return;
      }
      case 'accept': out.push(`${ind}M.accept(${q(s.target.js)}, input);`); return;
      case 'init': for (const t of s.targets) out.push(`${ind}M.initialize(${q(t.js)});`); return;
      case 'stop': out.push(`${ind}throw R.HALT;`); return;
      default: out.push(`${ind}// (no operation)`);
    }
  }

  const inputs = program.accepts.map((js) => `${js}: ${program.fields[js].pic.kind === 'num' ? 'number' : 'string'}`).join(', ');
  const outputs = program.outputs.map((js) => js).join(', ');
  out.push(
    `// ${program.name}, raised from COBOL by Necromancer.`,
    '//',
    '// This is a behavior-preserving port: every field keeps the size, decimal places,',
    '// truncation and rounding rules of its original PIC clause, so it gives the same answers',
    '// as the COBOL program, including the surprising ones. Refactor it once the séance is clean.',
    '//',
    `// port({ ${inputs} }) returns { ${outputs} }`,
    '',
    `const R = (${makeRuntime.toString()})();`,
    '',
    `const makeMachine = ${makeMachine.toString()};`,
    '',
    `// WORKING-STORAGE: one entry per COBOL field.`,
    'const FIELDS = {',
    ...Object.entries(program.fields).map(([k, f]) => `  ${k}: ${JSON.stringify({ cobol: f.cobol, pic: f.pic, ...(f.value ? { value: f.value } : {}) })},`),
    '};',
    `const CONDS = ${JSON.stringify(program.conds)};`,
    '',
    'function port(input, options) {',
    '  const M = makeMachine(R, FIELDS, CONDS, options);',
    '',
  );
  for (const p of program.paragraphs) {
    out.push(`  // ${p.name === '(start)' ? 'Statements before the first paragraph' : `Paragraph ${p.name}`} (line ${p.line})`);
    out.push(`  function ${p.fn}() {`);
    block(p.body, '    ');
    out.push('  }', '');
  }
  out.push(
    '  M.init();',
    '  try {',
    `    ${program.paragraphs.map((p) => `${p.fn}();`).join(' ')}`,
    '  } catch (e) {',
    '    if (e !== R.HALT) throw e;',
    '  }',
    '  return M.portOutputs();',
    '}',
    '',
    "if (typeof module !== 'undefined') module.exports = { port };",
    '',
  );
  return out.join('\n');
}

/** Compile generated (or user) source into a callable port. @param {string} source */
export function compilePort(source) {
  const fn = new Function(`${source}\n;return typeof port === 'function' ? port : undefined;`)();
  if (typeof fn !== 'function') throw new Error('The port must define a function named port(input).');
  return /** @type {(input: Record<string, number | string>) => any} */ (fn);
}
