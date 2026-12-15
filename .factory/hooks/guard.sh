#!/usr/bin/env bash
# PreToolUse guard for factory agents (Edit / Write / MultiEdit).
# Blocks edits to files agents must never change. Exit code 2 blocks the tool call and
# tells the agent why. Bash commands are not covered here; the agent workflow also checks
# the final diff after the run.
set -euo pipefail

input=$(cat)
path=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // ""')
[ -z "$path" ] && exit 0

# Make the path relative to the project root.
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
rel="${path#"$root"/}"

case "$rel" in
  .factory/notes/*) exit 0 ;;                         # agents write their handoff notes
  .github/*|.claude/*|.factory/*)
    echo "Blocked by factory guard: '$rel' is factory or workflow configuration. Agents never change it; note what you need under Open in the notes file instead." >&2
    exit 2 ;;
  package-lock.json|package.json)
    echo "Blocked by factory guard: '$rel' changes dependencies. Tickets don't add or upgrade dependencies; note it under Open instead." >&2
    exit 2 ;;
esac
exit 0
