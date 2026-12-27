export type CalendarDay = {
  iso: string;
  label: string;
  isCurrentMonth: boolean;
};

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const formatDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const todayISO = (now: Date = new Date()) => formatDate(now);

export const parseISODate = (value: string) => {
  const [year, month, day] = value.split("-").map((part) => parseInt(part, 10));
  return new Date(year, month - 1, day);
};

export const startOfMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1);

export const startOfWeek = (date: Date) => {
  const result = new Date(date);
  result.setDate(result.getDate() - result.getDay());
  result.setHours(0, 0, 0, 0);
  return result;
};

export const addDays = (date: Date, amount: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
};

export const addMonths = (date: Date, amount: number) =>
  new Date(date.getFullYear(), date.getMonth() + amount, 1);

export const buildCalendarDays = (monthStart: Date): CalendarDay[] => {
  const firstGridDay = startOfWeek(monthStart);
  return Array.from({ length: 42 }, (_, idx) => {
    const cellDate = addDays(firstGridDay, idx);
    return {
      iso: formatDate(cellDate),
      label: `${cellDate.getDate()}`,
      isCurrentMonth: cellDate.getMonth() === monthStart.getMonth()
    };
  });
};

export const weekDates = (iso: string): string[] => {
  const start = startOfWeek(parseISODate(iso));
  return Array.from({ length: 7 }, (_, i) => formatDate(addDays(start, i)));
};

export const diffDays = (fromIso: string, toIso: string) =>
  Math.round(
    (parseISODate(toIso).getTime() - parseISODate(fromIso).getTime()) / 86_400_000
  );

export const formatDisplayDate = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric"
  });

export const formatShortDate = (iso: string) =>
  parseISODate(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export const formatMonthYear = (date: Date) =>
  date.toLocaleDateString(undefined, { month: "long", year: "numeric" });

export const isDatePast = (iso: string, now: Date = new Date()) => {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return parseISODate(iso).getTime() < todayStart.getTime();
};

/** First day of the month or year containing `iso`, as an ISO date. */
export const periodStartISO = (iso: string, period: "month" | "year") => {
  const d = parseISODate(iso);
  return formatDate(new Date(d.getFullYear(), period === "month" ? d.getMonth() : 0, 1));
};

/** First day of the next month or year after the one starting on `startIso`. */
export const nextPeriodStartISO = (startIso: string, period: "month" | "year") => {
  const d = parseISODate(startIso);
  return formatDate(period === "month" ? new Date(d.getFullYear(), d.getMonth() + 1, 1) : new Date(d.getFullYear() + 1, 0, 1));
};

/** "December 2026" for a month goal, "2026" for a year goal. */
export const formatPeriodLabel = (startIso: string, period: "month" | "year") =>
  period === "month" ? formatMonthYear(parseISODate(startIso)) : String(parseISODate(startIso).getFullYear());

export const generateWeeklyGroup = () =>
  `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
