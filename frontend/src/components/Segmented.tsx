import React from "react";
import { Pressable, View } from "react-native";
import { makeStyles } from "../theme/ThemeContext";
import { RADIUS } from "../theme/tokens";
import { AppText } from "./AppText";

const useStyles = makeStyles((c) => ({
  row: { flexDirection: "row", backgroundColor: c.chip, borderRadius: RADIUS.chip + 2, padding: 4, gap: 4 },
  item: { flex: 1, minHeight: 36, borderRadius: RADIUS.chip, alignItems: "center", justifyContent: "center" },
  active: { backgroundColor: c.card }
}));

type Props<T extends string> = { options: readonly T[]; value: T; onChange: (v: T) => void; label: string };

export function Segmented<T extends string>({ options, value, onChange, label }: Props<T>) {
  const s = useStyles();
  return (
    <View style={s.row} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((opt) => {
        const active = opt === value;
        return (
          <Pressable
            key={opt}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt)}
            style={[s.item, active && s.active]}
          >
            <AppText variant="label" color={active ? "ink" : "muted"}>{opt}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
