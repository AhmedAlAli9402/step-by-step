import React, { useCallback, useEffect, useRef, useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from "react-native";
import {
  PinchGestureHandler,
  PinchGestureHandlerGestureEvent,
  PinchGestureHandlerStateChangeEvent,
  State
} from "react-native-gesture-handler";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";
import { formatPeriodLabel, formatShortDate, parseISODate } from "../lib/dates";
import { CandlePoint, chartBounds, Period } from "../lib/series";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { Colors, FONTS } from "../theme/tokens";
import { AppText } from "./AppText";

const AXIS_W = 44;
const X_LABEL_H = 22;
const TOP = 10;
/** Zooming stops once this many candles fill the screen. */
const MIN_VISIBLE = 7;
/** Candles drawn beyond each edge of the screen, so scrolling never shows a gap. */
const RENDER_BUFFER = 20;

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

const monthLabel = (iso: string, long: boolean) =>
  parseISODate(iso).toLocaleDateString(undefined, long ? { month: "long", year: "numeric" } : { month: "short" });

/** Fill for a goal gap: lighter (month) or deeper (year) shades of up and down. */
const gapColor = (p: CandlePoint, c: Colors) =>
  p.gap?.period === "year" ? (p.close >= p.open ? c.yearUp : c.yearDown) : p.close >= p.open ? c.monthUp : c.monthDown;

/** Black or white, whichever reads better on `hex`. */
const inkOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.55 ? "#06140C" : "#FFFFFF";
};

/** "December 2026 goal" or "2026 goal". */
export const gapTitle = (p: CandlePoint) => (p.gap ? `${formatPeriodLabel(p.gap.start, p.gap.period)} goal` : "");

/** Axis label (short) or tooltip title (long) for a candle. */
export function candleLabel(p: CandlePoint, period: Period, long = false) {
  if (period === "monthly") return monthLabel(p.date, long);
  if (period === "weekly") {
    return long && p.endDate && p.endDate !== p.date
      ? `${formatShortDate(p.date)} – ${formatShortDate(p.endDate)}`
      : formatShortDate(p.date);
  }
  return p.isToday ? "Today" : formatShortDate(p.date);
}

type Props = {
  series: CandlePoint[];
  height?: number;
  period?: Period;
  /** Only offered for daily candles: tapping a selected candle opens that day. */
  onOpenDay?: (date: string) => void;
};

