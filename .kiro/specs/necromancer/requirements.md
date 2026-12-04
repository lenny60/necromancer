# Requirements: Necromancer

## Introduction
Necromancer helps teams move COBOL programs to modern code without changing what they do by accident. It interprets a COBOL subset exactly, recovers a spec, generates a faithful port, and differential-tests any port against the original.

## Glossary
- **Port**: a JavaScript function `port(input)` meant to replace the COBOL program.
- **Séance**: one differential test run over generated inputs.
- **Ghost**: a group of disagreements with the same first failing output and kind.
- **Raised port**: the port Necromancer generates.

## Requirement 1: Read COBOL
**User story:** As a developer who doesn't read COBOL, I want to paste a program and know immediately whether it's understood.
1. WHEN the user pastes COBOL THE SYSTEM SHALL parse it within 250 ms of the last keystroke and show its name, inputs, outputs and branch count.
2. WHEN the program uses an unsupported feature THE SYSTEM SHALL show the line number and the feature name, and SHALL NOT run a séance.
3. THE SYSTEM SHALL treat ACCEPTed fields as inputs and DISPLAYed fields as outputs.

## Requirement 2: Exact execution
1. THE SYSTEM SHALL execute arithmetic with exact decimals and the PIC rules in `.kiro/steering/cobol-semantics.md`.
2. WHEN a run exceeds the step limit THE SYSTEM SHALL report it as a LOOP abend instead of hanging.
3. WHEN non-numeric data is used as a number THE SYSTEM SHALL report abend S0C7.

## Requirement 3: Recovered spec
**User story:** As a tech lead, I want the program's behavior written down so the rewrite has acceptance criteria.
1. THE SYSTEM SHALL generate a Kiro `requirements.md` with one requirement per paragraph in EARS form.
2. THE SYSTEM SHALL list, for every field that receives arithmetic, its truncation, rounding, overflow and sign behavior.
3. THE SYSTEM SHALL state the division-precision assumption.

## Requirement 4: Raised port
1. THE SYSTEM SHALL generate standalone JavaScript defining `port(input)` with no dependencies.
2. THE SYSTEM SHALL produce the same outputs as the interpreter for every input (checked by property test P1).
3. THE SYSTEM SHALL annotate each generated statement with its original COBOL line.

## Requirement 5: Séance
**User story:** As a developer with a rewrite, I want to know every way it differs from the original.
1. THE SYSTEM SHALL generate inputs that fit each input field's PIC, including zero, the maximum, the smallest step, and every numeric literal in the program plus and minus one step.
2. THE SYSTEM SHALL compare outputs at the COBOL field's decimal places.
3. THE SYSTEM SHALL group disagreements into ghosts by the first output that differs and the kind of difference.
4. THE SYSTEM SHALL shrink each ghost's example to a simpler input that still shows the same ghost.
5. THE SYSTEM SHALL explain each ghost in plain English (truncation vs rounding, overflow, sign, crash, missing output).
6. THE SYSTEM SHALL report how many of the program's branches the inputs exercised and list any it missed.
7. THE SYSTEM SHALL run in a Web Worker and stop after 60 seconds so a looping port can't freeze the page.
8. THE SYSTEM SHALL make runs reproducible from a seed.
9. WHEN an audit finishes THE SYSTEM SHALL let the user download a Markdown report containing the run parameters, coverage, smallest failing inputs, explanations and output differences.
10. THE SYSTEM SHALL let the user load `.cbl` and `.js` files from disk, run one custom case against the original and rewrite, and download a migration bundle containing both sources, the generated port and the recovered requirements.

## Requirement 6: Privacy
1. THE SYSTEM SHALL run entirely in the browser with no network requests.
