#!/usr/bin/env bash
# Plan file → tickets (slice 2).
#
#   plan-tickets.sh check  <plan.md>   validate only (the planner runs this; no GitHub calls)
#   plan-tickets.sh create <plan.md>   validate, then create the tickets on GitHub
#
# A plan is docs/plans/brief-<n>.md with YAML front matter:
#   brief: <n>
#   tickets: [{key: T1, title, depends_on: [keys], body}]
# `create` runs from factory-plan.yml after a person merged the design PR. It is idempotent:
# each ticket carries a marker, and tickets that already exist are not created again.
# Env for create: REPO, GH_TOKEN.
set -euo pipefail

MODE=${1:-}; FILE=${2:-}
[[ "$MODE" == check || "$MODE" == create ]] && [ -f "$FILE" ] || { echo "usage: $0 check|create <plan.md>" >&2; exit 2; }

fail() { echo "plan check failed: $*" >&2; exit 1; }

FM=$(awk 'NR==1 && /^---$/ {fm=1; next} fm && /^---$/ {exit} fm' "$FILE")
[ -n "$FM" ] || fail "no YAML front matter (the file must start with ---)"
JSON=$(yq -o=json '.' <<<"$FM" 2>/dev/null) || fail "front matter is not valid YAML"

N=$(basename "$FILE" .md); N=${N#brief-}
[[ "$N" =~ ^[0-9]+$ ]] || fail "file must be named docs/plans/brief-<n>.md"
jq -e --argjson n "$N" '.brief == $n' >/dev/null <<<"$JSON" || fail "brief: must be $N (the file name's number)"

COUNT=$(jq '.tickets | if type == "array" then length else -1 end' <<<"$JSON")
[ "$COUNT" -ge 1 ] && [ "$COUNT" -le 10 ] || fail "tickets: must be a list of 1–10 tickets"

PROBLEMS=$(jq -r '
  .tickets as $t
  | [range(0; $t | length)] | map(. as $i | $t[$i] as $x
    | (if ($x.key | type) != "string" or ($x.key | test("^T[0-9]+$") | not) then "ticket \($i + 1): key must look like T1" else empty end),
      (if ($x.title | type) != "string" or ($x.title | length) < 5 or ($x.title | length) > 100 then "ticket \($i + 1): title must be 5–100 characters" else empty end),
      (if ($x.body | type) != "string" or ($x.body | test("## Acceptance criteria") | not) then "ticket \($i + 1): body must have an ## Acceptance criteria section" else empty end),
      (if ($x.depends_on // [] | type) != "array" then "ticket \($i + 1): depends_on must be a list" else
        (($x.depends_on // [])[] as $d
         | if ([$t[0:$i][].key] | index($d)) == null then "ticket \($i + 1): depends_on \($d) is not an earlier ticket" else empty end)
       end))
  | .[]' <<<"$JSON")
DUPES=$(jq -r '[.tickets[].key] | group_by(.) | map(select(length > 1) | .[0]) | .[]' <<<"$JSON")
[ -z "$DUPES" ] || PROBLEMS="$PROBLEMS"$'\n'"duplicate keys: $DUPES"
[ -z "$(tr -d '[:space:]' <<<"$PROBLEMS")" ] || fail $'\n'"$PROBLEMS"

if [ "$MODE" = check ]; then echo "plan ok: brief #$N, $COUNT tickets"; exit 0; fi

# ── create ────────────────────────────────────────────────────────────────────
: "${REPO:?}"
LABELS=$(gh issue view "$N" --repo "$REPO" --json labels --jq '[.labels[].name] | join(",")')
[[ ",$LABELS," == *",factory:brief,"* ]] || { echo "#$N is not a factory brief; not creating tickets"; exit 0; }

EXISTING=$(gh api "repos/$REPO/issues?labels=factory:planned&state=all&per_page=100" --paginate --jq '.[] | [.number, .body] | @json')
declare -A NUM
LIST=""
for i in $(seq 0 $((COUNT - 1))); do
  KEY=$(jq -r ".tickets[$i].key" <<<"$JSON")
  TITLE=$(jq -r ".tickets[$i].title" <<<"$JSON")
  MARK="<!-- factory-plan: brief-$N/$KEY -->"
  FOUND=$(jq -rR --arg m "$MARK" 'select(length > 0) | fromjson | select(.[1] // "" | contains($m)) | .[0]' <<<"$EXISTING" | head -1)
  if [ -n "$FOUND" ]; then
    NUM[$KEY]=$FOUND; echo "$KEY already exists as #$FOUND"
  else
    DEPS=$(jq -r ".tickets[$i].depends_on // [] | .[]" <<<"$JSON")
    DEPLINE=""; for d in $DEPS; do DEPLINE="$DEPLINE #${NUM[$d]}"; done
    BODY="$(jq -r ".tickets[$i].body" <<<"$JSON")

---
Part of brief #$N · plan \`$FILE\` · $KEY${DEPLINE:+
**Depends on:**$DEPLINE (mark this ticket ready after those are merged)}
$MARK"
    URL=$(gh issue create --repo "$REPO" --title "$TITLE" --body "$BODY" --label factory:planned)
    NUM[$KEY]=${URL##*/}; echo "$KEY created as #${NUM[$KEY]}"
  fi
  LIST="$LIST"$'\n'"- #${NUM[$KEY]} $TITLE"
done

gh issue comment "$N" --repo "$REPO" --body "**Factory** · the plan was merged, so these tickets now exist (labeled \`factory:planned\`):
$LIST

Mark each one \`factory:ready\` when you want the coder to start; respect the *Depends on* lines."
for l in factory:stage/spec factory:stage/architect factory:stage/planner factory:needs-answers factory:needs-approval factory:approved factory:needs-human; do
  gh issue edit "$N" --repo "$REPO" --remove-label "$l" >/dev/null 2>&1 || true
done
gh issue edit "$N" --repo "$REPO" --add-label factory:planned >/dev/null
