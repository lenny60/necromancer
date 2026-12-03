// Spec generator: reads the program and writes a Kiro-style requirements.md in EARS form,
// including the decimal behavior a rewrite tends to break by accident.
import { R } from './interp.js';
import { picMax } from './check.js';

/** @typedef {import('./parser.js').Program} Program */
/** @typedef {import('./parser.js').Expr} Expr */
/** @typedef {import('./parser.js').Cond} Cond */
/** @typedef {import('./parser.js').Stmt} Stmt */

const PREC = { '+': 1, '-': 1, '*': 2, '/': 2, '**': 3 };
const SYM = { '+': '+', '-': '−', '*': '×', '/': '÷', '**': '^' };

/** @param {Expr} e @returns {string} */
export function exprText(e) {
  switch (e.e) {
    case 'num': return e.v.startsWith('0.') ? e.v.slice(1) === '' ? '0' : e.v.replace(/^0(?=\.)/, '0') : e.v;
    case 'str': return `"${e.v}"`;
    case 'fig': return e.v === 'ZERO' ? '0' : 'spaces';
    case 'ref': return e.name;
    case 'neg': return `−${exprText(e.x)}`;
    case 'bin': {
      const p = PREC[/** @type {keyof typeof PREC} */ (e.op)];
      const wrap = (/** @type {Expr} */ x, /** @type {boolean} */ right) => {
        const t = exprText(x);
        if (x.e !== 'bin') return t;
        const xp = PREC[/** @type {keyof typeof PREC} */ (x.op)];
        return xp < p || (right && xp === p && (e.op === '-' || e.op === '/')) ? `(${t})` : t;
      };
      return `${wrap(e.l, false)} ${SYM[/** @type {keyof typeof SYM} */ (e.op)]} ${wrap(e.r, true)}`;
    }
    default: return '?';
  }
}

const OP_WORDS = { '=': 'equals', '<>': 'does not equal', '<': 'is less than', '>': 'is greater than', '<=': 'is at most', '>=': 'is at least' };
const NEG = { '=': '<>', '<>': '=', '<': '>=', '>': '<=', '<=': '>', '>=': '<' };

/** @param {Program} program @param {Cond} c @returns {string} */
export function condText(program, c) {
  switch (c.c) {
    case 'rel': return `${exprText(c.l)} ${OP_WORDS[/** @type {keyof typeof OP_WORDS} */ (c.op)]} ${exprText(c.r)}`;
    case 'and': return `${condText(program, c.l)} and ${condText(program, c.r)}`;
    case 'or': return `${condText(program, c.l)} or ${condText(program, c.r)}`;
    case 'not': return c.x.c === 'rel' ? condText(program, { ...c.x, op: NEG[/** @type {keyof typeof NEG} */ (c.x.op)] }) : `it is not true that ${condText(program, c.x)}`;
    case 'cond88': {
      const k = program.conds[c.js];
      return `${program.fields[k.parent].cobol} is ${k.values.map((v) => (v.t === 'str' ? `"${v.v}"` : v.v)).join(' or ')} (${c.name})`;
    }
    case 'sign': return `${exprText(c.x)} is ${c.kind.toLowerCase()}`;
    default: return '?';
  }
}
/** @param {Program} program @param {Cond} c */
const negText = (program, c) => condText(program, /** @type {Cond} */ ({ c: 'not', x: c }));

/** @param {Program} program @param {string} js */
export function describeField(program, js) {
  const f = program.fields[js];
  if (f.pic.kind === 'alpha') return `text, ${f.pic.length} character${f.pic.length > 1 ? 's' : ''}`;
  const max = R.format(picMax(f.pic));
  return `number from ${f.pic.signed ? `−${max}` : '0'} to ${max}${f.pic.scale ? `, ${f.pic.scale} decimal place${f.pic.scale > 1 ? 's' : ''}` : ', whole numbers'}`;
}

