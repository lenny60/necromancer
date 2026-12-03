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

On the bundled samples, the AI-style ports disagree with COBOL on up to half of the inputs. The generated port matches on every one.

**Who it's for:** teams modernizing COBOL, and anyone reviewing an AI-generated rewrite of legacy business logic.

## How Kiro was used
Paste the "How Kiro was used" section from the README.

## Video script (target 2:40)
| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | Title, graveyard of sample programs | "Billions of dollars a day still run through COBOL. When we rewrite it, the bugs aren't in the logic. They're in rules nobody wrote down." |
| 0:20–0:45 | PAYROLL.CBL in the crypt; the AI port on the right | "Here's a 1979 payroll program and an AI's JavaScript translation. It looks right." |
| 0:45–1:20 | Click Hold the séance; Haunted, ghost cards | "Two thousand inputs through both. 947 disagree. Ghost one: COBOL cuts pay to the cent, the port rounds. Ghost two: GROSS-PAY only holds five digits, so COBOL silently turns 464,000 into 64,000. Every ghost is shrunk to the simplest input and explained." |
| 1:20–1:40 | Coverage bar 7 of 7 | "And we know every branch of the old program was exercised." |
| 1:40–2:00 | LOANCALC: COBOL crashes (LOOP) | "This one surprised us: at 999 months, the loan program never finishes, because its counter wraps from 999 to zero." |
| 2:00–2:20 | Necromancer's port tab, Test this port, Laid to rest | "Necromancer also raises a faithful port with exact decimals: zero ghosts. That's your safe starting point." |
| 2:20–2:40 | The bones: requirements.md; repo .kiro folder | "And it writes the spec, in Kiro's EARS format, ready for the rewrite. Built in Kiro Web with a spec, property tests, steering, hooks and a COBOL-elder review agent." |

Use no copyrighted music.
