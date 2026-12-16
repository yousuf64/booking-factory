// Pure helpers that turn raw factory facts into what the console shows. No I/O here.
import type { PrInfo, RunRecord, Stage, Ticket, TraceSummary, TraceStep, YourTurn } from "./types.ts";

/** "coder · #12 · r2 · ci-fix" → parts (see the contract's run-name format). */
export function parseAgentTitle(title: string) {
  const m = /^(\w+) · #(\d+) · r(\d+)( · ci-fix)?/.exec(title);
  if (!m) return { role: "unknown", thread: null as number | null, round: null as number | null, ciFix: false };
  return { role: m[1], thread: Number(m[2]), round: Number(m[3]), ciFix: Boolean(m[4]) };
}

/** factory/12 (a ticket), factory/brief-9 (a brief's design PR) or feature/9 (its feature PR) → the issue number. */
export function threadOfBranch(branch: string | null | undefined): number | null {
  const m = /^(?:factory\/(?:brief-)?|feature\/)(\d+)$/.exec(branch ?? "");
  return m ? Number(m[1]) : null;
}

/** Who filed an issue: a crew agent's marker, or the router's CI watch (flakes, CI fixes). */
export function crewOfBody(body: string | null | undefined): string | undefined {
  const m = /<!-- factory-crew: ([a-z]+)\//.exec(body ?? "");
  if (m) return m[1];
  if (/<!-- factory-ci-(flake|red|fix):/.test(body ?? "")) return "ci";
  return undefined;
}

/**
 * The crew section of .factory/config.yml: two levels of keys with plain scalar values. A
 * small reader on purpose (no YAML dependency); anything it can't read is left out.
 */
