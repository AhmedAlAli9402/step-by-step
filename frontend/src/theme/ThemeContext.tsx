import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { ImageStyle, StyleSheet, TextStyle, ViewStyle } from "react-native";
import { COLORS, Colors, ThemeName } from "./tokens";

export type Theme = {
  name: ThemeName;
  colors: Colors;
  toggle: () => void;
};

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [name, setName] = useState<ThemeName>("dark");
  const toggle = useCallback(() => setName((n) => (n === "dark" ? "light" : "dark")), []);
  const value = useMemo(() => ({ name, colors: COLORS[name], toggle }), [name, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return theme;
}

/** A map of named styles, as accepted by StyleSheet.create. */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/** Creates a hook returning a memoized StyleSheet built from the current colors. */
export function makeStyles<T extends NamedStyles<T>>(factory: (c: Colors) => T) {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}
