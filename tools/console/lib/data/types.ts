// Shapes the console reads. Mirrors .factory/contract.md (v2), tolerating v0 records and
// unknown values: the factory will grow new outcomes and failure categories.

export type Stage =
  | "proposed" // filed by the crew (or the router's CI watch), waiting for a person to pick it up
  | "planned"
  | "ready"
  | "building"
  | "waiting_ci"
  | "review"
  | "changes"
  | "approved"
  | "needs_human"
  | "done"
  | "other"
  // briefs (slice 2)
  | "spec"
  | "architecture"
  | "plan"
  | "tickets_created"
  | "delivery"
  | "final_review";

export interface RunRecord {
  v?: number;
  thread: number;
  role: string;
  round: number;
  /** The round limit for this role (spec: question rounds; others: review rounds). */
  round_max?: number | null;
  run_id: string;
  trigger?: string;
  route_run?: string;
  bot?: string;
  session?: string;
  session_id?: string;
  turns?: number;
  duration_s?: number;
  outcome: string;
  failure?: string | null;
  reason?: string;
  facts?: {
    head_before?: string;
    head_after?: string;
    review?: { id?: number; state?: string; commit_id?: string };
    /** The role's latest comment on the issue during the run. */
    comment_url?: string | null;
  };
  started_at?: string;
  report?: Record<string, unknown>;
  /** v0 records put the agent's report here. */
  structured?: Record<string, unknown>;
}

export interface RouteRecord {
  action: string;
  rule: string;
  reason: string;
  thread?: string;
  role?: string;
  round?: string;
  trigger?: string;
  sha?: string;
  ci_run?: string;
  note?: string;
  add?: string[];
  remove?: string[];
  comment?: string;
  /** Batch decisions (briefs in delivery): several actions from one event. */
  items?: Record<string, unknown>[];
  route_run?: string;
  event?: string;
  sender?: string;
}

export interface ArtifactRef {
  id: number;
  name: string;
}

export interface WorkflowRun {
  runId: number;
  workflow: string;
  title: string;
  event: string;
  actor: string;
  status: string;
  conclusion: string | null;
  createdAt: string;
  updatedAt: string;
  url: string;
  headBranch: string | null;
  headSha: string;
}

export interface AgentRun extends WorkflowRun {
  role: string;
  thread: number | null;
  round: number | null;
  ciFix: boolean;
  record?: RunRecord;
}

export interface RouterRun extends WorkflowRun {
  thread: number | null;
  decision?: RouteRecord;
}

export interface PrInfo {
  number: number;
  title: string;
  state: string;
  merged: boolean;
  headRef: string;
  headSha: string;
  author: string;
  url: string;
  lastReviewState?: string;
  lastReviewBy?: string;
}

export interface Ticket {
  number: number;
  /** "brief" for issues labeled factory:brief; missing in older demo data (= ticket). */
  kind?: "ticket" | "brief";
  /** Filed by a crew agent ("gardener") or the router's CI watch ("ci"). */
  crew?: string;
  /** For tickets created from a plan: the brief they came from. */
  brief?: number;
  /** For briefs: the tickets their merged plan created. */
  children?: number[];
  /** For briefs waiting for answers: from the spec run that asked (its report and facts). */
  questions?: { count?: number; round?: number; max?: number; url?: string };
  title: string;
  state: string;
  url: string;
  labels: string[];
  stage: Stage;
  pr?: PrInfo;
  updatedAt: string;
  ciOnHead?: { status: string; conclusion: string | null; url: string };
  activeRun?: { title: string; url: string };
}

export interface Snapshot {
  repo: string;
  source: "demo" | "github";
  fetchedAt: string;
  bots: Bots;
  tickets: Ticket[];
  agentRuns: AgentRun[];
  routerRuns: RouterRun[];
  ciRuns: WorkflowRun[];
  /** Standing agents (missing in older demo data). */
  crew?: CrewView;
}

export interface CrewAgent {
  role: string;
  name: string;
  /** "router" for the CI watch built into the router: no agent, no config, always on. */
  kind: "agent" | "router";
  enabled: boolean;
  level: string;
  when: string;
  does: string;
  limits: string[];
  home?: { number: number; url: string };
  lastRun?: { runId: number; url: string; status: string; conclusion: string | null; outcome?: string; failure?: string | null; at: string; summary: string; filed: number[] };
  runs: number;
  /** Issues and PRs it filed in the last 7 days. */
  week: number;
  openPr?: { number: number; title: string; url: string };
  needsHuman: boolean;
}

export interface CrewItem {
  at: string;
  role: string;
  kind: "issue" | "pr";
  number: number;
  title: string;
  url: string;
  state: string;
  labels: string[];
}

export interface CrewView {
  agents: CrewAgent[];
  feed: CrewItem[];
}

export interface Bots {
  coder: string;
  reviewer: string;
  designer?: string;
}

/** What a person should do next on a ticket or brief (null: nothing, it's moving or done). */
export interface YourTurn {
  kind: "needs_human" | "answer" | "review" | "merge" | "start";
  text: string;
  action: string;
  href: string;
}

export interface StepInfo {
  name: string;
  status: string;
  conclusion: string | null;
  seconds: number | null;
}

export interface TraceStep {
  n: number;
  tool: string;
  summary: string;
  isError?: boolean;
}

export interface TraceSummary {
  toolCounts: Record<string, number>;
  steps: TraceStep[];
  finalText?: string;
}

export interface RunDetail {
  run: AgentRun;
  decision?: RouteRecord;
  steps: StepInfo[];
  trace?: TraceSummary;
}

export type TimelineKind = "label" | "route" | "agent" | "ci" | "review" | "commit" | "comment" | "pr";

export interface TimelineEvent {
  at: string;
  kind: TimelineKind;
  actor: string;
  text: string;
  detail?: string;
  url?: string;
  tone?: "good" | "bad" | "warn" | "info";
}

export interface DocFile {
  path: string;
  status: string;
  url: string;
}

export interface ThreadView {
  ticket: Ticket;
  events: TimelineEvent[];
  notes?: string;
  /** Briefs: the spec, ADRs and plan on the design PR. */
  docs?: DocFile[];
}

export interface FactorySource {
  /** `fresh` skips the short in-memory cache (the caller enforces a minimum interval). */
  snapshot(opts?: { fresh?: boolean }): Promise<Snapshot>;
  runDetail(runId: number): Promise<RunDetail | null>;
  thread(number: number): Promise<ThreadView | null>;
}
