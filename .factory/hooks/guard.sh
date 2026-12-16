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

case "/$rel/" in
  */../*) echo "Blocked by factory guard: use a plain path without '..' ('$rel')." >&2; exit 2 ;;
esac

# Roles with a write allowlist (factory.write_paths in their frontmatter; the agent
# workflow writes it next to this script) may only change paths under those prefixes.
allow_file="$(dirname "$0")/write_paths"
if [ -s "$allow_file" ]; then
  while IFS= read -r prefix; do
    [ -n "$prefix" ] && [[ "$rel" == "$prefix"* ]] && exit 0
  done < "$allow_file"
  echo "Blocked by factory guard: this role may only change files under: $(paste -sd ' ' "$allow_file"). '$rel' is outside them." >&2
  exit 2
fi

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