export function CandlestickChart({ series, height = 200, period = "daily", onOpenDay }: Props) {
  const { colors } = useTheme();
  const s = useStyles();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState(0);
  const [pinching, setPinching] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const scaleRef = useRef(1);
  const offsetRef = useRef(0);
  const pinchStartRef = useRef(1);
  const pinchingRef = useRef(false);
  const pendingScrollRef = useRef<"end" | "keep">("end");

  const n = series.length;
  const viewportW = Math.max(width - AXIS_W, 1);
  const maxScale = Math.max(1, n / MIN_VISIBLE);
  const contentW = viewportW * scale;
  const slot = contentW / Math.max(n, 1);
  const plotH = height - X_LABEL_H;
  const bottom = plotH - 2;

  // New data length or grouping: zoom out fully and show the latest candles.
  useEffect(() => {
    setSelected(null);
    setScale(1);
    scaleRef.current = 1;
    pendingScrollRef.current = "end";
  }, [n, period]);

  useEffect(() => setSelected(null), [series]);

  const applyPendingScroll = useCallback((laidOutWidth: number) => {
    const maxOffset = Math.max(0, laidOutWidth - viewportW);
    const target = pendingScrollRef.current === "end" ? maxOffset : Math.min(offsetRef.current, maxOffset);
    offsetRef.current = target;
    setOffset(target);
    scrollRef.current?.scrollTo({ x: target, animated: false });
    pendingScrollRef.current = "keep";
  }, [viewportW]);

  const zoomTo = useCallback(
    (next: number) => {
      const clamped = Math.min(Math.max(next, 1), maxScale);
      const prev = scaleRef.current;
      if (Math.abs(clamped - prev) < 0.001) return;
      // Keep the candle under the centre of the screen in place while zooming.
      const centre = offsetRef.current + viewportW / 2;
      const nextOffset = centre * (clamped / prev) - viewportW / 2;
      offsetRef.current = Math.min(Math.max(nextOffset, 0), Math.max(0, viewportW * clamped - viewportW));
      scaleRef.current = clamped;
      pendingScrollRef.current = "keep";
      setSelected(null);
      setOffset(offsetRef.current);
      setScale(clamped);
    },
    [maxScale, viewportW]
  );

  const onPinch = useCallback(
    (e: PinchGestureHandlerGestureEvent) => {
      if (e.nativeEvent.state === State.ACTIVE) zoomTo(pinchStartRef.current * e.nativeEvent.scale);
    },
    [zoomTo]
  );

  const onPinchState = useCallback((e: PinchGestureHandlerStateChangeEvent) => {
    const { state } = e.nativeEvent;
    if (state === State.BEGAN || state === State.ACTIVE) {
      if (!pinchingRef.current) pinchStartRef.current = scaleRef.current;
      pinchingRef.current = true;
      setPinching(true);
    } else if (state === State.END || state === State.CANCELLED || state === State.FAILED) {
      pinchingRef.current = false;
      setPinching(false);
    }
  }, []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    // While pinching, the zoom owns the position; the ScrollView briefly reports
    // clamped offsets as the content grows, which would drag the zoom off-centre.
    if (pinchingRef.current) return;
    offsetRef.current = e.nativeEvent.contentOffset.x;
    setOffset(e.nativeEvent.contentOffset.x);
  };

  // Candles on screen drive the y-axis range, like the original chart.
  const first = Math.min(Math.max(0, Math.floor(offset / slot)), Math.max(n - 1, 0));
  const lastIdx = Math.min(n - 1, Math.max(first, Math.ceil((offset + viewportW) / slot) - 1));
  const onScreen = series.slice(first, lastIdx + 1);
  // Fit the y-axis to the candles on screen: lowest low − 5% to highest high + 5%.
  const { lo, hi } = chartBounds(onScreen);
  const y = (v: number) => TOP + ((hi - v) / (hi - lo)) * (bottom - TOP);
  const bodyW = Math.max(1, Math.min(14, slot * 0.6));
  const ticks = [0, 1, 2, 3].map((i) => hi - ((hi - lo) * (i + 0.5)) / 4);
  const last = series[n - 1];
  const showTag = !!last && last.close >= lo && last.close <= hi;
  const renderFrom = Math.max(0, first - RENDER_BUFFER);
  const renderTo = Math.min(n - 1, lastIdx + RENDER_BUFFER);

  const visibleCount = lastIdx - first + 1;
  const labelIdx = Array.from(
    new Set([first, first + Math.floor(visibleCount / 3), first + Math.floor((2 * visibleCount) / 3), lastIdx])
  ).filter((i) => i >= 0 && i < n);

  const onTap = (i: number) => {
    if (selected === i && onOpenDay && !series[i].gap) {
      onOpenDay(series[i].date);
      return;
    }
    setSelected(i);
  };

  const sel = selected !== null ? series[selected] : null;
  const selPct = sel && sel.hasData && sel.open > 0 ? (sel.close / sel.open - 1) * 100 : null;
  const noun = period === "monthly" ? "months" : period === "weekly" ? "weeks" : "days";

  return (
    <View
      style={{ height }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessibilityLabel={`Candlestick chart of overall score, ${n} ${noun}`}
    >
      {width > 0 && n > 0 && (
        <PinchGestureHandler onGestureEvent={onPinch} onHandlerStateChange={onPinchState}>
          <View style={{ flexDirection: "row", height: plotH }}>
            <ScrollView
              ref={scrollRef}
              horizontal
              scrollEnabled={!pinching}
              showsHorizontalScrollIndicator={false}
              onScroll={onScroll}
              scrollEventThrottle={16}
              onContentSizeChange={applyPendingScroll}
              style={{ width: viewportW, flexGrow: 0 }}
            >
              <Svg width={contentW} height={plotH}>
                {ticks.map((t) => (
                  <Line key={t} x1={0} x2={contentW} y1={y(t)} y2={y(t)} stroke={colors.grid} strokeWidth={1} />
                ))}
                {lo < 1 && hi > 1 && (
                  <Line x1={0} x2={contentW} y1={y(1)} y2={y(1)} stroke={colors.muted} strokeWidth={1} strokeDasharray="4 4" />
                )}
                {series.slice(renderFrom, renderTo + 1).map((p, k) => {
                  const i = renderFrom + k;
                  const cx = slot * i + slot / 2;
                  const top = Math.min(y(p.open), y(p.close));
                  const h = Math.max(2, Math.abs(y(p.open) - y(p.close)));
                  const hit = (
                    <Rect x={slot * i} y={0} width={slot} height={bottom} fill="transparent" onPress={() => onTap(i)} />
                  );
                  if (p.gap) {
                    // A goal result: an outlined, see-through bar with an M or Y tag, so it reads as
                    // a jump between candles rather than a day.
                    const gc = gapColor(p, colors);
                    const up = p.close >= p.open;
                    // Tag above a rise and below a drop, flipped if it would leave the plot.
                    const below = top + h + 3;
                    const above = top - 16;
                    const tagY = up ? (above < 0 ? below : above) : below + 13 > bottom ? above : below;
                    return (
                      <React.Fragment key={`${p.gap.period}-${p.date}`}>
                        {i === selected && (
                          <Rect x={slot * i} y={0} width={slot} height={bottom} fill={colors.ink} fillOpacity={0.06} />
                        )}
                        <Rect x={cx - bodyW / 2} y={top} width={bodyW} height={h} rx={2} fill={gc} fillOpacity={0.28} stroke={gc} strokeWidth={1.5} />
                        <Rect x={cx - 7} y={tagY} width={14} height={13} rx={3} fill={gc} />
                        <SvgText x={cx} y={tagY + 9.5} textAnchor="middle" fontSize={9} fontFamily={FONTS.bold} fill={inkOn(gc)}>
                          {p.gap.period === "year" ? "Y" : "M"}
                        </SvgText>
                        {hit}
                      </React.Fragment>
                    );
                  }
                  const color = !p.hasData ? colors.muted : p.close >= p.open ? colors.up : colors.down;
                  return (
                    <React.Fragment key={`d-${p.date}`}>
                      {p.isToday && (
                        <Line x1={cx} x2={cx} y1={TOP - 6} y2={bottom} stroke={colors.ink} strokeOpacity={0.25} />
                      )}
                      {i === selected && (
                        <Rect x={slot * i} y={0} width={slot} height={bottom} fill={colors.ink} fillOpacity={0.06} />
                      )}
                      <Line x1={cx} x2={cx} y1={y(p.high)} y2={y(p.low)} stroke={color} strokeWidth={1.5} />
                      <Rect x={cx - bodyW / 2} y={top} width={bodyW} height={h} rx={2} fill={color} />
                      {hit}
                    </React.Fragment>
                  );
                })}
              </Svg>
            </ScrollView>
            <Svg width={AXIS_W} height={plotH}>
              {ticks.map((t) =>
                // Skip axis labels that would collide with the last-value tag.
                showTag && Math.abs(y(t) - y(last.close)) < 16 ? null : (
                  <SvgText key={t} x={AXIS_W - 2} y={y(t) + 4} textAnchor="end" fontSize={11} fontFamily={FONTS.mono} fill={colors.muted}>
                    {t.toFixed(2)}
                  </SvgText>
                )
              )}
              {showTag && (
                <>
                  <Rect x={2} y={y(last.close) - 9} width={AXIS_W - 2} height={18} rx={4} fill={last.close >= 1 ? colors.up : colors.down} />
                  <SvgText x={AXIS_W - 3} y={y(last.close) + 4} textAnchor="end" fontSize={11} fontFamily={FONTS.monoBold} fill={colors.accentInk}>
                    {last.close.toFixed(2)}
                  </SvgText>
                </>
              )}
            </Svg>
          </View>
        </PinchGestureHandler>
      )}
      {width > 0 && n > 0 && (
        <Svg width={viewportW} height={X_LABEL_H} pointerEvents="none">
          {labelIdx.map((i) => {
            const anchor = i === first ? "start" : i === lastIdx ? "end" : "middle";
            const x = i === first ? 0 : i === lastIdx ? viewportW : slot * i + slot / 2 - offset;
            return (
              <SvgText key={`x${i}`} x={x} y={X_LABEL_H - 6} textAnchor={anchor} fontSize={11} fontFamily={FONTS.regular} fill={colors.muted}>
                {candleLabel(series[i], period)}
              </SvgText>
            );
          })}
        </Svg>
      )}
      {sel && selected !== null && (
        <View
          pointerEvents="none"
          style={[
            s.tooltip,
            { left: Math.min(Math.max(slot * selected - offset - 60, 0), Math.max(viewportW - 170, 0)) }
          ]}
        >
          <AppText variant="label" color="bg">{sel.gap ? gapTitle(sel) : candleLabel(sel, period, true)}</AppText>
          <AppText variant="caption" color="bg">
            {sel.hasData && selPct !== null
              ? `${sel.dayScore ?? 0} / ${sel.dayMax ?? 0} pts${sel.gap ? ` · ${Math.round((sel.percent ?? 0) * 100)}% reached` : ""} · ${selPct >= 0 ? "+" : ""}${selPct.toFixed(1)}%`
              : "No scored tasks"}
          </AppText>
          <AppText variant="caption" color="bg">
            {sel.open.toFixed(2)} → {sel.close.toFixed(2)}
            {sel.gap ? ` · ${formatShortDate(sel.date)}` : ""}
          </AppText>
          {onOpenDay && !sel.gap && <AppText variant="caption" color="bg">Tap again to open</AppText>}
        </View>
      )}
    </View>
  );
}
