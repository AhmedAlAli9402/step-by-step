import React from "react";
import { Text, TextProps, TextStyle } from "react-native";
import { useTheme } from "../theme/ThemeContext";
import { Colors, FONTS } from "../theme/tokens";

export type TextVariant =
  | "h1" | "h2" | "h3" | "body" | "label" | "caption" | "num" | "numLg" | "numHero";

const VARIANTS: Record<TextVariant, TextStyle> = {
  h1: { fontFamily: FONTS.bold, fontSize: 26, letterSpacing: -0.5 },
  h2: { fontFamily: FONTS.bold, fontSize: 22, letterSpacing: -0.4 },
  h3: { fontFamily: FONTS.bold, fontSize: 16 },
  body: { fontFamily: FONTS.regular, fontSize: 15 },
  label: { fontFamily: FONTS.semibold, fontSize: 13 },
  caption: { fontFamily: FONTS.medium, fontSize: 12 },
  num: { fontFamily: FONTS.monoBold, fontSize: 13 },
  numLg: { fontFamily: FONTS.monoBold, fontSize: 17 },
  numHero: { fontFamily: FONTS.monoBold, fontSize: 44, lineHeight: 48, letterSpacing: -1 }
};

type Props = TextProps & { variant?: TextVariant; color?: keyof Colors };

export function AppText({ variant = "body", color = "ink", style, ...rest }: Props) {
  const { colors } = useTheme();
  return <Text {...rest} style={[VARIANTS[variant], { color: colors[color] }, style]} />;
}
