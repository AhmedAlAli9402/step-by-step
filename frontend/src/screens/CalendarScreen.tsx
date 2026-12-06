import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { DailyResultStats } from "../api";
import { AppText } from "../components/AppText";
import { Card } from "../components/Card";
import { IconButton } from "../components/IconButton";
import {
  addMonths,
  buildCalendarDays,
  formatMonthYear,
  parseISODate,
  startOfMonth,
  todayISO,
  WEEKDAY_LABELS
} from "../lib/dates";
import { dayShade } from "../lib/scoring";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { Colors, FONTS, RADIUS, SPACE } from "../theme/tokens";

/** Tint opacity for a day: faint near 50%, strong at 0% / 100%. */
const MIN_ALPHA = 0.16;
const MAX_ALPHA = 0.85;
const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;

const shadeAlpha = (intensity: number) => MIN_ALPHA + (MAX_ALPHA - MIN_ALPHA) * intensity;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** The colour a tint actually shows as once laid over the card. */
const blend = (fg: string, bg: string, alpha: number) => {
  const [a, b] = [rgb(fg), rgb(bg)];
  return a.map((c, i) => Math.round(c * alpha + b[i] * (1 - alpha)));
};

const luminance = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio between two colours. */
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/**
 * Text colour for a tinted day: the green/red itself when it reads clearly (WCAG 4.5:1), otherwise
 * whichever of the theme inks or pure black/white contrasts most with the tint.
 */
const readableText = (colors: Colors, tone: "up" | "down", alpha: number): string => {
  const bg = blend(colors[tone], colors.card, alpha);
  if (contrast(rgb(colors[tone]), bg) >= 4.5) return colors[tone];
  const options = [colors.ink, colors.accentInk, "#000000", "#FFFFFF"];
  return options.reduce((best, c) => (contrast(rgb(c), bg) > contrast(rgb(best), bg) ? c : best));
};

/** Legend steps, from a terrible day to a perfect one. */
const LEGEND = [0, 0.2, 0.4, 0.6, 0.8, 1];

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.2857%", aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: RADIUS.chip, alignItems: "center", justifyContent: "center", gap: 1, borderWidth: 2, borderColor: "transparent" },
  pct: { fontFamily: FONTS.monoBold, fontSize: 10 },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 18, height: 12, borderRadius: 3 },
  selected: { borderColor: c.ink },
  today: { minHeight: 44, paddingHorizontal: SPACE.md, borderRadius: RADIUS.pill, borderWidth: 1, borderColor: c.line, justifyContent: "center" }
}));

type Props = {
  selectedDate: string;
  dailyResults: Record<string, DailyResultStats>;
  onPickDay: (iso: string) => void;
  onOpenProfile: () => void;
};

export function CalendarScreen({ selectedDate, dailyResults, onPickDay, onOpenProfile }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [month, setMonth] = useState(() => startOfMonth(parseISODate(selectedDate)));
  const days = useMemo(() => buildCalendarDays(month), [month]);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: SPACE.xl, gap: SPACE.md }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACE.xl, paddingBottom: 0 }}>
        <AppText variant="h1">Calendar</AppText>
        <IconButton icon="user" label="Profile and settings" onPress={onOpenProfile} />
      </View>
      <Card style={{ marginHorizontal: SPACE.xl, gap: SPACE.md }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <IconButton icon="chevron-left" label="Previous month" onPress={() => setMonth((m) => addMonths(m, -1))} />
          <AppText variant="h3">{formatMonthYear(month)}</AppText>
          <IconButton icon="chevron-right" label="Next month" onPress={() => setMonth((m) => addMonths(m, 1))} />
        </View>
        <View style={s.grid}>
          {WEEKDAY_LABELS.map((l) => (
            <View key={l} style={{ width: "14.2857%", alignItems: "center" }}>
              <AppText variant="caption" color="muted">{l}</AppText>
            </View>
          ))}
        </View>
        <View style={s.grid}>
          {days.map((d) => {
            const r = dailyResults[d.iso];
            const shade = r ? dayShade(r.percent) : null;
            const alpha = shade ? shadeAlpha(shade.intensity) : 0;
            const bg = shade ? withAlpha(colors[shade.tone], alpha) : "transparent";
            const fg = shade ? readableText(colors, shade.tone, alpha) : colors.ink;
            const pctLabel = r ? `${Math.round(r.percent * 100)}%` : null;
            return (
              <View key={d.iso} style={s.cell}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={pctLabel ? `${d.iso}, ${pctLabel}` : d.iso}
                  accessibilityState={{ selected: d.iso === selectedDate }}
                  onPress={() => onPickDay(d.iso)}
                  style={[s.day, { backgroundColor: bg, opacity: d.isCurrentMonth ? 1 : 0.35 }, d.iso === selectedDate && s.selected]}
                >
                  <AppText variant="label" style={{ color: fg }}>{d.label}</AppText>
                  {pctLabel && (
                    <AppText style={[s.pct, { color: fg }]} numberOfLines={1}>{pctLabel}</AppText>
                  )}
                </Pressable>
              </View>
            );
          })}
        </View>
        <View style={s.legend} accessibilityLabel="Colour scale: deeper red for worse days, deeper green for better days">
          <AppText variant="caption" color="muted">0%</AppText>
          {LEGEND.map((p) => {
            const sh = dayShade(p);
            return <View key={p} style={[s.swatch, { backgroundColor: withAlpha(colors[sh.tone], shadeAlpha(sh.intensity)) }]} />;
          })}
          <AppText variant="caption" color="muted">100%</AppText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <AppText variant="caption" color="muted">Tap a day to open it.</AppText>
          <Pressable
            accessibilityRole="button"
            style={s.today}
            onPress={() => {
              setMonth(startOfMonth(new Date()));
              onPickDay(todayISO());
            }}
          >
            <AppText variant="label">Today</AppText>
          </Pressable>
        </View>
      </Card>
    </ScrollView>
  );
}
