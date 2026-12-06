import React from "react";
import { StyleProp, View, ViewStyle } from "react-native";
import { makeStyles } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";

const useStyles = makeStyles((c) => ({
  card: {
    backgroundColor: c.card,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: RADIUS.card,
    padding: SPACE.lg
  }
}));

export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const s = useStyles();
  return <View style={[s.card, style]}>{children}</View>;
}
