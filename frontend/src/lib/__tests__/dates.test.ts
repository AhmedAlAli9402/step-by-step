import {
  formatPeriodLabel,
  nextPeriodStartISO,
  periodStartISO,
  addDays,
  buildCalendarDays,
  diffDays,
  formatDate,
  formatShortDate,
  isDatePast,
  parseISODate,
  startOfWeek,
  weekDates
} from "../dates";

describe("dates", () => {
  it("formats and parses ISO dates in local time", () => {
    expect(formatDate(new Date(2026, 11, 6))).toBe("2026-12-06");
    const d = parseISODate("2026-12-06");
    expect([d.getFullYear(), d.getMonth(), d.getDate()]).toEqual([2026, 11, 6]);
  });

  it("starts weeks on Sunday", () => {
    // 2026-12-09 is a Wednesday
    expect(formatDate(startOfWeek(new Date(2026, 11, 9)))).toBe("2026-12-06");
  });

  it("adds days across month boundaries", () => {
    expect(formatDate(addDays(new Date(2026, 10, 30), 1))).toBe("2026-12-01");
  });

  it("builds a 6x7 calendar grid starting on Sunday", () => {
    const days = buildCalendarDays(new Date(2026, 11, 1));
    expect(days).toHaveLength(42);
    expect(days[0]).toEqual({ iso: "2026-11-29", label: "29", isCurrentMonth: false });
    expect(days[2]).toEqual({ iso: "2026-12-01", label: "1", isCurrentMonth: true });
  });

  it("returns the 7 dates of the week containing a date", () => {
    expect(weekDates("2026-12-09")).toEqual([
      "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09",
      "2026-12-10", "2026-12-11", "2026-12-12"
    ]);
  });

  it("computes whole-day differences", () => {
    expect(diffDays("2026-11-23", "2026-12-06")).toBe(13);
    expect(diffDays("2026-12-06", "2026-12-06")).toBe(0);
  });

  it("detects past dates relative to a given now", () => {
    const now = new Date(2026, 11, 6, 15, 0);
    expect(isDatePast("2026-12-05", now)).toBe(true);
    expect(isDatePast("2026-12-06", now)).toBe(false);
    expect(isDatePast("2026-12-07", now)).toBe(false);
  });

  it("formats short dates", () => {
    expect(formatShortDate("2026-12-06")).toMatch(/Dec/);
  });
});

describe("goal periods", () => {
  it("finds the start of the month or year", () => {
    expect(periodStartISO("2026-12-17", "month")).toBe("2026-12-01");
    expect(periodStartISO("2026-12-17", "year")).toBe("2026-01-01");
  });
  it("finds the day a period's result lands on", () => {
    expect(nextPeriodStartISO("2026-12-01", "month")).toBe("2027-01-01");
    expect(nextPeriodStartISO("2026-01-01", "year")).toBe("2027-01-01");
  });
  it("labels a year goal by its year", () => {
    expect(formatPeriodLabel("2026-01-01", "year")).toBe("2026");
  });
});
