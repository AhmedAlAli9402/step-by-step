import type { DailyResultStats, PeriodResult } from "../api";
import { addDays, diffDays, formatDate, parseISODate, startOfWeek } from "./dates";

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
  /** Last day covered by this candle (set on weekly/monthly candles). */
  endDate?: string;
  /** Set on a month or year goal result: a gap on the day it lands, not a day candle. */
  gap?: { period: "month" | "year"; start: string };
};

const isDay = (p: CandlePoint) => !p.gap;

export type Period = "daily" | "weekly" | "monthly";
export const PERIODS: Period[] = ["daily", "weekly", "monthly"];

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
  today: string,
  periodResults: PeriodResult[] = []
): CandlePoint[] {
  // Settled month and year results, grouped by the day they land on, month before year.
  const gapsByDate = new Map<string, PeriodResult[]>();
  for (const g of periodResults) {
    if (!g.settled || g.settlesOn > today) continue;
    gapsByDate.set(g.settlesOn, [...(gapsByDate.get(g.settlesOn) ?? []), g]);
  }
  for (const list of gapsByDate.values()) {
    list.sort((a, b) => (a.period === b.period ? 0 : a.period === "month" ? -1 : 1));
  }
  const keys = [...Object.keys(dailyResults), ...gapsByDate.keys()].sort();
  if (keys.length === 0) {
    return [];
  }
  const start = parseISODate(keys[0]);
  const span = Math.max(0, diffDays(keys[0], today)) + 1;
  const out: CandlePoint[] = [];
  let rolling = 1;
  for (let i = 0; i < span; i++) {
    const date = formatDate(addDays(start, i));
    for (const g of gapsByDate.get(date) ?? []) {
      const open = rolling;
      const close = Math.max(0, open * (1 + g.delta));
      out.push({
        date,
        open,
        close,
        high: Math.max(open, close),
        low: Math.min(open, close),
        hasData: true,
        isToday: false,
        dayScore: g.totalScore,
        dayMax: g.totalMax,
        percent: g.percent,
        delta: g.delta,
        gap: { period: g.period, start: g.start }
      });
      rolling = close;
    }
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

/** The last `days` days of the series, with any goal gaps that land inside them. */
export function sliceRange(series: CandlePoint[], range: RangeKey): CandlePoint[] {
  const days = RANGE_DAYS[range];
  if (days === null) return series;
  const dayPoints = series.filter(isDay);
  const first = dayPoints[Math.max(0, dayPoints.length - days)];
  return first ? series.filter((p) => p.date >= first.date) : series;
}

export function computeProgressStats(all: CandlePoint[]): ProgressStats {
  const series = all.filter(isDay);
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

const periodKey = (iso: string, period: Period) =>
  period === "monthly" ? iso.slice(0, 7) : formatDate(startOfWeek(parseISODate(iso)));

/** Merges daily candles into one candle per Sunday-based week or calendar month. */
export function aggregateSeries(series: CandlePoint[], period: Period): CandlePoint[] {
  if (period === "daily") {
    return series;
  }
  const out: CandlePoint[] = [];
  let key: string | null = null;
  for (const p of series) {
    // A goal gap stays its own point and starts a fresh candle after it.
    if (p.gap) {
      out.push({ ...p });
      key = null;
      continue;
    }
    const k = periodKey(p.date, period);
    const cur = out[out.length - 1];
    if (k !== key || !cur) {
      key = k;
      out.push({ ...p, endDate: p.date });
      continue;
    }
    cur.close = p.close;
    cur.high = Math.max(cur.high, p.high);
    cur.low = Math.min(cur.low, p.low);
    cur.isToday = cur.isToday || p.isToday;
    cur.endDate = p.date;
    if (p.hasData) {
      cur.hasData = true;
      cur.dayScore = (cur.dayScore ?? 0) + (p.dayScore ?? 0);
      cur.dayMax = (cur.dayMax ?? 0) + (p.dayMax ?? 0);
    }
  }
  for (const c of out) {
    if (c.gap) continue;
    c.percent = c.hasData && c.dayMax ? (c.dayScore ?? 0) / c.dayMax : undefined;
    c.delta = c.hasData && c.open > 0 ? c.close / c.open - 1 : undefined;
  }
  return out;
}

/** Labels for what a range's change is measured over. */
export const RANGE_LABELS: Record<RangeKey, string> = {
  "1W": "past week",
  "2W": "past 2 weeks",
  "1M": "past month",
  "3M": "past 3 months",
  All: "since you started"
};

/** Overall-score change across the candles: last close relative to the first open. */
export function rangeChange(series: CandlePoint[]): number | null {
  const first = series[0];
  const last = series[series.length - 1];
  if (!first || !last || first.open <= 0) {
    return null;
  }
  return last.close / first.open - 1;
}

/** Headroom above the highest value and below the lowest, as a fraction of each value. */
const BOUNDS_PAD = 0.05;
const MIN_SPAN = 0.02;

/** Y-axis range for a chart: lowest low − 5% to highest high + 5%, never flatter than MIN_SPAN. */
export function chartBounds(series: CandlePoint[]): { lo: number; hi: number } {
  if (series.length === 0) {
    return { lo: 1 - MIN_SPAN / 2, hi: 1 + MIN_SPAN / 2 };
  }
  let lo = Math.min(...series.map((p) => p.low)) * (1 - BOUNDS_PAD);
  let hi = Math.max(...series.map((p) => p.high)) * (1 + BOUNDS_PAD);
  if (hi - lo < MIN_SPAN) {
    const mid = (hi + lo) / 2;
    lo = mid - MIN_SPAN / 2;
    hi = mid + MIN_SPAN / 2;
  }
  return { lo, hi };
}
