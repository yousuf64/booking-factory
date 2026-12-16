"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, OutcomeChip, ROLE_COLORS, time } from "@/components/ui";
import { formatDuration, reportOf, summaryOf } from "@/lib/data/derive.ts";
import type { RunDetail } from "@/lib/data/types.ts";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <span style={{ fontWeight: 700 }}>{label}</span>
      <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{children}</span>
    </>
  );
}

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading } = useJson<RunDetail>(`/api/runs/${id}`);
  const [allSteps, setAllSteps] = useState(false);
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  const { run, decision, steps, trace } = data;
  const rec = run.record;
  const report = reportOf(rec);
  const maxSec = Math.max(1, ...steps.map((s) => s.seconds ?? 0));
  const traceSteps = trace ? (allSteps ? trace.steps : trace.steps.slice(0, 25)) : [];

  return (
    <div className="page">
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
        <Link href="/runs" className="btn">← Runs</Link>
        {run.thread != null && <Link href={`/threads/${run.thread}`} className="btn">Ticket #{run.thread} timeline</Link>}
        <a href={run.url} className="btn" target="_blank" rel="noreferrer">GitHub logs ↗</a>
      </div>

      <section className="card" style={{ overflow: "hidden" }}>
        <div style={{ padding: "16px 22px", background: ROLE_COLORS[run.role] ?? "var(--grey)", borderBottom: "var(--bw) solid var(--line)", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
          <h1 className="display title-caps" style={{ margin: 0, fontSize: 28 }}>
            {run.role} · #{run.thread} · round {run.round}{run.ciFix ? " · CI fix" : ""}
          </h1>
          <OutcomeChip run={run} />
        </div>
        <div style={{ padding: "16px 22px", display: "grid", gridTemplateColumns: "140px 1fr", gap: "8px 16px", fontSize: 14 }}>
          <Field label="Started">{time(run.createdAt)} · run {run.runId}</Field>
          <Field label="Acting as"><span className="mono">{rec?.bot ?? "—"}</span></Field>
          <Field label="Session">{rec?.session ?? "—"}{rec?.session_id ? <span className="mono" style={{ fontSize: 12 }}> · {rec.session_id}</span> : null}</Field>
          <Field label="Turns · time">{rec?.turns ?? "—"} turns · {formatDuration(rec?.duration_s)}</Field>
          {rec?.failure && <Field label="Stopped because"><strong>{rec.failure.replace(/_/g, " ")}</strong>{rec.reason ? `: ${rec.reason}` : ""}</Field>}
          {rec?.facts && (
            <Field label="Facts">
              <span className="mono" style={{ fontSize: 12 }}>
                head {rec.facts.head_before?.slice(0, 7) || "none"} → {rec.facts.head_after?.slice(0, 7) || "none"}
                {rec.facts.review?.state ? ` · review ${rec.facts.review.state.toLowerCase()} on ${rec.facts.review.commit_id?.slice(0, 7)}` : ""}
              </span>
            </Field>
          )}
          {rec && rec.v !== 1 && <Field label="Record">older record format (v0): some fields are missing</Field>}
        </div>
      </section>

      <div className="row">
        <div className="grow" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <section className="card card-pad" style={{ background: "var(--ink)", color: "var(--white)", boxShadow: "var(--shadow)" }}>
            <h2 className="section-title" style={{ color: "var(--white)", fontSize: 20 }}>Why this ran</h2>
            {decision ? (
              <div style={{ display: "grid", gridTemplateColumns: "90px 1fr", gap: "6px 12px", fontSize: 14 }}>
                <Field label="Event"><span className="mono" style={{ fontSize: 12 }}>{decision.event ?? "—"}</span></Field>
                <Field label="Sender"><span className="mono" style={{ fontSize: 12 }}>{decision.sender ?? "—"}</span></Field>
                <Field label="Rule">{decision.rule}: {decision.reason}</Field>
                <Field label="Trigger">{decision.trigger ?? rec?.trigger ?? "—"}{decision.sha ? <span className="mono" style={{ fontSize: 12 }}> · commit {decision.sha.slice(0, 7)}</span> : null}</Field>
              </div>
            ) : (
              <p style={{ margin: 0 }}>No router decision record for this run{rec?.trigger ? ` (trigger: ${rec.trigger})` : ""}.</p>
            )}
          </section>

          <section className="card card-pad">
            <h2 className="section-title" style={{ fontSize: 20 }}>What the agent reported</h2>
            {summaryOf(rec) ? <p style={{ margin: 0, lineHeight: 1.55 }}>{summaryOf(rec)}</p> : <div className="empty">No report.</div>}
            {Object.keys(report).filter((k) => k !== "summary" && k !== "self_review").length > 0 && (
              <p className="mono" style={{ fontSize: 12, margin: "10px 0 0" }}>
                {Object.entries(report).filter(([k]) => k !== "summary" && k !== "self_review").map(([k, v]) => `${k}: ${String(v)}`).join(" · ")}
              </p>
            )}
          </section>

          <SelfReview value={report.self_review} />

          <section className="card card-pad">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
              <h2 className="section-title" style={{ fontSize: 20 }}>What the agent did</h2>
              {trace && (
                <span className="mono" style={{ fontSize: 12 }}>
                  {Object.entries(trace.toolCounts).map(([k, v]) => `${k} ${v}`).join(" · ")}
                </span>
              )}
            </div>
            {!trace || trace.steps.length === 0 ? (
              <div className="empty">No trace for this run.</div>
            ) : (
              <>
                <ol style={{ margin: 0, padding: 0, listStyle: "none", border: "var(--bw) solid var(--line)", borderRadius: "var(--radius-sm)" }}>
                  {traceSteps.map((s) => (
                    <li key={s.n} style={{ display: "grid", gridTemplateColumns: "36px 110px 1fr", gap: 8, padding: "7px 10px", borderBottom: "var(--bw-sm) solid var(--line)", background: s.isError ? "var(--pink-soft)" : "var(--white)", fontSize: 13 }}>
                      <span className="mono" style={{ fontWeight: 700 }}>{s.n}</span>
                      <strong>{s.tool}{s.isError ? " ✗" : ""}</strong>
                      <span className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{s.summary}</span>
                    </li>
                  ))}
                </ol>
                {trace.steps.length > 25 && (
                  <button type="button" className="btn" style={{ marginTop: 12 }} onClick={() => setAllSteps((v) => !v)}>
                    {allSteps ? "Show first 25" : `Show all ${trace.steps.length} tool calls`}
                  </button>
                )}
              </>
            )}
          </section>
        </div>

        <section className="card card-pad side">
          <h2 className="section-title" style={{ fontSize: 20 }}>Steps</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {steps.map((s, i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 90px 52px", gap: 8, alignItems: "center", fontSize: 12 }}>
                <span style={{ fontWeight: 700, opacity: s.conclusion === "skipped" ? 0.45 : 1 }}>{s.name}</span>
                <div className="bar">
                  <div style={{ width: `${((s.seconds ?? 0) / maxSec) * 100}%`, background: s.conclusion === "failure" ? "var(--pink)" : s.name === "Run Claude" ? "var(--blue)" : "var(--ink)" }} />
                </div>
                <span className="mono" style={{ textAlign: "right" }}>{s.conclusion === "skipped" ? "skip" : formatDuration(s.seconds)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

type SelfReviewReport = { passes?: number; fixed?: string[]; dismissed?: { finding?: string; why?: string }[]; open?: string[] };

/** The role's fresh-eye self-review before it handed off (see the contract's run record). */
function SelfReview({ value }: { value: unknown }) {
  if (!value || typeof value !== "object") return null;
  const sr = value as SelfReviewReport;
  const fixed = Array.isArray(sr.fixed) ? sr.fixed : [];
  const dismissed = Array.isArray(sr.dismissed) ? sr.dismissed : [];
  const open = Array.isArray(sr.open) ? sr.open : [];
  const list = (title: string, items: React.ReactNode[], bg: string) =>
    items.length > 0 && (
      <div style={{ marginTop: 12 }}>
        <span className="chip" style={{ background: bg }}>{title} · {items.length}</span>
        <ul style={{ margin: "8px 0 0", paddingLeft: 20, fontSize: 13, lineHeight: 1.5 }}>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
      </div>
    );
  return (
    <section className="card card-pad">
      <h2 className="section-title" style={{ fontSize: 20 }}>Self-review</h2>
      <p style={{ margin: 0, fontSize: 13 }}>
        {sr.passes ?? 0} pass{sr.passes === 1 ? "" : "es"} by a fresh reviewer before handing off · {fixed.length} fixed · {dismissed.length} dismissed · {open.length} open
      </p>
      {list("Fixed", fixed, "var(--green-soft)")}
      {list("Dismissed", dismissed.map((d) => <><strong>{d.finding}</strong>: {d.why}</>), "var(--cream)")}
      {list("Open for a person", open, "var(--pink-soft)")}
    </section>
  );
}
