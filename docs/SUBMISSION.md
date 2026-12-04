# Kiroween 2026 submission kit: Necromancer

Deadline: **Dec 4, 2026, 2:00 PM PT** (3:00 AM Dec 5 in Pakistan). No extensions.

| Field | Value |
|---|---|
| Category | Resurrection |
| Bonus prizes | Blog (if you publish), Social Blitz (if you post), Ghost of Kiroween Past (**only if you registered for Kiroween 2025**). Not Student. |
| App URL | https://lenny60.github.io/necromancer/ |
| Repo | https://github.com/lenny60/necromancer |
| Login | None |

## Tagline
Raise legacy COBOL from the dead, and prove the new code still tells the truth.

## Description
Banks, insurers and governments still run COBOL, and the people who wrote it are retiring. When teams rewrite it, often with AI help, the new code reads well and passes spot checks. Then totals come out a cent off in production, because the old behavior lived in PIC clauses nobody wrote down: truncation instead of rounding, silent overflow, unsigned fields, loop counters that wrap.

Necromancer runs entirely in the browser and does four things:
1. **Lets you probe one case.** Enter hours, rate and union status and compare the original and rewrite immediately.
2. **Recovers the spec.** It reads the COBOL and writes a Kiro `requirements.md` in EARS form. That includes a section called "Decimal behavior a rewrite must keep".
3. **Raises a faithful port.** It generates standalone JavaScript that keeps COBOL's exact decimal rules, with each statement annotated with its COBOL line.
4. **Runs a differential audit.** It runs the original and any rewrite on thousands of PIC-aware generated inputs and reports every disagreement. Each one is grouped, shrunk to the simplest input, explained in plain English, and shown with branch coverage of the old program.
5. **Packages the migration evidence.** It loads `.cbl` and `.js` files, maps inputs/outputs/paragraphs/branches, generates a one-case form for the pasted program, and downloads a bundle with both sources, generated port, requirements and audit evidence.

On the bundled samples, the AI-style ports disagree with COBOL on up to half of the inputs. The generated port matched on every input tested.

**Who it's for:** teams modernizing COBOL, and anyone reviewing an AI-generated rewrite of legacy business logic.

## How Kiro was used
Paste the "How Kiro was used" section from the README.

## Video script (target 2:40)
| Time | Show | Say |
|---|---|---|
| 0:00–0:18 | Hero and smallest failing case | "A rewrite can look right and still change the money. Necromancer checks whether modern code behaves like the COBOL it replaces." |
| 0:18–0:40 | Hands-on case: ordinary paycheck, then click one-cent ghost | "One ordinary paycheck passes. But at 90 cents of work, COBOL cuts the result to zero while the rewrite rounds to one cent. One passing example was never proof." |
| 0:40–1:10 | Click "See it catch two bugs"; show "The rewrite changed the answer" | "Now run two thousand PIC-aware inputs through both. 947 changed answers. Necromancer groups them into two root causes and shrinks each to the smallest input that proves it." |
| 1:10–1:30 | Zoom into Difference 1 and Difference 2 | "The first is truncation versus rounding. The second is silent overflow: a five-digit COBOL field turns 116,000 into 16,000. Necromancer explains the behavior without deciding which side the business wants." |
| 1:30–1:42 | Coverage bar | "All seven branches of the original program were exercised, and the seed makes this run reproducible." |
| 1:42–1:58 | Click "Test matching baseline"; show "No changed answers found" | "Its generated port keeps COBOL's exact decimal rules: zero disagreements in this run. That is a safe starting point, not a claim of formal proof." |
| 1:58–2:20 | Open migration workbench; show Load .cbl, program map, custom case and generated port | "Teams can load their own COBOL and JavaScript files. Necromancer maps the program, builds an input form from ACCEPT fields, and fails unsupported syntax with a line number instead of silently ignoring it." |
| 2:18–2:38 | Open Recovered requirements; show repo `.kiro` and tests | "Necromancer also recovers a Kiro-ready behavioral contract. I built it in Kiro Web, documented the finished design as a spec, and used five property tests; steering and hooks are committed for future sessions." |
| 2:38–2:48 | Return to hero / URL | "It is open source, runs locally in a browser, and never uploads the code." |

Use no copyrighted music.
