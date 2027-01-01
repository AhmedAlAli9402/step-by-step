import type { DailyResultStats } from "../../api";
import {
  aggregateSeries,
  buildCandleSeries,
  chartBounds,
  rangeChange,
  computeProgressStats,
  sliceRange,
  summarizeOverall
} from "../series";

const r = (percent: number, delta: number, totalScore = 5, totalMax = 10): DailyResultStats => ({
  percent,
  delta,
  totalScore,
  totalMax
});

describe("buildCandleSeries", () => {
  it("returns [] without data", () => {
    expect(buildCandleSeries({}, "2026-12-06")).toEqual([]);
  });

  it("chains open/close multiplicatively and fills gaps with flat days up to today", () => {
    const series = buildCandleSeries(
      { "2026-12-03": r(0.7, 0.1), "2026-12-05": r(0.3, -0.1) },
      "2026-12-06"
    );
    expect(series.map((p) => p.date)).toEqual([
      "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"
    ]);
    expect(series[0]).toMatchObject({ open: 1, hasData: true, percent: 0.7, delta: 0.1 });
    expect(series[0].close).toBeCloseTo(1.1);
    expect(series[1]).toMatchObject({ hasData: false });
    expect(series[1].open).toBeCloseTo(1.1);
    expect(series[1].close).toBeCloseTo(1.1);
    expect(series[2].close).toBeCloseTo(0.99);
    expect(series[2].low).toBeCloseTo(0.99);
    expect(series[2].high).toBeCloseTo(1.1);
    expect(series[3]).toMatchObject({ isToday: true, hasData: false });
  });
});

describe("sliceRange", () => {
  const series = buildCandleSeries({ "2026-11-01": r(0.6, 0.01) }, "2026-12-06");
  it("keeps the last N days", () => {
    expect(sliceRange(series, "1W")).toHaveLength(7);
    expect(sliceRange(series, "2W")).toHaveLength(14);
    expect(sliceRange(series, "1M")).toHaveLength(30);
  });
  it("keeps everything for All and for short series", () => {
    expect(sliceRange(series, "All")).toHaveLength(series.length);
    expect(sliceRange(series, "3M")).toHaveLength(series.length);
  });
});

describe("computeProgressStats", () => {
  it("counts the streak of green scored days from the end, ignoring unscored days", () => {
    const series = buildCandleSeries(
      {
        "2026-12-01": r(0.8, 0.05),
        "2026-12-02": r(0.4, -0.02),
        "2026-12-03": r(0.6, 0.03),
        "2026-12-05": r(0.9, 0.07)
      },
      "2026-12-06"
    );
    expect(computeProgressStats(series)).toEqual({
      streak: 2,
      bestDelta: 0.07,
      greenDays: 3,
      scoredDays: 4
    });
  });

  it("handles empty series", () => {
    expect(computeProgressStats([])).toEqual({
      streak: 0,
      bestDelta: null,
      greenDays: 0,
      scoredDays: 0
    });
  });
});

describe("summarizeOverall", () => {
  it("reports today's delta only when today has data", () => {
    const withToday = buildCandleSeries({ "2026-12-06": r(0.7, 0.04) }, "2026-12-06");
    expect(summarizeOverall(withToday).todayDelta).toBeCloseTo(0.04);
    expect(summarizeOverall(withToday).sinceStart).toBeCloseTo(0.04);

    const noToday = buildCandleSeries({ "2026-12-05": r(0.7, 0.04) }, "2026-12-06");
    expect(summarizeOverall(noToday).todayDelta).toBeNull();
    expect(summarizeOverall([])).toEqual({ todayDelta: null, sinceStart: null });
  });
});

