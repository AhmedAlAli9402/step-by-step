import React from "react";
import { Pressable, View } from "react-native";
import { DailyResultStats } from "../api";
import { parseISODate, WEEKDAY_LABELS, weekDates } from "../lib/dates";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: "row",
    gap: 4,
    marginHorizontal: SPACE.xl,
    marginBottom: SPACE.md,
    padding: 6,
    backgroundColor: c.card,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: RADIUS.card
  },
  day: { flex: 1, minHeight: 52, borderRadius: RADIUS.chip, alignItems: "center", justifyContent: "center", gap: 3 },
  active: { backgroundColor: c.up },
  dot: { width: 6, height: 6, borderRadius: 3 }
}));

type Props = {
  selectedDate: string;
  dailyResults: Record<string, DailyResultStats>;
  onSelect: (iso: string) => void;
};

export function WeekStrip({ selectedDate, dailyResults, onSelect }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.row}>
      {weekDates(selectedDate).map((iso, i) => {
        const active = iso === selectedDate;
        const result = dailyResults[iso];
        const dot = !result ? "transparent" : active ? colors.accentInk : result.percent >= 0.5 ? colors.up : colors.down;
        return (
          <Pressable
            key={iso}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={iso}
            onPress={() => onSelect(iso)}
            style={[s.day, active && s.active]}
          >
            <AppText variant="caption" color={active ? "accentInk" : "muted"}>{WEEKDAY_LABELS[i][0]}</AppText>
            <AppText variant="label" color={active ? "accentInk" : "ink"}>{parseISODate(iso).getDate()}</AppText>
            <View style={[s.dot, { backgroundColor: dot }]} />
          </Pressable>
        );
      })}
    </View>
  );
}
