"use client";
import Link from "next/link";
import { useJson } from "@/components/use-json";
import { ErrorBox, Loading, stageColor } from "@/components/ui";
import { STAGES } from "@/lib/data/derive.ts";
import type { Snapshot } from "@/lib/data/types.ts";

export default function Board() {
  const { data, error, loading } = useJson<Snapshot>("/api/snapshot", { forceable: true });
  if (error && !data) return <div className="page"><ErrorBox error={error} /></div>;
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;

  const other = data.tickets.filter((t) => t.stage === "other");

  return (
    <div className="page">
      <p style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>
        Stages are derived from GitHub on every refresh: labels, the PR, CI on its head commit, reviews and running agents.
        Columns with a ● need a person.
      </p>
      <div style={{ display: "flex", gap: 18, overflowX: "auto", paddingBottom: 12 }}>
        {STAGES.map((s) => {
          const tickets = data.tickets.filter((t) => t.stage === s.stage);
          return (
            <div key={s.stage} style={{ flex: "0 0 240px", background: stageColor(s.stage), border: "3px solid var(--ink)", padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="display" style={{ display: "flex", justifyContent: "space-between", fontSize: 15 }}>
                <span>{s.needsPerson ? "● " : ""}{s.label.toUpperCase()}</span>
                <span style={{ background: "var(--white)", border: "2px solid var(--ink)", padding: "0 8px", fontSize: 14 }}>{tickets.length}</span>
              </div>
              {tickets.map((t) => (
                <Link key={t.number} href={`/threads/${t.number}`} className="card" style={{ boxShadow: "4px 4px 0 var(--ink)", padding: 12, textDecoration: "none", display: "flex", flexDirection: "column", gap: 6 }}>
                  <span className="mono" style={{ fontSize: 12, fontWeight: 700 }}>
                    #{t.number}{t.pr ? ` · PR #${t.pr.number}` : ""}
                  </span>
                  <span style={{ fontWeight: 700, lineHeight: 1.3 }}>{t.title}</span>
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {t.activeRun && <span className="chip" style={{ background: "var(--yellow)" }}>{t.activeRun.title.split(" · ")[0]} running</span>}
                    {t.ciOnHead && (
                      <span className="chip" style={{ background: t.ciOnHead.conclusion === "success" ? "var(--green-soft)" : t.ciOnHead.conclusion === "failure" ? "var(--pink-soft)" : "var(--white)" }}>
                        CI {t.ciOnHead.status === "completed" ? t.ciOnHead.conclusion : t.ciOnHead.status}
                      </span>
                    )}
                    {t.pr?.lastReviewState && <span className="chip" style={{ background: "var(--white)" }}>{t.pr.lastReviewState.replace("_", " ").toLowerCase()}</span>}
                  </span>
                </Link>
              ))}
            </div>
          );
        })}
      </div>
      {other.length > 0 && (
        <p style={{ margin: 0, fontSize: 13 }}>
          Not in the factory flow (no factory labels): {other.map((t) => `#${t.number}`).join(", ")}
        </p>
      )}
    </div>
  );
}
