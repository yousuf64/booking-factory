"use client";
// Shows where the data comes from (decided at runtime by FACTORY_SOURCE on the server).
import { useJson } from "./use-json";
import type { Snapshot } from "@/lib/data/types.ts";

export function SourceBadge() {
  const { data } = useJson<Snapshot>("/api/snapshot");
  if (!data) return null;
  const live = data.source === "github";
  return (
    <>
      <span className="mono" style={{ fontSize: 12, fontWeight: 700, background: "var(--white)", color: "var(--ink)", border: "var(--bw-sm) solid var(--line-strong)", borderRadius: "var(--radius-sm)", padding: "3px 8px" }}>
        {data.repo}
      </span>
      <span className="chip" style={{ background: live ? "var(--green)" : "var(--white)" }} title={live ? "Live data from GitHub" : "Captured demo data"}>
        {live ? "● Live" : "Demo data"}
      </span>
    </>
  );
}
