import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchStats, StatsResponse } from "../api";
import { todayISO } from "../lib/dates";
import { buildCandleSeries } from "../lib/series";

const EMPTY: StatsResponse = { dailyResults: {}, overallScore: 0 };

export function useStats(ready: boolean, sessionKey: number) {
  const [stats, setStats] = useState<StatsResponse>(EMPTY);

  const reload = useCallback(async () => {
    try {
      setStats(await fetchStats());
    } catch (err) {
      console.warn("Failed to load stats", err);
    }
  }, []);

  useEffect(() => {
    if (!ready) {
      setStats(EMPTY);
      return;
    }
    reload();
  }, [ready, sessionKey, reload]);

  const today = todayISO();
  const series = useMemo(() => buildCandleSeries(stats.dailyResults, today, stats.periodResults), [stats, today]);

  return { stats, series, reload };
}
