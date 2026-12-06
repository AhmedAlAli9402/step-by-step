import React from "react";
import { Pressable, View } from "react-native";
import { makeStyles } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";

const useStyles = makeStyles((c) => ({
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    backgroundColor: c.downSoft,
    borderRadius: RADIUS.card,
    paddingHorizontal: SPACE.md,
    paddingVertical: SPACE.sm,
    marginHorizontal: SPACE.xl,
    marginBottom: SPACE.md
  },
  retry: { minHeight: 44, justifyContent: "center", paddingHorizontal: SPACE.sm }
}));

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const s = useStyles();
  return (
    <View style={s.box} accessibilityRole="alert">
      <AppText variant="label" color="down" style={{ flex: 1 }}>{message}</AppText>
      {onRetry && (
        <Pressable accessibilityRole="button" onPress={onRetry} style={s.retry}>
          <AppText variant="label" color="ink">Retry</AppText>
        </Pressable>
      )}
    </View>
  );
}
