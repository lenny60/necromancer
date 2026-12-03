// Lexer and parser for a practical subset of COBOL-85.
// Unsupported features fail with a line number and a plain message, never silently.

/** @typedef {{ t: 'word' | 'num' | 'str' | 'op' | 'dot' | 'pic' | 'eof', v: string, line: number }} Token */

export class CobolSyntaxError extends Error {
  /** @param {number} line @param {string} message */
  constructor(line, message) {
    super(`Line ${line}: ${message}`);
    this.name = 'CobolSyntaxError';
    this.line = line;
  }
}

const VERBS = new Set(['MOVE', 'ADD', 'SUBTRACT', 'MULTIPLY', 'DIVIDE', 'COMPUTE', 'IF', 'EVALUATE', 'PERFORM', 'DISPLAY', 'ACCEPT', 'STOP', 'GOBACK', 'EXIT', 'CONTINUE', 'INITIALIZE', 'GO']);
const UNSUPPORTED_VERBS = { GO: 'GO TO', READ: 'File I/O (READ)', WRITE: 'File I/O (WRITE)', OPEN: 'File I/O (OPEN)', CLOSE: 'File I/O (CLOSE)', CALL: 'CALL', STRING: 'STRING', UNSTRING: 'UNSTRING', INSPECT: 'INSPECT', SEARCH: 'SEARCH', SET: 'SET', SORT: 'SORT' };
const JS_RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await implements interface package private protected public arguments eval M R port input FIELDS CONDS makeMachine makeRuntime'.split(' '));

/** @param {string} src @returns {Token[]} */
export function tokenize(src) {
  /** @type {Token[]} */
  const tokens = [];
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, i) => {
    const line = i + 1;
    let text = raw.replace(/\t/g, '    ');
    if (/^\d{6}/.test(text)) text = `      ${text.slice(6, 72)}`; // fixed format with sequence numbers
    if (/^[ \d]{6}[*/]/.test(text)) return; // fixed-format comment line
    const inline = text.indexOf('*>');
    if (inline >= 0) text = text.slice(0, inline);
    if (/^\s*\*/.test(text)) return;
    let j = 0;
    while (j < text.length) {
      const c = text[j];
      if (c === ' ' || c === ',' || c === ';') { j++; continue; }
      if (c === '"' || c === "'") {
        const end = text.indexOf(c, j + 1);
        if (end < 0) throw new CobolSyntaxError(line, 'This string has no closing quote.');
        tokens.push({ t: 'str', v: text.slice(j + 1, end), line });
        j = end + 1;
        continue;
      }
      const prev = tokens[tokens.length - 1];
      const prev2 = tokens[tokens.length - 2];
      const isPicWord = (/** @type {Token | undefined} */ t) => !!t && t.t === 'word' && (t.v === 'PIC' || t.v === 'PICTURE');
      const rest = text.slice(j);
      if ((isPicWord(prev) || (prev && prev.v === 'IS' && isPicWord(prev2))) && !/^IS\s/i.test(rest)) {
        const m = /^\S+?(?=\.?(?:\s|$))/.exec(rest);
        if (m) {
          tokens.push({ t: 'pic', v: m[0].toUpperCase(), line });
          j += m[0].length;
          continue;
        }
      }
      if (c === '.') {
        if (/\d/.test(text[j + 1] ?? '') && (j === 0 || /[\s(=+\-*/]/.test(text[j - 1]))) {
          const m = /^\.\d+/.exec(rest);
          if (m) { tokens.push({ t: 'num', v: `0${m[0]}`, line }); j += m[0].length; continue; }
        }
        tokens.push({ t: 'dot', v: '.', line });
        j++;
        continue;
      }
      const word = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?/.exec(rest);
      if (word) {
        const dec = /^\d+\.\d+/.exec(rest);
        if (dec) { tokens.push({ t: 'num', v: dec[0], line }); j += dec[0].length; continue; }
        if (/^\d+$/.test(word[0])) tokens.push({ t: 'num', v: word[0], line });
        else tokens.push({ t: 'word', v: word[0].toUpperCase(), line });
        j += word[0].length;
        continue;
      }
      const op = /^(>=|<=|\*\*|[=<>+\-*/()])/.exec(rest);
      if (op) { tokens.push({ t: 'op', v: op[0], line }); j += op[0].length; continue; }
      throw new CobolSyntaxError(line, `Unexpected character "${c}".`);
    }
  });
  tokens.push({ t: 'eof', v: '', line: lines.length });
  return tokens;
}

