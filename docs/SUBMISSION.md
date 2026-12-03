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

Necromancer runs entirely in the browser and does three things:
1. **Recovers the spec.** It reads the COBOL and writes a Kiro `requirements.md` in EARS form. That includes a section called "Decimal behavior a rewrite must keep".
2. **Raises a faithful port.** It generates standalone JavaScript that keeps COBOL's exact decimal rules, with each statement annotated with its COBOL line.
3. **Holds a séance.** It runs the original and any rewrite on thousands of PIC-aware generated inputs and reports every disagreement. Each one is grouped, shrunk to the simplest input, explained in plain English, and shown with branch coverage of the old program.

On the bundled samples, the AI-style ports disagree with COBOL on up to half of the inputs. The generated port matched on every input tested.

**Who it's for:** teams modernizing COBOL, and anyone reviewing an AI-generated rewrite of legacy business logic.

## How Kiro was used
Paste the "How Kiro was used" section from the README.

## Video script (target 2:40)
| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Title and the intro banner | "Banks still run COBOL written decades ago. When teams rewrite it, often with AI, the new code looks right but quietly gives different numbers." |
| 0:20–0:40 | PAYROLL.CBL on the left, the AI port on the right | "Here's a 1979-style payroll program and an AI's JavaScript translation. It looks right." |
| 0:40–1:15 | Click "Check a 1979 payroll program"; Haunted; zoom into the ghost cards | "Two thousand inputs through both: 947 disagree. Ghost one: COBOL cuts pay to the cent, the port rounds. Ghost two: GROSS-PAY only holds five digits, so COBOL silently turns 464,000 into 64,000. Each ghost is shrunk to the simplest input and explained." |
| 1:15–1:30 | Coverage bar, 7 of 7 | "And every branch of the old program was exercised." |
| 1:30–1:50 | Click "Now test Necromancer's port"; Laid to rest | "Necromancer also generates its own port that keeps COBOL's exact decimal rules. Zero disagreements, so that's a safe starting point for a rewrite." |
| 1:50–2:15 | Click the LOANCALC.CBL gravestone, then Hold the séance; the hang ghost | "This one we didn't plan: at 999 months the loan program never finishes, because its month counter wraps from 999 back to zero." |
| 2:15–2:40 | The bones (recovered spec); the repo's .kiro folder | "It also writes down what the old program does as a Kiro requirements file, ready for the rewrite. All of it was built in Kiro Web." |

Use no copyrighted music.
