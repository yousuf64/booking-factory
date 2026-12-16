// Pure helpers that turn raw factory facts into what the console shows. No I/O here.
import type { PrInfo, RunRecord, Stage, TraceSummary, TraceStep } from "./types.ts";

/** "coder · #12 · r2 · ci-fix" → parts (see the contract's run-name format). */
export function parseAgentTitle(title: string) {
  const m = /^(\w+) · #(\d+) · r(\d+)( · ci-fix)?/.exec(title);
  if (!m) return { role: "unknown", thread: null as number | null, round: null as number | null, ciFix: false };
  return { role: m[1], thread: Number(m[2]), round: Number(m[3]), ciFix: Boolean(m[4]) };
}

export function threadOfBranch(branch: string | null | undefined): number | null {
  const m = /^factory\/(\d+)$/.exec(branch ?? "");
  return m ? Number(m[1]) : null;
}

/** The agent's own report: `report` in v1 records, `structured` in v0. */
export function reportOf(rec?: RunRecord): Record<string, unknown> {
  return (rec?.report ?? rec?.structured ?? {}) as Record<string, unknown>;
}

export function summaryOf(rec?: RunRecord): string {
  const s = reportOf(rec).summary;
  return typeof s === "string" ? s : "";
}

/** Stage is derived from GitHub state every time; the console never stores it. */
export function stageOf(input: {
  issueState: string;
  labels: string[];
  pr?: PrInfo;
  ciRunning: boolean;
  activeRole?: string;
}): Stage {
  const { issueState, labels, pr, ciRunning, activeRole } = input;
  const has = (l: string) => labels.includes(l);
  if (issueState === "closed" || pr?.merged || has("factory:done")) return "done";
  if (has("factory:needs-human")) return "needs_human";
  if (activeRole === "coder") return "building";
  if (activeRole === "reviewer") return "review";
  if (pr && pr.state === "open" && ciRunning) return "waiting_ci";
  if (has("factory:approved")) return "approved";
  if (has("factory:stage/review")) return "review";
  if (has("factory:stage/building")) return pr?.lastReviewState === "CHANGES_REQUESTED" ? "changes" : "building";
  if (has("factory:ready")) return "ready";
  return "other";
}

export const STAGES: { stage: Stage; label: string; needsPerson?: boolean }[] = [
  { stage: "ready", label: "Ready" },
  { stage: "building", label: "Building" },
  { stage: "waiting_ci", label: "Waiting for CI" },
  { stage: "review", label: "In review" },
  { stage: "changes", label: "Changes requested" },
  { stage: "approved", label: "Approved", needsPerson: true },
  { stage: "needs_human", label: "Needs human", needsPerson: true },
  { stage: "done", label: "Done" },
];

export function stageLabel(stage: Stage): string {
  return STAGES.find((s) => s.stage === stage)?.label ?? "Other";
}

type TraceMessage = {
  type?: string;
  message?: { content?: unknown };
  result?: unknown;
};
type ContentBlock = {
  type?: string;
  name?: string;
  id?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  is_error?: boolean;
};

function short(s: unknown, n = 110): string {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

// Runner checkouts live at /home/runner/work/<repo>/<repo>/; show paths relative to the repo.
const repoPath = (p: unknown) => String(p ?? "").replace(/^\/home\/runner\/work\/[^/]+\/[^/]+\//, "");

function describeTool(name: string, input: Record<string, unknown> = {}): string {
  if (name === "Bash") return short(input.command);
  if (["Read", "Edit", "Write", "MultiEdit"].includes(name)) return short(repoPath(input.file_path ?? input.path));
  if (name === "Glob" || name === "Grep") return short(input.pattern);
  if (name === "StructuredOutput") return "returned its report";
  if (name === "TodoWrite") return "updated its task list";
  return short(JSON.stringify(input));
}

/** Turns an execution file (array of SDK messages) into a readable list of tool calls. */
export function summarizeTrace(raw: unknown): TraceSummary {
  const messages = Array.isArray(raw) ? (raw as TraceMessage[]) : [];
  const steps: TraceStep[] = [];
  const byId = new Map<string, TraceStep>();
  const toolCounts: Record<string, number> = {};
  let finalText: string | undefined;

  for (const m of messages) {
    const content = Array.isArray(m.message?.content) ? (m.message!.content as ContentBlock[]) : [];
    if (m.type === "assistant") {
      for (const b of content) {
        if (b.type !== "tool_use" || !b.name) continue;
        toolCounts[b.name] = (toolCounts[b.name] ?? 0) + 1;
        const step: TraceStep = { n: steps.length + 1, tool: b.name, summary: describeTool(b.name, b.input) };
        steps.push(step);
        if (b.id) byId.set(b.id, step);
      }
    } else if (m.type === "user") {
      for (const b of content) {
        if (b.type === "tool_result" && b.tool_use_id && b.is_error) {
          const s = byId.get(b.tool_use_id);
          if (s) s.isError = true;
        }
      }
    } else if (m.type === "result" && typeof m.result === "string") {
      finalText = m.result;
    }
  }
  return { toolCounts, steps, finalText };
}

export function secondsBetween(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null;
  const s = (new Date(b).getTime() - new Date(a).getTime()) / 1000;
  return Number.isFinite(s) && s >= 0 ? Math.round(s) : null;
}

export function formatDuration(s: number | null | undefined): string {
  if (s == null) return "—";
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s`;
}
