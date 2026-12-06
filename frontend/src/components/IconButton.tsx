import React from "react";
import { Pressable } from "react-native";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { Icon, IconName } from "./Icon";

const useStyles = makeStyles((c) => ({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center"
  },
  pressed: { opacity: 0.7 }
}));

type Props = { icon: IconName; label: string; onPress: () => void; bordered?: boolean };

export function IconButton({ icon, label, onPress, bordered = true }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        s.button,
        !bordered && { borderWidth: 0, backgroundColor: "transparent" },
        pressed && s.pressed
      ]}
    >
      <Icon name={icon} color={colors.ink} />
    </Pressable>
  );
}
