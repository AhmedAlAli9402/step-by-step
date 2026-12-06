import React, { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { DailyResultStats } from "../api";
import { AddTaskSheet } from "../components/AddTaskSheet";
import { AppText } from "../components/AppText";
import { Card } from "../components/Card";
import { ErrorBanner } from "../components/ErrorBanner";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { ScoreRing } from "../components/ScoreRing";
import { TaskCard } from "../components/TaskCard";
import { WeekStrip } from "../components/WeekStrip";
import { useTodos } from "../hooks/useTodos";
import { addDays, formatDate, formatDisplayDate, isDatePast, parseISODate, todayISO } from "../lib/dates";
import { CandlePoint } from "../lib/series";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";

const useStyles = makeStyles((c) => ({
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: SPACE.xl, paddingBottom: SPACE.md },
  headerMid: { alignItems: "center", gap: 2 },
  summary: { flexDirection: "row", alignItems: "center", gap: SPACE.lg, marginHorizontal: SPACE.xl, marginBottom: SPACE.md },
  listHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginHorizontal: SPACE.xl, marginBottom: SPACE.sm },
  empty: { alignItems: "center", gap: SPACE.sm, padding: SPACE.xl },
  fab: {
    position: "absolute",
    right: SPACE.xl,
    bottom: SPACE.lg,
    height: 56,
    paddingLeft: 18,
    paddingRight: 22,
    borderRadius: RADIUS.pill,
    backgroundColor: c.up,
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.sm,
    elevation: 4,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 }
  }
}));

type Props = {
  date: string;
  onChangeDate: (iso: string) => void;
  dailyResults: Record<string, DailyResultStats>;
  series: CandlePoint[];
  ready: boolean;
  sessionKey: number;
  onDataChanged: () => void;
};

export function TodayScreen({ date, onChangeDate, dailyResults, series, ready, sessionKey, onDataChanged }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const t = useTodos(date, ready, sessionKey, onDataChanged);
  const [adding, setAdding] = useState(false);

  const shift = (n: number) => onChangeDate(formatDate(addDays(parseISODate(date), n)));
  const value = (id: number, score: number) => t.drafts[id] ?? score;
  const total = t.todos.reduce((sum, x) => sum + value(x.id, x.score), 0);
  const max = t.todos.reduce((sum, x) => sum + x.scoreMax, 0);
  const percent = max > 0 ? total / max : 0;
  const candle = series.find((p) => p.date === date && p.hasData);
  const isToday = date === todayISO();

  const summary = (
    <Card style={s.summary}>
      <ScoreRing percent={percent} />
      <View style={{ flex: 1, gap: 4 }}>
        <AppText variant="caption" color="muted">{isDatePast(date) ? "Final result" : "In progress"}</AppText>
        <AppText variant="h3">
          {t.todos.length === 0 ? "No tasks yet" : percent >= 0.5 ? "Goal cleared" : "Below the line"}
        </AppText>
        <AppText variant="caption" color="muted">{total} of {max} points · 50% line</AppText>
        {candle && (
          <AppText variant="num" color={candle.close >= candle.open ? "up" : "down"}>
            Score {candle.open.toFixed(2)} → {candle.close.toFixed(2)} ({(candle.delta ?? 0) >= 0 ? "+" : ""}
            {((candle.delta ?? 0) * 100).toFixed(1)}%)
          </AppText>
        )}
      </View>
    </Card>
  );

  return (
    <View style={{ flex: 1 }}>
      <View style={s.header}>
        <IconButton icon="chevron-left" label="Previous day" onPress={() => shift(-1)} />
        <Pressable style={s.headerMid} onPress={() => onChangeDate(todayISO())} accessibilityRole="button" accessibilityLabel="Jump to today">
          <AppText variant="caption" color="muted">{isToday ? "Today" : "Tap to jump to today"}</AppText>
          <AppText variant="h2">{formatDisplayDate(date)}</AppText>
        </Pressable>
        <IconButton icon="chevron-right" label="Next day" onPress={() => shift(1)} />
      </View>
      <WeekStrip selectedDate={date} dailyResults={dailyResults} onSelect={onChangeDate} />
      {t.error && <ErrorBanner message={t.error} onRetry={() => t.reload()} />}
      <FlatList
        data={t.todos}
        keyExtractor={(x) => String(x.id)}
        ListHeaderComponent={
          <>
            {summary}
            <View style={s.listHead}>
              <AppText variant="h3">Tasks · {t.todos.length}</AppText>
              <AppText variant="caption" color="muted">Drag to score</AppText>
            </View>
          </>
        }
        ListEmptyComponent={
          t.loading ? (
            <ActivityIndicator color={colors.up} style={{ marginTop: SPACE.xl }} />
          ) : (
            <View style={s.empty}>
              <AppText variant="body" color="muted">Nothing planned for this day.</AppText>
            </View>
          )
        }
        ItemSeparatorComponent={() => <View style={{ height: SPACE.sm }} />}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={<RefreshControl refreshing={t.refreshing} onRefresh={t.refresh} tintColor={colors.up} />}
        renderItem={({ item }) => (
          <TaskCard
            todo={item}
            value={value(item.id, item.score)}
            onToggle={() => t.toggle(item)}
            onDraft={(v) => t.setDraft(item.id, v)}
            onCommit={(v) => t.submitScore(item, v)}
            onDelete={() => t.remove(item.id)}
            onDeleteFuture={() => t.removeFuture(item)}
          />
        )}
      />
      <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={s.fab}>
        <Icon name="plus" color={colors.accentInk} />
        <AppText variant="h3" color="accentInk">Add task</AppText>
      </Pressable>
      <AddTaskSheet
        visible={adding}
        dateLabel={formatDisplayDate(date)}
        onClose={() => setAdding(false)}
        onSubmit={t.add}
      />
    </View>
  );
}
