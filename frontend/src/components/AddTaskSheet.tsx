import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, Switch, TextInput, View } from "react-native";
import { WEEKDAY_LABELS } from "../lib/dates";
import { NewTask } from "../hooks/useTodos";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { FONTS, RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";
import { IconButton } from "./IconButton";

const DEFAULT_MAX_SCORE = 10;
const MAX_SCORE_LIMIT = 50;

const useStyles = makeStyles((c) => ({
  scrim: { flex: 1, backgroundColor: c.scrim, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.card,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderColor: c.line,
    borderWidth: 1,
    padding: SPACE.xl,
    gap: SPACE.lg
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  input: {
    minHeight: 48,
    borderRadius: RADIUS.card,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.bg,
    color: c.ink,
    paddingHorizontal: SPACE.md,
    fontFamily: FONTS.regular,
    fontSize: 15
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  stepper: { flexDirection: "row", alignItems: "center", gap: SPACE.md },
  chips: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  chip: {
    minWidth: 44,
    minHeight: 40,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: c.line,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8
  },
  chipOn: { backgroundColor: c.up, borderColor: c.up },
  submit: { minHeight: 52, borderRadius: RADIUS.pill, backgroundColor: c.up, alignItems: "center", justifyContent: "center" }
}));

type Props = {
  visible: boolean;
  dateLabel: string;
  /** Sheet title, e.g. "New task" or "New month goal". */
  heading?: string;
  /** Weekly repeat only makes sense for day tasks. */
  allowRepeat?: boolean;
  onClose: () => void;
  onSubmit: (task: NewTask) => Promise<boolean>;
};

export function AddTaskSheet({ visible, dateLabel, heading = "New task", allowRepeat = true, onClose, onSubmit }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [title, setTitle] = useState("");
  const [max, setMax] = useState(DEFAULT_MAX_SCORE);
  const [weekly, setWeekly] = useState(false);
  const [days, setDays] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setTitle("");
      setMax(DEFAULT_MAX_SCORE);
      setWeekly(false);
      setDays([]);
      setError(null);
    }
  }, [visible]);

  const submit = async () => {
    if (!title.trim()) {
      setError("Give the task a title.");
      return;
    }
    if (allowRepeat && weekly && days.length === 0) {
      setError("Select at least one day for the weekly task.");
      return;
    }
    setBusy(true);
    const ok = await onSubmit({ title: title.trim(), scoreMax: max, weeklyDays: allowRepeat && weekly ? days : null });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close">
          <Pressable style={s.sheet} onPress={() => {}}>
            <View style={s.header}>
              <View>
                <AppText variant="h2">{heading}</AppText>
                <AppText variant="caption" color="muted">{dateLabel}</AppText>
              </View>
              <IconButton icon="x" label="Close" onPress={onClose} />
            </View>
            <View style={{ gap: 6 }}>
              <AppText variant="label" color="muted" nativeID="taskTitle">Title</AppText>
              <TextInput
                accessibilityLabelledBy="taskTitle"
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Morning run"
                placeholderTextColor={colors.muted}
                style={s.input}
                returnKeyType="done"
                onSubmitEditing={submit}
              />
            </View>
            <View style={s.row}>
              <AppText variant="label">Max score</AppText>
              <View style={s.stepper}>
                <IconButton icon="minus" label="Decrease max score" repeat onPress={() => setMax((m) => Math.max(1, m - 1))} />
                <AppText variant="numLg" style={{ minWidth: 28, textAlign: "center" }}>{max}</AppText>
                <IconButton icon="plus" label="Increase max score" repeat onPress={() => setMax((m) => Math.min(MAX_SCORE_LIMIT, m + 1))} />
              </View>
            </View>
            {allowRepeat && (
            <View style={s.row}>
              <AppText variant="label">Repeat weekly</AppText>
              <Switch
                value={weekly}
                onValueChange={setWeekly}
                trackColor={{ true: colors.up, false: colors.chip }}
                accessibilityLabel="Repeat weekly"
              />
            </View>
            )}
            {allowRepeat && weekly && (
              <View style={s.chips}>
                {WEEKDAY_LABELS.map((label, i) => {
                  const on = days.includes(i);
                  return (
                    <Pressable
                      key={label}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      onPress={() => setDays((d) => (on ? d.filter((x) => x !== i) : [...d, i]))}
                      style={[s.chip, on && s.chipOn]}
                    >
                      <AppText variant="label" color={on ? "accentInk" : "ink"}>{label}</AppText>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {error && <AppText variant="label" color="down">{error}</AppText>}
            <Pressable
              accessibilityRole="button"
              onPress={submit}
              disabled={busy}
              style={[s.submit, busy && { opacity: 0.6 }]}
            >
              <AppText variant="h3" color="accentInk">{busy ? "Adding…" : allowRepeat ? "Add task" : "Add goal"}</AppText>
            </Pressable>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
