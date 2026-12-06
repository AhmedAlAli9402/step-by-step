import React from "react";
import Svg, { Circle, Text as SvgText } from "react-native-svg";
import { useTheme } from "../theme/ThemeContext";
import { FONTS } from "../theme/tokens";

export function ScoreRing({ percent, size = 88 }: { percent: number; size?: number }) {
  const { colors } = useTheme();
  const r = 44;
  const circ = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, percent));
  const color = p >= 0.5 ? colors.up : colors.down;
  const label = `${Math.round(p * 100)}%`;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={`Day score ${label}`}>
      <Circle cx={50} cy={50} r={r} fill="none" stroke={colors.chip} strokeWidth={9} />
      <Circle
        cx={50}
        cy={50}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={9}
        strokeLinecap="round"
        strokeDasharray={`${circ * p} ${circ}`}
        transform="rotate(-90 50 50)"
      />
      <SvgText x={50} y={57} textAnchor="middle" fontSize={22} fontFamily={FONTS.monoBold} fill={colors.ink}>
        {label}
      </SvgText>
    </Svg>
  );
}
