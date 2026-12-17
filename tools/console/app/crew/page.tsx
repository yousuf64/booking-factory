"use client";
import Link from "next/link";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, ROLE_COLORS, ToneChip, time } from "@/components/ui";
import type { CrewAgent, CrewItem, Snapshot } from "@/lib/data/types.ts";

const LEVEL_TEXT: Record<string, string> = {
  observe: "Observe: files issues; you pick which ones get done",
  propose: "Propose: opens PRs; you review and merge",
};

function lastRunTone(a: CrewAgent): { tone: "good" | "bad" | "warn" | "info"; label: string } | null {
  const r = a.lastRun;
  if (!r) return null;
  if (r.status !== "completed") return { tone: "info", label: "running" };
  if (r.outcome === "ok") return { tone: "good", label: r.filed.length ? `filed ${r.filed.length}` : "ok" };
  if (r.outcome === "stopped") return { tone: "bad", label: r.failure ? `stopped · ${r.failure}` : "stopped" };
  if (r.outcome) return { tone: "info", label: r.outcome };
  return { tone: r.conclusion === "success" ? "good" : "bad", label: r.conclusion ?? "unknown" };
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", gap: 8, fontSize: 13, lineHeight: 1.4 }}>
      <span className="caps" style={{ flex: "0 0 74px", fontSize: 11, fontWeight: 700, color: "var(--grey-dark)", paddingTop: 1 }}>{label}</span>
      <span style={{ fontWeight: 500 }}>{children}</span>
    </div>
  );
}

function AgentCard({ a }: { a: CrewAgent }) {
  const tone = lastRunTone(a);
  const firstSentence = (a.lastRun?.summary ?? "").split(/(?<=\.)\s/)[0];
  return (
    <article className="card" style={{ padding: 0, display: "flex", flexDirection: "column", opacity: a.enabled ? 1 : 0.6, background: a.needsHuman ? "var(--pink-soft)" : undefined }}>
      <div style={{ height: 8, background: ROLE_COLORS[a.role] ?? "var(--grey)", borderBottom: "var(--bw-sm) solid var(--line)" }} />
      <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div>
            <h3 className="display" style={{ margin: 0, fontSize: 18 }}>{a.name}</h3>
            <span className="mono" style={{ fontSize: 12, color: "var(--grey-dark)" }}>{a.kind === "router" ? "router rule" : `${a.role} agent`}</span>
          </div>
          <span className="chip" style={{ background: a.enabled ? "var(--green-soft)" : "var(--white)" }}>{a.enabled ? "On" : "Off"}</span>
        </div>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>{a.does}</p>
        <Field label="When">{a.when}</Field>
        <Field label="Level">{LEVEL_TEXT[a.level] ?? a.level}</Field>
        {a.limits.length > 0 && <Field label="Limits">{a.limits.join(" · ")}</Field>}
        <div style={{ borderTop: "var(--bw-sm) solid var(--line)", paddingTop: 10, marginTop: "auto", display: "flex", flexDirection: "column", gap: 8 }}>
          {a.needsHuman && (
            <span style={{ fontSize: 13, fontWeight: 700 }}>● Its last run stopped and needs a decision: see the home issue.</span>
          )}
          {a.openPr && (
            <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
              <span className="chip" style={{ background: "var(--yellow)" }}>● Review</span>
              <a href={a.openPr.url} target="_blank" rel="noreferrer" style={{ fontWeight: 700 }}>PR #{a.openPr.number} ↗</a>
              <span>{a.openPr.title}</span>
            </span>
          )}
          {a.lastRun ? (
            <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
              {tone && <ToneChip tone={tone.tone}>{tone.label}</ToneChip>}
              <Link href={`/runs/${a.lastRun.runId}`} style={{ fontWeight: 700 }}>Last run {time(a.lastRun.at)}</Link>
              {a.lastRun.filed.map((n) => (
                <Link key={n} href={`/threads/${n}`} className="mono">#{n}</Link>
              ))}
            </span>
          ) : (
            <span style={{ fontSize: 13, color: "var(--grey-dark)" }}>{a.kind === "router" ? "Acts on CI events; no runs of its own." : "No runs yet."}</span>
          )}
          {firstSentence && <span style={{ fontSize: 13, lineHeight: 1.4 }}>{firstSentence}</span>}
          <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--grey-dark)", fontWeight: 600 }}>
            <span>{a.week} filed this week{a.kind === "agent" ? ` · ${a.runs} run${a.runs === 1 ? "" : "s"}` : ""}</span>
            {a.home && <a href={a.home.url} target="_blank" rel="noreferrer">Home #{a.home.number} ↗</a>}
          </span>
        </div>
      </div>
    </article>
  );
}

