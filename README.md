# Necromancer

**Raise legacy COBOL from the dead, and prove the new code still tells the truth.**

Paste a COBOL program. Necromancer recovers its spec, raises a faithful JavaScript port, and holds a **séance**: thousands of generated inputs go through the original and through any rewrite, and every disagreement appears as a ghost, shrunk to the simplest input with a plain-English reason.

Built for **Kiroween 2026** (Resurrection category) with Kiro.

- **Live app:** https://lenny60.github.io/necromancer/
- **Offline single file:** https://lenny60.github.io/necromancer/necromancer-offline.html
- **Demo video:** _add YouTube link_

![Necromancer explains its purpose before showing any code](docs/images/hero.png)

## Why this matters
This is an established modernization risk, not a made-up hackathon problem. [IBM's migration guidance](https://www.ibm.com/docs/en/cobol-zos/6.4?topic=6-changes-enterprise-cobol-5) recommends regression testing because programs can produce different results after compiler migration. [AWS Transform for mainframe](https://aws.amazon.com/blogs/migration-and-modernization/accelerating-mainframe-modernization-testing-with-aws-transform/) now includes automated functional testing, and published work on [automated validation of COBOL transformations](https://arxiv.org/abs/2506.10999) treats semantic equivalence as a separate problem from translating the syntax.

Necromancer does not claim to replace those enterprise systems. Its contribution is a small, inspectable combination aimed at developers and modernization workshops:
- it runs locally in a browser, with no account or upload;
- its generators come from COBOL PIC clauses and program constants;
- it shrinks each failure to a small counterexample and explains the semantic cause;
- it turns the recovered behavior into a Kiro-ready EARS requirements file.

_Content from the linked sources was rephrased for compliance with licensing restrictions._

## The problem
Banks, insurers and governments still run large amounts of COBOL, and the people who wrote it are retiring. Teams rewrite it, often with AI help now. The rewrite reads well and passes spot checks, and then the totals are off by a cent in production. The cause is usually behavior nobody wrote down because it lives in the PIC clauses, not the logic:
- results **cut** to 2 decimals instead of rounded
- `ROUNDED` on exact decimals, which a float-based port can't reproduce
- fields that **silently drop leading digits** when a value is too big
- unsigned fields that **drop the minus sign**
- a `PIC 999` loop counter that **wraps to 000 and never ends**

## What it does
1. **The hands-on demo.** Enter hours, rate and union status and compare the original and rewrite immediately. This is only onboarding; **Paste your own COBOL** opens the full workbench.
2. **The crypt.** Paste your COBOL source. It parses as you type, and unsupported syntax is reported with a line number.
3. **The bones.** Download a Kiro `requirements.md` in EARS form: one requirement per paragraph, plus the decimal behavior a rewrite must keep.
4. **The raised port.** Generate standalone JavaScript that keeps COBOL's exact decimal semantics, with each statement annotated with its COBOL line.
5. **The audit.** Paste your team's or an AI's port and run it against the original on 500 to 10,000 inputs:
   - Load `.cbl` and `.js` files directly or paste them.
   - Inspect the recovered input/output/paragraph/branch program map.
   - Run one dynamically generated custom case before the larger audit.
   - Download a migration bundle containing both sources, the generated port, recovered requirements and latest audit evidence.
   - Inputs respect each field's PIC and include zero, the maximum, the smallest step, and every number in the program ± one step.
   - Outputs are compared at the COBOL field's decimal places, so float noise alone doesn't count.
   - Disagreements are grouped into ghosts, shrunk, and explained.
   - Branch coverage shows which IF, EVALUATE and loop paths of the old program the inputs reached.
   - Runs are reproducible from a seed, and execution happens in a Web Worker with a timeout.

### Try it in 30 seconds
1. Change the numbers in **Can one test prove a rewrite is safe?** The ordinary paycheck passes; the one-cent and overflow presets expose different behavior immediately.
2. Click **See it catch two bugs**. Necromancer runs 2,000 cases and finds 947 changed answers (seed 1), grouped into two root causes:
   - **Truncation:** COBOL cuts gross pay to the cent (0.90 h × 0.01 = 0.00); the port rounds to 0.01.
   - **Overflow:** `GROSS-PAY PIC 9(5)V99` turns 464,000.00 into 64,000.00; the port keeps 464,000.00.
3. Click **Test matching baseline**. Necromancer's generated baseline has 0 changed answers on those 2,000 inputs.
4. Open the migration workbench to paste your own COBOL and JavaScript rewrite.

![The differential audit groups 947 disagreements into two explained root causes](docs/images/audit-results.png)

`SHIPRATE.CBL` adds a third kind: `ROUNDED` on exact decimals, which a float-based port can land on the wrong side of.

`LOANCALC.CBL` shows the best ghost: at 999 months the COBOL loop never ends, because `MONTH-NO PIC 999` wraps from 999 to 000.

## Supported COBOL

Five downloadable COBOL/JavaScript demo pairs are available in [`examples/`](examples/README.md): discount, shipping, overtime, inventory, and tax calculations. Each pair is parsed and audited by the real engine and intentionally exposes a different migration trap.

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
Only **Kiro Web** was used: one long session in Vibe mode, where I described what I wanted and Kiro wrote and tested the code and pushed it to GitHub. The Kiro configuration it produced is committed in [`.kiro/`](.kiro).

**Spec** ([`.kiro/specs/necromancer/`](.kiro/specs/necromancer)): 6 EARS requirements, a design with 5 numbered correctness properties, and tasks linked to both. Here the code came first. The spec was written after the first working version, to record the design and turn "the generated port is faithful" into testable properties. My other Kiroween project from the same session, Gearwork, went spec first, and the property tests taken from its design caught two mistakes in the design itself.

The key design choice: the interpreter and the generated port share one runtime. The transpiler embeds `runtime.js` with `Function#toString`, so the generated port is faithful by construction, and the tests can check control-flow translation (P1) separately from decimal arithmetic (P2, P3).

**Property-based testing** ([`test/pbt.js`](test/pbt.js), a zero-dependency seeded harness with shrinking)
- P1: the generated port agrees with the interpreter on every sample, for random seeds.
- P2: storing into any PIC stays in range and never rounds without ROUNDED.
- P3: decimal arithmetic is exact.
- P4: generated inputs fit their PICs.
- P5: shrinking keeps the failure and never adds digits.

All five passed on their first run, so in this project they guard against regressions rather than having caught bugs. The product itself is property-based testing pointed at legacy code: the séance is a differential test with PIC-aware generators and shrinking.

**What testing and review changed during the build**
- **Running the samples by hand:** the loan program never finished at 999 months, because its `PIC 999` counter wraps from 999 to 000. That wasn't planned, and it became a demo case. A 1,000-input loan séance then took about 15 seconds, so each séance run now stops after 20,000 steps and is reported as a hang.
- **Checking the séance in a real browser:** one overflow bug showed up as three separate ghosts, because later outputs inherited the first error. Ghosts are now grouped by the first output that goes wrong.
- **Reading the generated spec:** it said "keep only its last 0 whole-number digits" for fields with no whole-number part, and it listed fields that are only MOVEd to as if they received arithmetic. Both were fixed.

**Steering** ([`.kiro/steering/`](.kiro/steering)): `product.md` and `tech.md` (always included) hold rules such as "never decide which side is the bug" and "never use floats for COBOL values". `cobol-semantics.md` (included for COBOL core and test files) is the one table of truncation, rounding, overflow and loop rules that the interpreter, runtime and spec generator follow, including where compilers differ.

**Hooks** ([`.kiro/hooks/necromancer.json`](.kiro/hooks/necromancer.json)): a Stop hook that runs the tests and the submission checks, a PreToolUse guard that blocks adding `.kiro` to `.gitignore`, and two PostFileSave hooks for the COBOL core.

**Custom agent** ([`.kiro/agents/cobol-elder.md`](.kiro/agents/cobol-elder.md)): a read-only reviewer that compares each semantic choice with IBM Enterprise COBOL and GnuCOBOL.

**What didn't run:** the session's workspace was the folder above this repo, so Kiro didn't load this repo's steering, hooks or custom agent during the build. Kiro wrote them for future sessions on the repo and ran the same test script by hand instead. The cobol-elder agent hasn't been run yet.

**Sub-agent and Powers:** Kiro's documentation agent confirmed the current file formats for hooks, custom agents, steering and specs, so the `.kiro` folder is valid for the IDE, the CLI and Web. The Playwright Power (MCP) drove a real browser to run the séance end to end and take screenshots.

**Constraint that shaped it:** the sandbox was set to repository-only network access, so there was no package registry and no COBOL compiler. That is why the reference implementation is an exact interpreter for a documented subset, with no dependencies.

## Credits and disclosure
All code was written during the Kiroween 2026 submission period. It uses no third-party libraries. The sample programs are original and written for this project. The test harness `test/pbt.js` was written earlier in the same submission period for the author's other Kiroween project, Gearwork. MIT licensed.