export function parseCrewConfig(yml: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  let inCrew = false;
  let role = "";
  for (const raw of yml.split("\n")) {
    const line = raw.replace(/\s+#.*$/, "").replace(/\s+$/, "");
    if (!line.trim()) continue;
    if (/^\S/.test(line)) { inCrew = line === "crew:"; role = ""; continue; }
    if (!inCrew) continue;
    const m2 = /^ {2}([a-z][\w-]*):$/.exec(line);
    if (m2) { role = m2[1]; out[role] = {}; continue; }
    const m4 = /^ {4}([a-z][\w-]*):\s*(.*)$/.exec(line);
    if (m4 && role) out[role][m4[1]] = m4[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

export const isFeatureBranch = (ref: string | undefined) => /^feature\/\d+$/.test(ref ?? "");

/** Tickets created from a merged plan carry this marker (see plan-tickets.sh). */
export function briefOfBody(body: string | null | undefined): number | undefined {
  const m = /<!-- factory-plan: brief-(\d+)\//.exec(body ?? "");
  return m ? Number(m[1]) : undefined;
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
  if (has("factory:brief")) {
    // A brief stays open after its design PR merges; its tickets carry the work on.
    if (issueState === "closed") return "done";
    if (has("factory:needs-human")) return "needs_human";
    if (pr?.state === "open" && isFeatureBranch(pr.headRef)) return "final_review";
    if (has("factory:build")) return "delivery";
    if (has("factory:planned")) return "tickets_created";
    if (has("factory:stage/planner")) return "plan";
    if (has("factory:stage/architect")) return "architecture";
    if (has("factory:stage/spec")) return "spec";
    return "other";
  }
  if (issueState === "closed" || pr?.merged || has("factory:done")) return "done";
  if (has("factory:needs-human")) return "needs_human";
  if (activeRole === "coder") return "building";
  if (activeRole === "reviewer") return "review";
  if (pr && pr.state === "open" && ciRunning) return "waiting_ci";
  if (has("factory:approved")) return "approved";
  if (has("factory:stage/review")) return "review";
  if (has("factory:stage/building")) return pr?.lastReviewState === "CHANGES_REQUESTED" ? "changes" : "building";
  if (has("factory:ready")) return "ready";
  if (has("factory:crew") && !pr) return "proposed";
  if (has("factory:planned")) return "planned";
  return "other";
}

export const STAGES: { stage: Stage; label: string; needsPerson?: boolean }[] = [
  { stage: "proposed", label: "Proposed" },
  { stage: "planned", label: "Planned" },
  { stage: "ready", label: "Ready" },
  { stage: "building", label: "Building" },
  { stage: "waiting_ci", label: "Waiting for CI" },
  { stage: "review", label: "In review" },
  { stage: "changes", label: "Changes requested" },
  { stage: "approved", label: "Approved", needsPerson: true },
  { stage: "needs_human", label: "Needs human", needsPerson: true },
  { stage: "done", label: "Done" },
];

/** Columns for briefs. A person's turn inside a column (answers, a review, the merge) shows on the card. */
export const BRIEF_STAGES: { stage: Stage; label: string }[] = [
  { stage: "spec", label: "Spec" },
  { stage: "architecture", label: "Architecture" },
  { stage: "plan", label: "Plan" },
  { stage: "tickets_created", label: "Tickets created" },
  { stage: "delivery", label: "Building" },
  { stage: "final_review", label: "Final review" },
  { stage: "needs_human", label: "Needs human" },
];

export function stageLabel(stage: Stage): string {
  return STAGES.find((s) => s.stage === stage)?.label ?? BRIEF_STAGES.find((s) => s.stage === stage)?.label ?? "Other";
}

export const isBrief = (t: Ticket) => t.kind === "brief";

const REVIEW_WHAT: Partial<Record<Stage, string>> = { spec: "the spec", architecture: "the architecture (ADRs)", plan: "the plan" };

/**
 * Is it a person's turn, and what should they do? Derived from labels and GitHub state only,
 * so the Overview, Board and ticket pages always agree.
 */
export function yourTurn(t: Ticket): YourTurn | null {
  const has = (l: string) => t.labels.includes(l);
  if (t.state === "closed") return null;
  if (t.stage === "needs_human") {
    return { kind: "needs_human", text: "Agents stopped and need a decision", action: "See why", href: `/threads/${t.number}` };
  }
  if (t.activeRun) return null; // an agent is working; wait for it
  const pr = t.pr?.state === "open" ? t.pr : undefined;
  if (isBrief(t)) {
    if (has("factory:needs-answers")) {
      const q = t.questions;
      const what = q?.count ? `${q.count} question${q.count === 1 ? "" : "s"}` : "questions";
      const round = q?.round ? ` (round ${q.round}${q.max ? ` of ${q.max}` : ""})` : "";
      return { kind: "answer", text: `The spec writer asked ${what}${round}. Reply on the brief.`, action: "Answer ↗", href: q?.url ?? t.url };
    }
    if (t.stage === "tickets_created") {
      return { kind: "start", text: "Tickets are planned. Add factory:build to start them; they run in dependency order.", action: "Open brief ↗", href: t.url };
    }
    if (pr && t.stage === "final_review" && has("factory:approved")) {
      return { kind: "merge", text: `Final pass approved. Review and merge the feature PR #${pr.number} into main.`, action: "Open PR ↗", href: pr.url };
    }
    if (pr && t.stage === "plan" && has("factory:approved")) {
      return { kind: "merge", text: `Plan approved. Merge PR #${pr.number} to create the tickets.`, action: "Open PR ↗", href: pr.url };
    }
    if (pr && has("factory:needs-approval")) {
      return {
        kind: "review",
        text: `Review ${REVIEW_WHAT[t.stage] ?? "the design"} on PR #${pr.number}: approve to move on, or request changes.`,
        action: "Review ↗",
        href: `${pr.url}/files`,
      };
    }
    return null;
  }
  if (t.stage === "approved" && pr) {
    return { kind: "merge", text: `PR #${pr.number} approved by ${pr.lastReviewBy ?? "the reviewer"}; ready for you to merge`, action: "Open PR ↗", href: pr.url };
  }
  return null;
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