/** @param {string} raw @param {number} line @returns {import('./runtime.js').Pic} */
export function parsePic(raw, line) {
  const p = raw.toUpperCase();
  const expanded = p.replace(/([9XSVA])\((\d+)\)/g, (_, c, n) => c.repeat(Number(n)));
  if (/^[XA]+$/.test(expanded)) return { kind: 'alpha', length: expanded.length, text: p };
  const m = /^(S?)(9*)(?:V(9*))?$/.exec(expanded);
  if (!m || m[2].length + (m[3] ?? '').length === 0) {
    throw new CobolSyntaxError(line, `PIC ${raw} isn't supported yet. Use S9(n)V9(n) for numbers or X(n) for text.`);
  }
  const digits = m[2].length;
  const scale = (m[3] ?? '').length;
  if (digits + scale > 31) throw new CobolSyntaxError(line, `PIC ${raw} has more than 31 digits.`);
  return { kind: 'num', digits, scale, signed: m[1] === 'S', text: p };
}

/** @param {string} name */
export function jsName(name) {
  const parts = name.toLowerCase().split('-').filter(Boolean);
  let s = parts.map((w, i) => (i === 0 ? w : w[0].toUpperCase() + w.slice(1))).join('');
  if (/^\d/.test(s)) s = `n${s}`;
  return JS_RESERVED.has(s) ? `${s}Field` : s;
}

/**
 * @typedef {{ e: 'num', v: string } | { e: 'str', v: string } | { e: 'fig', v: 'ZERO' | 'SPACE' } | { e: 'ref', name: string, js: string } | { e: 'bin', op: string, l: Expr, r: Expr } | { e: 'neg', x: Expr }} Expr
 * @typedef {{ c: 'rel', op: string, l: Expr, r: Expr } | { c: 'and' | 'or', l: Cond, r: Cond } | { c: 'not', x: Cond } | { c: 'cond88', name: string, js: string } | { c: 'sign', x: Expr, kind: string }} Cond
 * @typedef {{ name: string, js: string, rounded: boolean, expr: Expr }} Target
 * @typedef {{ k: string, line: number, [key: string]: any }} Stmt
 * @typedef {{ name: string, fn: string, line: number, body: Stmt[] }} Paragraph
 * @typedef {{
 *   name: string,
 *   fields: Record<string, { cobol: string, pic: import('./runtime.js').Pic, value?: import('./runtime.js').Lit, line: number }>,
 *   conds: Record<string, { cobol: string, parent: string, values: import('./runtime.js').Lit[] }>,
 *   paragraphs: Paragraph[],
 *   branches: { id: number, label: string, line: number }[],
 *   accepts: string[],
 *   outputs: string[],
 *   numLiterals: string[],
 *   strLiterals: string[],
 *   rounded: string[],
 *   byCobol: Record<string, string>,
 *   sourceLines: string[]
 * }} Program
 */

