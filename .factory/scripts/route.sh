#!/usr/bin/env bash
# Factory router: decides what a GitHub event means for the factory.
#
# Input (env): GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, REPO, CODER_BOT, REVIEWER_BOT,
#              DESIGNER_BOT, MAX_ROUNDS, MAX_CI_FIXES, MAX_QUESTIONS, PAUSED
# Output: one JSON decision on stdout:
#   { action: dispatch|label|reply|rerun|skip, rule, reason, thread, role, round, trigger, sha, ci_run,
#     note, add: [labels], remove: [labels], comment, comment_on, run (rerun: a CI run id) }
# or, when one event leads to several actions (briefs in delivery):
#   { action: batch, rule, reason, thread, items: [ { thread, add, remove, comment, close,
#     create_branch, create_issue: {title, body, labels} (the item's thread becomes the new issue),
#     dispatch: {role, round, trigger, sha, ci_run, note, session_from}, merge: {pr, sha},
#     update_branch: {pr, sha}, on_conflict: {role, round, trigger, note}, open_pr: {head, base, title, body} } ] }
# The workflow carries the decision out (dispatch, labels, comment) and records it.
# Agents never move a ticket forward; only this table does (approach B, see contract).
set -euo pipefail

E="$GITHUB_EVENT_PATH"
ev() { jq -r "$1" "$E"; }
MAX_ROUNDS="${MAX_ROUNDS:-3}"
MAX_CI_FIXES="${MAX_CI_FIXES:-2}"
MAX_QUESTIONS="${MAX_QUESTIONS:-2}"
DESIGNER_BOT="${DESIGNER_BOT:-}"

