import React from "react";
import { useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon, IconName } from "./Icon";

export function StatTile({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flex: 1, padding: SPACE.md, gap: 6, borderRadius: RADIUS.card - 2 }}>
      <Icon name={icon} size={18} color={colors.up} />
      <AppText variant="numLg">{value}</AppText>
      <AppText variant="caption" color="muted">{label}</AppText>
    </Card>
  );
}
