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
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";

const useStyles = makeStyles((c) => ({
  grid: { flexDirection: "row", flexWrap: "wrap" },
  cell: { width: "14.2857%", aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: RADIUS.chip, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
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
            const good = r !== undefined && r.percent >= 0.5;
            const bg = r === undefined ? "transparent" : good ? colors.upSoft : colors.downSoft;
            const fg = r === undefined ? "ink" : good ? "up" : "down";
            return (
              <View key={d.iso} style={s.cell}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={d.iso}
                  accessibilityState={{ selected: d.iso === selectedDate }}
                  onPress={() => onPickDay(d.iso)}
                  style={[s.day, { backgroundColor: bg, opacity: d.isCurrentMonth ? 1 : 0.35 }, d.iso === selectedDate && s.selected]}
                >
                  <AppText variant="label" color={fg}>{d.label}</AppText>
                </Pressable>
              </View>
            );
          })}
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
