import React from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS } from "../theme/tokens";
import { AppText } from "./AppText";
import { Icon, IconName } from "./Icon";

export type TabKey = "today" | "progress" | "calendar";

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "today", label: "Today", icon: "check-square" },
  { key: "progress", label: "Progress", icon: "trending-up" },
  { key: "calendar", label: "Calendar", icon: "calendar" }
];

const useStyles = makeStyles((c) => ({
  bar: {
    flexDirection: "row",
    justifyContent: "space-around",
    borderTopWidth: 1,
    borderTopColor: c.line,
    backgroundColor: c.card,
    paddingTop: 8
  },
  tab: { minWidth: 88, minHeight: 52, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center", gap: 2 },
  active: { backgroundColor: c.chip }
}));

export function TabBar({ active, onChange }: { active: TabKey; onChange: (t: TabKey) => void }) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === active;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(t.key)}
            style={[s.tab, on && s.active]}
          >
            <Icon name={t.icon} color={on ? colors.up : colors.muted} />
            <AppText variant="caption" color={on ? "up" : "muted"}>{t.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
