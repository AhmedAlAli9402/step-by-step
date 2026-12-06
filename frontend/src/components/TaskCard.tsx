import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Todo } from "../api";
import { getBaseTarget, getScoreStatusMessage, isGoalMet } from "../lib/scoring";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { ScoreSlider } from "./ScoreSlider";

const useStyles = makeStyles((c) => ({
  head: { flexDirection: "row", alignItems: "center", gap: SPACE.sm },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center"
  },
  checkOn: { backgroundColor: c.up, borderColor: c.up },
  titleCol: { flex: 1, gap: 2 },
  meta: { flexDirection: "row", alignItems: "center", gap: 4 },
  badge: { borderRadius: RADIUS.pill, paddingHorizontal: 10, paddingVertical: 4 },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: SPACE.sm, marginTop: SPACE.sm },
  action: {
    minHeight: 40,
    paddingHorizontal: SPACE.md,
    borderRadius: RADIUS.chip,
    borderWidth: 1,
    borderColor: c.down,
    justifyContent: "center"
  }
}));

type Props = {
  todo: Todo;
  value: number;
  onToggle: () => void;
  onDraft: (v: number) => void;
  onCommit: (v: number) => void;
  onDelete: () => void;
  onDeleteFuture: () => void;
};

export function TaskCard({ todo, value, onToggle, onDraft, onCommit, onDelete, onDeleteFuture }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const base = getBaseTarget(todo.scoreMax);
  const ok = isGoalMet(value, todo.scoreMax);

  return (
    <Card style={{ marginHorizontal: SPACE.xl, paddingVertical: SPACE.md }}>
      <View style={s.head}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: todo.completed }}
          accessibilityLabel={`Mark ${todo.title} complete`}
          onPress={onToggle}
          hitSlop={8}
          style={[s.check, todo.completed && s.checkOn]}
        >
          {todo.completed && <Icon name="check" size={16} color={colors.accentInk} />}
        </Pressable>
        <View style={s.titleCol}>
          <AppText variant="h3" numberOfLines={2}>{todo.title}</AppText>
          <View style={s.meta}>
            {!!todo.weeklyGroup && <Icon name="repeat" size={13} color={colors.muted} />}
            <AppText variant="caption" color="muted">{todo.weeklyGroup ? "Weekly" : "One-off"}</AppText>
          </View>
        </View>
        <View style={[s.badge, { backgroundColor: ok ? colors.upSoft : colors.downSoft }]}>
          <AppText variant="num" color={ok ? "up" : "down"}>{value} / {todo.scoreMax}</AppText>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`More actions for ${todo.title}`}
          onPress={() => setMenuOpen((o) => !o)}
          style={s.more}
        >
          <Icon name="more-horizontal" color={colors.muted} />
        </Pressable>
      </View>
      <ScoreSlider
        value={value}
        max={todo.scoreMax}
        baseTarget={base}
        disabled={todo.scoreMax <= 0}
        onChange={onDraft}
        onComplete={onCommit}
      />
      <AppText variant="caption" color="muted" style={{ marginTop: 4, fontSize: 13 }}>
        {getScoreStatusMessage(value, todo.scoreMax)}
      </AppText>
      {menuOpen && (
        <View style={s.actions}>
          <Pressable accessibilityRole="button" onPress={onDelete} style={s.action}>
            <AppText variant="label" color="down">Delete</AppText>
          </Pressable>
          {!!todo.weeklyGroup && (
            <Pressable accessibilityRole="button" onPress={onDeleteFuture} style={s.action}>
              <AppText variant="label" color="down">Delete future repeats</AppText>
            </Pressable>
          )}
        </View>
      )}
    </Card>
  );
}
