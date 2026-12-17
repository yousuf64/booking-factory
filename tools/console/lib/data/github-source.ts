// Live data straight from GitHub. Stores nothing: every view is rebuilt from the factory's
// labels, PRs, reviews, workflow runs and artifacts (see .factory/contract.md).
import { artifactFiles, fileAt, gh } from "./github.ts";
import {
  briefOfBody,
  crewOfBody,
  parseCrewConfig,
  parseAgentTitle,
  secondsBetween,
  stageOf,
  summarizeTrace,
  summaryOf,
  threadOfBranch,
} from "./derive.ts";
import type {
  AgentRun,
  Bots,
  CrewAgent,
  CrewItem,
  CrewView,
  DocFile,
  FactorySource,
  PrInfo,
  RouteRecord,
  RouterRun,
  RunDetail,
  RunRecord,
  Snapshot,
  StepInfo,
  ThreadView,
  Ticket,
  TimelineEvent,
  WorkflowRun,
} from "./types.ts";

type GhRun = {
  id: number;
  name: string;
  path: string;
  display_title: string;
  event: string;
  actor?: { login: string };
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  html_url: string;
  head_branch: string | null;
  head_sha: string;
};
type GhArtifact = { id: number; name: string; expired: boolean; created_at?: string; workflow_run?: { id: number } };
type GhLabel = { name: string };
type GhIssue = {
  number: number;
  title: string;
  state: string;
  html_url: string;
  labels: GhLabel[];
  updated_at: string;
  created_at?: string;
  body?: string | null;
  pull_request?: unknown;
};
type GhPrFile = { filename: string; status: string; blob_url: string };
type GhPull = {
  number: number;
  title: string;
  state: string;
  merged_at: string | null;
  created_at: string;
  closed_at: string | null;
  html_url: string;
  head: { ref: string; sha: string };
  user: { login: string };
};
type GhReview = { user: { login: string } | null; state: string; submitted_at: string; body: string; commit_id: string; html_url: string };
type GhCommit = { sha: string; author: { login: string } | null; commit: { message: string; author: { name: string }; committer: { date: string } }; html_url: string };
type GhComment = { user: { login: string; type: string }; created_at: string; body: string; html_url: string };
type GhEvent = { event: string; actor: { login: string } | null; created_at: string; label?: { name: string } };
type GhJob = { steps?: { name: string; status: string; conclusion: string | null; started_at: string | null; completed_at: string | null }[] };

const TTL_MS = 30_000;

// `name` holds the run-name for workflows that set one, so workflows are told apart by file.
function workflowOf(r: GhRun): string {
  const file = r.path.split("/").pop()?.replace(/@.*$/, "") ?? "";
  return (
    { "factory-agent.yml": "Factory agent", "factory-route.yml": "Factory router", "factory-watchdog.yml": "Factory watchdog", "ci.yml": "CI" }[file] ??
    r.name
  );
}

function toRun(r: GhRun): WorkflowRun {
  return {
    runId: r.id,
    workflow: workflowOf(r),
    title: r.display_title,
    event: r.event,
    actor: r.actor?.login ?? "",
    status: r.status,
    conclusion: r.conclusion,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    url: r.html_url,
    headBranch: r.head_branch,
    headSha: r.head_sha,
  };
}

function firstLine(s: string | null | undefined, n = 140): string {
  const line = (s ?? "").split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  return line.length > n ? `${line.slice(0, n - 1)}…` : line;
}

const WEEK_MS = 7 * 24 * 3600 * 1000;

// The router's CI watch (post-merge red) files flakes and CI fixes like a crew agent would,
// so it shows with the crew: no agent, no settings, always on.
const CI_WATCH = {
  role: "ci",
  name: "CI watch",
  level: "propose",
  when: "on red CI after a merge (main, feature/*)",
  does: "Built into the router: reruns the failed jobs once; a pass is a flake and gets an issue; a real break gets a CI-fix issue for the coder whose ticket caused it.",
  limits: ["one rerun", "one fix per red streak", "never twice for the same commit"],
};

