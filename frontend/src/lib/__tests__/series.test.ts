import type { DailyResultStats } from "../../api";
import {
  buildCandleSeries,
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
