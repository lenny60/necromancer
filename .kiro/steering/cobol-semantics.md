---
inclusion: fileMatch
fileMatchPattern: ["src/cobol/**", "test/**", "src/samples.js"]
---

# COBOL semantics Necromancer models

These are the rules the interpreter, runtime and spec generator must agree on. Where compilers differ, the choice is written here and repeated in the generated spec as an assumption.

| Rule | Behavior |
|---|---|
| Storing into `PIC 9(n)V9(m)` without ROUNDED | Extra decimals are cut toward zero |
| ROUNDED | Half away from zero, on the exact decimal value |
| Result wider than the PIC | High-order digits are dropped silently (GnuCOBOL default, IBM `TRUNC(STD)`), unless ON SIZE ERROR is present |
| ON SIZE ERROR | Overflowing targets keep their old value; divide by zero is a size error |
| Unsigned receiving field | Stores the absolute value |
| MOVE | Never rounds; numeric to text moves the digits without sign or decimal point |
| Intermediate division | Keeps 18 decimal places beyond the operands (assumption) |
| Uninitialised numeric fields | Start at zero (GnuCOBOL default; real mainframes may hold garbage) |
| PERFORM VARYING | Test before; the counter wraps like any other field, so `PIC 999` counting past 999 loops forever |
| Non-numeric data used as a number | Abend S0C7 |

Out of scope (must raise `CobolSyntaxError`): GO TO, file I/O, OCCURS, REDEFINES, STRING/UNSTRING/INSPECT, CALL, edited PICs, ALSO, TEST AFTER, REMAINDER.
