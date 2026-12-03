#!/usr/bin/env bash
# PreToolUse hook: block shell commands that would put .kiro into .gitignore.
# Exit 2 blocks the tool call and tells the agent why.
payload="$(cat)"
if printf '%s' "$payload" | grep -Eq '\.kiro[^"]*>>?\s*\.gitignore|gitignore[^"]*\.kiro'; then
  echo "Blocked: .kiro must stay committed for the Kiroween submission." >&2
  exit 2
fi
exit 0
