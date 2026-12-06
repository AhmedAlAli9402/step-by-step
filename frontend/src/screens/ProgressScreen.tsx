import React, { useMemo, useState } from "react";
import { Modal, ScrollView, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "../components/AppText";
import { Card } from "../components/Card";
import { CandlestickChart } from "../components/CandlestickChart";
import { IconButton } from "../components/IconButton";
import { Segmented } from "../components/Segmented";
import { StatTile } from "../components/StatTile";
import {
  CandlePoint,
  computeProgressStats,
  RANGE_KEYS,
  RangeKey,
  sliceRange,
  summarizeOverall
} from "../lib/series";
import { useTheme } from "../theme/ThemeContext";
import { SPACE } from "../theme/tokens";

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
  const [range, setRange] = useState<RangeKey>("2W");
  const [expanded, setExpanded] = useState(false);
  const visible = useMemo(() => sliceRange(series, range), [series, range]);
  const rangeStats = useMemo(() => computeProgressStats(visible), [visible]);
  const streak = useMemo(() => computeProgressStats(series).streak, [series]);
  const overall = summarizeOverall(series);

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
          {overall.todayDelta !== null && (
            <AppText variant="numLg" color={overall.todayDelta >= 0 ? "up" : "down"}>
              {overall.todayDelta >= 0 ? "▲" : "▼"} {pct(overall.todayDelta)} today
            </AppText>
          )}
          {overall.sinceStart !== null && (
            <AppText variant="caption" color="muted">{pct(overall.sinceStart)} since you started</AppText>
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
        {visible.length === 0 ? (
          <AppText variant="body" color="muted">No scored days yet. Score a task to start your chart.</AppText>
        ) : (
          <CandlestickChart series={visible} onOpenDay={onOpenDay} />
        )}
      </Card>

      <View style={{ flexDirection: "row", gap: SPACE.sm, marginHorizontal: SPACE.xl }}>
        <StatTile icon="zap" value={`${streak} day${streak === 1 ? "" : "s"}`} label="Green streak" />
        <StatTile icon="award" value={rangeStats.bestDelta === null ? "–" : pct(rangeStats.bestDelta)} label="Best day" />
        <StatTile icon="check-circle" value={`${rangeStats.greenDays} / ${rangeStats.scoredDays}`} label="Green days" />
      </View>

      <Modal visible={expanded} animationType="fade" onRequestClose={() => setExpanded(false)} supportedOrientations={["portrait", "landscape"]}>
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, padding: SPACE.lg, gap: SPACE.md }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <AppText variant="h2">Progress chart · {range}</AppText>
            <IconButton icon="x" label="Close" onPress={() => setExpanded(false)} />
          </View>
          <CandlestickChart
            series={visible}
            height={width > height ? Math.max(height - 120, 220) : 320}
            onOpenDay={(iso) => {
              setExpanded(false);
              onOpenDay(iso);
            }}
          />
        </SafeAreaView>
      </Modal>
    </ScrollView>
  );
}