/** Crew agents from the config, their home issues, last runs, open PRs and what they filed. */
function buildCrew(configYml: string | undefined, issues: GhIssue[], pulls: GhPull[], agentRuns: AgentRun[]): CrewView | undefined {
  const config = configYml ? parseCrewConfig(configYml) : {};
  const now = Date.now();
  const labelsOf = (i: GhIssue) => i.labels.map((l) => l.name);
  const feed: CrewItem[] = [];
  for (const i of issues) {
    if (i.pull_request) continue;
    const labels = labelsOf(i);
    const role = crewOfBody(i.body);
    if (!role || !(labels.includes("factory:crew") || labels.includes("factory:ci-fix") || labels.includes("factory:needs-human"))) continue;
    feed.push({ at: i.created_at ?? i.updated_at, role, kind: "issue", number: i.number, title: i.title, url: i.html_url, state: i.state, labels });
  }
  for (const p of pulls) {
    if (!p.head.ref.startsWith("crew/release-notes-")) continue;
    feed.push({ at: p.created_at, role: "scribe", kind: "pr", number: p.number, title: p.title, url: p.html_url, state: p.merged_at ? "merged" : p.state, labels: [] });
  }
  feed.sort((a, b) => b.at.localeCompare(a.at));

  const agents: CrewAgent[] = Object.entries(config).map(([role, c]) => {
    const home = issues.find(
      (i) => !i.pull_request && i.state === "open" && labelsOf(i).includes("factory:crew-home") && (i.body ?? "").includes(`factory-crew-home: ${role}`),
    );
    const runs = agentRuns.filter((r) => r.role === role);
    const last = runs[0];
    const report = (last?.record?.report ?? {}) as Record<string, unknown>;
    const crewFacts = (last?.record?.facts as { crew?: { filed?: { number: number }[] } } | undefined)?.crew;
    const openPr = pulls.find((p) => p.state === "open" && role === "scribe" && p.head.ref.startsWith("crew/release-notes-"));
    const limits = Object.entries(c)
      .filter(([k]) => k.startsWith("max_"))
      .map(([k, v]) => `${k.replace(/^max_/, "max ").replace(/_/g, " ")}: ${v}`);
    return {
      role,
      name: role === "scribe" ? "Release scribe" : role.charAt(0).toUpperCase() + role.slice(1),
      kind: "agent" as const,
      enabled: c.enabled === "true",
      level: c.level ?? "observe",
      when: c.when ?? "",
      does: c.does ?? "",
      limits,
      home: home ? { number: home.number, url: home.html_url } : undefined,
      lastRun: last
        ? {
            runId: last.runId,
            url: last.url,
            status: last.status,
            conclusion: last.conclusion,
            outcome: last.record?.outcome,
            failure: last.record?.failure ?? null,
            at: last.createdAt,
            summary: typeof report.summary === "string" ? report.summary : "",
            filed: (crewFacts?.filed ?? []).map((f) => f.number),
          }
        : undefined,
      runs: runs.length,
      week: feed.filter((f) => f.role === role && now - Date.parse(f.at) < WEEK_MS).length,
      openPr: openPr ? { number: openPr.number, title: openPr.title, url: openPr.html_url } : undefined,
      needsHuman: Boolean(home && labelsOf(home).includes("factory:needs-human")),
    };
  });
  if (agents.length === 0 && feed.length === 0) return undefined;
  agents.push({
    ...CI_WATCH,
    kind: "router",
    enabled: true,
    runs: 0,
    week: feed.filter((f) => f.role === "ci" && now - Date.parse(f.at) < WEEK_MS).length,
    needsHuman: false,
  });
  return { agents, feed: feed.slice(0, 30) };
}

export class GitHubSource implements FactorySource {
  private snap?: { at: number; data: Snapshot };
  private repo: string;
  private bots: Bots;

