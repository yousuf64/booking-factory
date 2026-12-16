"use client";
import Link from "next/link";
import { useState } from "react";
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
        {t.crew && <span className="chip" style={{ background: "var(--white)" }}>{t.crew === "ci" ? "CI watch" : `crew · ${t.crew}`}</span>}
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

const DONE_SHOWN = 3;

/** One stage column. Empty stages shrink to a header so the stages with work stay in view. */
function Column({ s, tickets, all }: { s: { stage: Stage; label: string; needsPerson?: boolean }; tickets: Ticket[]; all: Ticket[] }) {
  const [showAll, setShowAll] = useState(false);
  const empty = tickets.length === 0;
  const capped = s.stage === "done" && !showAll && tickets.length > DONE_SHOWN;
  const shown = capped ? tickets.slice(0, DONE_SHOWN) : tickets;
  return (
    <div
      style={{
        flex: empty ? "0 0 128px" : "0 0 260px",
        background: empty ? "var(--white)" : stageColor(s.stage),
        border: "var(--bw) solid var(--line)",
        borderRadius: "var(--radius-sm)",
        padding: empty ? "10px 10px" : 12,
        display: "flex",
        flexDirection: "column",
        gap: 12,
        opacity: empty ? 0.75 : 1,
      }}
    >
      <div className="display" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, fontSize: empty ? 12 : 15, color: empty ? "var(--grey-dark)" : "var(--ink)" }}>
        <span className="caps">{s.needsPerson ? "● " : ""}{s.label}</span>
        <span style={{ background: "var(--white)", border: "var(--bw-sm) solid var(--line-strong)", borderRadius: "var(--radius-sm)", padding: "0 8px", fontSize: empty ? 12 : 14, color: "var(--ink)" }}>{tickets.length}</span>
      </div>
      {shown.map((t) => <Card key={t.number} t={t} all={all} />)}
      {s.stage === "done" && tickets.length > DONE_SHOWN && (
        <button type="button" onClick={() => setShowAll(!showAll)} style={{ background: "none", border: "none", padding: 0, textAlign: "left", fontWeight: 700, fontSize: 13, textDecoration: "underline", cursor: "pointer" }}>
          {showAll ? "Show fewer" : `+ ${tickets.length - DONE_SHOWN} more`}
        </button>
      )}
    </div>
  );
}

function Lane({ stages, tickets, all }: { stages: { stage: Stage; label: string; needsPerson?: boolean }[]; tickets: Ticket[]; all: Ticket[] }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 14, overflowX: "auto", paddingBottom: 12 }}>
      {stages.map((s) => (
        <Column key={s.stage} s={s} tickets={tickets.filter((t) => t.stage === s.stage)} all={all} />
      ))}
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
