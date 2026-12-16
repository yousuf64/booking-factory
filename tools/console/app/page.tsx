"use client";
import Link from "next/link";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, OutcomeChip, RoleChip, StageChip, stageColor, time } from "@/components/ui";
import { STAGES, formatDuration, secondsBetween } from "@/lib/data/derive.ts";
import type { Snapshot, Ticket } from "@/lib/data/types.ts";

const STALL_MINUTES = 20;

function needsYou(s: Snapshot) {
  const items: { ticket: Ticket; kind: "needs_human" | "approved" | "stalled"; text: string; href: string; action: string }[] = [];
  const now = Date.now();
  for (const t of s.tickets) {
    if (t.stage === "needs_human") {
      items.push({ ticket: t, kind: "needs_human", text: "Agents stopped and need a decision", href: `/threads/${t.number}`, action: "See why" });
    } else if (t.stage === "approved" && t.pr?.state === "open") {
      items.push({
        ticket: t,
        kind: "approved",
        text: `PR #${t.pr.number} approved by ${t.pr.lastReviewBy ?? "the reviewer"}; ready for you to merge`,
        href: t.pr.url,
        action: "Open PR ↗",
      });
    } else if (["building", "review", "changes"].includes(t.stage) && !t.activeRun && t.ciOnHead?.status !== "in_progress") {
      const idleMin = (now - new Date(t.updatedAt).getTime()) / 60000;
      if (idleMin > STALL_MINUTES) {
        items.push({ ticket: t, kind: "stalled", text: `In "${t.stage}" with nothing running for ${Math.round(idleMin)} min`, href: `/threads/${t.number}`, action: "Inspect" });
      }
    }
  }
  return items;
}

const KIND_STYLE = {
  needs_human: { chip: "Needs human", bg: "var(--pink)", row: "var(--pink-soft)" },
  approved: { chip: "Approved", bg: "var(--green)", row: "var(--green-soft)" },
  stalled: { chip: "Stalled?", bg: "var(--ink)", row: "var(--white)" },
} as const;

export default function Overview() {
  const { data, error, loading } = useJson<Snapshot>("/api/snapshot", { forceable: true });
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  const items = needsYou(data);
  const active = data.agentRuns.filter((r) => r.status !== "completed");
  const recent = data.agentRuns.slice(0, 12);

  return (
    <div className="page">
      {error && <ErrorBox error={error} />}
      <section className="row">
        <div className="card card-pad grow">
          <h2 className="section-title">
            Needs you{" "}
            <span style={{ background: items.length ? "var(--pink)" : "var(--green)", border: "3px solid var(--ink)", padding: "0 10px" }}>{items.length}</span>
          </h2>
          {items.length === 0 ? (
            <div className="empty">Nothing needs you right now. Everything is either moving or done.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {items.map((i) => {
                const k = KIND_STYLE[i.kind];
                return (
                  <div key={`${i.kind}-${i.ticket.number}`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", padding: "14px 16px", border: `3px ${i.kind === "stalled" ? "dashed" : "solid"} var(--ink)`, background: k.row }}>
                    <span className="chip" style={{ background: k.bg, color: i.kind === "stalled" ? "var(--yellow)" : "var(--ink)" }}>{k.chip}</span>
                    <div style={{ flex: "1 1 300px", minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>
                        #{i.ticket.number} · {i.ticket.title}
                      </div>
                      <div style={{ fontSize: 13 }}>{i.text}</div>
                    </div>
                    {i.href.startsWith("http") ? (
                      <a className="btn" href={i.href} target="_blank" rel="noreferrer">{i.action}</a>
                    ) : (
                      <Link className="btn" href={i.href}>{i.action}</Link>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card card-pad side" style={{ background: "var(--blue-soft)" }}>
          <h2 className="section-title">Agents now</h2>
          {active.length === 0 ? (
            <div className="empty">No agent is running.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {active.map((r) => (
                <Link key={r.runId} href={`/runs/${r.runId}`} style={{ textDecoration: "none", display: "flex", flexDirection: "column", gap: 4, padding: 12, border: "3px solid var(--ink)", background: "var(--white)" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <RoleChip role={r.role} />
                    <strong>#{r.thread} · round {r.round}{r.ciFix ? " · CI fix" : ""}</strong>
                  </span>
                  <span className="mono" style={{ fontSize: 12 }}>
                    {r.status} · {formatDuration(secondsBetween(r.createdAt, new Date().toISOString()))}
                  </span>
                </Link>
              ))}
            </div>
          )}
          <p style={{ fontSize: 12, margin: "12px 0 0" }}>Turn-by-turn progress appears in the run&apos;s trace when it finishes.</p>
        </div>
      </section>

      <section className="card card-pad">
        <h2 className="section-title">Pipeline</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 12 }}>
          {STAGES.map((s) => {
            const n = data.tickets.filter((t) => t.stage === s.stage).length;
            return (
              <Link key={s.stage} href="/board" style={{ textDecoration: "none", padding: 12, border: "3px solid var(--ink)", background: stageColor(s.stage) }}>
                <div style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase" }}>{s.label}</div>
                <div className="display" style={{ fontSize: 34, lineHeight: 1.1 }}>{n}</div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card card-pad">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          <h2 className="section-title" style={{ margin: 0 }}>Recent runs</h2>
          <Link href="/runs" style={{ fontWeight: 700 }}>All runs →</Link>
        </div>
        {recent.length === 0 ? (
          <div className="empty">No agent runs yet.</div>
        ) : (
          <div className="table-box">
            <table className="t" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: "14%" }}>Started</th>
                  <th scope="col" style={{ width: "11%" }}>Role</th>
                  <th scope="col" style={{ width: "24%" }}>Ticket</th>
                  <th scope="col" style={{ width: "14%" }}>Trigger</th>
                  <th scope="col" style={{ width: "10%" }}>Session</th>
                  <th scope="col" style={{ width: "8%" }}>Turns</th>
                  <th scope="col" style={{ width: "19%" }}>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => {
                  const t = data.tickets.find((x) => x.number === r.thread);
                  return (
                    <tr key={r.runId}>
                      <td className="mono">{time(r.createdAt)}</td>
                      <td><RoleChip role={r.role} /></td>
                      <td>
                        <Link href={`/runs/${r.runId}`} style={{ fontWeight: 700 }}>
                          #{r.thread} · r{r.round}{r.ciFix ? " · CI fix" : ""}
                        </Link>
                        {t && <span style={{ fontSize: 12 }}> {t.title}</span>}
                      </td>
                      <td style={{ fontSize: 12 }}>{r.record?.trigger ?? "—"}</td>
                      <td style={{ fontSize: 12 }}>{r.record?.session ?? "—"}</td>
                      <td className="mono">{r.record?.turns ?? "—"}</td>
                      <td><OutcomeChip run={r} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 13 }}>
        <span>Tickets:</span>
        {data.tickets.map((t) => (
          <Link key={t.number} href={`/threads/${t.number}`} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
            #{t.number} <StageChip stage={t.stage} />
          </Link>
        ))}
      </section>
    </div>
  );
}
