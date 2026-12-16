"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, ROLE_COLORS, StageChip, TURN_STYLE, TurnButton, time } from "@/components/ui";
import { isBrief, isFeatureBranch, yourTurn } from "@/lib/data/derive.ts";
import type { DocFile, Snapshot, ThreadView, Ticket, TimelineEvent } from "@/lib/data/types.ts";

function actorStyle(e: TimelineEvent, bots: Snapshot["bots"] | undefined): { label: string; bg: string; fg: string } {
  if (e.kind === "route") return { label: "router", bg: "var(--ink)", fg: "var(--white)" };
  if (e.kind === "ci") return { label: "CI", bg: "var(--green-soft)", fg: "var(--ink)" };
  if (e.kind === "agent") return { label: e.actor, bg: ROLE_COLORS[e.actor] ?? "var(--white)", fg: "var(--ink)" };
  if (bots && e.actor === bots.coder) return { label: "coder bot", bg: "var(--blue)", fg: "var(--ink)" };
  if (bots && e.actor === bots.reviewer) return { label: "reviewer bot", bg: "var(--orange)", fg: "var(--ink)" };
  if (bots?.designer && e.actor === bots.designer) return { label: "designer bot", bg: "var(--purple)", fg: "var(--ink)" };
  if (e.actor === "github-actions[bot]") return { label: "workflow", bg: "var(--cream)", fg: "var(--ink)" };
  return { label: e.actor ? `@${e.actor}` : "—", bg: "var(--white)", fg: "var(--ink)" };
}

function docKind(path: string): string {
  if (path.startsWith("docs/specs/")) return "Spec";
  if (path.startsWith("docs/adr/")) return "ADR";
  if (path.startsWith("docs/plans/")) return "Plan";
  return "File";
}

