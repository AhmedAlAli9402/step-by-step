import React, { useCallback, useMemo, useState } from "react";
import { PanResponder, View } from "react-native";
import { sliderRatioToValue, valueToSliderRatio } from "../lib/scoring";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { AppText } from "./AppText";

const TRACK_H = 6;

const useStyles = makeStyles((c) => ({
  wrap: { marginTop: 10 },
  hit: { height: 32, justifyContent: "center" },
  track: { height: TRACK_H, borderRadius: TRACK_H / 2, backgroundColor: c.chip, overflow: "hidden" },
  bonus: { position: "absolute", top: 0, bottom: 0, right: 0, backgroundColor: c.line },
  fill: { position: "absolute", top: 0, bottom: 0, left: 0, borderRadius: TRACK_H / 2 },
  tick: { position: "absolute", top: 7, width: 2, height: 18, marginLeft: -1, backgroundColor: c.ink, opacity: 0.5 },
  thumb: {
    position: "absolute",
    top: 5,
    width: 22,
    height: 22,
    marginLeft: -11,
    borderRadius: 11,
    borderWidth: 3,
    backgroundColor: c.card
  },
  labels: { flexDirection: "row", justifyContent: "space-between", marginTop: 2 }
}));

type Props = {
  value: number;
  max: number;
  baseTarget: number;
  disabled?: boolean;
  onChange: (value: number) => void;
  onComplete: (value: number) => void;
};

export function ScoreSlider({ value, max, baseTarget, disabled, onChange, onComplete }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);

  const updateFromX = useCallback(
    (x: number, finalize = false) => {
      if (disabled || max <= 0 || width <= 0) return;
      const next = sliderRatioToValue(x / width, max, baseTarget);
      onChange(next);
      if (finalize) onComplete(next);
    },
    [baseTarget, disabled, max, onChange, onComplete, width]
  );

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onStartShouldSetPanResponderCapture: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (e) => updateFromX(e.nativeEvent.locationX),
        onPanResponderMove: (e) => updateFromX(e.nativeEvent.locationX),
        onPanResponderRelease: (e) => updateFromX(e.nativeEvent.locationX, true),
        onPanResponderTerminationRequest: () => true,
        onPanResponderTerminate: (e) => updateFromX(e.nativeEvent.locationX, true)
      }),
    [disabled, updateFromX]
  );

  const fill = valueToSliderRatio(value, max, baseTarget) * 100;
  const goal = valueToSliderRatio(baseTarget, max, baseTarget) * 100;
  const color = value >= baseTarget && baseTarget > 0 ? colors.up : colors.down;

  return (
    <View style={[s.wrap, disabled && { opacity: 0.5 }]}>
      <View
        style={s.hit}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Score"
        accessibilityValue={{ min: 0, max, now: value }}
        {...(!disabled ? responder.panHandlers : {})}
      >
        <View style={s.track} pointerEvents="none">
          <View style={[s.bonus, { left: `${goal}%` }]} />
          <View style={[s.fill, { width: `${fill}%`, backgroundColor: color }]} />
        </View>
        <View pointerEvents="none" style={[s.tick, { left: `${goal}%` }]} />
        <View pointerEvents="none" style={[s.thumb, { left: `${fill}%`, borderColor: color }]} />
      </View>
      <View style={s.labels}>
        <AppText variant="caption" color="muted">0</AppText>
        <AppText variant="caption" color="muted">Goal {baseTarget}</AppText>
        <AppText variant="caption" color="muted">{max}</AppText>
      </View>
    </View>
  );
}
