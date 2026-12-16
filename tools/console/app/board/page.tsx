"use client";
import Link from "next/link";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, TurnChip, stageColor } from "@/components/ui";
import { BRIEF_STAGES, STAGES, isBrief, yourTurn } from "@/lib/data/derive.ts";
import type { Snapshot, Stage, Ticket } from "@/lib/data/types.ts";

function Card({ t, all }: { t: Ticket; all: Ticket[] }) {
  const turn = yourTurn(t);
  const kids = (t.children ?? []).map((c) => all.find((x) => x.number === c)).filter(Boolean) as Ticket[];
  const merged = kids.filter((k) => k.state === "closed").length;
  return (
    <Link href={`/threads/${t.number}`} className="card" style={{ boxShadow: "var(--shadow-sm)", padding: 12, textDecoration: "none", display: "flex", flexDirection: "column", gap: 6 }}>
      <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
        #{t.number}{t.pr ? ` · PR #${t.pr.number}` : ""}{t.brief ? ` · brief #${t.brief}` : ""}
      </span>
      <span style={{ fontWeight: 700, lineHeight: 1.3 }}>{t.title}</span>
      <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {turn && turn.kind !== "needs_human" && <TurnChip turn={turn} />}
        {t.activeRun && <span className="chip" style={{ background: "var(--blue)", color: "var(--white)" }}>{t.activeRun.title.split(" · ")[0]} running</span>}
        {!isBrief(t) && t.ciOnHead && (
          <span className="chip" style={{ background: t.ciOnHead.conclusion === "success" ? "var(--green-soft)" : t.ciOnHead.conclusion === "failure" ? "var(--pink-soft)" : "var(--white)" }}>
            CI {t.ciOnHead.status === "completed" ? t.ciOnHead.conclusion : t.ciOnHead.status}
          </span>
        )}
        {!isBrief(t) && t.pr?.lastReviewState && <span className="chip" style={{ background: "var(--white)" }}>{t.pr.lastReviewState.replace("_", " ").toLowerCase()}</span>}
        {isBrief(t) && kids.length > 0 && (
          <span className="chip" style={{ background: "var(--white)" }}>
            {t.stage === "tickets_created" ? `${kids.length} tickets` : `${merged}/${kids.length} merged`}
          </span>
        )}
      </span>
    </Link>
  );
}

function Lane({ stages, tickets, all }: { stages: { stage: Stage; label: string; needsPerson?: boolean }[]; tickets: Ticket[]; all: Ticket[] }) {
  return (
    <div style={{ display: "flex", gap: 18, overflowX: "auto", paddingBottom: 12 }}>
      {stages.map((s) => {
        const inStage = tickets.filter((t) => t.stage === s.stage);
        return (
          <div key={s.stage} style={{ flex: "0 0 240px", background: inStage.length ? stageColor(s.stage) : "var(--white)", border: "var(--bw) solid var(--line)", borderRadius: "var(--radius-sm)", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="display" style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
              <span className="caps">{s.needsPerson ? "● " : ""}{s.label}</span>
              <span style={{ background: "var(--white)", border: "var(--bw-sm) solid var(--line-strong)", borderRadius: "var(--radius-sm)", padding: "0 8px", fontSize: 14 }}>{inStage.length}</span>
            </div>
            {inStage.map((t) => <Card key={t.number} t={t} all={all} />)}
          </div>
        );
      })}
    </div>
  );
}

export default function Board() {
  const { data, error, loading } = useJson<Snapshot>("/api/snapshot", { forceable: true });
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  const briefs = data.tickets.filter(isBrief);
  const tickets = data.tickets.filter((t) => !isBrief(t));
  const other = data.tickets.filter((t) => t.stage === "other");

  return (
    <div className="page">
      <p style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
        Stages are derived from GitHub on every refresh: labels, the PR, CI on its head commit, reviews and running agents.
        Columns with a ● need a person; so do cards with a ● chip (answer, review or merge).
      </p>
      {briefs.length > 0 && (
        <section>
          <h2 className="section-title" style={{ fontSize: 20 }}>Briefs</h2>
          <Lane stages={BRIEF_STAGES} tickets={briefs} all={data.tickets} />
        </section>
      )}
      <section>
        {briefs.length > 0 && <h2 className="section-title" style={{ fontSize: 20 }}>Tickets</h2>}
        <Lane stages={STAGES} tickets={tickets} all={data.tickets} />
      </section>
      {other.length > 0 && (
        <p style={{ margin: 0, fontSize: 13 }}>
          Not in the factory flow (no factory labels): {other.map((t) => `#${t.number}`).join(", ")}
        </p>
      )}
    </div>
  );
}