const ROLE_NAME: Record<string, string> = { gardener: "Gardener", scribe: "Release scribe", ci: "CI watch" };

function stateChip(i: CrewItem) {
  if (i.kind === "pr") return i.state === "merged" ? <ToneChip tone="good">merged</ToneChip> : i.state === "open" ? <span className="chip" style={{ background: "var(--yellow)" }}>● review</span> : <ToneChip tone="info">closed</ToneChip>;
  if (i.state === "closed") return <ToneChip tone={i.labels.includes("factory:done") ? "good" : "info"}>{i.labels.includes("factory:done") ? "done" : "closed"}</ToneChip>;
  if (i.labels.includes("factory:needs-human")) return <ToneChip tone="bad">needs human</ToneChip>;
  if (i.labels.some((l) => l.startsWith("factory:stage/") || l === "factory:ready")) return <span className="chip" style={{ background: "var(--blue-soft)" }}>in progress</span>;
  return <ToneChip tone="info">proposed</ToneChip>;
}

export default function Crew() {
  const { data, error, loading } = useJson<Snapshot>("/api/snapshot", { forceable: true });
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const crew = data.crew;

  return (
    <div className="page">
      <p style={{ margin: 0, fontSize: 14, fontWeight: 500, maxWidth: 760 }}>
        Standing agents watch the repo on a schedule and file work into the pipeline. They never skip review or gates: what they file waits on the Board
        under <b>Proposed</b> until you label it <span className="mono">factory:ready</span> (or close it), and what they open waits for your review.
        Settings live in <span className="mono">.factory/config.yml</span> (crew section).
      </p>
      {!crew ? (
        <div className="empty">No crew data{data.source === "demo" ? " in the demo snapshot" : ""}.</div>
      ) : (
        <>
          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16, alignItems: "stretch" }}>
            {crew.agents.map((a) => <AgentCard key={a.role} a={a} />)}
          </section>
          <section>
            <h2 className="section-title" style={{ fontSize: 20 }}>Crew feed</h2>
            {crew.feed.length === 0 ? (
              <div className="empty">Nothing filed yet.</div>
            ) : (
              <div className="card" style={{ padding: 0 }}>
                {crew.feed.map((i, n) => (
                  <div key={`${i.kind}-${i.number}`} style={{ display: "grid", gridTemplateColumns: "110px 130px 1fr auto", gap: 12, alignItems: "center", padding: "10px 14px", borderTop: n ? "var(--bw-sm) solid var(--line)" : "none", fontSize: 14 }}>
                    <span className="mono" style={{ fontSize: 12 }}>{time(i.at)}</span>
                    <span style={{ fontWeight: 700 }}>{ROLE_NAME[i.role] ?? i.role}</span>
                    <span>
                      {i.kind === "issue" ? (
                        <Link href={`/threads/${i.number}`} style={{ fontWeight: 600 }}>#{i.number}</Link>
                      ) : (
                        <a href={i.url} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>PR #{i.number} ↗</a>
                      )}{" "}
                      {i.title}
                    </span>
                    {stateChip(i)}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