/** @param {Program} program */
export function generateSpec(program) {
  const P = program;
  const fieldOf = (/** @type {string} */ js) => P.fields[js];
  /** @param {any} t */
  const storeNote = (t) => {
    const f = fieldOf(t.js);
    if (f.pic.kind !== 'num') return '';
    return t.rounded ? `, rounded to ${f.pic.scale} decimal places` : f.pic.scale ? `, cut to ${f.pic.scale} decimal places without rounding` : ', dropping any fraction';
  };
  /** @param {Stmt} s @returns {string[]} actions as "set X to Y" phrases */
  const actions = (s) => {
    switch (s.k) {
      case 'move': return [`set ${s.dst.map((/** @type {Expr} */ d) => exprText(d)).join(' and ')} to ${exprText(s.src)}`];
      case 'assign': return s.targets.map((/** @type {any} */ t) => `set ${t.name} to ${exprText(t.expr)}${storeNote(t)}`);
      case 'accept': return [`read ${s.target.name} from the input`];
      case 'display': return [`output ${s.items.map((/** @type {Expr} */ i) => exprText(i)).join(' ')}`];
      case 'init': return [`reset ${s.targets.map((/** @type {Expr} */ t) => exprText(t)).join(', ')}`];
      case 'stop': return ['stop'];
      case 'perform':
        if (!s.body && !s.until && !s.times) return [`do ${P.paragraphs[s.from].name}${s.thru !== null && s.thru !== s.from ? ` through ${P.paragraphs[s.thru].name}` : ''}`];
        return [];
      default: return [];
    }
  };

  /** @type {string[]} */ const ears = [];
  /** @param {Stmt[]} list @param {string[]} when @param {string} [loop] */
  const walk = (list, when, loop) => {
    /** @type {string[]} */ let pending = [];
    const flush = () => {
      if (!pending.length) return;
      const lead = loop ? `WHILE ${loop}` : when.length ? `WHEN ${when.join(' AND ')}` : '';
      ears.push(`${lead ? `${lead} ` : ''}THE SYSTEM SHALL ${joinList(pending)}.`);
      pending = [];
    };
    for (const s of list) {
      if (s.k === 'if') {
        flush();
        const c = condText(P, s.cond);
        walk(s.then, [...when, c], loop);
        if (s.else && s.else.length) walk(s.else, [...when, negText(P, s.cond)], loop);
      } else if (s.k === 'evaluate') {
        flush();
        /** @type {string[]} */ const earlier = [];
        const subj = s.subject === 'TRUE' || s.subject === 'FALSE' ? null : exprText(s.subject);
        for (const w of s.whens) {
          const t = w.tests.map((/** @type {any} */ x) => (x.any ? 'any value' : x.cond ? (s.subject === 'TRUE' ? condText(P, x.cond) : negText(P, x.cond)) : x.thru ? `${subj} is from ${exprText(x.val)} to ${exprText(x.thru)}` : `${subj} equals ${exprText(x.val)}`)).join(' or ');
          walk(w.body, [...when, earlier.length ? `${t} (and no earlier case applied)` : t], loop);
          earlier.push(t);
        }
        if (s.other && s.other.length) walk(s.other, [...when, 'none of the cases above applied'], loop);
      } else if (s.k === 'perform' && (s.until || s.times || s.body)) {
        flush();
        let desc;
        if (s.varying) desc = `${negText(P, s.until)}, counting ${s.varying.name} from ${exprText(s.varying.from)} by ${exprText(s.varying.by)}`;
        else if (s.until) desc = negText(P, s.until);
        else if (s.times) desc = `repeating ${exprText(s.times)} times`;
        const inner = s.body ? null : `do ${P.paragraphs[s.from].name}`;
        if (inner) ears.push(`${desc ? `WHILE ${desc} ` : ''}THE SYSTEM SHALL ${inner}.`);
        else walk(s.body, when, desc ?? loop);
      } else pending.push(...actions(s));
    }
    flush();
  };

  const lines = [
    `# Requirements: ${P.name} (recovered from COBOL)`,
    '',
    '## Introduction',
    `Necromancer read \`${P.name}\` (${P.sourceLines.length} lines of COBOL) and wrote down what it does today, including the decimal behavior that rewrites tend to change by accident. Field names are the original COBOL names; the JavaScript name is in brackets.`,
    '',
    '## Glossary',
    ...Object.entries(P.fields).map(([js, f]) => `- **${f.cobol}** (\`${js}\`): ${describeField(P, js)}${P.accepts.includes(js) ? '. Input.' : P.outputs.includes(js) ? '. Output.' : '.'}${f.value ? ` Starts as ${f.value.t === 'str' ? `"${f.value.v}"` : f.value.v === 'ZERO' ? '0' : f.value.v}.` : ''}`),
    '',
  ];
  let n = 1;
  for (const p of P.paragraphs) {
    ears.length = 0;
    walk(p.body, []);
    if (!ears.length) continue;
    lines.push(`## Requirement ${n++}: ${p.name === '(start)' ? 'Main flow' : p.name}`, `_COBOL line ${p.line}._`, '', ...ears.map((e, i) => `${i + 1}. ${e}`), '');
  }

  /** @type {string[]} */ const keep = [];
  /** @type {Map<string, { rounded: boolean, cut: boolean }>} */ const stores = new Map();
  /** @param {Stmt[] | null} list */
  const scan = (list) => {
    for (const s of list ?? []) {
      if (s.k === 'assign') for (const t of s.targets) { const v = stores.get(t.js) ?? { rounded: false, cut: false }; if (t.rounded) v.rounded = true; else v.cut = true; stores.set(t.js, v); }
      scan(s.then); scan(s.else); scan(s.body); scan(s.onSize); scan(s.notOnSize); scan(s.other);
      for (const w of s.whens ?? []) scan(w.body);
    }
  };
  for (const p of P.paragraphs) scan(p.body);
  for (const [js, v] of stores) {
    const f = fieldOf(js);
    if (f.pic.kind !== 'num') continue;
    const max = R.format(picMax(f.pic));
    const places = f.pic.scale ? `${f.pic.scale} decimal place${f.pic.scale === 1 ? '' : 's'}` : 'whole numbers';
    if (v.cut) keep.push(`WHEN a calculated value for ${f.cobol} has more digits than ${places} THE SYSTEM SHALL drop the extra digits without rounding.`);
    if (v.rounded) keep.push(`WHEN ${f.cobol} is calculated with ROUNDED THE SYSTEM SHALL round the exact decimal value half away from zero.`);
    keep.push(f.pic.digits
      ? `WHEN a calculated value for ${f.cobol} is larger than ${max} THE SYSTEM SHALL keep only its last ${f.pic.digits} whole-number digit${f.pic.digits === 1 ? '' : 's'}, without an error.`
      : `WHEN a calculated value for ${f.cobol} is 1 or more THE SYSTEM SHALL drop the whole-number part, without an error.`);
    if (!f.pic.signed) keep.push(`WHEN a calculated value for ${f.cobol} is negative THE SYSTEM SHALL store its absolute value.`);
  }
  lines.push(
    `## Requirement ${n++}: Decimal behavior a rewrite must keep`,
    'These come from the PIC clauses, not from the procedure code, which is why rewrites miss them. Decide for each one whether the new system should keep it or fix it on purpose.',
    '',
    ...keep.map((k, i) => `${i + 1}. ${k}`),
    `${keep.length + 1}. WHEN a calculation divides THE SYSTEM SHALL keep at least 18 extra decimal places before storing the result. (Assumption: compilers differ here; check yours.)`,
    '',
    `## Requirement ${n++}: Inputs and outputs`,
    `1. THE SYSTEM SHALL read ${joinList(P.accepts.map((js) => `${fieldOf(js).cobol} (${describeField(P, js)})`))}.`,
    `2. THE SYSTEM SHALL output ${joinList(P.outputs.map((js) => fieldOf(js).cobol))}.`,
    '',
  );
  return lines.join('\n');
}

/** @param {string[]} items */
function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
