#!/usr/bin/env bash
# PreToolUse guard for factory agents (Edit / Write / MultiEdit / NotebookEdit / Bash).
# Blocks edits to files agents must never change, and any change at all by a subagent (a role's
# ad-hoc self-reviewer: it reports, the role fixes). Exit code 2 blocks the tool call and tells
# the agent why. The agent workflow also checks the final diff after the run.
set -euo pipefail

input=$(cat)
tool=$(printf '%s' "$input" | jq -r '.tool_name // ""')

# A subagent (agent_id is set only for subagent calls) never changes anything: no file edits,
# no git changes, no posting on GitHub. It inherits the role's permissions, so this is the
# only thing keeping a self-reviewer read-only.
if [ -n "$(printf '%s' "$input" | jq -r '.agent_id // ""')" ]; then
  who=$(printf '%s' "$input" | jq -r '.agent_type // "subagent"')
  case "$tool" in
    Edit|Write|MultiEdit|NotebookEdit)
      echo "Blocked by factory guard: a subagent ($who) never changes files. Report the finding; the role that started you fixes it." >&2
      exit 2 ;;
    Bash)
      cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // ""')
      if grep -Eq '(^|[;&|(`[:space:]])git[[:space:]]+(add|commit|push|merge|rebase|reset|checkout|switch|restore|rm|mv|tag|stash|cherry-pick|revert|am|apply|clean)([[:space:]]|$)|(^|[;&|(`[:space:]])gh[[:space:]]+(pr|issue|api|release|label|repo)([[:space:]]|$)' <<<"$cmd"; then
        echo "Blocked by factory guard: a subagent ($who) never changes git state or posts on GitHub. Report the finding; the role that started you acts on it." >&2
        exit 2
      fi
      exit 0 ;;
  esac
fi
[ "$tool" = Bash ] && exit 0   # the role's own Bash calls: covered by its allow list and the diff check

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
