import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { todayLocal } from "./format.js";

const SummaryContext = createContext(null);

// Loads the numbers for the dashboard once, and lets any screen ask for a fresh copy
// (for example after adding an expense).
export function SummaryProvider({ children }) {
  const [state, setState] = useState({ data: null, error: "", loading: true });

  // Returns the new numbers (or null if they could not be loaded).
  const refresh = useCallback(async () => {
    try {
      const data = await api(`/summary?today=${todayLocal()}`);
      setState({ data, error: "", loading: false });
      return data;
    } catch (err) {
      // Keep showing the old numbers if there are any, and say what went wrong.
      setState((s) => ({ data: s.data, error: err.message, loading: false }));
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    // Coming back to the app later in the day? Show fresh numbers.
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const value = useMemo(() => ({ ...state, refresh }), [state, refresh]);
  return <SummaryContext.Provider value={value}>{children}</SummaryContext.Provider>;
}

export function useSummary() {
  return useContext(SummaryContext);
}