describe("aggregateSeries", () => {
  // Thu 2026-11-26 .. Tue 2026-12-08: spans two months and three Sunday-based weeks.
  const series = buildCandleSeries(
    {
      "2026-11-26": r(0.8, 0.1, 8, 10),
      "2026-11-28": r(0.2, -0.1, 2, 10),
      "2026-12-01": r(0.6, 0.05, 6, 10),
      "2026-12-07": r(0.9, 0.2, 9, 10)
    },
    "2026-12-08"
  );

  it("returns the series unchanged for daily", () => {
    expect(aggregateSeries(series, "daily")).toBe(series);
  });

  it("groups into Sunday-based weeks with open/close/high/low and summed points", () => {
    const weeks = aggregateSeries(series, "weekly");
    expect(weeks.map((w) => [w.date, w.endDate])).toEqual([
      ["2026-11-26", "2026-11-28"],
      ["2026-11-29", "2026-12-05"],
      ["2026-12-06", "2026-12-08"]
    ]);
    const first = weeks[0];
    expect(first.open).toBe(1);
    expect(first.close).toBeCloseTo(0.99);
    expect(first.high).toBeCloseTo(1.1);
    expect(first.low).toBeCloseTo(0.99);
    expect(first).toMatchObject({ hasData: true, dayScore: 10, dayMax: 20, percent: 0.5, isToday: false });
    expect(first.delta).toBeCloseTo(-0.01);
    expect(weeks[2]).toMatchObject({ isToday: true, dayScore: 9, dayMax: 10 });
  });

  it("groups into calendar months", () => {
    const months = aggregateSeries(series, "monthly");
    expect(months.map((m) => [m.date, m.endDate])).toEqual([
      ["2026-11-26", "2026-11-30"],
      ["2026-12-01", "2026-12-08"]
    ]);
    expect(months[1].open).toBeCloseTo(0.99);
    expect(months[1].close).toBeCloseTo(0.99 * 1.05 * 1.2);
    expect(months[1]).toMatchObject({ dayScore: 15, dayMax: 20 });
  });

  it("marks periods without scored days as having no data", () => {
    const flat = buildCandleSeries({ "2026-11-02": r(0.6, 0.01) }, "2026-11-20");
    const weeks = aggregateSeries(flat, "weekly");
    expect(weeks[1].hasData).toBe(false);
    expect(weeks[1].dayScore).toBeUndefined();
    expect(weeks[1].dayMax).toBeUndefined();
    expect(weeks[1].open).toBeCloseTo(weeks[1].close);
  });
});

describe("rangeChange", () => {
  it("is the change from the first candle's open to the last candle's close", () => {
    const series = buildCandleSeries(
      { "2026-12-01": r(0.8, 0.1), "2026-12-03": r(0.3, -0.2) },
      "2026-12-04"
    );
    expect(rangeChange(series)).toBeCloseTo(1 * 1.1 * 0.8 - 1);
    // A later window starts from that day's open, not from 1.
    expect(rangeChange(series.slice(2))).toBeCloseTo(0.8 - 1);
  });

  it("is null without candles", () => {
    expect(rangeChange([])).toBeNull();
  });
});

describe("chartBounds", () => {
  it("spans the lowest low and highest high, widened by 5% of each value", () => {
    const series = buildCandleSeries(
      { "2026-12-01": r(0.8, 0.2), "2026-12-02": r(0.2, -0.5) },
      "2026-12-02"
    );
    // highs/lows: 1 → 1.2, then 1.2 → 0.6
    const { lo, hi } = chartBounds(series);
    expect(lo).toBeCloseTo(0.6 * 0.95);
    expect(hi).toBeCloseTo(1.2 * 1.05);
  });

  it("keeps a minimum height for flat or empty data", () => {
    const flat = buildCandleSeries({ "2026-12-01": r(0.5, 0) }, "2026-12-01");
    const { lo, hi } = chartBounds(flat);
    expect(hi - lo).toBeGreaterThanOrEqual(0.02);
    expect((hi + lo) / 2).toBeCloseTo(1);
    expect(chartBounds([])).toEqual({ lo: 0.99, hi: 1.01 });
  });
});

