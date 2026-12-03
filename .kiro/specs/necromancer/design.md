# Design: Necromancer

## Architecture
```
src/cobol/parser.js     tokenizer + recursive-descent parser -> Program AST
src/cobol/runtime.js    makeRuntime (exact decimals) + makeMachine (working storage, MOVE, compare, DISPLAY)
src/cobol/interp.js     AST walker over the machine; records branch hits
src/cobol/transpile.js  AST -> standalone JS that embeds runtime.js via Function#toString
src/cobol/spec.js       AST -> EARS requirements.md
src/cobol/check.js      input generation, comparison, grouping, shrinking, explanations
src/ui/app.js           page; src/ui/worker.js runs check.js off the main thread
```
The interpreter and the generated port share `runtime.js`. That makes the raised port faithful by construction, and lets the séance test the transpiler's control flow (property P1) separately from arithmetic (P2, P3).

## Key decisions
- **Interpreter, not a COBOL compiler.** The browser can't run GnuCOBOL and the Kiro Web sandbox can't install it, so the reference implementation is an exact interpreter for a documented subset.
- **Fail loudly.** Unsupported syntax throws with a line number rather than being skipped.
- **Compare at the COBOL scale.** A port's float noise (`95.24999999999999`) rounds to the field's decimals before comparing, so only real differences count. The raw value is still shown.
- **Group by first failing output.** Later outputs usually inherit the first error; grouping by all of them split one root cause into several ghosts.

## Correctness properties
- **P1** (Req 4.2): for every sample and random seed, the raised port has zero mismatches against the interpreter.
- **P2** (Req 2.1): `fit` always returns a value within the PIC, unsigned results are non-negative, and without ROUNDED it equals truncation.
- **P3** (Req 2.1): decimal arithmetic is exact: format/parse round trip, commutativity, `a + b − b = a`.
- **P4** (Req 5.1): every generated input fits its PIC exactly.
- **P5** (Req 5.4): shrinking keeps the failure and never adds significant digits.

## Testing
Hand-checked results pin the samples (payroll overtime, 415.56515 truncating to 415.56, 9(5)V99 overflow, the PIC 999 loop). Each naive sample port must be haunted and every branch must be covered.