  constructor(repo: string, bots: Bots) {
    this.repo = repo;
    this.bots = bots;
  }

  private async artifactsByRun(): Promise<Map<number, GhArtifact[]>> {
    const { artifacts } = await gh<{ artifacts: GhArtifact[] }>(`/repos/${this.repo}/actions/artifacts?per_page=100`);
    const map = new Map<number, GhArtifact[]>();
    for (const a of artifacts) {
      if (a.expired || !a.workflow_run) continue;
      const list = map.get(a.workflow_run.id) ?? [];
      list.push(a);
      map.set(a.workflow_run.id, list);
    }
    return map;
  }

  private async readJson<T>(artifact?: GhArtifact | { id: number }): Promise<T | undefined> {
    if (!artifact) return undefined;
    try {
      const files = await artifactFiles(this.repo, artifact.id);
      const text = Object.values(files)[0];
      return text ? (JSON.parse(text) as T) : undefined;
    } catch {
      return undefined; // an unreadable record shouldn't break the page
    }
  }

  async snapshot(opts?: { fresh?: boolean }): Promise<Snapshot> {
    if (!opts?.fresh && this.snap && Date.now() - this.snap.at < TTL_MS) return this.snap.data;

    const [runsRes, artifacts, issues, pulls, configYml] = await Promise.all([
      gh<{ workflow_runs: GhRun[] }>(`/repos/${this.repo}/actions/runs?per_page=100`),
      this.artifactsByRun(),
      gh<GhIssue[]>(`/repos/${this.repo}/issues?state=all&per_page=100&sort=updated`),
      gh<GhPull[]>(`/repos/${this.repo}/pulls?state=all&per_page=100`),
      fileAt(this.repo, ".factory/config.yml", "main").catch(() => undefined),
    ]);
    const runs = runsRes.workflow_runs;

    const agentRuns: AgentRun[] = await Promise.all(
      runs
        .filter((r) => workflowOf(r) === "Factory agent")
        .map(async (r) => {
          const parts = parseAgentTitle(r.display_title);
          const recordArtifact = artifacts.get(r.id)?.find((a) => a.name.startsWith("factory-run-"));
          const record = await this.readJson<RunRecord>(recordArtifact);
          return { ...toRun(r), ...parts, record };
        }),
    );

    const routerRuns: RouterRun[] = runs
      .filter((r) => workflowOf(r) === "Factory router")
      .map((r) => {
        const a = artifacts.get(r.id)?.find((x) => x.name.startsWith("factory-route-"));
        const m = a ? /^factory-route-(\d+)-/.exec(a.name) : null;
        return { ...toRun(r), thread: m ? Number(m[1]) : null };
      });

    const ciRuns = runs.filter((r) => workflowOf(r) === "CI").map(toRun);

    // Latest PR per factory thread (an open one wins over closed ones). A brief's design PR
    // (factory/brief-<n>) belongs to the brief; brief and ticket numbers never collide.
    const prByThread = new Map<number, GhPull>();
    for (const p of pulls) {
      const t = threadOfBranch(p.head.ref);
      if (t == null) continue;
      const cur = prByThread.get(t);
      if (!cur || (cur.state !== "open" && p.state === "open") || (cur.state === p.state && p.number > cur.number)) {
        prByThread.set(t, p);
      }
    }

    // A crew agent's home issue is its log, not work: it lives on the Crew page only.
    const isHome = (i: GhIssue) => i.labels.some((l) => l.name === "factory:crew-home");
    const factoryIssues = issues.filter(
      (i) => !i.pull_request && !isHome(i) && (i.labels.some((l) => l.name.startsWith("factory:")) || prByThread.has(i.number)),
    );

    const tickets: Ticket[] = await Promise.all(
      factoryIssues.map(async (i) => {
        const p = prByThread.get(i.number);
        let pr: PrInfo | undefined;
        if (p) {
          pr = {
            number: p.number,
            title: p.title,
            state: p.state,
            merged: Boolean(p.merged_at),
            headRef: p.head.ref,
            headSha: p.head.sha,
            author: p.user.login,
            url: p.html_url,
          };
          if (p.state === "open") {
            const reviews = await gh<GhReview[]>(`/repos/${this.repo}/pulls/${p.number}/reviews?per_page=100`);
            const last = reviews.filter((r) => r.state !== "COMMENTED").at(-1);
            if (last) {
              pr.lastReviewState = last.state;
              pr.lastReviewBy = last.user?.login;
            }
          }
        }
        const ci = pr ? ciRuns.find((c) => c.headSha === pr!.headSha) : undefined;
        const active = agentRuns.find((r) => r.thread === i.number && r.status !== "completed");
        const labels = i.labels.map((l) => l.name);
        const brief = labels.includes("factory:brief");
        // The spec run that asked the open questions (runs are newest first).
        const asked = brief && labels.includes("factory:needs-answers")
          ? agentRuns.find((r) => r.thread === i.number && r.role === "spec" && r.record?.report?.outcome === "questions")?.record
          : undefined;
        return {
          number: i.number,
          kind: brief ? ("brief" as const) : ("ticket" as const),
          brief: brief ? undefined : briefOfBody(i.body),
          crew: crewOfBody(i.body),
          questions: asked
            ? {
                count: typeof asked.report?.questions === "number" ? asked.report.questions : undefined,
                round: asked.round,
                max: asked.round_max ?? undefined,
                url: asked.facts?.comment_url ?? undefined,
              }
            : undefined,
          title: i.title,
          state: i.state,
          url: i.html_url,
          labels,
          pr,
          updatedAt: i.updated_at,
          ciOnHead: ci ? { status: ci.status, conclusion: ci.conclusion, url: ci.url } : undefined,
          activeRun: active ? { title: active.title, url: active.url } : undefined,
          stage: stageOf({
            issueState: i.state,
            labels,
            pr,
            ciRunning: Boolean(ci && ci.status !== "completed"),
            activeRole: active?.role,
          }),
        };
      }),
    );

    for (const t of tickets) {
      if (t.kind === "brief") t.children = tickets.filter((c) => c.brief === t.number).map((c) => c.number).sort((a, b) => a - b);
    }

    const data: Snapshot = {
      repo: this.repo,
      source: "github",
      fetchedAt: new Date().toISOString(),
      bots: this.bots,
      tickets: tickets.sort((a, b) => b.number - a.number),
      agentRuns,
      routerRuns,
      ciRuns,
      crew: buildCrew(configYml, issues, pulls, agentRuns),
    };
    this.snap = { at: Date.now(), data };
    return data;
  }

