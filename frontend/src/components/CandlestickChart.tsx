import React, { useEffect, useState } from "react";
import { View } from "react-native";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";
import { formatShortDate } from "../lib/dates";
import { CandlePoint } from "../lib/series";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { FONTS } from "../theme/tokens";
import { AppText } from "./AppText";

const AXIS_W = 44;
const X_LABEL_H = 22;
const TOP = 10;

const useStyles = makeStyles((c) => ({
  tooltip: {
    position: "absolute",
    top: 0,
    backgroundColor: c.ink,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6
  }
}));

type Props = {
  series: CandlePoint[];
  height?: number;
  onOpenDay?: (date: string) => void;
};

export function CandlestickChart({ series, height = 200, onOpenDay }: Props) {
  const { colors } = useTheme();
  const s = useStyles();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => setSelected(null), [series]);

  const plotW = Math.max(width - AXIS_W, 1);
  const bottom = height - X_LABEL_H;
  const lows = series.map((p) => p.low);
  const highs = series.map((p) => p.high);
  const minV = Math.min(...lows, 1);
  const maxV = Math.max(...highs, 1);
  const pad = Math.max(maxV - minV, 0.02) * 0.08;
  const lo = minV - pad;
  const hi = maxV + pad;
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (bottom - TOP);
  const slot = plotW / Math.max(series.length, 1);
  const bodyW = Math.max(1, Math.min(14, slot * 0.6));
  const ticks = [0, 1, 2, 3].map((i) => hi - ((hi - lo) * (i + 0.5)) / 4);
  const last = series[series.length - 1];
  const labelIdx = Array.from(
    new Set([0, Math.floor(series.length / 3), Math.floor((2 * series.length) / 3), series.length - 1])
  ).filter((i) => i >= 0 && i < series.length);

  const onTap = (i: number) => {
    if (selected === i) {
      onOpenDay?.(series[i].date);
      return;
    }
    setSelected(i);
  };

  const sel = selected !== null ? series[selected] : null;
  const selPct = sel && sel.hasData ? (sel.close / sel.open - 1) * 100 : null;

  return (
    <View
      style={{ height }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel={`Candlestick chart of overall score, ${series.length} days`}
    >
      {width > 0 && series.length > 0 && (
        <Svg width={width} height={height}>
          {ticks.map((t) => (
            <React.Fragment key={t}>
              <Line x1={0} x2={plotW} y1={y(t)} y2={y(t)} stroke={colors.grid} strokeWidth={1} />
              {/* Skip axis labels that would collide with the last-value tag. */}
              {!(last && Math.abs(y(t) - y(last.close)) < 16) && (
                <SvgText x={width - 2} y={y(t) + 4} textAnchor="end" fontSize={11} fontFamily={FONTS.mono} fill={colors.muted}>
                  {t.toFixed(2)}
                </SvgText>
              )}
            </React.Fragment>
          ))}
          {lo < 1 && hi > 1 && (
            <Line x1={0} x2={plotW} y1={y(1)} y2={y(1)} stroke={colors.muted} strokeWidth={1} strokeDasharray="4 4" />
          )}
          {series.map((p, i) => {
            const cx = slot * i + slot / 2;
            const color = !p.hasData ? colors.muted : p.close >= p.open ? colors.up : colors.down;
            const top = Math.min(y(p.open), y(p.close));
            const h = Math.max(2, Math.abs(y(p.open) - y(p.close)));
            return (
              <React.Fragment key={p.date}>
                {p.isToday && (
                  <Line x1={cx} x2={cx} y1={TOP - 6} y2={bottom} stroke={colors.ink} strokeOpacity={0.25} />
                )}
                <Line x1={cx} x2={cx} y1={y(p.high)} y2={y(p.low)} stroke={color} strokeWidth={1.5} />
                <Rect x={cx - bodyW / 2} y={top} width={bodyW} height={h} rx={2} fill={color} />
                <Rect
                  x={slot * i}
                  y={0}
                  width={slot}
                  height={bottom}
                  fill="transparent"
                  onPress={() => onTap(i)}
                />
              </React.Fragment>
            );
          })}
          {last && (
            <>
              <Rect
                x={plotW + 2}
                y={y(last.close) - 9}
                width={AXIS_W - 2}
                height={18}
                rx={4}
                fill={last.close >= 1 ? colors.up : colors.down}
              />
              <SvgText
                x={width - 3}
                y={y(last.close) + 4}
                textAnchor="end"
                fontSize={11}
                fontFamily={FONTS.monoBold}
                fill={colors.accentInk}
              >
                {last.close.toFixed(2)}
              </SvgText>
            </>
          )}
          {labelIdx.map((i) => {
            const p = series[i];
            const anchor = i === 0 ? "start" : i === series.length - 1 ? "end" : "middle";
            const x = i === 0 ? 0 : i === series.length - 1 ? plotW : slot * i + slot / 2;
            return (
              <SvgText key={`x${i}`} x={x} y={height - 6} textAnchor={anchor} fontSize={11} fontFamily={FONTS.regular} fill={colors.muted}>
                {p.isToday ? "Today" : formatShortDate(p.date)}
              </SvgText>
            );
          })}
        </Svg>
      )}
      {sel && (
        <View
          pointerEvents="none"
          style={[
            s.tooltip,
            { left: Math.min(Math.max(slot * (selected ?? 0) - 60, 0), Math.max(plotW - 150, 0)) }
          ]}
        >
          <AppText variant="label" color="bg">
            {sel.isToday ? "Today" : formatShortDate(sel.date)}
          </AppText>
          <AppText variant="caption" color="bg">
            {sel.hasData
              ? `${sel.dayScore ?? 0} / ${sel.dayMax ?? 0} pts · ${selPct! >= 0 ? "+" : ""}${selPct!.toFixed(1)}%`
              : "No scored tasks"}
          </AppText>
          {onOpenDay && <AppText variant="caption" color="bg">Tap again to open</AppText>}
        </View>
      )}
    </View>
  );
}
