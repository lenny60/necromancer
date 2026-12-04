// Necromancer UI. Parsing, spec and transpiling run on the main thread (fast);
// the séance runs in a Web Worker so a bad port can't hang the page.
import { parseProgram } from '../cobol/parser.js';
import { generateSpec } from '../cobol/spec.js';
import { transpile, compilePort } from '../cobol/transpile.js';
import { makeRunner } from '../cobol/interp.js';
import { toPortInput, compareOne } from '../cobol/check.js';
import { SAMPLES } from '../samples.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const cobolEl = /** @type {HTMLTextAreaElement} */ ($('cobol'));
const portEl = /** @type {HTMLTextAreaElement} */ ($('port'));
const raisedEl = /** @type {HTMLTextAreaElement} */ ($('raised'));

const state = {
  sample: SAMPLES[0].id,
  /** @type {import('../cobol/parser.js').Program | null} */ program: null,
  spec: '',
  /** @type {Worker | null} */ worker: null,
  /** @type {ReturnType<typeof makeRunner> | null} */ caseRunner: null,
  /** @type {((input: Record<string, number | string>) => any) | null} */ casePort: null,
  /** @type {import('../cobol/parser.js').Program | null} */ caseProgram: null,
  /** @type {any} */ lastReport: null,
  /** @type {Record<string, string>} */ lastLabels: {},
  /** @type {'port' | 'raised'} */ testTarget: 'port',
};

