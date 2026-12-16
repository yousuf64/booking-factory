#!/usr/bin/env bash
# Factory router: decides what a GitHub event means for the factory.
#
# Input (env): GITHUB_EVENT_NAME, GITHUB_EVENT_PATH, REPO, CODER_BOT, REVIEWER_BOT,
#              MAX_ROUNDS, MAX_CI_FIXES, PAUSED
# Output: one JSON decision on stdout:
#   { action: dispatch|label|skip, rule, reason, thread, role, round, trigger, sha, ci_run,
#     note, add: [labels], remove: [labels], comment }
# The workflow carries the decision out (dispatch, labels, comment) and records it.
# Agents never move a ticket forward; only this table does (approach B, see contract).
set -euo pipefail

E="$GITHUB_EVENT_PATH"
ev() { jq -r "$1" "$E"; }
MAX_ROUNDS="${MAX_ROUNDS:-3}"
MAX_CI_FIXES="${MAX_CI_FIXES:-2}"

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
  gh pr list --repo "$REPO" --head "$1" --state open --json number,headRefOid,isCrossRepository \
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

THREAD=""
case "$GITHUB_EVENT_NAME" in

  # ── A person marks a ticket ready ─────────────────────────────────────────
  issues)
    [ "$(ev .action)" = labeled ] || skip none "not a label event"
    [ "$(ev .label.name)" = "factory:ready" ] || skip none "label is not factory:ready"
    is_person "$(ev .sender.type)" || skip none "factory:ready added by a bot"
    can_write "$(ev .sender.login)" || skip no_permission "$(ev .sender.login) can't write to the repo"
    [ -z "$(ev '.issue.pull_request // empty')" ] || skip none "factory:ready on a PR, not an issue"
    THREAD=$(ev .issue.number)
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    out dispatch ready_label "ready label added by a person" \
      thread="$THREAD" role=coder round=1 trigger=ready \
      add="factory:stage/building" remove="factory:ready,factory:needs-human,factory:approved"
    ;;

  # ── CI finished on a factory branch ───────────────────────────────────────
  workflow_run)
    BR=$(ev .workflow_run.head_branch); SHA=$(ev .workflow_run.head_sha)
    CONC=$(ev .workflow_run.conclusion); RUN_URL=$(ev .workflow_run.html_url)
    AUTHOR=$(ev '.workflow_run.head_commit.author.name // ""')
    THREAD=$(thread_of_branch "$BR" || true)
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
        [ "$(reviewed_sha "$PR" "$SHA")" = 0 ] || skip already_reviewed "reviewer already reviewed $SHA"
        if [ "$AUTHOR" = "$CODER_BOT" ]; then WHO="a coder commit"; else WHO="a commit by $AUTHOR"; fi
        out dispatch ci_green "CI green on $WHO" \
          thread="$THREAD" role=reviewer round="$ROUND" trigger=ci_green sha="$SHA" \
          add="factory:stage/review" remove="factory:stage/building,factory:approved"
        ;;
      failure|timed_out)
        [ "$AUTHOR" = "$CODER_BOT" ] || skip person_ci "CI red on a commit by $AUTHOR; a person is working on it"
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
    BR=$(ev .pull_request.head.ref); THREAD=$(thread_of_branch "$BR" || true)
    [ -n "$THREAD" ] || skip none "review on a non-factory PR"
    [ "$(ev '.pull_request.head.repo.full_name // ""')" = "$REPO" ] || skip fork "review on a PR from another repository"
    STATE=$(ev .review.state); SENDER=$(ev .sender.login); PR=$(ev .pull_request.number)
    [ "$PAUSED" = true ] && skip paused "factory is paused"
    if [ "$SENDER" = "$REVIEWER_BOT" ]; then
      case "$STATE" in
        approved)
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
    case "$BODY" in
      "/code"|"/code "*|/code$'\n'*|/code$'\r'*) CMD=code ;;
      "/review"|"/review "*|/review$'\n'*|/review$'\r'*) CMD=review ;;
      *)
        # Something that looks like a slash command but isn't one: say so on factory tickets,
        # so a typo (e.g. /coder) doesn't fail silently.
        WORD=$(printf '%s' "$BODY" | head -n 1 | grep -oE '^/[A-Za-z][A-Za-z0-9_-]*' || true)
        [ -n "$WORD" ] || skip none "no factory command"
        N=$(ev .issue.number)
        if [ -n "$(ev '.issue.pull_request // empty')" ]; then
          [ "$(gh pr view "$N" --repo "$REPO" --json isCrossRepository --jq .isCrossRepository)" = false ] || skip fork "command on a PR from another repository"
          THREAD=$(thread_of_branch "$(gh pr view "$N" --repo "$REPO" --json headRefName --jq .headRefName)" || true)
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
      THREAD=$(thread_of_branch "$BR" || true); PR=$N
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

  *) skip none "event $GITHUB_EVENT_NAME not handled" ;;
esac