function Documents({ docs }: { docs: DocFile[] }) {
  return (
    <section className="card card-pad">
      <h2 className="section-title" style={{ fontSize: 18 }}>Documents</h2>
      {docs.length === 0 ? (
        <div className="empty">Nothing on the design PR yet. The spec appears here once the spec writer opens it.</div>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
          {docs.map((d) => (
            <li key={d.path} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
              <span className="chip" style={{ background: "var(--cream)", minWidth: 44, justifyContent: "center" }}>{docKind(d.path)}</span>
              <a href={d.url} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 12, overflowWrap: "anywhere" }}>{d.path.split("/").pop()}</a>
              <span style={{ fontSize: 11 }}>{d.status}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function BriefTickets({ tickets }: { tickets: Ticket[] }) {
  return (
    <section className="card card-pad">
      <h2 className="section-title" style={{ fontSize: 18 }}>
        Tickets from the plan{tickets.length > 0 ? ` · ${tickets.filter((c) => c.state === "closed").length}/${tickets.length} merged` : ""}
      </h2>
      {tickets.length === 0 ? (
        <div className="empty">Created when you merge the design PR.</div>
      ) : (
        <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 8 }}>
          {tickets.map((c) => (
            <li key={c.number} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
              <StageChip stage={c.stage} />
              <Link href={`/threads/${c.number}`} style={{ fontWeight: 700 }}>#{c.number}</Link>
              <span>{c.title}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const TONE_ROW = { good: "var(--green-soft)", bad: "var(--pink-soft)", warn: "var(--orange-soft)", info: "var(--white)" } as const;

export default function ThreadPage() {
  const { n } = useParams<{ n: string }>();
  const { data, error, loading } = useJson<ThreadView>(`/api/threads/${n}`);
  const snap = useJson<Snapshot>("/api/snapshot");
  const [showWorkflowLabels, setShowWorkflowLabels] = useState(false);
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  // The snapshot is fresher than the thread view for stage and labels; prefer it when present.
  const ticket = snap.data?.tickets.find((t) => t.number === data.ticket.number) ?? data.ticket;
  const bots = snap.data?.bots;
  const brief = isBrief(ticket);
  const turn = yourTurn(ticket);
  const children = (ticket.children ?? []).map((c) => snap.data?.tickets.find((t) => t.number === c)).filter((t): t is Ticket => Boolean(t));
  const events = data.events.filter((e) => showWorkflowLabels || !(e.kind === "label" && e.actor === "github-actions[bot]"));
  const hidden = data.events.length - events.length;

  return (
    <div className="page">
      <div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
          <StageChip stage={ticket.stage} />
          <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
            {brief ? "Brief " : ""}#{ticket.number}{ticket.pr ? ` · ${brief ? (isFeatureBranch(ticket.pr.headRef) ? "feature " : "design ") : ""}PR #${ticket.pr.number}` : ""}
          </span>
          {ticket.brief && (
            <Link href={`/threads/${ticket.brief}`} className="chip" style={{ background: "var(--purple)", textDecoration: "none" }}>
              Part of brief #{ticket.brief}
            </Link>
          )}
        </div>
        <h1 className="display title-caps" style={{ margin: "12px 0 0", fontSize: 36, lineHeight: 1.1 }}>{ticket.title}</h1>
      </div>

      {turn && (
        <section role="status" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 16px", padding: "14px 16px", border: "var(--bw) solid var(--line)", borderRadius: "var(--radius-sm)", boxShadow: "var(--shadow)", background: TURN_STYLE[turn.kind].row }}>
          <span className="chip" style={{ background: TURN_STYLE[turn.kind].bg }}>● Your turn · {TURN_STYLE[turn.kind].chip}</span>
          <strong style={{ flex: "1 1 300px", fontSize: 15 }}>{turn.text}</strong>
          {turn.kind !== "needs_human" && <TurnButton turn={turn} />}
        </section>
      )}

      <div className="row">
        <section className="card card-pad grow">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <h2 className="section-title" style={{ margin: 0 }}>Timeline</h2>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
              <input type="checkbox" checked={showWorkflowLabels} onChange={(e) => setShowWorkflowLabels(e.target.checked)} style={{ width: 18, height: 18 }} />
              Show workflow label changes{hidden > 0 ? ` (${hidden} hidden)` : ""}
            </label>
          </div>
          {events.length === 0 ? (
            <div className="empty">Nothing has happened on this {brief ? "brief" : "ticket"} yet.</div>
          ) : (
            <ol style={{ margin: 0, padding: 0, listStyle: "none", border: "var(--bw) solid var(--line)", borderRadius: "var(--radius-sm)" }}>
              {events.map((e, i) => {
                const a = actorStyle(e, bots);
                const body = (
                  <>
                    <strong>{e.text}</strong>
                    {e.detail && (
                      <span style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", fontSize: 12, marginTop: 2, color: "#333" }}>
                        {e.detail}
                      </span>
                    )}
                  </>
                );
                return (
                  <li key={i} style={{ display: "grid", gridTemplateColumns: "108px 132px 1fr", gap: 10, padding: "8px 12px", borderBottom: "var(--bw-sm) solid var(--line)", background: e.kind === "route" ? "var(--cream)" : TONE_ROW[e.tone ?? "info"], fontSize: 13, lineHeight: 1.4, alignItems: "start" }}>
                    <span className="mono" style={{ fontWeight: 700, fontSize: 12 }}>{time(e.at)}</span>
                    <span><span className="chip" style={{ background: a.bg, color: a.fg }}>{a.label}</span></span>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
                      {e.url ? (
                        e.url.startsWith("/") ? <Link href={e.url}>{body}</Link> : <a href={e.url} target="_blank" rel="noreferrer">{body}</a>
                      ) : (
                        body
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p style={{ fontSize: 12, margin: "12px 0 0" }}>Built from labels, commits, CI runs, reviews, comments, agent run records and router decision records.</p>
        </section>

        <aside className="side" style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <section className="card card-pad" style={{ background: "var(--ink)", color: "var(--white)", boxShadow: "var(--shadow)" }}>
            <h2 className="section-title" style={{ color: "var(--white)", fontSize: 18 }}>State now</h2>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: "8px 12px", fontSize: 13 }}>
              <span>Stage</span><strong>{ticket.stage.replace("_", " ")}</strong>
              <span>Labels</span><strong style={{ textAlign: "right" }}>{ticket.labels.join(", ") || "none"}</strong>
              <span>Head commit</span><strong className="mono">{ticket.pr?.headSha.slice(0, 7) ?? "—"}</strong>
              {!brief && (
                <>
                  <span>CI on head</span><strong>{ticket.ciOnHead ? (ticket.ciOnHead.status === "completed" ? ticket.ciOnHead.conclusion : ticket.ciOnHead.status) : "—"}</strong>
                </>
              )}
              <span>Last review</span><strong>{ticket.pr?.lastReviewState?.toLowerCase().replace("_", " ") ?? "—"}</strong>
              <span>Agent running</span><strong>{ticket.activeRun?.title ?? "none"}</strong>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 14 }}>
              <a href={ticket.url} target="_blank" rel="noreferrer" className="btn">Issue ↗</a>
              {ticket.pr && <a href={ticket.pr.url} target="_blank" rel="noreferrer" className="btn">PR ↗</a>}
            </div>
          </section>

          {brief && <Documents docs={data.docs ?? []} />}
          {brief && <BriefTickets tickets={children} />}

          {!brief && <section className="card card-pad">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <h2 className="section-title" style={{ margin: 0, fontSize: 18 }}>Handoff notes</h2>
              <span className="mono" style={{ fontSize: 11, fontWeight: 700 }}>.factory/notes/{ticket.number}.md</span>
            </div>
            {data.notes ? (
              <pre className="mono" style={{ margin: 0, fontSize: 12, lineHeight: 1.6, background: "var(--ink)", color: "var(--paper)", padding: 14, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 520, overflowY: "auto" }}>{data.notes}</pre>
            ) : (
              <div className="empty">No notes file on the branch yet.</div>
            )}
          </section>}
        </aside>
      </div>
    </div>
  );
}
