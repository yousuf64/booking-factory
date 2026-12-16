"use client";
// Fetches one of the console's JSON routes and re-fetches on every refresh tick.
import { useEffect, useRef, useState } from "react";
import { useRefresh } from "./refresh";

export function useJson<T>(url: string | null, opts: { forceable?: boolean } = {}) {
  const { tick, forced, markUpdated } = useRefresh();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const lastForced = useRef(forced);

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const force = opts.forceable && forced !== lastForced.current;
    lastForced.current = forced;
    const target = force ? `${url}${url.includes("?") ? "&" : "?"}fresh=1` : url;
    fetch(target, { cache: "no-store" })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
        return body as T;
      })
      .then((body) => {
        if (cancelled) return;
        setData(body);
        setError(null);
        markUpdated(Date.now());
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url, tick, forced, opts.forceable, markUpdated]);

  return { data, error, loading };
}
