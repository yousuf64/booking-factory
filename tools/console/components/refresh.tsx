"use client";
// Refresh state shared by every page: an auto-refresh interval (kept in the browser) plus a
// manual Refresh that asks the server to skip its 30s cache.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";

type RefreshState = {
  interval: string; // "off" | seconds
  setInterval: (v: string) => void;
  tick: number;
  forced: number;
  refreshNow: () => void;
  lastUpdated: number | null;
  markUpdated: (at: number) => void;
};

const Ctx = createContext<RefreshState | null>(null);

// The chosen interval lives in localStorage; useSyncExternalStore reads it without a
// server/client mismatch (the server always renders the default).
const KEY = "factory-console:interval";
const DEFAULT_INTERVAL = "30";
const listeners = new Set<() => void>();
function subscribeInterval(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
const readInterval = () => window.localStorage.getItem(KEY) ?? DEFAULT_INTERVAL;
const OPTIONS = [
  ["off", "Off"],
  ["15", "15s"],
  ["30", "30s"],
  ["60", "1m"],
  ["300", "5m"],
] as const;

export function RefreshProvider({ children }: { children: React.ReactNode }) {
  const interval = useSyncExternalStore(subscribeInterval, readInterval, () => DEFAULT_INTERVAL);
  const [tick, setTick] = useState(0);
  const [forced, setForced] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);

  useEffect(() => {
    if (interval === "off") return;
    const id = window.setInterval(() => setTick((t) => t + 1), Number(interval) * 1000);
    return () => window.clearInterval(id);
  }, [interval]);

  const setInterval = useCallback((v: string) => {
    window.localStorage.setItem(KEY, v);
    listeners.forEach((l) => l());
  }, []);
  const refreshNow = useCallback(() => setForced((f) => f + 1), []);
  const markUpdated = useCallback((at: number) => setLastUpdated(at), []);

  const value = useMemo(
    () => ({ interval, setInterval, tick, forced, refreshNow, lastUpdated, markUpdated }),
    [interval, setInterval, tick, forced, refreshNow, lastUpdated, markUpdated],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRefresh(): RefreshState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRefresh outside RefreshProvider");
  return v;
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  return `${Math.round(s / 60)}m ago`;
}

export function RefreshControls() {
  const { interval, setInterval, refreshNow, lastUpdated } = useRefresh();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
      <span className="mono caps" style={{ fontSize: 12, fontWeight: 700 }}>
        {lastUpdated ? `Updated ${ago(now - lastUpdated)}` : "Loading…"}
      </span>
      <button className="btn" onClick={refreshNow} type="button">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
        Refresh
      </button>
      <label htmlFor="auto-refresh" className="caps" style={{ fontSize: 12, fontWeight: 700 }}>
        Auto
      </label>
      <select id="auto-refresh" className="select" value={interval} onChange={(e) => setInterval(e.target.value)}>
        {OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
}
