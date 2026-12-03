---
inclusion: always
---

# Product: Necromancer

Banks, insurers and governments still run COBOL. Rewrites fail less from bad code than from unknown behavior: decimal truncation, silent overflow, unsigned fields, loops that wrap. Necromancer makes that behavior visible and testable.

Three outputs, in this order of importance:
1. **The séance**: run the original program and a modern port on thousands of generated inputs and show every disagreement, shrunk to the simplest input, with a plain-English reason.
2. **The bones**: a Kiro `requirements.md` in EARS form recovered from the code, including a "decimal behavior a rewrite must keep" section.
3. **The raised port**: generated JavaScript that keeps COBOL semantics exactly, as a safe first step before refactoring.

## Product rules
- Never claim a port is "correct". Say what was tested: number of inputs, seed, branch coverage.
- Never decide which side is the bug. Overflow and truncation differences are business decisions; say so.
- Unsupported COBOL must fail loudly with a line number. Silent partial support is the worst outcome.
- Everything runs in the browser. Source code never leaves the machine.
- Halloween theme: graveyard, ghosts, séance. Spooky words must map to real functions (ghost = a class of disagreement, laid to rest = zero mismatches).
