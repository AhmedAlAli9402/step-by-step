import React, { useMemo, useState } from "react";
import { Modal, ScrollView, useWindowDimensions, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { Card } from "../components/Card";
import { CandlestickChart } from "../components/CandlestickChart";
import { IconButton } from "../components/IconButton";
import { Segmented } from "../components/Segmented";
import { StatTile } from "../components/StatTile";
import {
  aggregateSeries,
  CandlePoint,
  computeProgressStats,
  Period,
  RANGE_LABELS,
  rangeChange,
  RANGE_KEYS,
  RangeKey,
  sliceRange,
  summarizeOverall
} from "../lib/series";
import { useTheme } from "../theme/ThemeContext";
import { SPACE } from "../theme/tokens";

const MODES = ["Daily", "Weekly", "Monthly"] as const;
type Mode = (typeof MODES)[number];

const pct = (v: number) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;

type Props = {
  overallScore: number;
  series: CandlePoint[];
  onOpenDay: (iso: string) => void;
  onOpenProfile: () => void;
};

export function ProgressScreen({ overallScore, series, onOpenDay, onOpenProfile }: Props) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const [range, setRange] = useState<RangeKey>("All");
  const [mode, setMode] = useState<Mode>("Daily");
  const [expanded, setExpanded] = useState(false);
  const period = mode.toLowerCase() as Period;
  const visible = useMemo(() => sliceRange(series, range), [series, range]);
  const candles = useMemo(() => aggregateSeries(visible, period), [visible, period]);
  // Weekly and monthly candles cover several days, so only daily candles open a day.
  const openDay = period === "daily" ? onOpenDay : undefined;
  const rangeStats = useMemo(() => computeProgressStats(visible), [visible]);
  const streak = useMemo(() => computeProgressStats(series).streak, [series]);
  const overall = summarizeOverall(series);
  const change = useMemo(() => rangeChange(visible), [visible]);

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: SPACE.xl, gap: SPACE.md }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: SPACE.xl, paddingBottom: 0 }}>
        <AppText variant="h1">Progress</AppText>
        <IconButton icon="user" label="Profile and settings" onPress={onOpenProfile} />
      </View>

      <Card style={{ marginHorizontal: SPACE.xl, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" }}>
        <View style={{ gap: 4 }}>
          <AppText variant="label" color="muted">Overall score</AppText>
          <AppText variant="numHero">{overallScore.toFixed(2)}</AppText>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          {change !== null && (
            <>
              <AppText variant="numLg" color={change >= 0 ? "up" : "down"}>
                {change >= 0 ? "▲" : "▼"} {pct(change)}
              </AppText>
              <AppText variant="caption" color="muted">{RANGE_LABELS[range]}</AppText>
            </>
          )}
          {overall.todayDelta !== null && (
            <AppText variant="caption" color="muted">{pct(overall.todayDelta)} today</AppText>
          )}
        </View>
      </Card>

      <Card style={{ marginHorizontal: SPACE.xl, gap: SPACE.md }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <AppText variant="h3">Progress chart</AppText>
          {series.length > 0 && (
            <IconButton icon="maximize-2" label="Expand chart" bordered={false} onPress={() => setExpanded(true)} />
          )}
        </View>
        <Segmented label="Chart range" options={RANGE_KEYS} value={range} onChange={setRange} />
        <Segmented label="Candle size" options={MODES} value={mode} onChange={setMode} />
        {candles.length === 0 ? (
          <AppText variant="body" color="muted">No scored days yet. Score a task to start your chart.</AppText>
        ) : (
          <>
            <CandlestickChart series={candles} period={period} onOpenDay={openDay} />
            {candles.length > 7 && (
              <AppText variant="caption" color="muted">Pinch to zoom · drag to scroll</AppText>
            )}
          </>
        )}
      </Card>

      <View style={{ flexDirection: "row", gap: SPACE.sm, marginHorizontal: SPACE.xl }}>
        <StatTile icon="zap" value={`${streak} day${streak === 1 ? "" : "s"}`} label="Green streak" />
        <StatTile icon="award" value={rangeStats.bestDelta === null ? "–" : pct(rangeStats.bestDelta)} label="Best day" />
        <StatTile icon="check-circle" value={`${rangeStats.greenDays} / ${rangeStats.scoredDays}`} label="Green days" />
      </View>

      <Modal visible={expanded} animationType="fade" onRequestClose={() => setExpanded(false)} supportedOrientations={["portrait", "landscape"]}>
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: SPACE.lg, gap: SPACE.md }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <AppText variant="h2">Progress chart · {range} · {mode}</AppText>
              <IconButton icon="x" label="Close" onPress={() => setExpanded(false)} />
            </View>
            <CandlestickChart
              series={candles}
              period={period}
              height={width > height ? Math.max(height - 120, 220) : 320}
              onOpenDay={
                openDay &&
                ((iso) => {
                  setExpanded(false);
                  openDay(iso);
                })
              }
            />
          </SafeAreaView>
        </GestureHandlerRootView>
      </Modal>
    </ScrollView>
  );
}
