#!/usr/bin/env bash
# Stop hook: tests, type checks and Kiroween submission rules.
# Exit 1 with a reason on stderr makes Kiro keep working on the problem.
set -uo pipefail
cd "$(dirname "$0")/../.."
fail() { echo "verify: $*" >&2; exit 1; }

npm test --silent >/tmp/necro-test.log 2>&1 || { tail -30 /tmp/necro-test.log >&2; fail "tests failed (see above)"; }
if command -v tsc >/dev/null 2>&1; then
  tsc -p jsconfig.json >/tmp/necro-tsc.log 2>&1 || { cat /tmp/necro-tsc.log >&2; fail "type check failed"; }
fi

# Submission rules (Kiroween 2026 official rules)
[ -f LICENSE ] || fail "LICENSE file missing (an open source license is required)"
grep -q "MIT License" LICENSE || fail "LICENSE is not the MIT license"
[ -d .kiro/specs ] && [ -d .kiro/steering ] && [ -d .kiro/hooks ] || fail ".kiro/specs, steering and hooks must exist at the repo root"
if [ -f .gitignore ] && grep -Eq '^\s*/?\.kiro' .gitignore; then fail ".kiro must not be in .gitignore"; fi
grep -q "Kiroween 2026" README.md || fail "README must mention Kiroween 2026"
grep -qi "## How Kiro was used" README.md || fail "README needs a 'How Kiro was used' section"
echo "verify: all checks passed"
