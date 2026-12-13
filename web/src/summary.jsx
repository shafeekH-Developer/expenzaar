import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { todayLocal } from "./format.js";

const SummaryContext = createContext(null);

// Render's free plan puts the servers to sleep. The first request after a quiet spell can fail
// while they wake up, so the very first load tries again by itself instead of giving up.
const WAKE_TRIES = 6;
const WAKE_PAUSE_MS = 4000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// Network failure (0) or a server-side error: worth another try. Login problems (401) and
// other client errors are not.
const worthRetrying = (err) => err.status === 0 || err.status >= 500;

// Loads the numbers for the dashboard once, and lets any screen ask for a fresh copy
// (for example after adding an expense).
export function SummaryProvider({ children }) {
  const [state, setState] = useState({ data: null, error: "", loading: true, waking: false });

  // Returns the new numbers (or null if they could not be loaded).
  const refresh = useCallback(async () => {
    try {
      const data = await api(`/summary?today=${todayLocal()}`);
      setState({ data, error: "", loading: false, waking: false });
      return data;
    } catch (err) {
      // Keep showing the old numbers if there are any, and say what went wrong.
      setState((s) => ({ data: s.data, error: err.message, loading: false, waking: false }));
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function firstLoad() {
      for (let attempt = 1; attempt <= WAKE_TRIES; attempt++) {
        try {
          const data = await api(`/summary?today=${todayLocal()}`);
          if (!cancelled) setState({ data, error: "", loading: false, waking: false });
          return;
        } catch (err) {
          const lastTry = attempt === WAKE_TRIES;
          if (!worthRetrying(err) || lastTry) {
            if (!cancelled) {
              setState((s) => ({ data: s.data, error: err.message, loading: false, waking: false }));
            }
            return;
          }
          // Still loading, but tell the screen the server is probably waking up.
          if (!cancelled) setState((s) => ({ ...s, waking: true }));
          await pause(WAKE_PAUSE_MS);
          if (cancelled) return;
        }
      }
    }

    firstLoad();
    // Coming back to the app later in the day? Show fresh numbers.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <SummaryContext.Provider value={value}>{children}</SummaryContext.Provider>;
}

export function useSummary() {
  return useContext(SummaryContext);
}