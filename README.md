# Necromancer

**Raise legacy COBOL from the dead, and prove the new code still tells the truth.**

Paste a COBOL program. Necromancer recovers its spec, raises a faithful JavaScript port, and holds a **séance**: thousands of generated inputs go through the original and through any rewrite, and every disagreement appears as a ghost, shrunk to the simplest input with a plain-English reason.

Built for **Kiroween 2026** (Resurrection category) with Kiro.

- **Live app:** https://lenny60.github.io/necromancer/
- **Offline single file:** https://lenny60.github.io/necromancer/necromancer-offline.html
- **Demo video:** _add YouTube link_

## The problem
Banks, insurers and governments still run large amounts of COBOL, and the people who wrote it are retiring. Teams rewrite it, often with AI help now. The rewrite reads well and passes spot checks, and then the totals are off by a cent in production. The cause is usually behavior nobody wrote down because it lives in the PIC clauses, not the logic:
- results **cut** to 2 decimals instead of rounded
- `ROUNDED` on exact decimals, which a float-based port can't reproduce
- fields that **silently drop leading digits** when a value is too big
- unsigned fields that **drop the minus sign**
- a `PIC 999` loop counter that **wraps to 000 and never ends**

## What it does
1. **The crypt.** Paste COBOL. It parses as you type, and anything unsupported is reported with its line number.
2. **The bones.** You get a Kiro `requirements.md` in EARS form: one requirement per paragraph, plus a section called "Decimal behavior a rewrite must keep" that lists every truncation, rounding, overflow and sign rule. Download it into your rewrite's `.kiro/specs/`.
3. **The raised port.** You get standalone JavaScript that keeps COBOL's exact decimal semantics, with each statement annotated with its COBOL line. It's a safe first step before refactoring.
4. **The séance.** Paste your team's or an AI's port and run it against the original on 500 to 10,000 inputs:
   - Inputs respect each field's PIC and include zero, the maximum, the smallest step, and every number in the program ± one step.
   - Outputs are compared at the COBOL field's decimal places, so float noise alone doesn't count.
   - Disagreements are grouped into ghosts, shrunk, and explained.
   - Branch coverage shows which IF, EVALUATE and loop paths of the old program the inputs reached.
   - Runs are reproducible from a seed, and execution happens in a Web Worker with a timeout.

### Try it in 30 seconds
Open the app, keep `PAYROLL.CBL`, and click **Hold the séance**. The AI-style port disagrees on 947 of 2,000 inputs (seed 1), in two ways:
- **Truncation:** COBOL cuts gross pay to the cent (0.90 h × 0.01 = 0.00); the port rounds to 0.01.
- **Overflow:** `GROSS-PAY PIC 9(5)V99` turns 464,000.00 into 64,000.00; the port keeps 464,000.00.

`SHIPRATE.CBL` adds a third kind: `ROUNDED` on exact decimals, which a float-based port can land on the wrong side of.

Then open **Necromancer's port** and click **Test this port**: 0 of 2,000 disagree.

`LOANCALC.CBL` shows the best ghost: at 999 months the COBOL loop never ends, because `MONTH-NO PIC 999` wraps from 999 to 000.

## Supported COBOL
Numeric `PIC S9(n)V9(n)` and text `PIC X(n)` fields with `VALUE`, level 88 conditions, `COMP`/`COMP-3` (storage ignored), `MOVE`, `ADD`, `SUBTRACT`, `MULTIPLY`, `DIVIDE`, `COMPUTE` with `ROUNDED` and `ON SIZE ERROR`, `IF`/`ELSE`, `EVALUATE` (TRUE or a subject, THRU, OTHER), `PERFORM` (paragraph, THRU, TIMES, UNTIL, VARYING, inline), `ACCEPT` (inputs), `DISPLAY` (outputs), `INITIALIZE`, `STOP RUN`.

Not supported yet, and reported as errors: `GO TO`, file I/O, `OCCURS`, `REDEFINES`, `STRING`/`UNSTRING`/`INSPECT`, `CALL`, edited PICs. The semantic choices are listed in [`.kiro/steering/cobol-semantics.md`](.kiro/steering/cobol-semantics.md), including where real compilers differ.

## Run it
```bash
git clone https://github.com/lenny60/necromancer.git
cd necromancer
python3 -m http.server 8080      # any static server; open http://localhost:8080
npm test                         # Node 20+, nothing to install
node scripts/bundle.mjs          # dist/necromancer.html, runs from disk
```

## How Kiro was used
Built in **Kiro Web**, spec first. Everything is committed in [`.kiro/`](.kiro).

**Spec** ([`.kiro/specs/necromancer/`](.kiro/specs/necromancer))
- 6 EARS requirements.
- A design with 5 numbered correctness properties, each linked to a requirement.
- Tasks linked to both.

The key design decision came from the spec: the interpreter and the generated port **share one runtime**. The transpiler embeds `runtime.js` with `Function#toString`, which makes the raised port faithful by construction. That split also let the tests check control-flow translation (P1) separately from decimal arithmetic (P2, P3).

**Property-based testing** ([`test/pbt.js`](test/pbt.js), a zero-dependency seeded harness with shrinking)
- P1: the raised port agrees with the interpreter for every sample and random seeds.
- P2: storing into any PIC stays in range and never rounds without ROUNDED.
- P3: decimal arithmetic is exact.
- P4: generated inputs fit their PICs.
- P5: shrinking keeps the failure and never adds digits.

The product itself is property-based testing pointed at legacy code: the séance is a differential property test with PIC-aware generators and shrinking.

**What testing changed during the build**
- The first séance reported one overflow bug as three separate "ghosts", because later outputs inherited the first error. Grouping now uses the first failing output.
- Float noise (`95.24999999999999`) was flagged as a difference. Comparison now happens at the COBOL field's scale, with the raw value still shown.
- The loan sample surfaced a real legacy bug we hadn't planned: `PIC 999` loop counters wrap, so 999-month loans hang. It became the demo's best moment, and the reason the step limit exists.

**Steering** ([`.kiro/steering/`](.kiro/steering))
- `product.md` and `tech.md` are always included. They hold rules such as "never decide which side is the bug" and "never use floats for COBOL values".
- `cobol-semantics.md` loads only for COBOL core and test files. It is the single table of truncation, rounding, overflow and loop rules that the interpreter, runtime and spec generator must agree on, and it lists where compilers differ.

**Hooks** ([`.kiro/hooks/necromancer.json`](.kiro/hooks/necromancer.json))
- **Stop:** runs the tests and the submission checks. A failure makes the agent keep working.
- **PreToolUse:** blocks adding `.kiro` to `.gitignore`.
- **PostFileSave:** re-runs the tests when the COBOL core changes. A second hook asks the agent to update the semantics steering file whenever `runtime.js` changes.

**Custom agent** ([`.kiro/agents/cobol-elder.md`](.kiro/agents/cobol-elder.md)). A read-only reviewer playing a 30-year mainframe programmer. It compares each semantic choice with IBM Enterprise COBOL and GnuCOBOL, writes a small COBOL program to demonstrate it, and runs it through Necromancer.

**Powers.** The Playwright Power drove a real browser to run the séance end to end and screenshot the results during the build.

**Constraint that shaped it.** The Kiro Web sandbox had no package registry and no COBOL compiler, so the reference implementation is an exact interpreter for a documented subset. It has no dependencies and runs in any browser.

## Credits and disclosure
All code was written during the Kiroween 2026 submission period. It uses no third-party libraries. The sample programs are original and written for this project. The test harness `test/pbt.js` was written earlier in the same submission period for the author's other entry, Gearwork. MIT licensed.
