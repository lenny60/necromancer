---
inclusion: always
---

# Tech conventions

- Zero dependencies. Plain ES modules served as static files. Node 20+ built-in test runner.
- `src/cobol/` is pure: no DOM. Only `src/ui/` touches `document`; the séance runs in `src/ui/worker.js`.
- `makeRuntime()` and `makeMachine()` in `runtime.js` must stay self-contained (no imports, no outer variables). The transpiler embeds their source with `Function#toString`, so the interpreter and generated ports share one definition of COBOL arithmetic.
- Numbers are exact decimals `{ v: bigint, s: scale }`. Never use JavaScript floats for COBOL values.
- Parser errors are `CobolSyntaxError` with a line number and a sentence a non-COBOL developer understands.
- Run `npm test` before declaring a task done. The Stop hook enforces it.
