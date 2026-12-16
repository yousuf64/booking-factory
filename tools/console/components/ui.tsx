// Small presentational pieces shared by the pages.
import Link from "next/link";
import type { AgentRun, RunRecord, Stage, YourTurn } from "@/lib/data/types.ts";
import { stageLabel } from "@/lib/data/derive.ts";

export const ROLE_COLORS: Record<string, string> = {
  coder: "var(--blue)",
  reviewer: "var(--orange)",
  spec: "var(--purple)",
  architect: "var(--green)",
  planner: "var(--yellow)",
};

export function RoleChip({ role }: { role: string }) {
  return (
    <span className="chip" style={{ background: ROLE_COLORS[role] ?? "var(--white)" }}>
      {role}
    </span>
  );
}

const STAGE_COLORS: Record<Stage, string> = {
  planned: "var(--white)",
  ready: "var(--cream)",
  building: "var(--blue-soft)",
  waiting_ci: "var(--white)",
  review: "var(--orange-soft)",
  changes: "var(--orange-soft)",
  approved: "var(--green-soft)",
  needs_human: "var(--pink)",
  done: "var(--green)",
  other: "var(--white)",
  spec: "var(--purple)",
  architecture: "var(--green-soft)",
  plan: "var(--cream)",
  tickets_created: "var(--green)",
  delivery: "var(--blue-soft)",
  final_review: "var(--orange-soft)",
};

export function stageColor(stage: Stage): string {
  return STAGE_COLORS[stage] ?? "var(--white)";
}

export function StageChip({ stage }: { stage: Stage }) {
  return (
    <span className="chip" style={{ background: stageColor(stage) }}>
      {stageLabel(stage)}
    </span>
  );
}

/** Outcome of an agent run, from its record (v1 or v0) or, failing that, the workflow result. */
export function runOutcome(run: AgentRun): { label: string; tone: "good" | "bad" | "warn" | "info" } {
  const rec: RunRecord | undefined = run.record;
  if (run.status !== "completed") return { label: run.status === "queued" ? "queued" : "running", tone: "info" };
  if (!rec) return { label: run.conclusion ?? "unknown", tone: run.conclusion === "success" ? "good" : "bad" };
  if (rec.outcome === "ok") return { label: "ok", tone: "good" };
  if (rec.outcome === "skipped") return { label: "skipped", tone: "info" };
  if (rec.outcome === "stopped") return { label: rec.failure ? `stopped · ${rec.failure}` : "stopped", tone: "bad" };
  // v0 and any outcome the console doesn't know yet: show it as-is.
  const good = ["pr_opened", "pushed", "approved", "changes_requested"].includes(rec.outcome);
  return { label: rec.outcome.replace(/_/g, " "), tone: good ? "good" : rec.outcome === "failed" ? "bad" : "warn" };
}

const TONE_BG = { good: "var(--green)", bad: "var(--pink)", warn: "var(--yellow)", info: "var(--white)" } as const;

export function OutcomeChip({ run }: { run: AgentRun }) {
  const o = runOutcome(run);
  return (
    <span className="chip" style={{ background: TONE_BG[o.tone] }}>
      {o.label}
    </span>
  );
}

export function ToneChip({ tone, children }: { tone: keyof typeof TONE_BG; children: React.ReactNode }) {
  return (
    <span className="chip" style={{ background: TONE_BG[tone] }}>
      {children}
    </span>
  );
}

export function time(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** Look for each kind of "your turn": what the chip says and how loud the row is. */
export const TURN_STYLE: Record<YourTurn["kind"], { chip: string; bg: string; row: string }> = {
  needs_human: { chip: "Needs human", bg: "var(--pink)", row: "var(--pink-soft)" },
  answer: { chip: "Answer", bg: "var(--yellow)", row: "var(--cream)" },
  review: { chip: "Review", bg: "var(--purple)", row: "var(--white)" },
  merge: { chip: "Merge", bg: "var(--green)", row: "var(--green-soft)" },
  start: { chip: "Start", bg: "var(--blue)", row: "var(--blue-soft)" },
};

export function TurnChip({ turn }: { turn: YourTurn }) {
  const k = TURN_STYLE[turn.kind];
  return (
    <span className="chip" style={{ background: k.bg }}>
      ● {k.chip}
    </span>
  );
}

/** The action button for a turn: external links open GitHub, internal ones stay in the console. */
export function TurnButton({ turn }: { turn: Pick<YourTurn, "href" | "action"> }) {
  return turn.href.startsWith("http") ? (
    <a className="btn" href={turn.href} target="_blank" rel="noreferrer">{turn.action}</a>
  ) : (
    <Link className="btn" href={turn.href}>{turn.action}</Link>
  );
}

export function ErrorBox({ error }: { error: string }) {
  return (
    <div className="error" role="alert">
      Couldn&apos;t load factory data: {error}
    </div>
  );
}

export function Loading() {
  return <div className="empty">Loading…</div>;
}