  async runDetail(runId: number): Promise<RunDetail | null> {
    const snap = await this.snapshot();
    let run = snap.agentRuns.find((r) => r.runId === runId);
    if (!run) {
      try {
        const r = await gh<GhRun>(`/repos/${this.repo}/actions/runs/${runId}`);
        if (workflowOf(r) !== "Factory agent") return null;
        run = { ...toRun(r), ...parseAgentTitle(r.display_title) };
      } catch {
        return null;
      }
    }

    const { artifacts } = await gh<{ artifacts: GhArtifact[] }>(`/repos/${this.repo}/actions/runs/${runId}/artifacts`);
    const record = run.record ?? (await this.readJson<RunRecord>(artifacts.find((a) => a.name.startsWith("factory-run-"))));
    const traceArtifact = artifacts.find((a) => a.name.startsWith("factory-trace-"));
    const trace = traceArtifact ? summarizeTrace(await this.readJson<unknown>(traceArtifact)) : undefined;

    let decision: RouteRecord | undefined;
    if (record?.route_run) {
      try {
        const rr = await gh<{ artifacts: GhArtifact[] }>(`/repos/${this.repo}/actions/runs/${record.route_run}/artifacts`);
        decision = await this.readJson<RouteRecord>(rr.artifacts.find((a) => a.name.startsWith("factory-route-")));
      } catch {
        /* router run may be gone */
      }
    }

    const jobs = await gh<{ jobs: GhJob[] }>(`/repos/${this.repo}/actions/runs/${runId}/jobs`);
    const steps: StepInfo[] = (jobs.jobs[0]?.steps ?? [])
      .filter((s) => !/^(Set up job|Complete job|Post )/.test(s.name))
      .map((s) => ({ name: s.name, status: s.status, conclusion: s.conclusion, seconds: secondsBetween(s.started_at, s.completed_at) }));

    return { run: { ...run, record }, decision, steps, trace };
  }