describe("month and year goal gaps", () => {
  const month = (start: string, settlesOn: string, delta: number, settled = true) => ({
    period: "month" as const, start, settlesOn, totalScore: 7, totalMax: 10, percent: 0.7, delta, settled
  });
  const year = (start: string, settlesOn: string, delta: number) => ({
    period: "year" as const, start, settlesOn, totalScore: 2, totalMax: 10, percent: 0.2, delta, settled: true
  });

  it("puts settled month and year results before the day they land on, month first", () => {
    const series = buildCandleSeries(
      { "2026-12-31": r(0.7, 0.1), "2027-01-01": r(0.7, 0.1) },
      "2027-01-01",
      [year("2026-01-01", "2027-01-01", -0.12), month("2026-12-01", "2027-01-01", 0.08)]
    );
    expect(series.map((p) => (p.gap ? `${p.gap.period}@${p.date}` : p.date))).toEqual([
      "2026-12-31", "month@2027-01-01", "year@2027-01-01", "2027-01-01"
    ]);
    expect(series[1].open).toBeCloseTo(1.1);
    expect(series[1].close).toBeCloseTo(1.1 * 1.08);
    expect(series[2].close).toBeCloseTo(1.1 * 1.08 * 0.88);
    expect(series[3].open).toBeCloseTo(1.1 * 1.08 * 0.88);
    expect(series[3].close).toBeCloseTo(1.1 * 1.08 * 0.88 * 1.1);
  });

  it("ignores periods that have not settled yet", () => {
    const series = buildCandleSeries({ "2027-01-01": r(0.7, 0.1) }, "2027-01-01", [
      month("2027-01-01", "2027-02-01", 0.2, false)
    ]);
    expect(series.some((p) => p.gap)).toBe(false);
  });

  it("starts the chart at a gap that comes before any scored day", () => {
    const series = buildCandleSeries({}, "2027-01-02", [month("2026-12-01", "2027-01-01", 0.08)]);
    expect(series.map((p) => (p.gap ? "gap" : p.date))).toEqual(["gap", "2027-01-01", "2027-01-02"]);
    expect(series[2].close).toBeCloseTo(1.08);
  });

  it("leaves gaps out of the day stats", () => {
    const series = buildCandleSeries({ "2027-01-01": r(0.3, -0.08) }, "2027-01-01", [month("2026-12-01", "2027-01-01", 0.2)]);
    expect(computeProgressStats(series)).toMatchObject({ scoredDays: 1, greenDays: 0, bestDelta: -0.08, streak: 0 });
  });

  it("counts only days when slicing a range, keeping gaps inside it", () => {
    const series = buildCandleSeries(
      { "2026-12-30": r(0.7, 0.1), "2026-12-31": r(0.7, 0.1), "2027-01-01": r(0.7, 0.1) },
      "2027-01-01",
      [month("2026-12-01", "2027-01-01", 0.08)]
    );
    const sliced = sliceRange(series, "1W");
    expect(sliced.filter((p) => !p.gap)).toHaveLength(3);
    expect(sliced.filter((p) => p.gap)).toHaveLength(1);
  });

  it("keeps gaps as their own points when grouping, splitting the candle around them", () => {
    const series = buildCandleSeries(
      { "2026-12-30": r(0.7, 0.1), "2026-12-31": r(0.7, 0.1), "2027-01-01": r(0.7, 0.1), "2027-01-02": r(0.7, 0.1) },
      "2027-01-02",
      [month("2026-12-01", "2027-01-01", 0.08)]
    );
    const monthly = aggregateSeries(series, "monthly");
    expect(monthly.map((p) => (p.gap ? "gap" : p.date))).toEqual(["2026-12-30", "gap", "2027-01-01"]);
    expect(monthly[1].delta).toBeCloseTo(0.08);
    expect(monthly[2].open).toBeCloseTo(monthly[1].close);
  });
});
