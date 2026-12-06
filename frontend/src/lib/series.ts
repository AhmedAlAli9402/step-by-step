import type { DailyResultStats } from "../api";
import { addDays, diffDays, formatDate, parseISODate } from "./dates";

export type CandlePoint = {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  hasData: boolean;
  isToday: boolean;
  dayScore?: number;
  dayMax?: number;
  percent?: number;
  delta?: number;
};

export type RangeKey = "1W" | "2W" | "1M" | "3M" | "All";
export const RANGE_KEYS: RangeKey[] = ["1W", "2W", "1M", "3M", "All"];
export const RANGE_DAYS: Record<RangeKey, number | null> = {
  "1W": 7,
  "2W": 14,
  "1M": 30,
  "3M": 90,
  All: null
};

export type ProgressStats = {
  streak: number;
  bestDelta: number | null;
  greenDays: number;
  scoredDays: number;
};

export function buildCandleSeries(
  dailyResults: Record<string, DailyResultStats>,
  today: string
): CandlePoint[] {
  const keys = Object.keys(dailyResults).sort();
  if (keys.length === 0) {
    return [];
  }
  const start = parseISODate(keys[0]);
  const span = Math.max(0, diffDays(keys[0], today)) + 1;
  const out: CandlePoint[] = [];
  let rolling = 1;
  for (let i = 0; i < span; i++) {
    const date = formatDate(addDays(start, i));
    const point = dailyResults[date];
    const open = rolling;
    if (point) {
      const close = Math.max(0, open * (1 + point.delta));
      out.push({
        date,
        open,
        close,
        high: Math.max(open, close),
        low: Math.min(open, close),
        hasData: true,
        isToday: date === today,
        dayScore: point.totalScore,
        dayMax: point.totalMax,
        percent: point.percent,
        delta: point.delta
      });
      rolling = close;
    } else {
      out.push({ date, open, close: open, high: open, low: open, hasData: false, isToday: date === today });
    }
  }
  return out;
}

export function sliceRange(series: CandlePoint[], range: RangeKey): CandlePoint[] {
  const days = RANGE_DAYS[range];
  return days === null ? series : series.slice(-days);
}

export function computeProgressStats(series: CandlePoint[]): ProgressStats {
  let streak = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    const p = series[i];
    if (!p.hasData) continue;
    if ((p.percent ?? 0) >= 0.5) streak++;
    else break;
  }
  const scored = series.filter((p) => p.hasData);
  return {
    streak,
    bestDelta: scored.length ? Math.max(...scored.map((p) => p.delta ?? 0)) : null,
    greenDays: scored.filter((p) => (p.percent ?? 0) >= 0.5).length,
    scoredDays: scored.length
  };
}

export function summarizeOverall(series: CandlePoint[]) {
  const last = series[series.length - 1];
  if (!last) {
    return { todayDelta: null, sinceStart: null };
  }
  return {
    todayDelta: last.isToday && last.hasData ? last.delta ?? null : null,
    sinceStart: last.close - 1
  };
}
