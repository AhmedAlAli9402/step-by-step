import React, { useEffect, useRef } from "react";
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

// repeat: holding the button keeps calling onPress, like a stepper.
type Props = { icon: IconName; label: string; onPress: () => void; bordered?: boolean; repeat?: boolean };

const REPEAT_MS = 90;

export function IconButton({ icon, label, onPress, bordered = true, repeat = false }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={repeat ? () => { stop(); timer.current = setInterval(onPress, REPEAT_MS); } : undefined}
      onPressOut={repeat ? stop : undefined}
      delayLongPress={350}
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