out() { # action rule reason [key=value ...]  (values are strings; add/remove are comma lists)
  local action=$1 rule=$2 reason=$3; shift 3
  local args=(--arg action "$action" --arg rule "$rule" --arg reason "$reason")
  local kv
  for kv in "$@"; do args+=(--arg "${kv%%=*}" "${kv#*=}"); done
  jq -nc "${args[@]}" '$ARGS.named
    | .add = ((.add // "") | split(",") | map(select(. != "")))
    | .remove = ((.remove // "") | split(",") | map(select(. != "")))'
}
skip() { out skip "$1" "$2" "thread=${THREAD:-}"; exit 0; }

is_person() { [ "$1" != "Bot" ]; }

# M1: only people who can write to the repo may drive agents (on a public repo anyone can
# review, comment or open issues). Read/triage collaborators are not enough.
can_write() {
  local p
  p=$(gh api "repos/$REPO/collaborators/$1/permission" --jq .permission 2>/dev/null || echo none)
  case "$p" in admin|maintain|write) return 0 ;; *) return 1 ;; esac
}

# H4: only PRs whose head branch lives in this repository count. A fork can name its branch
# factory/<n> too, and only people with write access can push to branches here.
pr_for_branch() {
  gh pr list --repo "$REPO" --head "$1" --state open --json number,headRefOid,baseRefName,isCrossRepository \
    --jq '[.[] | select(.isCrossRepository | not)][0] // empty'
}
labels_of() { gh issue view "$1" --repo "$REPO" --json labels --jq '[.labels[].name] | join(",")'; }
changes_requested() { # "changes requested" reviews by the reviewer bot (drives the round limit)
  gh api "repos/$REPO/pulls/$1/reviews?per_page=100" \
    --jq "[.[] | select(.user.login==\"$REVIEWER_BOT\" and .state==\"CHANGES_REQUESTED\")] | length"
}
round_of() { # current round = "changes requested" reviews by anyone (bot or person) + 1
  local n
  n=$(gh api "repos/$REPO/pulls/$1/reviews?per_page=100" --jq '[.[] | select(.state=="CHANGES_REQUESTED")] | length')
  echo $(( n + 1 ))
}
reviewed_sha() { # has the reviewer bot already reviewed this commit?
  gh api "repos/$REPO/pulls/$1/reviews?per_page=100" \
    --jq "[.[] | select(.user.login==\"$REVIEWER_BOT\" and .commit_id==\"$2\")] | length"
}
ci_fixes() { # coder CI-fix runs already made for this thread and round
  gh run list --repo "$REPO" --workflow "Factory agent" --limit 100 --json displayTitle \
    --jq "[.[] | select(.displayTitle == \"coder · #$1 · r$2 · ci-fix\")] | length"
}
thread_of_branch() { case "$1" in factory/*) t="${1#factory/}"; [[ "$t" =~ ^[0-9]+$ ]] && echo "$t" ;; esac; }

# ── Briefs (slice 2): spec → architect → planner on one design PR, factory/brief-<n> ──
design_thread_of_branch() { case "$1" in factory/brief-*) t="${1#factory/brief-}"; [[ "$t" =~ ^[0-9]+$ ]] && echo "$t" ;; esac; }
has_label() { [[ ",$1," == *",$2,"* ]]; }
design_stage() { # current design stage from the brief's labels
  if has_label "$1" factory:stage/spec; then echo spec
  elif has_label "$1" factory:stage/architect; then echo architect
  elif has_label "$1" factory:stage/planner; then echo planner; fi
}
questions_asked() { # question rounds so far = the designer bot's comments on the brief
  [ -n "$DESIGNER_BOT" ] || { echo 0; return; }
  gh api "repos/$REPO/issues/$1/comments?per_page=100" --jq "[.[] | select(.user.login==\"$DESIGNER_BOT\")] | length"
}
stage_paths() { # where each stage's work lands; an approval needs new work there
  case "$1" in spec) echo "docs/specs/" ;; architect) echo "docs/adr/ docs/specs/" ;; planner) echo "docs/plans/" ;; esac
}
next_stage() { case "$1" in spec) echo architect ;; architect) echo planner ;; esac; }

# ── Briefs in delivery (approach B): tickets merge into feature/<brief>; the brief's thread
#    then runs the final pass on the feature PR (feature/<brief> → main). ──────────────────
feature_thread_of_branch() { case "$1" in feature/*) t="${1#feature/}"; [[ "$t" =~ ^[0-9]+$ ]] && echo "$t" ;; esac; }
any_thread_of_branch() { local t; t=$(thread_of_branch "$1" || true); [ -n "$t" ] || t=$(feature_thread_of_branch "$1" || true); [ -n "$t" ] && echo "$t"; }
branch_exists() { gh api "repos/$REPO/branches/$1" --jq .name >/dev/null 2>&1; }

plan_tickets() { # brief → its tickets: plan front matter on main + issue markers (no free text)
  local n=$1 fm iss
  fm=$(gh api "repos/$REPO/contents/docs/plans/brief-$n.md?ref=main" -H "Accept: application/vnd.github.raw" 2>/dev/null \
    | awk 'NR==1 && /^---$/ {f=1; next} f && /^---$/ {exit} f' | yq -o=json '.' 2>/dev/null || true)
  [ -n "$fm" ] && [ "$fm" != null ] || { echo '[]'; return 0; }
  iss=$(gh api "repos/$REPO/issues?state=all&per_page=100" --paginate \
    --jq "[.[] | select(.pull_request | not) | select((.body // \"\") | contains(\"factory-plan: brief-$n/\"))
          | {number, state, labels: [.labels[].name], key: ((.body | capture(\"factory-plan: brief-$n/(?<k>T[0-9]+)\")).k)}]" | jq -sc 'add // []')
  jq -c --argjson iss "$iss" '[.tickets[] | . as $t | ($iss | map(select(.key == $t.key)) | .[0]) as $i | select($i != null)
    | {key: $t.key, number: $i.number, state: $i.state, labels: $i.labels,
       deps: [($t.depends_on // [])[] as $d | $iss[] | select(.key == $d) | .number]}]' <<<"$fm"
}

# Tickets not started yet (still factory:planned, open) whose dependencies are all closed.
ready_of() {
  jq -c '(map(select(.state == "closed") | .number)) as $closed
    | [.[] | select(.state == "open" and (.labels | index("factory:planned")) != null)
           | select(all(.deps[]; . as $d | $closed | index($d) != null)) | .number]'
}

# The reviewer bot's last verdict on a PR, if every commit since it is a merge GitHub made
# (Update branch / update-branch API, committer web-flow): nothing new to review. Prints the
# verdict's state (APPROVED, or DISMISSED where branch protection dismissed it).
verdict_still_holds() { # pr head
  local last x n
  last=$(gh api "repos/$REPO/pulls/$1/reviews?per_page=100" \
    --jq "[.[] | select(.user.login==\"$REVIEWER_BOT\" and .state != \"COMMENTED\")] | last // empty | [.state, .commit_id] | join(\" \")")
  [ -n "$last" ] || return 1
  x=${last#* }
  [ "$x" != "$2" ] || return 1
  n=$(gh api "repos/$REPO/compare/$x...$2" --jq '[.commits[] | select((.parents | length) != 2 or .committer.login != "web-flow")] | length')
  [ "$n" = 0 ] || return 1
  echo "${last%% *}"
}

items_add() { # items-json jq-object-expression [--arg k v ...] → items-json with one more item
  local items=$1 expr=$2; shift 2
  jq -c "$@" ". + [$expr]" <<<"$items"
}
out_batch() { # rule reason items-json (THREAD = the thread the decision is about)
  jq -nc --arg rule "$1" --arg reason "$2" --arg thread "$THREAD" --argjson items "$3" \
    '{action: "batch", rule: $rule, reason: $reason, thread: $thread, add: [], remove: [], items: $items}'
}

# Merge an approved ticket PR into its feature branch, or bring it up to date first.
merge_or_update() { # pr head base-ref thread
  local behind items
  behind=$(gh api "repos/$REPO/compare/$2...$3" --jq .ahead_by)
  if [ "${behind:-0}" -gt 0 ]; then
    items=$(items_add '[]' '{thread: $t, update_branch: {pr: $pr, sha: $sha},
        on_conflict: {role: "coder", round: $r, trigger: "comment", note: $note}}' \
      --arg t "$4" --arg pr "$1" --arg sha "$2" --arg r "$(round_of "$1")" \
      --arg note "Bring this branch up to date: merge origin/$3 into it, resolve the conflicts, run the checks and push. Change nothing else.")
    out_batch update_ticket_pr "approved, but $3 has moved on by $behind commit(s): update the PR first" "$items"
  else
    items=$(items_add '[]' '{thread: $t, remove: ["factory:stage/review"], merge: {pr: $pr, sha: $sha}}' \
      --arg t "$4" --arg pr "$1" --arg sha "$2")
    out_batch merge_ticket_pr "approved and green: the factory merges PR #$1 into $3" "$items"
  fi
}

# Next step for a brief in delivery: start ready tickets, open the feature PR when all are done.
# $2: a ticket just merged into the feature branch (closed here).
brief_step() { # brief [merged-ticket]
  local n=$1 merged=${2:-} tickets items count ready open_pr x
  tickets=$(plan_tickets "$n")
  count=$(jq length <<<"$tickets")
  items=${PRE_ITEMS:-'[]'}
  if [ -n "$merged" ]; then
    tickets=$(jq -c --argjson m "$merged" 'map(if .number == $m then .state = "closed" else . end)' <<<"$tickets")
    items=$(items_add "$items" '{thread: $t, close: true, add: ["factory:done"],
        remove: ["factory:stage/building", "factory:stage/review", "factory:approved", "factory:ready", "factory:needs-human"]}' --arg t "$merged")
  fi
  if [ "$count" -eq 0 ]; then
    [ "$items" != '[]' ] || skip none "brief #$n has no planned tickets"
    if [ -n "$merged" ]; then out_batch ticket_merged "#$merged merged into feature/$n (no plan): close it" "$items"
    else out_batch feature_green "feature/$n is green again (no plan)" "$items"; fi
    exit 0
  fi
  if has_label "$(labels_of "$n")" factory:needs-human; then
    [ "$items" != '[]' ] || skip needs_human "brief #$n is waiting for a person"
    out_batch ticket_merged "ticket #$merged merged; brief #$n waits for a person, so nothing new starts" "$items"; exit 0
  fi
  if [ -z "${PRE_ITEMS:-}" ] && has_label "$(labels_of "$n")" factory:ci-red; then
    [ "$items" != '[]' ] || skip ci_red "feature/$n is red: no new tickets until it is green"
    out_batch ticket_merged "#$merged merged; feature/$n is red, so nothing new starts" "$items"; exit 0
  fi
  if [ "$count" -ge 2 ] && ! branch_exists "feature/$n"; then
    items=$(items_add "$items" '{thread: $t, create_branch: $b}' --arg t "$n" --arg b "feature/$n")
  fi
  ready=$(ready_of <<<"$tickets")
  for x in $(jq -r '.[]' <<<"$ready"); do
    items=$(items_add "$items" '{thread: $t, add: ["factory:stage/building"],
        remove: ["factory:planned", "factory:ready", "factory:needs-human"],
        dispatch: {role: "coder", round: "1", trigger: "ready"}}' --arg t "$x")
  done
  if [ "$count" -ge 2 ] && jq -e 'all(.[]; .state == "closed")' >/dev/null <<<"$tickets"; then
    open_pr=$(pr_for_branch "feature/$n")
    if [ -z "$open_pr" ]; then
      items=$(items_add "$items" '{thread: $t, add: ["factory:stage/review"], open_pr: {head: $h, base: "main", title: $title, body: $body}}' \
        --arg t "$n" --arg h "feature/$n" --arg title "Feature: $(gh issue view "$n" --repo "$REPO" --json title --jq .title) (brief #$n)" \
        --arg body "All tickets of brief #$n are merged into \`feature/$n\`. The reviewer bot now does the **final pass** against the spec and ADRs; a person reviews and merges this PR into \`main\`.

Tickets: $(jq -r '[.[] | "#\(.number)"] | join(", ")' <<<"$tickets")

Closes #$n")
    fi
  fi
  [ "$items" != '[]' ] || skip none "brief #$n: nothing to start (waiting for running tickets)"
  local rule=brief_build; [ -n "$merged" ] && rule=ticket_merged; [ -n "${PRE_ITEMS:-}" ] && rule=feature_green
  out_batch "$rule" \
    "brief #$n: ${merged:+#$merged merged; }$(jq length <<<"$ready") ticket(s) ready" "$items"
}


# ── Post-merge red (CI on main or a feature branch after a merge) ─────────────────────────
# Attempt 1 red → rerun the failed jobs once. Green on the rerun → a flake: file an issue.
# Still red → the PR whose merge broke the branch. A factory ticket's PR → a fix issue for the
# coder, resuming that ticket's session; anything else → an issue for a person. A branch that
# was already red is left alone, unless the merge that kept it red was the fix itself.
prev_push_ci() { # branch run-id → conclusion of the previous finished push CI run on the branch
  gh run list --repo "$REPO" --workflow CI --branch "$1" --event push --limit 20 \
    --json databaseId,status,conclusion \
    --jq "[.[] | select(.databaseId < $2 and .status == \"completed\" and .conclusion != \"cancelled\" and .conclusion != \"skipped\")][0].conclusion // \"\""
}
culprit_pr() { # sha → {number, head} of the merged PR whose merge commit is sha
  gh api "repos/$REPO/commits/$1/pulls" \
    --jq "[.[] | select(.merged_at != null and .merge_commit_sha == \"$1\") | {number, head: .head.ref}][0] // empty"
}
open_issue_with() { # marker → number of an open issue whose body has it
  gh api "repos/$REPO/issues?state=open&per_page=100" \
    --jq "[.[] | select(.pull_request | not) | select((.body // \"\") | contains(\"$1\")) | .number][0] // empty"
}
post_merge_ci() { # branch sha conclusion run-url
  local br=$1 sha=$2 conc=$3 url=$4 run attempt b items prev pr t mk title body
  case "$br" in main|feature/*) ;; *) skip none "push CI on $br" ;; esac
  run=$(ev .workflow_run.id); attempt=$(ev '.workflow_run.run_attempt // 1')
  b=$(feature_thread_of_branch "$br" || true)
  THREAD=$b
  [ "$PAUSED" = true ] && skip paused "factory is paused"
  case "$conc" in
    success)
      if [ "$attempt" -gt 1 ]; then
        mk="factory-ci-flake: run-$run"
        [ -z "$(open_issue_with "$mk")" ] || skip none "flake on run $run already filed"
        items=$(items_add '[]' '{thread: $t, create_issue: {title: $title, labels: ["factory:crew"], body: $body}}' \
          --arg t "$b" --arg title "Flaky CI on $br (${sha:0:7})" \
          --arg body "CI failed on \`$br\` at $sha and passed when the factory reran the failed jobs, so the failure was not caused by the change: a test or a step is flaky.

Run (attempt 1 failed, attempt $attempt passed): $url

Nothing was changed. To have the coder fix the flaky test, add a description of what to fix and label this issue \`factory:ready\`.

<!-- $mk -->")
        out_batch ci_flake "CI on $br failed, then passed on rerun: a flake" "$items"; exit 0
      fi
      [ -n "$b" ] || skip none "CI green on $br"
      has_label "$(labels_of "$b")" factory:ci-red || skip none "CI green on $br"
      # The feature branch is green again: the brief carries on with its ready tickets.
      PRE_ITEMS=$(items_add '[]' '{thread: $t, remove: ["factory:ci-red"],
          comment: ("**Factory** · CI is green again on `" + $br + "`: tickets carry on.")}' --arg t "$b" --arg br "$br")
      brief_step "$b"; exit 0 ;;
    failure|timed_out)
      if [ "$attempt" -le 1 ]; then
        out rerun ci_rerun "CI $conc on $br at ${sha:0:7}: rerunning the failed jobs once to tell a flake from a break" \
          thread="$b" run="$run"
        exit 0
      fi
      pr=$(culprit_pr "$sha")
      t=""; [ -n "$pr" ] && t=$(thread_of_branch "$(jq -r .head <<<"$pr")" || true)
      prev=$(prev_push_ci "$br" "$run")
      if [ "$prev" = failure ] || [ "$prev" = timed_out ]; then
        # Already red before this merge. If this merge was the fix, the fix didn't work.
        [ -n "$t" ] && has_label "$(labels_of "$t")" factory:ci-fix || skip ci_still_red "$br was already red before ${sha:0:7}; its fix is handled once"
        THREAD=$t
        items=$(items_add '[]' '{thread: $t, add: ["factory:needs-human"],
            comment: ("**Factory** · the fix merged but CI is still red on `" + $br + "` (" + $url + "). A person needs to look.")}' \
          --arg t "$t" --arg br "$br" --arg url "$url")
        out_batch ci_fix_failed "the fix from #$t merged but $br is still red" "$items"; exit 0
      fi
      items='[]'
      [ -n "$b" ] && items=$(items_add "$items" '{thread: $t, add: ["factory:ci-red"],
          comment: ("**Factory** · CI is red on `" + $br + "` after a merge (" + $url + "). No new tickets start until it is green again.")}' \
        --arg t "$b" --arg br "$br" --arg url "$url")
      mk="factory-ci-red: $br@$sha"
      [ -z "$(open_issue_with "$mk")" ] || skip none "red CI on $br at ${sha:0:7} already filed"
      if [ -z "$t" ]; then
        # Not a factory ticket's merge: no coder owns it, so a person decides.
        if [ -n "$pr" ]; then title="CI red on $br after PR #$(jq -r .number <<<"$pr")"; else title="CI red on $br at ${sha:0:7}"; fi
        items=$(items_add "$items" '{thread: $t, create_issue: {title: $title, labels: ["factory:needs-human"], body: $body}}' \
          --arg t "$b" --arg title "$title" \
          --arg body "CI is red on \`$br\` at $sha, and stayed red when the factory reran the failed jobs.

Run: $url

The commit isn't the merge of a factory ticket, so no coder owns it. Fix it, or describe the fix here and label this issue \`factory:ready\` for the coder.

<!-- $mk -->")
        out_batch ci_red_human "CI red on $br at ${sha:0:7}, not from a factory ticket" "$items"; exit 0
      fi
      title="Fix CI on $br after #$t"
      body="CI is red on \`$br\` after PR #$(jq -r .number <<<"$pr") (ticket #$t) was merged at $sha, and stayed red when the factory reran the failed jobs.

Run: $url

The coder who made #$t fixes it on a new branch into \`$br\`; the fix goes through CI and review like any ticket.

<!-- $mk -->
<!-- factory-ci-fix: base=$br from=$t -->"
      items=$(items_add "$items" '{thread: $t, create_issue: {title: $title, labels: ["factory:ci-fix", "factory:stage/building"], body: $body},
          dispatch: {role: "coder", round: "1", trigger: "ci_red_branch", ci_run: $url, session_from: $from}}' \
        --arg t "$t" --arg title "$title" --arg body "$body" --arg from "$t" --arg url "$url")
      THREAD=$t
      out_batch ci_red_fix "CI red on $br after ticket #$t merged: its coder fixes it" "$items"; exit 0 ;;
    *) skip none "CI $conc on $br" ;;
  esac
}

THREAD=""
case "$GITHUB_EVENT_NAME" in

  # ── A person marks a ticket ready ─────────────────────────────────────────
  issues)
    [ "$(ev .action)" = labeled ] || skip none "not a label event"
    LABEL=$(ev .label.name)
    case "$LABEL" in factory:ready|factory:brief|factory:build) ;; *) skip none "label is not factory:ready, factory:brief or factory:build" ;; esac
    is_person "$(ev .sender.type)" || skip none "$LABEL added by a bot"
    can_write "$(ev .sender.login)" || skip no_permission "$(ev .sender.login) can't write to the repo"
    [ -z "$(ev '.issue.pull_request // empty')" ] || skip none "$LABEL on a PR, not an issue"
    THREAD=$(ev .issue.number)
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    if [ "$LABEL" = factory:build ]; then
      ev '[.issue.labels[].name] | any(. == "factory:brief")' | grep -q true || skip none "factory:build only applies to briefs"
      ev '[.issue.labels[].name] | any(. == "factory:planned")' | grep -q true || skip none "brief #$THREAD has no tickets yet (merge its plan first)"
      brief_step "$THREAD"
      exit 0
    fi
    if [ "$LABEL" = factory:brief ]; then
      ev '[.issue.labels[].name] | any(. == "factory:ready")' | grep -q false || skip none "an issue can't be both a brief and a ready ticket"
      out dispatch brief_label "brief label added by a person" \
        thread="$THREAD" role=spec round=1 trigger=brief \
        add="factory:stage/spec" remove="factory:needs-human,factory:needs-answers"
    else
      ev '[.issue.labels[].name] | any(. == "factory:brief")' | grep -q false || skip none "factory:ready on a brief; briefs become tickets through their design PR"
      out dispatch ready_label "ready label added by a person" \
        thread="$THREAD" role=coder round=1 trigger=ready \
        add="factory:stage/building" remove="factory:ready,factory:planned,factory:needs-human,factory:approved"
    fi
    ;;

  # ── CI finished on a factory branch ───────────────────────────────────────
  workflow_run)
    BR=$(ev .workflow_run.head_branch); SHA=$(ev .workflow_run.head_sha)
    CONC=$(ev .workflow_run.conclusion); RUN_URL=$(ev .workflow_run.html_url)
    AUTHOR=$(ev '.workflow_run.head_commit.author.name // ""')
    if [ "$(ev .workflow_run.event)" = push ]; then
      post_merge_ci "$BR" "$SHA" "$CONC" "$RUN_URL"
      exit 0
    fi
    THREAD=$(any_thread_of_branch "$BR" || true)
    [ -n "$THREAD" ] || skip none "CI on a non-factory branch ($BR)"
    [ "$(ev '.workflow_run.head_repository.full_name // ""')" = "$REPO" ] || skip fork "CI on a branch from another repository"
    PR_JSON=$(pr_for_branch "$BR"); [ -n "$PR_JSON" ] || skip none "no open PR for $BR"
    PR=$(jq -r .number <<<"$PR_JSON"); HEAD=$(jq -r .headRefOid <<<"$PR_JSON")
    [ "$SHA" = "$HEAD" ] || skip stale "CI finished on $SHA but the PR head is now $HEAD"
    LABELS=$(labels_of "$THREAD")
    case ",$LABELS," in *",factory:needs-human,"*) skip needs_human "ticket is waiting for a person" ;; esac
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    ROUND=$(round_of "$PR")
    case "$CONC" in
      success)
        BASE_REF=$(jq -r '.baseRefName // "main"' <<<"$PR_JSON")
        if [ "$(reviewed_sha "$PR" "$SHA")" != 0 ]; then
          # GitHub can carry an approval forward onto the merge commit an update creates, so an
          # approved PR into a feature branch can show "reviewed" at its new head: merge it.
          LAST=$(gh api "repos/$REPO/pulls/$PR/reviews?per_page=100" \
            --jq "[.[] | select(.user.login==\"$REVIEWER_BOT\" and .state != \"COMMENTED\")] | last // empty | .state")
          if [[ "$BASE_REF" == feature/* ]] && [ "$LAST" = APPROVED ]; then merge_or_update "$PR" "$SHA" "$BASE_REF" "$THREAD"; exit 0; fi
          skip already_reviewed "reviewer already reviewed $SHA"
        fi
        if VERDICT=$(verdict_still_holds "$PR" "$SHA"); then
          # Only GitHub-made merges from the base since the reviewer's verdict: no new review.
          case "$BASE_REF" in
            feature/*) [ "$VERDICT" = APPROVED ] && { merge_or_update "$PR" "$SHA" "$BASE_REF" "$THREAD"; exit 0; } ;;
            *) has_label "$LABELS" factory:approved && skip base_update "only updates from $BASE_REF since the reviewer approved" ;;
          esac
        fi
        if [ "$AUTHOR" = "$CODER_BOT" ]; then WHO="a coder commit"; else WHO="a commit by $AUTHOR"; fi
        out dispatch ci_green "CI green on $WHO" \
          thread="$THREAD" role=reviewer round="$ROUND" trigger=ci_green sha="$SHA" \
          add="factory:stage/review" remove="factory:stage/building,factory:approved"
        ;;
      failure|timed_out)
        [ "$AUTHOR" = "$CODER_BOT" ] || [ "$AUTHOR" = "web-flow" ] || skip person_ci "CI red on a commit by $AUTHOR; a person is working on it"
        FIXES=$(ci_fixes "$THREAD" "$ROUND")
        if [ "$FIXES" -lt "$MAX_CI_FIXES" ]; then
          out dispatch ci_red "CI red on a coder commit, fix attempt $((FIXES + 1)) of $MAX_CI_FIXES" \
            thread="$THREAD" role=coder round="$ROUND" trigger=ci_failed sha="$SHA" ci_run="$RUN_URL" \
            add="factory:stage/building" remove="factory:stage/review,factory:approved"
        else
          out label ci_fix_limit "CI still red after $MAX_CI_FIXES fix attempts" \
            thread="$THREAD" add="factory:needs-human" remove="factory:stage/building" \
            comment="**Factory** · CI is still failing after $MAX_CI_FIXES fix attempts in round $ROUND ($RUN_URL). A person needs to look."
        fi
        ;;
      *) skip none "CI concluded '$CONC'" ;;
    esac
    ;;

  # ── A review was submitted ────────────────────────────────────────────────
  pull_request_review)
    BR=$(ev .pull_request.head.ref)
    DT=$(design_thread_of_branch "$BR" || true)
    if [ -n "$DT" ]; then
      # A person's review on a design PR is the gate between design stages.
      THREAD=$DT
      [ "$(ev '.pull_request.head.repo.full_name // ""')" = "$REPO" ] || skip fork "review on a PR from another repository"
      STATE=$(ev .review.state); SENDER=$(ev .sender.login); PR=$(ev .pull_request.number)
      is_person "$(ev .sender.type)" || skip none "review by a bot on a design PR"
      can_write "$SENDER" || skip no_permission "$SENDER can't write to the repo"
      [ "$PAUSED" = true ] && skip paused "factory is paused"
      STAGE=$(design_stage "$(labels_of "$THREAD")")
      [ -n "$STAGE" ] || skip none "brief #$THREAD has no design stage label"
      case "$STATE" in
        approved)
          HEAD=$(ev .pull_request.head.sha)
          [ "$(ev .review.commit_id)" = "$HEAD" ] || skip stale "approval is not on the PR head"
          if [ "$STAGE" = planner ]; then
            out label plan_approved "plan approved by $SENDER; merging the design PR creates the tickets" \
              thread="$THREAD" add="factory:approved" remove="factory:needs-approval"
            exit 0
          fi
          # The stage's agent must have pushed its work since the person's previous approval
          # (or since main, for the first one). Otherwise an early click would skip a stage.
          # Earlier approvals show as DISMISSED once a push makes them stale (branch protection).
          BASE=$(gh api "repos/$REPO/pulls/$PR/reviews?per_page=100" \
            --jq "[.[] | select(.user.type==\"User\" and (.state==\"APPROVED\" or .state==\"DISMISSED\") and .id != $(ev .review.id))] | last | .commit_id // \"main\"")
          CHANGED=$(gh api "repos/$REPO/compare/$BASE...$HEAD" --jq '[.files[].filename] | join(" ")')
          FOUND=""
          for f in $CHANGED; do for p in $(stage_paths "$STAGE"); do [[ "$f" == "$p"* ]] && FOUND=1; done; done
          if [ -z "$FOUND" ]; then
            out reply stage_not_pushed "approved, but the $STAGE hasn't pushed new work since the last approval" \
              thread="$THREAD" comment_on="$PR" \
              comment="**Factory** · nothing was started: the $STAGE hasn't pushed its work since your last approval. Approve again once it has."
            exit 0
          fi
          NEXT=$(next_stage "$STAGE")
          out dispatch design_approved "$STAGE approved by $SENDER" \
            thread="$THREAD" role="$NEXT" round=1 trigger=approved \
            add="factory:stage/$NEXT" remove="factory:stage/$STAGE,factory:needs-human,factory:needs-approval" ;;
        changes_requested)
          out dispatch design_changes "changes to the $STAGE requested by $SENDER" \
            thread="$THREAD" role="$STAGE" round="$(round_of "$PR")" trigger=human_review note="$(ev '.review.body // ""')" \
            remove="factory:needs-human,factory:needs-approval,factory:approved" ;;
        *) skip none "review by $SENDER ($STATE) needs no agent" ;;
      esac
      exit 0
    fi
    THREAD=$(any_thread_of_branch "$BR" || true)
    [ -n "$THREAD" ] || skip none "review on a non-factory PR"
    [ "$(ev '.pull_request.head.repo.full_name // ""')" = "$REPO" ] || skip fork "review on a PR from another repository"
    STATE=$(ev .review.state); SENDER=$(ev .sender.login); PR=$(ev .pull_request.number)
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    if [ "$SENDER" = "$REVIEWER_BOT" ]; then
      case "$STATE" in
        approved)
          BASE_REF=$(ev .pull_request.base.ref)
          if [[ "$BASE_REF" == feature/* ]]; then
            [ "$(ev .review.commit_id)" = "$(ev .pull_request.head.sha)" ] || skip stale "approval is not on the PR head"
            merge_or_update "$PR" "$(ev .pull_request.head.sha)" "$BASE_REF" "$THREAD"
            exit 0
          fi
          out label reviewer_approved "the reviewer approved; waiting for a person to merge" \
            thread="$THREAD" add="factory:approved" remove="factory:stage/review" ;;
        changes_requested)
          CR=$(changes_requested "$PR")
          if [ "$CR" -lt "$MAX_ROUNDS" ]; then
            out dispatch reviewer_changes "changes requested by the reviewer, round $CR < $MAX_ROUNDS" \
              thread="$THREAD" role=coder round="$(round_of "$PR")" trigger=changes_requested \
              add="factory:stage/building" remove="factory:stage/review"
          else
            out label round_limit "changes still requested at the round limit ($MAX_ROUNDS)" \
              thread="$THREAD" add="factory:needs-human" remove="factory:stage/review" \
              comment="**Factory** · the reviewer still requests changes after $MAX_ROUNDS rounds. See its *For a person* section on the PR and decide (e.g. reply with \`/code …\`)."
          fi ;;
        *) skip none "reviewer review state '$STATE'" ;;
      esac
    elif is_person "$(ev .sender.type)"; then
      can_write "$SENDER" || skip no_permission "$SENDER can't write to the repo"
      case "$STATE" in
        changes_requested)
          out dispatch person_changes "changes requested by $SENDER" \
            thread="$THREAD" role=coder round="$(round_of "$PR")" trigger=human_review note="$(ev '.review.body // ""')" \
            add="factory:stage/building" remove="factory:stage/review,factory:needs-human,factory:approved" ;;
        *) skip none "review by $SENDER ($STATE) needs no agent" ;;
      esac
    else
      skip none "review by another bot ($SENDER)"
    fi
    ;;

  # ── /code and /review commands ────────────────────────────────────────────
  issue_comment)
    [ "$(ev .action)" = created ] || skip none "comment not created"
    is_person "$(ev .sender.type)" || skip none "comment by a bot"
    case "$(ev .comment.author_association)" in OWNER|MEMBER|COLLABORATOR) ;; *) skip none "not a collaborator" ;; esac
    can_write "$(ev .sender.login)" || skip no_permission "$(ev .sender.login) can't write to the repo"
    BODY=$(ev .comment.body)
    N=$(ev .issue.number)
    IS_PR=$(ev 'if .issue.pull_request then "yes" else "" end')
    ISSUE_LABELS=$(ev '[.issue.labels[].name] | join(",")')
    BRIEF=""
    if [ -n "$IS_PR" ]; then
      BRIEF=$(design_thread_of_branch "$(gh pr view "$N" --repo "$REPO" --json headRefName --jq .headRefName)" || true)
    elif has_label "$ISSUE_LABELS" factory:brief; then
      BRIEF=$N
    fi
    if [ -n "$BRIEF" ] && [[ "$BODY" != /* ]]; then
      # A reply on a brief while the spec is being written answers the spec's questions.
      [ -z "$IS_PR" ] || skip none "comment on a design PR (use a review to approve or request changes)"
      THREAD=$BRIEF
      PAST="**Factory** · this brief is past the questions, so nothing was started. To change the spec, the architecture or the plan, use **Request changes** on the design PR with what you want changed."
      has_label "$ISSUE_LABELS" factory:planned && skip none "brief already planned"
      has_label "$ISSUE_LABELS" factory:stage/spec || { out reply brief_past_spec "comment on a brief past the spec stage" thread="$THREAD" comment_on="$N" comment="$PAST"; exit 0; }
      [ "$PAUSED" = true ] && skip paused "factory is paused"
      [ -z "$(pr_for_branch "factory/brief-$THREAD")" ] || { out reply brief_past_spec "comment on a brief whose spec is on the design PR" thread="$THREAD" comment_on="$N" comment="$PAST"; exit 0; }
      ASKED=$(questions_asked "$THREAD")
      [ "$ASKED" -gt 0 ] || skip none "the spec hasn't asked anything yet"
      out dispatch brief_answer "answer on brief by $(ev .sender.login)" \
        thread="$THREAD" role=spec round="$(( ASKED + 1 ))" trigger=answer note="$BODY" \
        remove="factory:needs-answers,factory:needs-human"
      exit 0
    fi
    if [ -n "$BRIEF" ]; then
      case "$BODY" in
        /code*|/review*)
          THREAD=$BRIEF
          out reply brief_command "factory commands are for tickets, not briefs" thread="$THREAD" comment_on="$N" \
            comment="\`/code\` and \`/review\` are for tickets. On a brief, reply on the brief to answer the spec's questions, or review the design PR (approve to move on, request changes to revise)."
          exit 0 ;;
      esac
    fi
    case "$BODY" in
      "/code"|"/code "*|/code$'\n'*|/code$'\r'*) CMD=code ;;
      "/review"|"/review "*|/review$'\n'*|/review$'\r'*) CMD=review ;;
      *)
        # Something that looks like a slash command but isn't one: say so on factory tickets,
        # so a typo (e.g. /coder) doesn't fail silently.
        WORD=$(printf '%s' "$BODY" | head -n 1 | grep -oE '^/[A-Za-z][A-Za-z0-9_-]*' || true)
        [ -n "$WORD" ] || skip none "no factory command"
        if [ -n "$BRIEF" ]; then
          THREAD=$BRIEF
        elif [ -n "$IS_PR" ]; then
          [ "$(gh pr view "$N" --repo "$REPO" --json isCrossRepository --jq .isCrossRepository)" = false ] || skip fork "command on a PR from another repository"
          THREAD=$(any_thread_of_branch "$(gh pr view "$N" --repo "$REPO" --json headRefName --jq .headRefName)" || true)
        elif ev '[.issue.labels[].name] | any(startswith("factory:"))' | grep -q true; then
          THREAD=$N
        fi
        [ -n "$THREAD" ] || skip none "unknown command $WORD outside a factory ticket"
        out reply unknown_command "$WORD isn't a factory command" thread="$THREAD" comment_on="$N" \
          comment="\`$WORD\` isn't a factory command, so nothing was started. The commands are \`/code <instruction>\` and \`/review\`."
        exit 0 ;;
    esac
    N=$(ev .issue.number); PR=""
    if [ -n "$(ev '.issue.pull_request // empty')" ]; then
      [ "$(gh pr view "$N" --repo "$REPO" --json isCrossRepository --jq .isCrossRepository)" = false ] || skip fork "command on a PR from another repository"
      BR=$(gh pr view "$N" --repo "$REPO" --json headRefName --jq .headRefName)
      THREAD=$(any_thread_of_branch "$BR" || true); PR=$N
      [ -n "$THREAD" ] || skip none "command on a non-factory PR"
    else
      THREAD=$N
      PR_JSON=$(pr_for_branch "factory/$THREAD"); [ -n "$PR_JSON" ] && PR=$(jq -r .number <<<"$PR_JSON")
    fi
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    RND=1; [ -n "$PR" ] && RND=$(round_of "$PR")
    if [ "$CMD" = code ]; then
      out dispatch command_code "/code by $(ev .sender.login)" \
        thread="$THREAD" role=coder round="$RND" trigger=comment note="${BODY#/code}" \
        add="factory:stage/building" remove="factory:needs-human,factory:approved"
    else
      [ -n "$PR" ] || skip none "/review but there is no open PR"
      SHA=$(gh pr view "$PR" --repo "$REPO" --json headRefOid --jq .headRefOid)
      out dispatch command_review "/review by $(ev .sender.login)" \
        thread="$THREAD" role=reviewer round="$RND" trigger=comment sha="$SHA" \
        add="factory:stage/review" remove="factory:needs-human"
    fi
    ;;

  # ── A ticket PR was merged into a brief's feature branch ──────────────────
  pull_request)
    [ "$(ev .action)" = closed ] && [ "$(ev .pull_request.merged)" = true ] || skip none "PR closed without merging"
    [ "$(ev '.pull_request.head.repo.full_name // ""')" = "$REPO" ] || skip fork "PR from another repository"
    BASE_REF=$(ev .pull_request.base.ref); HEAD_REF=$(ev .pull_request.head.ref)
    if [ "$BASE_REF" = main ]; then
      # Work landed on main: the issue is done (GitHub closes it via "Closes #"; labels are ours).
      DONE_REMOVE="factory:stage/building,factory:stage/review,factory:approved,factory:ready,factory:needs-human,factory:build,factory:planned"
      F=$(feature_thread_of_branch "$HEAD_REF" || true)
      if [ -n "$F" ]; then
        THREAD=$F
        items=$(items_add '[]' '{thread: $t, close: true, add: ["factory:done"], remove: ($r | split(","))}' --arg t "$F" --arg r "$DONE_REMOVE")
        out_batch feature_merged "feature PR merged: brief #$F is done" "$items"; exit 0
      fi
      T=$(thread_of_branch "$HEAD_REF" || true)
      [ -n "$T" ] || skip none "merged $HEAD_REF into main: not a ticket or feature branch"
      THREAD=$T
      items=$(items_add '[]' '{thread: $t, close: true, add: ["factory:done"], remove: ($r | split(","))}' --arg t "$T" --arg r "$DONE_REMOVE")
      REASON="ticket #$T merged into main"
      # A brief delivered without a feature branch (one ticket) is done when its tickets are.
      B=$(gh issue view "$T" --repo "$REPO" --json body --jq '.body // ""' | grep -oE 'factory-plan: brief-[0-9]+/' | head -1 | grep -oE '[0-9]+' || true)
      if [ -n "$B" ] && ! branch_exists "feature/$B"; then
        if plan_tickets "$B" | jq -e --argjson m "$T" 'length > 0 and all(.[]; .state == "closed" or .number == $m)' >/dev/null; then
          items=$(items_add "$items" '{thread: $b, close: true, add: ["factory:done"], remove: ($r | split(",")),
              comment: ("**Factory** · brief #" + $b + " is done: its work (ticket #" + $t + ") is merged into `main`.")}' \
            --arg b "$B" --arg t "$T" --arg r "$DONE_REMOVE")
          REASON="$REASON; brief #$B is done"
        fi
      fi
      out_batch ticket_merged_main "$REASON" "$items"; exit 0
    fi
    N=$(feature_thread_of_branch "$BASE_REF" || true)
    [ -n "$N" ] || skip none "merged into $BASE_REF, not main or a feature branch"
    THREAD=$N
    T=$(thread_of_branch "$(ev .pull_request.head.ref)" || true)
    [ -n "$T" ] || skip none "merged branch $(ev .pull_request.head.ref) is not a ticket branch"
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    brief_step "$N" "$T"
    ;;

  *) skip none "event $GITHUB_EVENT_NAME not handled" ;;
esac
