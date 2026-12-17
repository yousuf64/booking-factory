"use client";
import Link from "next/link";
import { useState } from "react";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, OutcomeChip, ROLE_COLORS, RoleChip, runOutcome, time } from "@/components/ui";
import { formatDuration } from "@/lib/data/derive.ts";
import type { AgentRun, Snapshot } from "@/lib/data/types.ts";

const ROLES = ["all", "coder", "reviewer", "spec", "architect", "planner"];

function Health({ runs }: { runs: AgentRun[] }) {
  const done = runs.filter((r) => r.status === "completed");
  const stopped = done.filter((r) => runOutcome(r).tone === "bad");
  const reasons = new Map<string, number>();
  for (const r of stopped) {
    const key = r.record?.failure ?? r.record?.outcome ?? r.conclusion ?? "unknown";
    reasons.set(key, (reasons.get(key) ?? 0) + 1);
  }
  return (
    <section className="row">
      {ROLES.slice(1).filter((role) => ["coder", "reviewer"].includes(role) || done.some((r) => r.role === role)).map((role) => {
        const rs = done.filter((r) => r.role === role);
        const ok = rs.filter((r) => runOutcome(r).tone !== "bad").length;
        const turns = rs.map((r) => r.record?.turns).filter((n): n is number => typeof n === "number").sort((a, b) => a - b);
        const med = turns.length ? turns[Math.floor(turns.length / 2)] : null;
        const resumed = rs.filter((r) => r.record?.session === "resumed").length;
        return (
          <div key={role} className="card" style={{ flex: "1 1 240px" }}>
            <div className="display caps" style={{ padding: "6px 12px", background: ROLE_COLORS[role], borderBottom: "var(--bw) solid var(--line)" }}>{role}</div>
            <div style={{ padding: 12, fontSize: 13, lineHeight: 1.7 }}>
              <div className="display" style={{ fontSize: 30 }}>{rs.length ? Math.round((ok / rs.length) * 100) : 0}%</div>
              <div>finished without a stop · {rs.length} runs</div>
              <div className="mono" style={{ fontSize: 12 }}>median {med ?? "—"} turns · {resumed} resumed sessions</div>
            </div>
          </div>
        );
      })}
      <div className="card card-pad" style={{ flex: "2 1 360px" }}>
        <h2 className="section-title" style={{ fontSize: 20 }}>Why runs stopped</h2>
        {reasons.size === 0 ? (
          <div className="empty">No stopped runs.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {[...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <div key={k}>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, fontSize: 13 }}>
                  <span>{k.replace(/_/g, " ")}</span>
                  <span className="mono">{n}</span>
                </div>
                <div className="bar"><div style={{ width: `${(n / stopped.length) * 100}%`, background: "var(--pink)" }} /></div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export default function Runs() {
  const { data, error, loading } = useJson<Snapshot>("/api/snapshot", { forceable: true });
  const [role, setRole] = useState("all");
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  const runs = data.agentRuns.filter((r) => role === "all" || r.role === role);

  return (
    <div className="page">
      <Health runs={data.agentRuns} />
      <section className="card card-pad">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
          <h2 className="section-title" style={{ margin: 0 }}>Agent runs</h2>
          <div role="group" aria-label="Filter by role" style={{ display: "flex", gap: 8 }}>
            {ROLES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={role === r}
                onClick={() => setRole(r)}
                className="mono"
                style={{ minHeight: 36, padding: "0 12px", border: "var(--bw-sm) solid var(--line-strong)", borderRadius: "var(--radius-sm)", fontWeight: 700, fontSize: 12, cursor: "pointer", background: role === r ? (ROLE_COLORS[r] ?? "var(--grey)") : "var(--white)", boxShadow: role === r ? "var(--shadow-sm)" : "none" }}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
        {runs.length === 0 ? (
          <div className="empty">No runs for this filter.</div>
        ) : (
          <div className="table-box">
            <table className="t" style={{ minWidth: 820 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "13%" }}>Started</th>
                  <th scope="col" style={{ width: "10%" }}>Role</th>
                  <th scope="col" style={{ width: "15%" }}>Run</th>
                  <th scope="col" style={{ width: "15%" }}>Trigger</th>
                  <th scope="col" style={{ width: "9%" }}>Session</th>
                  <th scope="col" style={{ width: "8%" }}>Turns</th>
                  <th scope="col" style={{ width: "10%" }}>Took</th>
                  <th scope="col" style={{ width: "20%" }}>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => (
                  <tr key={r.runId}>
                    <td className="mono">{time(r.createdAt)}</td>
                    <td><RoleChip role={r.role} /></td>
                    <td><Link href={`/runs/${r.runId}`} style={{ fontWeight: 700 }}>#{r.thread} · r{r.round}{r.ciFix ? " · CI fix" : ""}</Link></td>
                    <td style={{ fontSize: 12 }}>{r.record?.trigger ?? "—"}</td>
                    <td style={{ fontSize: 12 }}>{r.record?.session ?? "—"}</td>
                    <td className="mono">{r.record?.turns ?? "—"}</td>
                    <td className="mono">{formatDuration(r.record?.duration_s)}</td>
                    <td><OutcomeChip run={r} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mono" style={{ fontSize: 12, margin: "12px 0 0" }}>Sources: Actions runs · factory-run-* records · factory-route-* decisions · factory-trace-* artifacts</p>
      </section>
    </div>
  );
}