/** @param {string} src @returns {Program} */
export function parseProgram(src) {
  const tokens = tokenize(src);
  let pos = 0;
  const peek = (n = 0) => tokens[Math.min(pos + n, tokens.length - 1)];
  const next = () => tokens[pos++];
  const isWord = (/** @type {string} */ v, n = 0) => peek(n).t === 'word' && peek(n).v === v;
  const fail = (/** @type {string} */ msg, t = peek()) => { throw new CobolSyntaxError(t.line, msg); };
  const show = (/** @type {Token} */ t) => (t.t === 'eof' ? 'the end of the program' : t.t === 'dot' ? 'a period' : `"${t.v}"`);
  const expectWord = (/** @type {string} */ v) => { if (!isWord(v)) fail(`Expected ${v} but found ${show(peek())}.`); return next(); };
  const expectDot = () => { if (peek().t !== 'dot') fail(`Expected a period but found ${show(peek())}.`); next(); };
  const optWord = (/** @type {string[]} */ ...vs) => { if (peek().t === 'word' && vs.includes(peek().v)) return next().v; return null; };

  /** @type {Program['fields']} */ const fields = {};
  /** @type {Program['conds']} */ const conds = {};
  /** @type {Record<string, string>} */ const byCobol = {};
  /** @type {Record<string, string>} */ const condByCobol = {};
  /** @type {Set<string>} */ const used = new Set();
  const uniqueJs = (/** @type {string} */ name) => {
    let js = jsName(name);
    for (let i = 2; used.has(js); i++) js = `${jsName(name)}${i}`;
    used.add(js);
    return js;
  };

  // ---------------- IDENTIFICATION DIVISION
  let name = 'PROGRAM';
  while (peek().t !== 'eof' && !(isWord('DATA') && isWord('DIVISION', 1)) && !(isWord('PROCEDURE') && isWord('DIVISION', 1))) {
    if (isWord('PROGRAM-ID')) {
      next();
      if (peek().t === 'dot') next();
      if (peek().t === 'word' || peek().t === 'str') name = next().v.toUpperCase();
    } else next();
  }

  // ---------------- DATA DIVISION
  /** @returns {import('./runtime.js').Lit} */
  const literal = () => {
    const t = peek();
    if (t.t === 'num') { next(); return { t: 'num', v: t.v }; }
    if (t.t === 'op' && (t.v === '-' || t.v === '+') && peek(1).t === 'num') { next(); return { t: 'num', v: t.v + next().v }; }
    if (t.t === 'str') { next(); return { t: 'str', v: t.v }; }
    if (t.t === 'word' && ['ZERO', 'ZEROS', 'ZEROES'].includes(t.v)) { next(); return { t: 'fig', v: 'ZERO' }; }
    if (t.t === 'word' && ['SPACE', 'SPACES'].includes(t.v)) { next(); return { t: 'fig', v: 'SPACE' }; }
    return fail(`Expected a value but found ${show(t)}.`);
  };
  let lastField = '';
  if (isWord('DATA')) {
    next(); next(); expectDot();
    while (peek().t !== 'eof' && !(isWord('PROCEDURE') && isWord('DIVISION', 1))) {
      if (isWord('FILE') && isWord('SECTION', 1)) fail('FILE SECTION (file I/O) isn\'t supported yet. Use ACCEPT and DISPLAY for inputs and outputs.');
      if (peek().t === 'word' && isWord('SECTION', 1)) { next(); next(); expectDot(); continue; }
      if (peek().t !== 'num') fail(`Expected a level number (01, 05, 77, 88) but found ${show(peek())}.`);
      const levelTok = next();
      const level = Number(levelTok.v);
      const nameTok = next();
      if (nameTok.t !== 'word') fail('Expected a data name after the level number.', nameTok);
      /** @type {import('./runtime.js').Pic | null} */ let pic = null;
      /** @type {import('./runtime.js').Lit[]} */ const values = [];
      while (peek().t !== 'dot' && peek().t !== 'eof') {
        const t = next();
        if (t.t === 'word' && (t.v === 'PIC' || t.v === 'PICTURE')) {
          if (isWord('IS')) next();
          const p = next();
          if (p.t !== 'pic') fail('Expected a PICTURE string.', p);
          pic = parsePic(p.v, p.line);
        } else if (t.t === 'word' && (t.v === 'VALUE' || t.v === 'VALUES')) {
          optWord('IS', 'ARE');
          values.push(literal());
          while (peek().t === 'num' || peek().t === 'str') values.push(literal());
        } else if (t.t === 'word' && ['OCCURS', 'REDEFINES', 'RENAMES'].includes(t.v)) {
          fail(`${t.v} isn't supported yet.`, t);
        } else if (t.t === 'word' && ['USAGE', 'IS', 'COMP', 'COMP-3', 'COMP-4', 'COMP-5', 'COMPUTATIONAL', 'COMPUTATIONAL-3', 'BINARY', 'PACKED-DECIMAL', 'DISPLAY', 'SIGN', 'LEADING', 'TRAILING', 'SEPARATE', 'CHARACTER'].includes(t.v)) {
          // Storage format does not change the decimal value semantics we model.
        } else fail(`Unexpected ${show(t)} in a data description.`, t);
      }
      expectDot();
      if (level === 66) fail('Level 66 (RENAMES) isn\'t supported.', levelTok);
      if (level === 88) {
        if (!lastField) fail('A level 88 condition must follow the field it tests.', levelTok);
        const js = uniqueJs(nameTok.v);
        conds[js] = { cobol: nameTok.v, parent: lastField, values };
        condByCobol[nameTok.v] = js;
        continue;
      }
      if (!pic) { lastField = ''; continue; } // group item: no storage of its own
      if (nameTok.v === 'FILLER') continue;
      if (byCobol[nameTok.v]) fail(`${nameTok.v} is defined twice.`, nameTok);
      const js = uniqueJs(nameTok.v);
      fields[js] = { cobol: nameTok.v, pic, line: nameTok.line, ...(values[0] ? { value: values[0] } : {}) };
      byCobol[nameTok.v] = js;
      lastField = js;
    }
  }

  // ---------------- PROCEDURE DIVISION
  if (!isWord('PROCEDURE')) fail('Expected PROCEDURE DIVISION.');
  next(); next();
  if (isWord('USING')) while (peek().t !== 'dot' && peek().t !== 'eof') next();
  expectDot();

  /** @type {Program['branches']} */ const branches = [];
  const branch = (/** @type {string} */ label, /** @type {number} */ line) => { branches.push({ id: branches.length, label, line }); return branches.length - 1; };
  /** @type {string[]} */ const accepts = [];
  /** @type {string[]} */ const outputs = [];
  /** @type {Set<string>} */ const numLiterals = new Set();
  /** @type {Set<string>} */ const strLiterals = new Set();
  /** @type {Set<string>} */ const rounded = new Set();
  /** @type {{ name: string, tok: Token, stmt: Stmt, key: string }[]} */ const paraRefs = [];

  const isField = (n = 0) => peek(n).t === 'word' && byCobol[peek(n).v] !== undefined;
  const isVerbAt = (n = 0) => peek(n).t === 'word' && VERBS.has(peek(n).v);
  const isParaHeader = () => peek().t === 'word' && !VERBS.has(peek().v) && (peek(1).t === 'dot' || (isWord('SECTION', 1) && peek(2).t === 'dot'));

  /** @returns {Expr} */
  const ref = () => {
    const t = next();
    if (t.t !== 'word') fail(`Expected a field name but found ${show(t)}.`, t);
    const js = byCobol[t.v];
    if (js === undefined) fail(condByCobol[t.v] ? `${t.v} is a condition name; it can only be used in IF or WHEN.` : `${t.v} is not defined in the DATA DIVISION (group items aren't supported).`, t);
    return { e: 'ref', name: t.v, js };
  };
  /** @returns {Expr} */
  const operand = () => {
    const t = peek();
    if (t.t === 'num') { next(); numLiterals.add(t.v); return { e: 'num', v: t.v }; }
    if (t.t === 'op' && (t.v === '-' || t.v === '+') && peek(1).t === 'num') { next(); const v = (t.v === '-' ? '-' : '') + next().v; numLiterals.add(v); return { e: 'num', v }; }
    if (t.t === 'str') { next(); strLiterals.add(t.v); return { e: 'str', v: t.v }; }
    if (t.t === 'word' && ['ZERO', 'ZEROS', 'ZEROES'].includes(t.v)) { next(); return { e: 'fig', v: 'ZERO' }; }
    if (t.t === 'word' && ['SPACE', 'SPACES'].includes(t.v)) { next(); return { e: 'fig', v: 'SPACE' }; }
    if (t.t === 'word' && ['HIGH-VALUE', 'HIGH-VALUES', 'LOW-VALUE', 'LOW-VALUES', 'QUOTE', 'QUOTES'].includes(t.v)) fail(`${t.v} isn't supported yet.`, t);
    return ref();
  };
  const isOperandStart = () => {
    const t = peek();
    return t.t === 'num' || t.t === 'str' || isField() || (t.t === 'word' && ['ZERO', 'ZEROS', 'ZEROES', 'SPACE', 'SPACES'].includes(t.v));
  };

  // Arithmetic expressions
  /** @returns {Expr} */
  const expr = () => {
    let l = term();
    while (peek().t === 'op' && (peek().v === '+' || peek().v === '-')) { const op = next().v; l = { e: 'bin', op, l, r: term() }; }
    return l;
  };
  /** @returns {Expr} */
  const term = () => {
    let l = factor();
    while (peek().t === 'op' && (peek().v === '*' || peek().v === '/')) { const op = next().v; l = { e: 'bin', op, l, r: factor() }; }
    return l;
  };
  /** @returns {Expr} */
  const factor = () => {
    const base = unary();
    if (peek().t === 'op' && peek().v === '**') { next(); return { e: 'bin', op: '**', l: base, r: factor() }; }
    return base;
  };
  /** @returns {Expr} */
  const unary = () => {
    if (peek().t === 'op' && peek().v === '-') { next(); if (peek().t === 'num') { const v = `-${next().v}`; numLiterals.add(v); return { e: 'num', v }; } return { e: 'neg', x: unary() }; }
    if (peek().t === 'op' && peek().v === '+') { next(); return unary(); }
    if (peek().t === 'op' && peek().v === '(') { next(); const e = expr(); if (!(peek().t === 'op' && peek().v === ')')) fail('Expected ")".'); next(); return e; }
    const o = operand();
    if (o.e === 'str') fail('Text can\'t be used in arithmetic.');
    if (o.e === 'fig') { if (o.v === 'SPACE') fail('SPACES can\'t be used in arithmetic.'); return { e: 'num', v: '0' }; }
    return o;
  };

  // Conditions
  const relStart = () => { const t = peek(); return (t.t === 'op' && ['=', '<', '>', '<=', '>='].includes(t.v)) || (t.t === 'word' && ['IS', 'NOT', 'EQUAL', 'GREATER', 'LESS', 'POSITIVE', 'NEGATIVE', 'ZERO'].includes(t.v)); };
  /** @returns {Cond} */
  const cond = () => {
    let l = andCond();
    while (isWord('OR')) { next(); l = { c: 'or', l, r: andCond() }; }
    return l;
  };
  /** @returns {Cond} */
  const andCond = () => {
    let l = notCond();
    while (isWord('AND')) { next(); l = { c: 'and', l, r: notCond() }; }
    return l;
  };
  /** @returns {Cond} */
  const notCond = () => {
    if (isWord('NOT')) { next(); return { c: 'not', x: notCond() }; }
    if (peek().t === 'op' && peek().v === '(') {
      const save = pos;
      try {
        next();
        const c = cond();
        if (peek().t === 'op' && peek().v === ')') {
          next();
          if (!relStart() && !(peek().t === 'op' && ['+', '-', '*', '/', '**'].includes(peek().v))) return c;
        }
      } catch { /* not a parenthesised condition; parse as a relation */ }
      pos = save;
    }
    if (peek().t === 'word' && condByCobol[peek().v]) { const t = next(); return { c: 'cond88', name: t.v, js: condByCobol[t.v] }; }
    return relation();
  };
  /** @returns {Expr} */
  const relOperand = () => (peek().t === 'str' || (peek().t === 'word' && ['ZERO', 'ZEROS', 'ZEROES', 'SPACE', 'SPACES'].includes(peek().v)) ? operand() : expr());
  /** @returns {Cond} */
  const relation = () => {
    const l = relOperand();
    optWord('IS');
    const negated = !!optWord('NOT');
    let op = '';
    const t = peek();
    if (t.t === 'op' && ['=', '<', '>', '<=', '>='].includes(t.v)) { next(); op = t.v; }
    else if (isWord('EQUAL')) { next(); optWord('TO'); op = '='; }
    else if (isWord('GREATER') || isWord('LESS')) {
      const base = next().v === 'GREATER' ? '>' : '<';
      optWord('THAN');
      if (isWord('OR') && isWord('EQUAL', 1)) { next(); next(); optWord('TO'); op = `${base}=`; } else op = base;
    } else if (t.t === 'word' && ['POSITIVE', 'NEGATIVE', 'ZERO'].includes(t.v)) {
      next();
      /** @type {Cond} */ const c = { c: 'sign', x: l, kind: t.v };
      return negated ? { c: 'not', x: c } : c;
    } else if (t.t === 'word' && ['NUMERIC', 'ALPHABETIC'].includes(t.v)) fail(`Class tests (${t.v}) aren't supported yet.`);
    else fail(`Expected a comparison (=, >, <, GREATER THAN, ...) but found ${show(t)}.`);
    const r = relOperand();
    if (negated) op = { '=': '<>', '<': '>=', '>': '<=', '<=': '>', '>=': '<' }[op] ?? op;
    return { c: 'rel', op, l, r };
  };

  // Statements
  /** @returns {Stmt[]} */
  const block = () => {
    /** @type {Stmt[]} */ const out = [];
    while (isVerbAt() && !isParaHeader()) out.push(statement());
    return out;
  };
  /** @param {boolean} allowRounded */
  const targets = (allowRounded) => {
    /** @type {{ name: string, js: string, rounded: boolean }[]} */ const list = [];
    while (isField()) {
      const r = /** @type {{ name: string, js: string }} */ (ref());
      const isRounded = allowRounded && !!optWord('ROUNDED');
      if (isRounded) rounded.add(r.js);
      if (fields[r.js].pic.kind !== 'num') fail(`${r.name} is text (PIC X), so it can't receive arithmetic results.`);
      list.push({ name: r.name, js: r.js, rounded: isRounded });
    }
    if (!list.length) fail(`Expected a numeric field but found ${show(peek())}.`);
    return list;
  };
  const operandsUntil = (/** @type {string[]} */ stops) => {
    /** @type {Expr[]} */ const list = [];
    while (!stops.some((s) => isWord(s)) && isOperandStart()) list.push(unary());
    if (!list.length) fail(`Expected a value but found ${show(peek())}.`);
    return list;
  };
  const sum = (/** @type {Expr[]} */ list) => list.reduce((a, b) => ({ e: 'bin', op: '+', l: a, r: b }));
  /** @param {string} verb @param {Token} tok @param {Target[]} tgs */
  const finishArith = (verb, tok, tgs) => {
    /** @type {Stmt} */ const s = { k: 'assign', verb, line: tok.line, targets: tgs, onSize: null, notOnSize: null };
    if (isWord('ON') && isWord('SIZE', 1)) next();
    if (isWord('SIZE')) { next(); expectWord('ERROR'); s.onSize = block(); }
    if (isWord('NOT') && (isWord('SIZE', 1) || (isWord('ON', 1) && isWord('SIZE', 2)))) { next(); optWord('ON'); next(); expectWord('ERROR'); s.notOnSize = block(); }
    optWord(`END-${verb}`);
    return s;
  };
  const refExpr = (/** @type {{ name: string, js: string }} */ t) => /** @type {Expr} */ ({ e: 'ref', name: t.name, js: t.js });

  /** @returns {Stmt} */
  const statement = () => {
    const tok = next();
    const line = tok.line;
    switch (tok.v) {
      case 'MOVE': {
        if (isWord('CORRESPONDING') || isWord('CORR')) fail('MOVE CORRESPONDING isn\'t supported.');
        const src = operand();
        expectWord('TO');
        /** @type {Expr[]} */ const dst = [];
        while (isField()) dst.push(ref());
        if (!dst.length) fail('MOVE needs at least one field after TO.');
        return { k: 'move', line, src, dst };
      }
      case 'ADD': {
        const ops = operandsUntil(['TO', 'GIVING']);
        if (optWord('TO')) {
          const tos = targets(true);
          if (optWord('GIVING')) {
            const total = sum([...ops, ...tos.map(refExpr)]);
            return finishArith('ADD', tok, targets(true).map((g) => ({ ...g, expr: total })));
          }
          const total = sum(ops);
          return finishArith('ADD', tok, tos.map((t) => ({ ...t, expr: { e: 'bin', op: '+', l: refExpr(t), r: total } })));
        }
        expectWord('GIVING');
        const total = sum(ops);
        return finishArith('ADD', tok, targets(true).map((g) => ({ ...g, expr: total })));
      }
      case 'SUBTRACT': {
        const ops = operandsUntil(['FROM']);
        expectWord('FROM');
        const total = sum(ops);
        if (isOperandStart() && !isField()) {
          const minuend = unary();
          expectWord('GIVING');
          return finishArith('SUBTRACT', tok, targets(true).map((g) => ({ ...g, expr: { e: 'bin', op: '-', l: minuend, r: total } })));
        }
        const froms = targets(true);
        if (optWord('GIVING')) {
          if (froms.length !== 1) fail('SUBTRACT ... FROM ... GIVING takes one field after FROM.');
          return finishArith('SUBTRACT', tok, targets(true).map((g) => ({ ...g, expr: { e: 'bin', op: '-', l: refExpr(froms[0]), r: total } })));
        }
        return finishArith('SUBTRACT', tok, froms.map((t) => ({ ...t, expr: { e: 'bin', op: '-', l: refExpr(t), r: total } })));
      }
      case 'MULTIPLY':
      case 'DIVIDE': {
        const isMul = tok.v === 'MULTIPLY';
        const a = unary();
        const kw = isMul ? expectWord('BY').v : optWord('INTO', 'BY');
        if (!kw) fail('DIVIDE needs INTO or BY.');
        const mk = (/** @type {Expr} */ x, /** @type {Expr} */ y) => /** @type {Expr} */ ({ e: 'bin', op: isMul ? '*' : '/', l: x, r: y });
        if (kw === 'BY' && !isMul) {
          const b = unary();
          expectWord('GIVING');
          if (isWord('REMAINDER')) fail('DIVIDE ... REMAINDER isn\'t supported yet.');
          const tgs = targets(true);
          if (isWord('REMAINDER')) fail('DIVIDE ... REMAINDER isn\'t supported yet.');
          return finishArith('DIVIDE', tok, tgs.map((g) => ({ ...g, expr: mk(a, b) })));
        }
        if (!isField()) {
          const b = unary();
          expectWord('GIVING');
          return finishArith(tok.v, tok, targets(true).map((g) => ({ ...g, expr: isMul ? mk(a, b) : mk(b, a) })));
        }
        const tgs = targets(true);
        if (optWord('GIVING')) {
          if (tgs.length !== 1) fail(`${tok.v} ... GIVING takes one field before GIVING.`);
          const b = refExpr(tgs[0]);
          const gs = targets(true);
          if (isWord('REMAINDER')) fail('DIVIDE ... REMAINDER isn\'t supported yet.');
          return finishArith(tok.v, tok, gs.map((g) => ({ ...g, expr: isMul ? mk(a, b) : mk(b, a) })));
        }
        return finishArith(tok.v, tok, tgs.map((t) => ({ ...t, expr: isMul ? mk(a, refExpr(t)) : mk(refExpr(t), a) })));
      }
      case 'COMPUTE': {
        const tgs = targets(true);
        if (peek().t === 'op' && peek().v === '=') next();
        else if (isWord('EQUAL')) next();
        else fail('COMPUTE needs "=" after the target fields.');
        const e = expr();
        return finishArith('COMPUTE', tok, tgs.map((t) => ({ ...t, expr: e })));
      }
      case 'IF': {
        const c = cond();
        optWord('THEN');
        if (isWord('NEXT')) fail('NEXT SENTENCE isn\'t supported; use CONTINUE.');
        const text = src.split('\n')[line - 1]?.trim() ?? '';
        const thenId = branch(`${text} (true)`, line);
        const elseId = branch(`${text} (false)`, line);
        const thenB = block();
        /** @type {Stmt[] | null} */ let elseB = null;
        if (optWord('ELSE')) elseB = block();
        optWord('END-IF');
        return { k: 'if', line, cond: c, then: thenB, else: elseB, thenId, elseId };
      }
      case 'EVALUATE': {
        /** @type {Expr | 'TRUE' | 'FALSE'} */ let subject;
        if (isWord('TRUE') || isWord('FALSE')) subject = /** @type {'TRUE' | 'FALSE'} */ (next().v);
        else subject = relOperand();
        if (isWord('ALSO')) fail('EVALUATE ... ALSO isn\'t supported yet.');
        /** @type {{ id: number, tests: any[], body: Stmt[] }[]} */ const whens = [];
        /** @type {Stmt[] | null} */ let other = null;
        let otherId = -1;
        while (isWord('WHEN')) {
          const wtok = next();
          if (optWord('OTHER')) {
            otherId = branch(`WHEN OTHER (line ${wtok.line})`, wtok.line);
            other = block();
            break;
          }
          const tests = [];
          const parseTest = () => {
            if (subject === 'TRUE' || subject === 'FALSE') return { cond: cond() };
            if (isWord('ANY')) { next(); return { any: true }; }
            const v = relOperand();
            if (optWord('THRU', 'THROUGH')) return { val: v, thru: relOperand() };
            return { val: v };
          };
          tests.push(parseTest());
          while (isWord('WHEN') && !isWord('OTHER', 1)) { next(); tests.push(parseTest()); }
          const text = src.split('\n')[wtok.line - 1]?.trim() ?? 'WHEN';
          whens.push({ id: branch(`${text} (line ${wtok.line})`, wtok.line), tests, body: block() });
        }
        if (otherId < 0) otherId = branch(`EVALUATE with no matching WHEN (line ${line})`, line);
        optWord('END-EVALUATE');
        return { k: 'evaluate', line, subject, whens, other, otherId };
      }
      case 'PERFORM': {
        /** @type {Stmt} */ const s = { k: 'perform', line, from: null, thru: null, body: null, times: null, until: null, varying: null, loopId: -1 };
        const inline = isWord('UNTIL') || isWord('VARYING') || isWord('WITH') || ((peek().t === 'num' || isField()) && isWord('TIMES', 1));
        if (!inline) {
          const p = next();
          if (p.t !== 'word') fail(`Expected a paragraph name after PERFORM but found ${show(p)}.`, p);
          paraRefs.push({ name: p.v, tok: p, stmt: s, key: 'from' });
          if (optWord('THRU', 'THROUGH')) { const p2 = next(); paraRefs.push({ name: p2.v, tok: p2, stmt: s, key: 'thru' }); }
        }
        if (isWord('WITH')) { next(); expectWord('TEST'); if (optWord('AFTER')) fail('WITH TEST AFTER isn\'t supported yet.'); expectWord('BEFORE'); }
        if (optWord('UNTIL')) s.until = cond();
        else if (optWord('VARYING')) {
          const v = ref();
          if (v.e !== 'ref' || fields[v.js].pic.kind !== 'num') fail('VARYING needs a numeric field.');
          expectWord('FROM');
          const from = unary();
          expectWord('BY');
          const by = unary();
          expectWord('UNTIL');
          s.varying = { name: v.e === 'ref' ? v.name : '', js: v.e === 'ref' ? v.js : '', from, by };
          s.until = cond();
          if (isWord('AFTER')) fail('PERFORM VARYING ... AFTER isn\'t supported yet.');
        } else if ((peek().t === 'num' || isField()) && isWord('TIMES', 1)) { s.times = unary(); next(); }
        if (s.until || s.times) s.loopId = branch(`PERFORM loop body (line ${line})`, line);
        if (inline) {
          s.body = block();
          expectWord('END-PERFORM');
        }
        return s;
      }
      case 'DISPLAY': {
        /** @type {Expr[]} */ const items = [];
        while (isOperandStart()) {
          const o = operand();
          if (o.e === 'ref' && !outputs.includes(o.js)) outputs.push(o.js);
          items.push(o);
        }
        if (optWord('UPON')) next();
        if (isWord('WITH') && isWord('NO', 1)) { next(); next(); expectWord('ADVANCING'); }
        return { k: 'display', line, items };
      }
      case 'ACCEPT': {
        const r = ref();
        if (isWord('FROM')) fail('ACCEPT ... FROM (DATE, TIME, ...) isn\'t supported. Use plain ACCEPT for inputs.');
        if (r.e === 'ref' && !accepts.includes(r.js)) accepts.push(r.js);
        return { k: 'accept', line, target: r };
      }
      case 'STOP': expectWord('RUN'); return { k: 'stop', line };
      case 'GOBACK': return { k: 'stop', line };
      case 'EXIT':
        if (optWord('PROGRAM')) return { k: 'stop', line };
        if (isWord('PARAGRAPH') || isWord('SECTION') || isWord('PERFORM')) fail(`EXIT ${peek().v} isn't supported yet.`);
        return { k: 'noop', line };
      case 'CONTINUE': return { k: 'noop', line };
      case 'INITIALIZE': {
        /** @type {Expr[]} */ const list = [];
        while (isField()) list.push(ref());
        if (!list.length) fail('INITIALIZE needs at least one field.');
        return { k: 'init', line, targets: list };
      }
      default: {
        const what = /** @type {Record<string, string>} */ (UNSUPPORTED_VERBS)[tok.v];
        return fail(what ? `${what} isn't supported yet.` : `Unknown statement "${tok.v}".`, tok);
      }
    }
  };

  /** @type {Paragraph[]} */ const paragraphs = [];
  /** @type {Paragraph} */ let current = { name: '(start)', fn: 'start', line: peek().line, body: [] };
  /** @type {Set<string>} */ const fnUsed = new Set();
  const fnName = (/** @type {string} */ n) => { let f = jsName(n); for (let i = 2; fnUsed.has(f); i++) f = `${jsName(n)}${i}`; fnUsed.add(f); return f; };
  while (peek().t !== 'eof') {
    if (isParaHeader()) {
      if (current.body.length || current.name !== '(start)') paragraphs.push(current);
      const t = next();
      if (isWord('SECTION')) next();
      next();
      if (paragraphs.some((p) => p.name === t.v)) fail(`Paragraph ${t.v} is defined twice.`, t);
      current = { name: t.v, fn: '', line: t.line, body: [] };
    } else if (peek().t === 'dot') next();
    else if (isVerbAt() || (peek().t === 'word' && /** @type {Record<string, string>} */ (UNSUPPORTED_VERBS)[peek().v])) current.body.push(...(isVerbAt() ? block() : [statement()]));
    else fail(`Unexpected ${show(peek())}. A statement must start with a verb such as MOVE, IF or PERFORM.`);
  }
  paragraphs.push(current);
  for (const p of paragraphs) p.fn = fnName(p.name === '(start)' ? 'start' : p.name);
  for (const r of paraRefs) {
    const idx = paragraphs.findIndex((p) => p.name === r.name);
    if (idx < 0) throw new CobolSyntaxError(r.tok.line, `PERFORM ${r.name}: no paragraph with that name.`);
    r.stmt[r.key] = idx;
  }
  for (const s of paraRefs) if (s.stmt.thru !== null && s.stmt.thru < s.stmt.from) throw new CobolSyntaxError(s.tok.line, 'PERFORM ... THRU must name a later paragraph.');

  return {
    name,
    fields,
    conds,
    paragraphs,
    branches,
    accepts,
    outputs,
    numLiterals: [...numLiterals],
    strLiterals: [...strLiterals],
    rounded: [...rounded],
    byCobol,
    sourceLines: src.replace(/\r\n?/g, '\n').split('\n'),
  };
}