  async thread(number: number): Promise<ThreadView | null> {
    const snap = await this.snapshot();
    const ticket = snap.tickets.find((t) => t.number === number);
    if (!ticket) return null;
    const events: TimelineEvent[] = [];
    const R = this.repo;

    // Labels people and workflows put on the issue.
    const issueEvents = await gh<GhEvent[]>(`/repos/${R}/issues/${number}/events?per_page=100`);
    for (const e of issueEvents) {
      if ((e.event === "labeled" || e.event === "unlabeled") && e.label?.name.startsWith("factory:")) {
        events.push({
          at: e.created_at,
          kind: "label",
          actor: e.actor?.login ?? "",
          text: `${e.event === "labeled" ? "added" : "removed"} ${e.label.name}`,
          tone: e.label.name === "factory:needs-human" && e.event === "labeled" ? "bad" : "info",
        });
      } else if (e.event === "closed" || e.event === "reopened") {
        events.push({ at: e.created_at, kind: "label", actor: e.actor?.login ?? "", text: `${e.event} the issue` });
      }
    }

    // Router decisions recorded for this thread.
    const routerArtifacts = (
      await gh<{ artifacts: GhArtifact[] }>(`/repos/${R}/actions/artifacts?per_page=100`)
    ).artifacts.filter((a) => !a.expired && a.name.startsWith(`factory-route-${number}-`));
    const decisions = await Promise.all(
      routerArtifacts.map(async (a) => ({ a, d: await this.readJson<RouteRecord>(a) })),
    );
    for (const { a, d } of decisions) {
      if (!d) continue;
      const run = snap.routerRuns.find((r) => r.runId === a.workflow_run?.id);
      const text =
        d.action === "dispatch"
          ? `→ ${d.role} · round ${d.round}`
          : d.action === "label"
            ? `labels: +${(d.add ?? []).join(" +") || "—"}`
            : d.action === "reply"
              ? `replied (${d.rule})`
              : d.action === "batch"
                ? `${d.rule.replace(/_/g, " ")}: ${d.items?.length ?? 0} action(s)`
                : `skipped (${d.rule})`;
      events.push({
        at: run?.createdAt ?? a.created_at ?? "",
        kind: "route",
        actor: "router",
        text,
        detail: `rule ${d.rule}: ${d.reason}`,
        url: run?.url,
        tone: d.action === "skip" ? "info" : d.rule.includes("limit") ? "bad" : undefined,
      });
    }

    // Agent runs on this thread.
    for (const r of snap.agentRuns.filter((x) => x.thread === number)) {
      const rec = r.record;
      const failed = rec ? rec.outcome !== "ok" && rec.outcome !== "skipped" && rec.v === 1 : r.conclusion === "failure";
      events.push({
        at: r.createdAt,
        kind: "agent",
        actor: r.role,
        text: `${r.role} round ${r.round ?? "?"}${r.ciFix ? " · CI fix" : ""}: ${rec ? rec.outcome + (rec.failure ? ` (${rec.failure})` : "") : r.status}`,
        detail: [
          rec?.session && `${rec.session} session`,
          rec?.turns != null && `${rec.turns} turns`,
          summaryOf(rec),
        ]
          .filter(Boolean)
          .join(" · "),
        url: `/runs/${r.runId}`,
        tone: failed ? "bad" : rec ? "good" : undefined,
      });
    }

    // CI on the factory branch (a brief's design branch for briefs).
    const branch = ticket.pr?.headRef ?? `factory/${number}`;
    for (const c of snap.ciRuns.filter((x) => x.headBranch === branch)) {
      events.push({
        at: c.updatedAt,
        kind: "ci",
        actor: "CI",
        text: c.status !== "completed" ? `running on ${c.headSha.slice(0, 7)}` : `${c.conclusion} on ${c.headSha.slice(0, 7)}`,
        url: c.url,
        tone: c.conclusion === "success" ? "good" : c.conclusion === "failure" ? "bad" : "info",
      });
    }

    // PR, commits, reviews and comments.
    const pr = ticket.pr;
    if (pr) {
      const full = await gh<GhPull>(`/repos/${R}/pulls/${pr.number}`);
      events.push({ at: full.created_at, kind: "pr", actor: full.user.login, text: `opened PR #${pr.number}`, detail: full.title, url: full.html_url });
      if (full.merged_at) events.push({ at: full.merged_at, kind: "pr", actor: "", text: `merged PR #${pr.number}`, tone: "good" });
      else if (full.closed_at) events.push({ at: full.closed_at, kind: "pr", actor: "", text: `closed PR #${pr.number}` });

      const [commits, reviews, prComments] = await Promise.all([
        gh<GhCommit[]>(`/repos/${R}/pulls/${pr.number}/commits?per_page=100`),
        gh<GhReview[]>(`/repos/${R}/pulls/${pr.number}/reviews?per_page=100`),
        gh<GhComment[]>(`/repos/${R}/issues/${pr.number}/comments?per_page=100`),
      ]);
      for (const c of commits) {
        events.push({
          at: c.commit.committer.date,
          kind: "commit",
          actor: c.author?.login ?? c.commit.author.name,
          text: `pushed ${c.sha.slice(0, 7)}`,
          detail: firstLine(c.commit.message),
          url: c.html_url,
        });
      }
      for (const r of reviews) {
        events.push({
          at: r.submitted_at,
          kind: "review",
          actor: r.user?.login ?? "",
          text: `${r.state.toLowerCase().replace("_", " ")} on ${r.commit_id.slice(0, 7)}`,
          detail: firstLine(r.body.replace(/\*\*/g, "")),
          url: r.html_url,
          tone: r.state === "APPROVED" ? "good" : r.state === "CHANGES_REQUESTED" ? "warn" : "info",
        });
      }
      for (const c of prComments) {
        events.push({ at: c.created_at, kind: "comment", actor: c.user.login, text: "commented on the PR", detail: firstLine(c.body.replace(/\*\*/g, "")), url: c.html_url });
      }
    }
    const issueComments = await gh<GhComment[]>(`/repos/${R}/issues/${number}/comments?per_page=100`);
    for (const c of issueComments) {
      events.push({
        at: c.created_at,
        kind: "comment",
        actor: c.user.login,
        text: "commented on the issue",
        detail: firstLine(c.body.replace(/\*\*/g, "")),
        url: c.html_url,
        tone: /stopped|needs to decide|watchdog/i.test(c.body) ? "bad" : undefined,
      });
    }

    events.sort((a, b) => a.at.localeCompare(b.at));
    if (ticket.kind === "brief") {
      // The spec, ADRs and plan the design PR adds or changes.
      let docs: DocFile[] = [];
      if (pr) {
        const files = await gh<GhPrFile[]>(`/repos/${R}/pulls/${pr.number}/files?per_page=100`);
        docs = files
          .filter((f) => /^docs\/(specs|adr|plans)\//.test(f.filename))
          .map((f) => ({ path: f.filename, status: f.status, url: pr.merged ? `https://github.com/${R}/blob/main/${f.filename}` : f.blob_url }));
      }
      return { ticket, events, docs };
    }
    const notes = pr ? await fileAt(R, `.factory/notes/${number}.md`, pr.headRef) : undefined;
    return { ticket, events, notes };
  }
}
