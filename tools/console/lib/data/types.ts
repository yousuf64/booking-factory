// Shapes the console reads. Mirrors .factory/contract.md (v1), tolerating v0 records and
// unknown values: the factory will grow new outcomes and failure categories.

export type Stage =
  | "ready"
  | "building"
  | "waiting_ci"
  | "review"
  | "changes"
  | "approved"
  | "needs_human"
  | "done"
  | "other";

export interface RunRecord {
  v?: number;
  thread: number;
  role: string;
  round: number;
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
  bots: { coder: string; reviewer: string };
  tickets: Ticket[];
  agentRuns: AgentRun[];
  routerRuns: RouterRun[];
  ciRuns: WorkflowRun[];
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

export interface ThreadView {
  ticket: Ticket;
  events: TimelineEvent[];
  notes?: string;
}

export interface FactorySource {
  /** `fresh` skips the short in-memory cache (the caller enforces a minimum interval). */
  snapshot(opts?: { fresh?: boolean }): Promise<Snapshot>;
  runDetail(runId: number): Promise<RunDetail | null>;
  thread(number: number): Promise<ThreadView | null>;
}