const esc = (/** @type {string} */ s) => s.replace(/[&<>"]/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animate a number only when motion is allowed. @param {HTMLElement} node @param {number} target @param {(n: number) => string} format @param {number} [duration] */
function animateNumber(node, target, format, duration = 700) {
  if (reduceMotion || target === 0) { node.textContent = format(target); return; }
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    node.textContent = format(target * eased);
    if (p < 1) requestAnimationFrame(tick);
  };
  node.textContent = format(0);
  requestAnimationFrame(tick);
}

/** Replay a short state-change transition. @param {HTMLElement} node */
function animateUpdate(node) {
  if (reduceMotion) return;
  node.classList.remove('result-updated');
  requestAnimationFrame(() => node.classList.add('result-updated'));
}

/** Tiny markdown renderer for the generated spec (headings, lists, bold, italics, code). @param {string} md */
function renderMarkdown(md) {
  const inline = (/** @type {string} */ s) => esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|\s)_([^_]+)_(?=\s|$|\.)/g, '$1<em>$2</em>')
    .replace(/\b(WHEN|WHILE|THE SYSTEM SHALL)\b/g, '<span class="ears">$1</span>');
  /** @type {string[]} */ const html = [];
  /** @type {string | null} */ let list = null;
  const close = () => { if (list) { html.push(`</${list}>`); list = null; } };
  for (const line of md.split('\n')) {
    let m;
    if ((m = /^(#{1,3}) (.*)$/.exec(line))) { close(); const n = m[1].length; html.push(`<h${n}>${inline(m[2])}</h${n}>`); }
    else if ((m = /^\d+\. (.*)$/.exec(line))) { if (list !== 'ol') { close(); html.push('<ol>'); list = 'ol'; } html.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = /^- (.*)$/.exec(line))) { if (list !== 'ul') { close(); html.push('<ul>'); list = 'ul'; } html.push(`<li>${inline(m[1])}</li>`); }
    else if (line.trim() === '') close();
    else { close(); html.push(`<p>${inline(line)}</p>`); }
  }
  close();
  return html.join('\n');
}

function renderSamples() {
  const box = $('samples');
  box.replaceChildren();
  for (const s of SAMPLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'grave';
    b.setAttribute('aria-pressed', String(state.sample === s.id));
    b.title = s.blurb;
    b.innerHTML = `<span class="rip">R.I.P.</span><span class="gname">${esc(s.title)}</span><span class="gyear">${esc(s.era)}</span>`;
    b.addEventListener('click', () => loadSample(s.id));
    box.appendChild(b);
  }
}

/** @param {string} id */
function loadSample(id) {
  const s = SAMPLES.find((x) => x.id === id);
  if (!s) return;
  state.sample = id;
  cobolEl.value = s.cobol;
  portEl.value = s.port;
  renderSamples();
  selectTab('port');
  $('results').hidden = true;
  analyse();
}

function analyse() {
  const status = $('parse-status');
  try {
    const p = parseProgram(cobolEl.value);
    state.program = p;
    status.className = 'status small ok';
    status.textContent = `${p.name}: ${p.accepts.length} input${p.accepts.length === 1 ? '' : 's'}, ${p.outputs.length} output${p.outputs.length === 1 ? '' : 's'}, ${p.branches.length} branches`;
    state.spec = generateSpec(p);
    $('spec').innerHTML = renderMarkdown(state.spec);
    raisedEl.value = transpile(p);
    renderProgramMap(p);
    renderCustomCaseForm(p);
    checkPortMatches();
    /** @type {HTMLButtonElement} */ ($('btn-seance')).disabled = false;
    if (!p.accepts.length || !p.outputs.length) {
      status.className = 'status small bad';
      status.textContent = 'Add ACCEPT statements for inputs and DISPLAY statements for outputs so there is something to compare.';
    }
  } catch (e) {
    state.program = null;
    status.className = 'status small bad';
    status.textContent = e instanceof Error ? e.message : String(e);
    /** @type {HTMLButtonElement} */ ($('btn-seance')).disabled = true;
  }
}

function renderProgramMap(p) {
  const names = (list) => list.length ? list.map((js) => `<code>${esc(p.fields[js].cobol)}</code>`).join(' ') : '<span class="muted">None detected</span>';
  $('program-map').innerHTML = `
    <article><span>Inputs · ${p.accepts.length}</span><div>${names(p.accepts)}</div></article>
    <article><span>Outputs · ${p.outputs.length}</span><div>${names(p.outputs)}</div></article>
    <article><span>Structure</span><strong>${p.paragraphs.length} paragraph${p.paragraphs.length === 1 ? '' : 's'} · ${p.branches.length} branches</strong></article>
    <article><span>Execution model</span><strong>Exact decimals · local browser</strong></article>`;
}

function renderCustomCaseForm(p) {
  const box = $('custom-case-fields');
  box.replaceChildren();
  for (const js of p.accepts) {
    const f = p.fields[js];
    const label = document.createElement('label');
    label.textContent = f.cobol;
    const control = document.createElement('input');
    control.dataset.field = js;
    if (f.pic.kind === 'num') {
      control.type = 'number';
      control.step = f.pic.scale ? String(1 / (10 ** f.pic.scale)) : '1';
      control.value = '0';
      if (!f.pic.signed) control.min = '0';
      const max = `${'9'.repeat(f.pic.digits) || '0'}${f.pic.scale ? `.${'9'.repeat(f.pic.scale)}` : ''}`;
      control.max = max;
      label.append(control, Object.assign(document.createElement('small'), { textContent: `PIC ${f.pic.text} · max ${max}` }));
    } else {
      control.type = 'text';
      control.maxLength = f.pic.length;
      control.value = '';
      label.append(control, Object.assign(document.createElement('small'), { textContent: `PIC ${f.pic.text} · ${f.pic.length} characters` }));
    }
    box.appendChild(label);
  }
  $('custom-case-result').replaceChildren();
}

function runCustomCase() {
  const p = state.program;
  if (!p) return;
  /** @type {Record<string, string>} */ const raw = {};
  for (const control of $('custom-case-fields').querySelectorAll('input[data-field]')) {
    const input = /** @type {HTMLInputElement} */ (control);
    raw[input.dataset.field ?? ''] = input.value;
  }
  const result = $('custom-case-result');
  try {
    const runner = makeRunner(p);
    const port = compilePort(portEl.value);
    const oldRun = runner(raw);
    const modern = port(toPortInput(p, raw));
    const check = compareOne(p, runner, port, raw);
    const rows = p.outputs.map((js) => {
      const f = p.fields[js];
      const oldValue = oldRun.outputs[js] ?? (oldRun.abend ? `${oldRun.abend.code}: ${oldRun.abend.message}` : 'not displayed');
      let portValue = modern?.[js] ?? modern?.[f.cobol] ?? 'not returned';
      if (typeof portValue === 'number' && f.pic.kind === 'num') portValue = portValue.toFixed(f.pic.scale);
      const differs = check.diffs.some((d) => d.field === js);
      return `<tr class="${differs ? 'different' : ''}"><th>${esc(f.cobol)}</th><td>${esc(String(oldValue))}</td><td>${esc(String(portValue))}</td></tr>`;
    }).join('');
    result.className = `custom-case-result ${check.diffs.length ? 'different' : 'same'}`;
    result.innerHTML = `<div class="custom-verdict"><strong>${check.diffs.length ? `${check.diffs.length} output difference${check.diffs.length === 1 ? '' : 's'}` : 'Same outputs for this case'}</strong><span>${check.diffs.length ? 'This input proves the rewrite changed behavior.' : 'Run the full audit before drawing a conclusion.'}</span></div><table><thead><tr><th>Output</th><th>COBOL</th><th>Rewrite</th></tr></thead><tbody>${rows}</tbody></table>`;
    animateUpdate(result);
  } catch (e) {
    result.className = 'custom-case-result different';
    result.innerHTML = `<div class="custom-verdict"><strong>Could not run this case</strong><span>${esc(e instanceof Error ? e.message : String(e))}</span></div>`;
  }
}

/**
 * Warn when the rewrite in the editor doesn't mention any of this program's outputs,
 * which usually means it is left over from a different program.
 */
function checkPortMatches() {
  const p = state.program;
  const box = $('port-warning');
  if (!p || !p.outputs.length) { box.hidden = true; return; }
  const src = portEl.value;
  const mentioned = p.outputs.filter((js) => src.includes(js) || src.includes(p.fields[js].cobol));
  if (mentioned.length) { box.hidden = true; return; }
  const names = p.outputs.map((js) => js).join(', ');
  $('port-warning-text').textContent = src.trim()
    ? `This rewrite doesn't return ${p.name}'s outputs (${names}). It is probably left over from another program. Load the matching .js file, or start from a template.`
    : `No rewrite yet. Load a .js file, or start from a template that returns ${names}.`;
  box.hidden = false;
}

/** A starter rewrite with the right input and output names for the loaded program. */
function portTemplate() {
  const p = state.program;
  if (!p) return '';
  const inputs = p.accepts.map((js) => `//   input.${js}  (${p.fields[js].cobol}, ${p.fields[js].pic.kind === 'num' ? 'number' : 'text'})`).join('\n');
  const outputs = p.outputs.map((js) => `    ${js}: 0, // ${p.fields[js].cobol}`).join('\n');
  return `// Rewrite of ${p.name}. Replace the zeros with your logic.\n// Inputs:\n${inputs}\nfunction port(input) {\n  return {\n${outputs}\n  };\n}\n`;
}

/** @param {'port' | 'raised'} which */
function selectTab(which) {
  $('tab-port').setAttribute('aria-selected', String(which === 'port'));
  $('tab-raised').setAttribute('aria-selected', String(which === 'raised'));
  $('pane-port').hidden = which !== 'port';
  $('pane-raised').hidden = which !== 'raised';
}

/** @param {string} name @param {string} text @param {string} type */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** @param {HTMLInputElement} input @param {(text: string, name: string) => void} use */
function loadFile(input, use) {
  const file = input.files?.[0];
  if (!file) return;
  file.text().then((text) => use(text, file.name)).catch((e) => showError(`Could not read ${file.name}: ${String(e)}`));
  input.value = '';
}

function downloadMigrationBundle() {
  const bundle = {
    format: 'necromancer-migration-bundle-v1',
    createdAt: new Date().toISOString(),
    program: state.program?.name ?? null,
    warning: 'Prototype evidence for a documented COBOL subset; not formal verification or a production compiler.',
    sourceCobol: cobolEl.value,
    portUnderTest: portEl.value,
    generatedPort: raisedEl.value,
    recoveredRequirements: state.spec,
    latestAudit: state.lastReport ? {
      cases: state.lastReport.cases,
      seed: state.lastReport.seed,
      mismatches: state.lastReport.mismatches,
      coverage: state.lastReport.coverage,
      ghosts: state.lastReport.ghosts,
    } : null,
  };
  download(`${(state.program?.name ?? 'program').toLowerCase()}-migration-bundle.json`, JSON.stringify(bundle, null, 2), 'application/json');
}

const KIND_TITLES = /** @type {Record<string, string>} */ ({
  'last-digit': 'Off by one in the last digit',
  overflow: 'COBOL dropped the leading digits',
  sign: 'COBOL dropped the minus sign',
  'abend-cobol': 'The old program crashes or hangs',
  'abend-port': 'The port throws',
  missing: 'The port forgot an output',
  other: 'A different answer',
});

/** @param {'port' | 'raised'} [target] which JavaScript to test; defaults to the user's rewrite */
function holdSeance(target = 'port') {
  if (!state.program) return;
  state.testTarget = target;
  if (state.worker) state.worker.terminate();
  const btn = /** @type {HTMLButtonElement} */ ($('btn-seance'));
  const progress = $('progress');
  btn.disabled = true;
  btn.textContent = 'Comparing…';
  document.body.classList.add('is-auditing');
  const cases = Number(/** @type {HTMLSelectElement} */ ($('cases')).value);
  const seed = Number(/** @type {HTMLInputElement} */ ($('seed')).value) || 1;
  // The single-file build provides a blob URL for an inlined worker.
  const inlined = /** @type {any} */ (globalThis).NECROMANCER_WORKER_URL;
  const worker = inlined ? new Worker(inlined) : new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  state.worker = worker;
  const port = target === 'raised' ? raisedEl.value : portEl.value;
  const finish = () => {
    clearTimeout(timer);
    worker.terminate();
    state.worker = null;
    btn.disabled = false;
    btn.textContent = 'Run full comparison';
    document.body.classList.remove('is-auditing');
  };
  const timer = setTimeout(() => {
    finish();
    progress.textContent = 'Stopped after 60 seconds. The port may contain an infinite loop.';
  }, 60000);
  worker.onmessage = (ev) => {
    const msg = ev.data;
    if (msg.type === 'progress') progress.textContent = `${msg.done.toLocaleString('en-US')} of ${msg.total.toLocaleString('en-US')} inputs…`;
    else if (msg.type === 'error') { finish(); progress.textContent = ''; showError(msg.message); }
    else if (msg.type === 'done') { finish(); progress.textContent = `Seed ${msg.report.seed}, ${msg.report.ms.toLocaleString('en-US')} ms.`; showReport(msg.report, msg.labels); }
  };
  worker.onerror = (ev) => { finish(); showError(ev.message || 'The séance worker failed to start.'); };
  worker.postMessage({ cobol: cobolEl.value, port, cases, seed });
}

/** @param {string} message */
function showError(message) {
  $('results').hidden = false;
  $('verdict').className = 'verdict haunted';
  $('verdict').innerHTML = `<div><h3>The séance failed</h3><p>${esc(message)}</p></div>`;
  $('coverage').replaceChildren();
  $('ghosts').replaceChildren();
}

/** Download a reviewable Markdown record of the latest audit. */
function downloadAuditReport() {
  const r = state.lastReport;
  if (!r) return;
  const lines = [
    '# Necromancer differential audit',
    '',
    `- Program: ${state.program?.name ?? 'unknown'}`,
    `- Cases: ${r.cases.toLocaleString('en-US')}`,
    `- Seed: ${r.seed}`,
    `- Disagreements: ${r.mismatches.toLocaleString('en-US')}`,
    `- Branches exercised: ${r.coverage.hit}/${r.coverage.total}`,
    `- Runtime: ${r.ms.toLocaleString('en-US')} ms`,
    '',
    '> This is test evidence, not a formal proof of equivalence.',
    '',
  ];
  r.ghosts.forEach((g, i) => {
    const d0 = g.shrunk.diffs[0] ?? g.example.diffs[0];
    lines.push(`## Ghost ${i + 1}: ${KIND_TITLES[d0?.kind] ?? 'Different answer'}`, '', `${g.count.toLocaleString('en-US')} generated inputs showed this root cause.`, '', `**Smallest input:** ${Object.entries(g.shrunk.input).map(([k, v]) => `${state.lastLabels[k] ?? k} = ${JSON.stringify(v)}`).join(', ')}`, '', d0?.why ?? '', '', '| Field | COBOL | Port |', '|---|---:|---:|');
    for (const d of g.shrunk.diffs) lines.push(`| ${d.cobolName} | ${d.cobol} | ${d.port} |`);
    lines.push('');
  });
  if (r.coverage.missed.length) {
    lines.push('## Branches not exercised', '', ...r.coverage.missed.map((m) => `- Line ${m.line}: ${m.label}`), '');
  }
  download(`${(state.program?.name ?? 'program').toLowerCase()}-audit.md`, lines.join('\n'), 'text/markdown');
}

/** @param {any} r @param {Record<string, string>} labels */
function showReport(r, labels) {
  state.lastReport = r;
  state.lastLabels = labels;
  $('results').hidden = false;
  const fmt = (/** @type {number} */ n) => n.toLocaleString('en-US');
  const verdict = $('verdict');
  const testedRaised = state.testTarget === 'raised';
  if (r.mismatches === 0) {
    verdict.className = 'verdict rest';
    verdict.innerHTML = `<div class="big-num">0</div><div><span class="result-theme">Laid to rest</span><h3>No changed answers found in this run</h3><p>The replacement matched the old program on all ${fmt(r.cases)} generated inputs.${testedRaised ? ' This is Necromancer\'s matching baseline: it keeps the modeled COBOL decimal rules and gives the team a safer starting point.' : ''} This is strong test evidence, not formal proof.</p></div><div class="verdict-actions"></div>`;
  } else {
    verdict.className = 'verdict haunted';
    verdict.innerHTML = `<div class="big-num">0</div><div><span class="result-theme">Haunted</span><h3>The rewrite changed the answer</h3><p>${fmt(r.mismatches)} of ${fmt(r.cases)} generated inputs produced different outputs. Necromancer grouped those failures into ${r.ghosts.length} root cause${r.ghosts.length === 1 ? '' : 's'} and reduced each to a small example.</p></div><div class="verdict-actions"></div>`;
    if (!testedRaised) {
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'btn';
      next.textContent = "Test matching baseline";
      next.addEventListener('click', () => { selectTab('raised'); holdSeance('raised'); });
      verdict.querySelector('.verdict-actions')?.appendChild(next);
    }
  }
  const bigNumber = /** @type {HTMLElement | null} */ (verdict.querySelector('.big-num'));
  if (bigNumber) animateNumber(bigNumber, r.mismatches, (n) => Math.round(n).toLocaleString('en-US'));
  const reportButton = document.createElement('button');
  reportButton.type = 'button';
  reportButton.className = 'btn quiet';
  reportButton.textContent = 'Download report';
  reportButton.addEventListener('click', downloadAuditReport);
  verdict.querySelector('.verdict-actions')?.appendChild(reportButton);
  const cov = r.coverage;
  const pct = cov.total ? Math.round((cov.hit / cov.total) * 100) : 100;
  $('coverage').innerHTML = `<div class="small"><b>Branches of the old program exercised:</b> ${cov.hit} of ${cov.total}</div><div class="bar"><div style="width:${reduceMotion ? pct : 0}%"></div></div>${cov.missed.length ? `<ul>${cov.missed.map((/** @type {any} */ m) => `<li>Never reached: ${esc(m.label)}</li>`).join('')}</ul>` : ''}`;
  if (!reduceMotion) requestAnimationFrame(() => { const fill = /** @type {HTMLElement | null} */ ($('coverage').querySelector('.bar > div')); if (fill) fill.style.width = `${pct}%`; });
  const box = $('ghosts');
  box.replaceChildren();
  r.ghosts.forEach((/** @type {any} */ g, /** @type {number} */ i) => {
    const d0 = g.shrunk.diffs[0] ?? g.example.diffs[0];
    const card = document.createElement('article');
    card.className = 'ghost';
    card.style.setProperty('--reveal-delay', `${i * 90}ms`);
    const inputs = Object.entries(g.shrunk.input).map(([k, v]) => `${labels[k] ?? k} = ${JSON.stringify(v)}`).join(', ');
    const rows = g.shrunk.diffs.map((/** @type {any} */ d) => `<tr><td>${esc(d.cobolName)}</td><td class="cob">${esc(d.cobol)}</td><td class="prt">${esc(d.port)}</td></tr>`).join('');
    card.innerHTML = `
      <div class="ghost-head"><h4><span>Difference ${i + 1}</span>${esc(KIND_TITLES[d0?.kind] ?? 'A different answer')}</h4><span class="count">0 failing inputs</span></div>
      <p>${esc(d0?.why ?? '')}</p>
      <div class="inputs">${esc(inputs)}</div>
      <table><thead><tr><th>Field</th><th>COBOL says</th><th>Port says</th></tr></thead><tbody>${rows}</tbody></table>`;
    box.appendChild(card);
    const count = /** @type {HTMLElement | null} */ (card.querySelector('.count'));
    if (count) animateNumber(count, g.count, (n) => `${Math.round(n).toLocaleString('en-US')} failing input${Math.round(n) === 1 ? '' : 's'}`, 600 + i * 100);
  });
  $('results').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
}

/** Set up and run the hands-on payroll comparison. */
function runPayrollCase() {
  const sample = SAMPLES.find((s) => s.id === 'payroll');
  if (!sample) return;
  if (!state.caseProgram || !state.caseRunner || !state.casePort) {
    state.caseProgram = parseProgram(sample.cobol);
    state.caseRunner = makeRunner(state.caseProgram);
    state.casePort = compilePort(sample.port);
  }
  const raw = {
    hoursWorked: Number(/** @type {HTMLInputElement} */ ($('case-hours')).value || 0).toFixed(2),
    hourlyRate: Number(/** @type {HTMLInputElement} */ ($('case-rate')).value || 0).toFixed(2),
    unionMember: /** @type {HTMLSelectElement} */ ($('case-union')).value,
  };
  const oldResult = state.caseRunner(raw);
  let modern;
  try {
    modern = state.casePort(toPortInput(state.caseProgram, raw));
  } catch (e) {
    modern = { error: e instanceof Error ? e.message : String(e) };
  }
  const fields = [
    ['Gross pay', 'grossPay'],
    ['Tax', 'taxAmount'],
    ['Net pay', 'netPay'],
  ];
  const oldRows = fields.map(([label, key]) => `<div><span>${label}</span><strong>$${esc(oldResult.outputs[key] ?? '—')}</strong></div>`).join('');
  const newRows = fields.map(([label, key]) => {
    const value = modern[key];
    const shown = typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : value ?? '—';
    return `<div><span>${label}</span><strong>$${esc(String(shown))}</strong></div>`;
  }).join('');
  $('case-old').innerHTML = oldRows;
  $('case-new').innerHTML = newRows;
  const same = fields.every(([, key]) => Number(oldResult.outputs[key]) === Number(modern[key]));
  const verdict = $('case-verdict');
  verdict.className = `case-verdict ${same ? 'same' : 'different'}`;
  verdict.innerHTML = same
    ? '<strong>Same answer</strong><span>This case passes. One passing case is not proof.</span>'
    : '<strong>Different answer</strong><span>The rewrite changed observable behavior.</span>';
  $('case-result').classList.toggle('is-different', !same);
  animateUpdate($('case-result'));
}

/** @param {'normal' | 'cent' | 'overflow'} name */
function setCase(name) {
  const values = {
    normal: ['45.00', '20.00', 'Y'],
    cent: ['0.90', '0.01', 'N'],
    overflow: ['400.00', '800.00', 'N'],
  }[name];
  if (!values) return;
  /** @type {HTMLInputElement} */ ($('case-hours')).value = values[0];
  /** @type {HTMLInputElement} */ ($('case-rate')).value = values[1];
  /** @type {HTMLSelectElement} */ ($('case-union')).value = values[2];
  runPayrollCase();
}

function openWorkbench() {
  const workbench = /** @type {HTMLDetailsElement} */ ($('workbench'));
  workbench.open = true;
  workbench.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  setTimeout(() => cobolEl.focus({ preventScroll: true }), 450);
}

function boot() {
  let t = 0;
  cobolEl.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(analyse, 250); });
  $('tab-port').addEventListener('click', () => selectTab('port'));
  $('tab-raised').addEventListener('click', () => selectTab('raised'));
  $('btn-use-raised').addEventListener('click', () => { selectTab('raised'); holdSeance('raised'); });
  $('cobol-file').addEventListener('change', () => loadFile(/** @type {HTMLInputElement} */ ($('cobol-file')), (text) => { cobolEl.value = text; state.sample = ''; renderSamples(); selectTab('port'); $('results').hidden = true; analyse(); }));
  $('port-file').addEventListener('change', () => loadFile(/** @type {HTMLInputElement} */ ($('port-file')), (text) => { portEl.value = text; selectTab('port'); $('results').hidden = true; checkPortMatches(); }));
  portEl.addEventListener('input', checkPortMatches);
  $('btn-port-template').addEventListener('click', () => { portEl.value = portTemplate(); checkPortMatches(); portEl.focus(); });
  $('btn-custom-case').addEventListener('click', runCustomCase);
  $('btn-bundle').addEventListener('click', downloadMigrationBundle);
  $('btn-download-raised').addEventListener('click', () => download(`${(state.program?.name ?? 'program').toLowerCase()}.js`, raisedEl.value, 'text/javascript'));
  $('btn-download-spec').addEventListener('click', () => download('requirements.md', state.spec, 'text/markdown'));
  $('btn-copy-spec').addEventListener('click', async () => {
    const b = $('btn-copy-spec');
    try { await navigator.clipboard.writeText(state.spec); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1500);
  });
  // Always test the user's rewrite here, whichever editor tab is open.
  $('btn-seance').addEventListener('click', () => { selectTab('port'); holdSeance('port'); });
  $('btn-hero').addEventListener('click', () => { loadSample('payroll'); holdSeance('port'); });
  $('btn-jump-lab').addEventListener('click', () => $('case-lab').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  for (const id of ['btn-open-workbench', 'btn-top-workbench']) $(id).addEventListener('click', openWorkbench);
  $('btn-run-case').addEventListener('click', runPayrollCase);
  for (const button of document.querySelectorAll('[data-case]')) {
    button.addEventListener('click', () => setCase(/** @type {'normal' | 'cent' | 'overflow'} */ (/** @type {HTMLElement} */ (button).dataset.case)));
  }
  for (const id of ['case-hours', 'case-rate', 'case-union']) $(id).addEventListener('change', runPayrollCase);
  loadSample(SAMPLES[0].id);
  runPayrollCase();
}

boot();
