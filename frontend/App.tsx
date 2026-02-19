console.log(">>> App loaded");
import { StatusBar } from "expo-status-bar";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  PanResponder,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
  useWindowDimensions
} from "react-native";
import {
  PinchGestureHandler,
  State as GestureState,
  GestureHandlerRootView
} from "react-native-gesture-handler";
import {
  API_URL,
  AuthUser,
  Todo,
  createTodo,
  deleteTodo,
  fetchTodos,
  fetchStats,
  loginUser,
  registerUser,
  setAuthUser,
  StatsResponse,
  updateTodo
} from "./src/api";

type CalendarDay = {
  iso: string;
  label: string;
  isCurrentMonth: boolean;
};

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAY_INDEXES = WEEKDAY_LABELS.map((_, index) => index);

const formatDate = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const parseISODate = (value: string) => {
  const [year, month, day] = value.split("-").map((part) => parseInt(part, 10));
  return new Date(year, month - 1, day);
};

const startOfMonth = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1);

const startOfWeek = (date: Date) => {
  const result = new Date(date);
  const day = result.getDay();
  result.setDate(result.getDate() - day);
  result.setHours(0, 0, 0, 0);
  return result;
};

const addDays = (date: Date, amount: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
};

const addMonths = (date: Date, amount: number) =>
  new Date(date.getFullYear(), date.getMonth() + amount, 1);

const buildCalendarDays = (monthStart: Date): CalendarDay[] => {
  const firstGridDay = startOfWeek(monthStart);
  return Array.from({ length: 42 }, (_, idx) => {
    const cellDate = addDays(firstGridDay, idx);
    return {
      iso: formatDate(cellDate),
      label: `${cellDate.getDate()}`,
      isCurrentMonth: cellDate.getMonth() === monthStart.getMonth()
    };
  });
};

const formatDisplayDate = (isoDate: string) => {
  const date = parseISODate(isoDate);
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric"
  });
};

const formatMonthYear = (date: Date) =>
  date.toLocaleDateString(undefined, { month: "long", year: "numeric" });

const splitDateRangeLabel = (label: string) => {
  const parts = label.split(" to ");
  if (parts.length === 2) {
    return { start: parts[0], end: parts[1] };
  }
  return { start: label, end: label };
};

const generateWeeklyGroup = () =>
  `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

const isDatePast = (isoDate: string) => {
  const target = parseISODate(isoDate);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return target.getTime() < todayStart.getTime();
};

const clampScoreValue = (value: number, max: number) => {
  if (max <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(max, Math.round(value)));
};

const getBaseTarget = (scoreMax: number) => {
  if (scoreMax <= 0) {
    return 0;
  }
  const raw = Math.ceil(scoreMax * 0.6);
  return Math.min(scoreMax, Math.max(0, raw));
};

const getScoreStatusMessage = (score: number, scoreMax: number) => {
  if (scoreMax <= 0) {
    return "Set a max score to start tracking progress.";
  }
  const cappedScore = clampScoreValue(score, scoreMax);
  const baseTarget = getBaseTarget(scoreMax);
  if (cappedScore < baseTarget) {
    const remaining = baseTarget - cappedScore;
    return `Keep going—${remaining} more point${remaining === 1 ? "" : "s"} to hit today's goal.`;
  }

  const bonusCapacity = Math.max(0, scoreMax - baseTarget);
  if (bonusCapacity === 0) {
    return "You did what you had to do!";
  }
  const extra = Math.min(cappedScore, scoreMax) - baseTarget;
  if (extra <= 0) {
    return "You did what you had to do!";
  }
  const fraction = extra / bonusCapacity;
  if (fraction >= 1) {
    return "You absolutely nailed every bonus point!";
  }
  if (fraction >= 0.75) {
    return "Incredible work—you almost maxed the bonus!";
  }
  if (fraction >= 0.5) {
    return "You're going way above the baseline—keep it rolling!";
  }
  if (fraction >= 0.25) {
    return "You did a little more than you should have—good job!";
  }
  return "Bonus mode unlocked—keep pushing for extra credit!";
};

type ScoreSliderProps = {
  value: number;
  max: number;
  baseTarget: number;
  disabled?: boolean;
  styles: ThemedStyles;
  onChange: (value: number) => void;
  onComplete: (value: number) => void;
};

type CandlePoint = {
  date: string;
  open: number;
  close: number;
  high: number;
  low: number;
  hasData: boolean;
  isToday: boolean;
  dayScore?: number;
  dayMax?: number;
};

type ChartViewMode = "daily" | "weekly";

type ThemeName = "dark" | "light";

type ThemeColors = {
  background: string;
  surface: string;
  surfaceStrong: string;
  neutralSurface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  heading: string;
  primary: string;
  modalBackground: string;
  inputBackground: string;
  inputText: string;
  chartTrack: string;
  chartTooltip: string;
  pillBackground: string;
  chipBackground: string;
  gridLine: string;
  dangerSurface: string;
  dangerBorder: string;
  successSurface: string;
  successBorder: string;
  dangerText: string;
  successText: string;
};

const THEME_CONFIG: Record<ThemeName, ThemeColors> = {
  dark: {
    background: "#0f172a",
    surface: "rgba(17, 24, 39, 0.85)",
    surfaceStrong: "#1f2937",
    neutralSurface: "#1f2937",
    border: "#e0e7ff",
    textPrimary: "#e2e8f0",
    textSecondary: "#cbd5f5",
    textMuted: "#94a3b8",
    heading: "#c7d2fe",
    primary: "#4f46e5",
    modalBackground: "#0b1224",
    inputBackground: "rgba(17, 24, 39, 0.85)",
    inputText: "#e2e8f0",
    chartTrack: "#0f172a",
    chartTooltip: "#0f172a",
    pillBackground: "rgba(79, 70, 229, 0.18)",
    chipBackground: "#0f172a",
    gridLine: "rgba(255,255,255,0.08)",
    dangerSurface: "#3f1212",
    dangerBorder: "#ef4444",
    successSurface: "#0b3c24",
    successBorder: "#22c55e",
    dangerText: "#fca5a5",
    successText: "#bbf7d0"
  },
  light: {
    background: "#f8fafc",
    surface: "#ffffff",
    surfaceStrong: "#eef2ff",
    neutralSurface: "#f3f4f6",
    border: "#c7d2fe",
    textPrimary: "#0f172a",
    textSecondary: "#312e81",
    textMuted: "#6b7280",
    heading: "#312e81",
    primary: "#4f46e5",
    modalBackground: "#eef2ff",
    inputBackground: "#ffffff",
    inputText: "#0f172a",
    chartTrack: "#e5e7eb",
    chartTooltip: "#ffffff",
    pillBackground: "#e0e7ff",
    chipBackground: "#e0e7ff",
    gridLine: "rgba(0,0,0,0.08)",
    dangerSurface: "#fee2e2",
    dangerBorder: "#f87171",
    successSurface: "#dcfce7",
    successBorder: "#22c55e",
    dangerText: "#991b1b",
    successText: "#166534"
  }
};

const createStyles = (theme: ThemeColors) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
      paddingHorizontal: 16,
      paddingTop: 24
    },
    heading: {
      fontSize: 28,
      fontWeight: "700",
      marginBottom: 4,
      color: theme.heading
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginBottom: 12
    },
    headerTitleBlock: {
      flex: 1
    },
    headerOverallCard: {
      flex: 1,
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.border,
      justifyContent: "space-between",
      alignItems: "center",
      flexDirection: "row",
      gap: 12
    },
    themeToggle: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderWidth: 1,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10
    },
    themeToggleText: {
      color: theme.heading,
      fontWeight: "700"
    },
    connectionInfo: {
      fontSize: 12,
      color: theme.textMuted,
      marginBottom: 12
    },
    calendarSection: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 12,
      marginBottom: 16,
      shadowColor: "#000",
      shadowOpacity: 0.05,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 1,
      borderWidth: 1,
      borderColor: theme.border
    },
    calendarHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 8
    },
    calendarNav: {
      padding: 6
    },
    calendarNavText: {
      fontSize: 18,
      fontWeight: "600",
      color: theme.heading
    },
    calendarMonthLabel: {
      fontSize: 16,
      fontWeight: "600",
      color: theme.heading
    },
    calendarWeekdays: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 8
    },
    calendarWeekdayLabel: {
      width: "14.2857%",
      textAlign: "center",
      fontSize: 12,
      color: theme.heading,
      fontWeight: "600"
    },
    calendarGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginBottom: 8
    },
    calendarDay: {
      flexBasis: "14.2857%",
      maxWidth: "14.2857%",
      minHeight: 68,
      borderRadius: 10,
      marginBottom: 8,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: theme.border
    },
    calendarDayImproved: {
      backgroundColor: theme.successSurface,
      borderColor: theme.successBorder
    },
    calendarDayNeedsWork: {
      backgroundColor: theme.dangerSurface,
      borderColor: theme.dangerBorder
    },
    calendarDaySelected: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    calendarDayFaded: {
      opacity: 0.5
    },
    calendarDayText: {
      fontSize: 16,
      fontWeight: "600",
      color: theme.heading
    },
    calendarDayScoreText: {
      fontSize: 11,
      fontWeight: "700",
      color: theme.textMuted
    },
    calendarDayTextSelected: {
      color: "#fff"
    },
    calendarDayTextFaded: {
      color: theme.textMuted
    },
    calendarDayTextImproved: {
      color: theme.successText
    },
    calendarDayTextNeedsWork: {
      color: theme.dangerText
    },
    calendarDayScoreSelected: {
      color: "#fff"
    },
    calendarDayScoreImproved: {
      color: theme.successText
    },
    calendarDayScoreNeedsWork: {
      color: theme.dangerText
    },
    todayButton: {
      alignSelf: "flex-end",
      paddingVertical: 4,
      paddingHorizontal: 8
    },
    todayButtonText: {
      color: theme.primary,
      fontWeight: "600"
    },
    calendarHint: {
      marginTop: 4,
      fontSize: 12,
      color: theme.textMuted
    },
    selectedDateLabel: {
      fontSize: 16,
      fontWeight: "600",
      marginBottom: 8,
      color: theme.heading
    },
    daySummaryRow: {
      flexDirection: "row",
      gap: 12,
      marginBottom: 12,
      flexWrap: "wrap"
    },
    daySummaryCard: {
      flex: 1,
      minWidth: 160,
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 12,
      borderWidth: 1,
      borderColor: theme.border
    },
    daySummaryPositive: {
      backgroundColor: theme.successSurface,
      borderColor: theme.successBorder
    },
    daySummaryNegative: {
      backgroundColor: theme.dangerSurface,
      borderColor: theme.dangerBorder
    },
    daySummaryNeutral: {
      backgroundColor: theme.neutralSurface
    },
    daySummaryLabel: {
      fontSize: 12,
      color: theme.textMuted,
      textTransform: "uppercase",
      letterSpacing: 0.5
    },
    daySummaryValue: {
      fontSize: 28,
      fontWeight: "700",
      color: theme.textPrimary
    },
    daySummaryMeta: {
      fontSize: 12,
      color: theme.textMuted
    },
    overallScoreCard: {
      minWidth: 140,
      padding: 12,
      borderRadius: 12,
      backgroundColor: theme.surfaceStrong,
      justifyContent: "center"
    },
    overallScoreLabel: {
      color: theme.primary,
      fontSize: 12,
      textTransform: "uppercase",
      marginBottom: 2,
      fontWeight: "700"
    },
    overallScoreValue: {
      fontSize: 16,
      fontWeight: "700",
      color: theme.textPrimary
    },
    headerIdentity: {
      flexShrink: 0,
      flex: 1
    },
    headerScoreBlock: {
      alignItems: "flex-start",
      justifyContent: "center",
      paddingTop: 2
    },
    chartSection: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 12,
      marginBottom: 12,
      borderWidth: 1,
      borderColor: theme.border
    },
    chartHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 8
    },
    chartTitle: {
      fontSize: 16,
      fontWeight: "700",
      color: theme.heading
    },
    chartEmpty: {
      color: theme.textMuted,
      fontSize: 13
    },
  chartScrollContent: {
    paddingVertical: 4,
    paddingBottom: 12
  },
    chartTrack: {
      flexDirection: "row",
      alignItems: "flex-end",
      position: "relative",
      backgroundColor: theme.chartTrack,
      borderRadius: 10,
      paddingHorizontal: 0,
      paddingVertical: 8,
      marginBottom: 6
    },
    chartWrapper: {
      flexDirection: "row",
      alignItems: "flex-end",
      position: "relative"
    },
    chartBar: {
      width: 12,
      borderRadius: 6
    },
    chartFooter: {
      marginTop: 4,
      fontSize: 12,
      color: theme.textMuted
    },
    chartXAxisLabels: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 6,
      paddingHorizontal: 4
    },
    chartXAxisOverlay: {
      position: "absolute",
      bottom: 0,
      flexDirection: "row",
      justifyContent: "space-between",
      paddingHorizontal: 4
    },
    chartXAxisLabelsLandscape: {
      paddingHorizontal: 8
    },
    chartXAxisText: {
      fontSize: 12,
      color: theme.textPrimary
    },
    chartXAxisTextLandscape: {
      fontSize: 14,
      fontWeight: "700"
    },
    candleContainer: {
      width: 12,
      position: "relative"
    },
    candleTouchArea: {
      width: "100%",
      height: "100%"
    },
    candleWick: {
      position: "absolute",
      width: 2,
      left: 5
    },
    candleBody: {
      position: "absolute",
      left: 0,
      width: 12,
      borderRadius: 4
    },
    yAxis: {
      width: 52,
      justifyContent: "space-between",
      marginRight: -20,
      transform: [{ translateY: -37 }]
    },
    yAxisLabel: {
      fontSize: 12,
      color: theme.textPrimary,
      textAlign: "right",
      fontVariant: ["tabular-nums"]
    },
    chartGridLine: {
      position: "absolute",
      left: 0,
      height: 1,
      backgroundColor: theme.gridLine
    },
    chartActionText: {
      color: theme.primary,
      fontWeight: "600"
    },
    chartHeaderActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8
    },
    chartToggleButton: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: "#e0f2fe",
      borderWidth: 1,
      borderColor: "#bfdbfe"
    },
    chartToggleButtonActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    chartToggleText: {
      color: "#0f172a",
      fontWeight: "600",
      fontSize: 12
    },
    chartToggleTextActive: {
      color: "#fff"
    },
    chartTooltip: {
      position: "absolute",
      backgroundColor: theme.chartTooltip,
      padding: 10,
      borderRadius: 10,
      width: 160,
      gap: 4,
      shadowColor: "#000",
      shadowOpacity: 0.1,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 },
      elevation: 4,
      zIndex: 3
    },
    chartTooltipTitle: {
      color: theme.textPrimary,
      fontWeight: "700",
      fontSize: 13
    },
    chartTooltipText: {
      color: theme.textPrimary,
      fontSize: 12
    },
    chartTooltipClose: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: "#7f1d1d"
    },
    chartTooltipClosePressed: {
      backgroundColor: "#991b1b"
    },
    chartTooltipCloseText: {
      color: "#fecdd3",
      fontWeight: "600",
      fontSize: 12
    },
    chartTooltipActions: {
      flexDirection: "row",
      gap: 8,
      marginTop: 6
    },
    chartTooltipPrimary: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: theme.surfaceStrong
    },
    chartTooltipPrimaryPressed: {
      backgroundColor: theme.surface
    },
    chartTooltipPrimaryText: {
      color: theme.heading,
      fontWeight: "600",
      fontSize: 12
    },
    chartDismissLayer: {
      ...StyleSheet.absoluteFillObject,
      zIndex: 2
    },
    chartModalContainer: {
      flex: 1,
      backgroundColor: theme.modalBackground,
      paddingHorizontal: 16,
      paddingTop: 16
    },
    chartModalContainerFull: {
      paddingHorizontal: 0,
      paddingTop: 0
    },
    chartModalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12
    },
    chartModalHeaderFull: {
      paddingHorizontal: 16,
      paddingTop: 16
    },
    chartModalBody: {
      flex: 1
    },
    chartModalBodyFull: {
      paddingHorizontal: 8,
      paddingBottom: 8
    },
    pageScrollContent: {
      paddingBottom: 24
    },
    inputRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 8,
      alignItems: "flex-end"
    },
    input: {
      flex: 1,
      backgroundColor: theme.inputBackground,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      borderWidth: 1,
      borderColor: theme.border,
      color: theme.inputText
    },
    addButton: {
      backgroundColor: theme.primary,
      paddingHorizontal: 16,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8
    },
    addButtonDisabled: {
      opacity: 0.5
    },
    addButtonText: {
      color: "#fff",
      fontWeight: "600"
    },
    errorText: {
      color: "#dc2626",
      marginBottom: 8
    },
    loader: {
      marginTop: 32
    },
    todoRow: {
      backgroundColor: theme.surface,
      padding: 12,
      borderRadius: 10,
      marginBottom: 10,
      gap: 12,
      borderWidth: 1,
      borderColor: theme.border
    },
    todoRowGoal: {
      backgroundColor: "rgba(16, 185, 129, 0.18)",
      borderColor: "#34d399"
    },
    todoHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12
    },
    checkbox: {
      width: 24,
      height: 24,
      borderRadius: 6,
      borderWidth: 2,
      borderColor: theme.border,
      alignItems: "center",
      justifyContent: "center"
    },
    checkboxDone: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    checkboxMark: {
      color: "#fff",
      fontWeight: "700"
    },
    todoText: {
      flex: 1,
      fontSize: 16,
      color: theme.textPrimary
    },
    todoTextDone: {
      textDecorationLine: "line-through",
      color: theme.textMuted
    },
    deleteButton: {
      paddingHorizontal: 10,
      paddingVertical: 4
    },
    deleteText: {
      color: "#ef4444",
      fontWeight: "600"
    },
    emptyState: {
      textAlign: "center",
      color: theme.textMuted,
      marginTop: 32,
      fontSize: 16
    },
    emptyList: {
      flexGrow: 1,
      justifyContent: "center"
    },
    scoreInputWrapper: {
      backgroundColor: theme.inputBackground,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderWidth: 1,
      borderColor: theme.border,
      width: 120,
      flexShrink: 0
    },
    scoreInputLabel: {
      fontSize: 10,
      color: theme.textMuted,
      marginBottom: 2,
      textTransform: "uppercase"
    },
    scoreNumericInput: {
      fontSize: 16,
      fontWeight: "600",
      color: theme.heading
    },
    scorePill: {
      backgroundColor: theme.pillBackground,
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderWidth: 1,
      borderColor: theme.primary
    },
    scorePillText: {
      color: theme.textPrimary,
      fontWeight: "700",
      fontSize: 12
    },
    scoreMetaRow: {
      flexDirection: "row",
      justifyContent: "space-between"
    },
    scoreMetaText: {
      fontSize: 12,
      color: theme.textMuted
    },
    scoreStatusMessage: {
      fontSize: 13,
      color: theme.textPrimary,
      fontWeight: "500"
    },
    weeklyDeleteButton: {
      alignSelf: "flex-start",
      marginTop: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 6,
      backgroundColor: "#fef3c7"
    },
    weeklyDeleteButtonText: {
      color: "#92400e",
      fontSize: 12,
      fontWeight: "600"
    },
    weeklyControls: {
      marginBottom: 12,
      gap: 8
    },
    weeklyToggle: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.surface
    },
    weeklyToggleActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    weeklyToggleText: {
      textAlign: "center",
      color: theme.heading,
      fontWeight: "600"
    },
    weeklyToggleTextActive: {
      color: "#fff"
    },
    weeklyHint: {
      fontSize: 12,
      color: theme.textMuted
    },
    weeklyDaysRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8
    },
    weeklyDayChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.border,
      backgroundColor: theme.chipBackground
    },
    weeklyDayChipActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    weeklyDayChipText: {
      color: theme.heading,
      fontSize: 12,
      fontWeight: "600"
    },
    weeklyDayChipTextActive: {
      color: "#fff"
    },
    scoreSliderWrapper: {
      width: "100%",
      paddingVertical: 4
    },
    scoreSliderDisabled: {
      opacity: 0.4
    },
    scoreSliderTrack: {
      height: 32,
      justifyContent: "center",
      position: "relative"
    },
    scoreSliderBaseRegion: {
      position: "absolute",
      left: 0,
      height: 8,
      borderRadius: 999,
      backgroundColor: "#dbeafe"
    },
    scoreSliderBonusRegion: {
      position: "absolute",
      height: 8,
      borderRadius: 999,
      backgroundColor: "#fef3c7"
    },
    scoreSliderBaseFill: {
      position: "absolute",
      left: 0,
      height: 8,
      borderRadius: 999,
      backgroundColor: theme.primary
    },
    scoreSliderBonusFill: {
      position: "absolute",
      height: 8,
      borderRadius: 999,
      backgroundColor: "#f97316"
    },
    scoreSliderBaseMarker: {
      position: "absolute",
      top: 4,
      width: 2,
      height: 16,
      backgroundColor: "#f97316",
      marginLeft: -1
    },
    scoreSliderThumb: {
      position: "absolute",
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: "#fff",
      borderWidth: 2,
      borderColor: theme.primary,
      marginLeft: -10,
      top: 6
    },
    modalContainer: {
      flex: 1,
      backgroundColor: theme.modalBackground,
      paddingHorizontal: 16,
      paddingTop: 24
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12
    },
    modalLabel: {
      fontSize: 12,
      color: theme.textMuted,
      textTransform: "uppercase",
      letterSpacing: 1
    },
    modalTitle: {
      fontSize: 24,
      fontWeight: "700",
      color: theme.heading
    },
    closeButton: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      backgroundColor: theme.primary,
      borderRadius: 8
    },
    closeButtonText: {
      color: "#fff",
      fontWeight: "600"
    },
    authModalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(15, 23, 42, 0.65)",
      alignItems: "center",
      justifyContent: "center",
      padding: 20
    },
    authModalGlow: {
      position: "absolute",
      width: 260,
      height: 260,
      borderRadius: 130,
      backgroundColor: "rgba(99, 102, 241, 0.3)",
      top: 120
    },
    authCard: {
      width: "100%",
      maxWidth: 420,
      backgroundColor: theme.surface,
      borderRadius: 20,
      padding: 20,
      shadowColor: "#000",
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 10 },
      elevation: 8
    },
    authTitle: {
      fontSize: 20,
      fontWeight: "700",
      color: theme.textPrimary,
      marginBottom: 12
    },
    authToggleRow: {
      flexDirection: "row",
      gap: 8,
      marginBottom: 12
    },
    authToggle: {
      flex: 1,
      borderRadius: 10,
      paddingVertical: 10,
      backgroundColor: theme.surfaceStrong,
      alignItems: "center",
      borderWidth: 1,
      borderColor: "transparent"
    },
    authToggleActive: {
      backgroundColor: theme.primary,
      borderColor: theme.primary
    },
    authToggleText: {
      color: theme.heading,
      fontWeight: "700"
    },
    authToggleTextActive: {
      color: "#fff"
    },
    authInputGroup: {
      marginBottom: 10
    },
    authInputLabel: {
      fontSize: 12,
      fontWeight: "700",
      color: theme.textMuted,
      marginBottom: 4,
      textTransform: "uppercase"
    },
    authInput: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: theme.border,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 16,
      backgroundColor: theme.inputBackground,
      color: theme.inputText
    },
    authErrorText: {
      color: "#b91c1c",
      marginTop: 4,
      marginBottom: 8
    },
    authPrimaryButton: {
      backgroundColor: theme.primary,
      borderRadius: 12,
      paddingVertical: 12,
      alignItems: "center",
      marginTop: 8,
      shadowColor: theme.primary,
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 8 },
      elevation: 4
    },
    authPrimaryButtonDisabled: {
      opacity: 0.6
    },
    authPrimaryButtonText: {
      color: "#fff",
      fontWeight: "700",
      fontSize: 16
    },
    authSecondaryButton: {
      marginTop: 10,
      alignItems: "center",
      paddingVertical: 10
    },
    authSecondaryButtonText: {
      color: theme.primary,
      fontWeight: "700"
    },
    authStatusRow: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      padding: 14,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flex: 1,
      borderWidth: 1,
      borderColor: theme.border,
      marginBottom: 0
    },
    authStatusLabel: {
      color: theme.primary,
      fontSize: 12,
      fontWeight: "700",
      textTransform: "uppercase"
    },
    authStatusValue: {
      color: theme.textPrimary,
      fontSize: 16,
      fontWeight: "700"
    },
    authStatusActions: {
      flexDirection: "row",
      gap: 8,
      alignItems: "center"
    },
    authChipPrimary: {
      backgroundColor: theme.primary,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 999
    },
    authChipPrimaryText: {
      color: "#fff",
      fontWeight: "700"
    },
    authChipSecondary: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: theme.primary
    },
    authChipSecondaryText: {
      color: theme.primary,
      fontWeight: "700"
    }
  });

type ThemedStyles = ReturnType<typeof createStyles>;

const CandlestickChart: React.FC<{
  series: CandlePoint[];
  height?: number;
  onSelectDay?: (date: string) => void;
  styles: ThemedStyles;
}> = ({ series, height, onSelectDay, styles }) => {
  const { width: screenWidth } = useWindowDimensions();
  const [scale, setScale] = useState(1);
  const pinchScaleStartRef = useRef(1);
  const [isPinching, setIsPinching] = useState(false);
  const [scrollOffset, setScrollOffset] = useState(0);
  const scrollViewRef = useRef<ScrollView | null>(null);
  const initialScrollAppliedRef = useRef(false);
  const [scrollViewportWidth, setScrollViewportWidth] = useState(0);
  const [scrollContentWidth, setScrollContentWidth] = useState(0);
  const chartHeight = height ?? 180;
  const verticalPadding = 8;
  const innerHeight = Math.max(chartHeight - verticalPadding * 2, 1);
  const [tooltip, setTooltip] = useState<{
    point: CandlePoint;
    left: number;
    top: number;
  } | null>(null);
  const contentWidth = Math.max(screenWidth - 40, 260); // use more of the row
  const yAxisSpace = 52; // y-axis width + margin tweak
  const chartViewportWidth = Math.max(contentWidth - yAxisSpace, 220);
  const minInitialSlotWidth = 1.6;
  const requiredWidthForWholeChart =
    Math.max(series.length, 1) * minInitialSlotWidth;
  const canFitWholeChartAtDefault =
    requiredWidthForWholeChart <= chartViewportWidth;
  const baseWidth = canFitWholeChartAtDefault
    ? chartViewportWidth
    : Math.max(chartViewportWidth, requiredWidthForWholeChart);
  // Base chart width fits the available space so all candles are visible initially; pinch-to-zoom can expand.
  const chartWidth = baseWidth * scale;
  const slotWidth = Math.max(chartWidth / Math.max(series.length, 1), 0.8);
  const visibleStart = Math.max(0, Math.floor(scrollOffset / Math.max(slotWidth, 0.0001)));
  const approxVisible = Math.max(
    1,
    Math.ceil(chartViewportWidth / Math.max(slotWidth, 0.0001))
  );
  const visibleEnd = Math.min(series.length - 1, visibleStart + approxVisible);
  const visibleSeries =
    series.length === 0 ? [] : series.slice(visibleStart, visibleEnd + 1);
  const rangeSeries = visibleSeries.length > 0 ? visibleSeries : series;
  const minVal = rangeSeries.length > 0 ? Math.min(...rangeSeries.map((c) => c.low)) : 0;
  const maxVal = rangeSeries.length > 0 ? Math.max(...rangeSeries.map((c) => c.high)) : 0;
  const span = Math.max(maxVal - minVal, 0);
  // Keep a 5% headroom on both ends so the overall score never sits on the edge
  const baseForPadding =
    span === 0 ? Math.max(Math.abs(maxVal), Math.abs(minVal), 1) : span;
  const padding = baseForPadding * 0.05;
  const displayMin = minVal - padding;
  const displayMax = maxVal + padding;
  const range = Math.max(displayMax - displayMin, 0.0001);
  const slotFillRatio = screenWidth > 600 ? 0.9 : 0.94;
  const maxBodyWidth = Math.max(slotWidth - 0.35, 0.7);
  const candleWidth = Math.max(
    Math.min(slotWidth * slotFillRatio, maxBodyWidth),
    0.7
  );
  const wickWidth = candleWidth < 1.4 ? 1 : 2;
  const wickLeft = (candleWidth - wickWidth) / 2;
  const candleRadius = Math.min(6, candleWidth / 2);

  const tickCount = 5;
  const tickStep = range / (tickCount - 1);
  const tickValues = Array.from({ length: tickCount }, (_, idx) => displayMax - idx * tickStep);

  const valueToY = (val: number) => {
    const clamped = Math.min(Math.max(val, displayMin), displayMax);
    return (
      verticalPadding +
      (innerHeight - ((clamped - displayMin) / range) * innerHeight)
    );
  };
  const clampedVisibleStart = Math.min(
    Math.max(visibleStart, 0),
    Math.max(series.length - 1, 0)
  );
  const clampedVisibleEnd = Math.min(
    Math.max(visibleEnd, clampedVisibleStart),
    Math.max(series.length - 1, 0)
  );
  const visibleStartLabel =
    series[clampedVisibleStart]?.date ?? series[0]?.date ?? "";
  const visibleEndLabel =
    series[clampedVisibleEnd]?.date ??
    series[series.length - 1]?.date ??
    visibleStartLabel;
  const startDateLabel = splitDateRangeLabel(visibleStartLabel).start;
  const endDateLabel = splitDateRangeLabel(visibleEndLabel).end;
  const minScale = 0.5;
  const maxScale = 3;
  const clampScale = useCallback(
    (value: number) => Math.min(Math.max(value, minScale), maxScale),
    []
  );
  const normalizePinchScale = useCallback(
    (value: number) => Math.pow(Math.max(value, 0.01), 0.9),
    []
  );

  const handlePinchEvent = useCallback(
    (event: { nativeEvent: { scale: number } }) => {
      if (!isPinching) {
        return;
      }
      const adjustedGestureScale = normalizePinchScale(event.nativeEvent.scale);
      const nextScale = clampScale(
        pinchScaleStartRef.current * adjustedGestureScale
      );
      setScale(nextScale);
    },
    [clampScale, isPinching, normalizePinchScale]
  );

  const handlePinchStateChange = useCallback(
    (event: { nativeEvent: { scale: number; state: GestureState } }) => {
      const { scale: gestureScale, state } = event.nativeEvent;
      const adjustedGestureScale = normalizePinchScale(gestureScale);

      if (state === GestureState.BEGAN) {
        pinchScaleStartRef.current = scale;
        setIsPinching(true);
        return;
      }

      if (state === GestureState.ACTIVE) {
        const nextScale = clampScale(
          pinchScaleStartRef.current * adjustedGestureScale
        );
        setScale(nextScale);
        return;
      }

      if (
        state === GestureState.END ||
        state === GestureState.CANCELLED ||
        state === GestureState.FAILED
      ) {
        const nextScale = clampScale(
          pinchScaleStartRef.current * adjustedGestureScale
        );
        setScale(nextScale);
        pinchScaleStartRef.current = nextScale;
        setIsPinching(false);
      }
    },
    [clampScale, normalizePinchScale, scale]
  );

  useEffect(() => {
    initialScrollAppliedRef.current = false;
    setScrollOffset(0);
  }, [series.length, screenWidth]);

  useEffect(() => {
    if (
      initialScrollAppliedRef.current ||
      scrollViewportWidth <= 0 ||
      scrollContentWidth <= 0
    ) {
      return;
    }
    const targetOffset = canFitWholeChartAtDefault
      ? 0
      : Math.max(0, scrollContentWidth - scrollViewportWidth);
    requestAnimationFrame(() => {
      scrollViewRef.current?.scrollTo({ x: targetOffset, animated: false });
      setScrollOffset(targetOffset);
      initialScrollAppliedRef.current = true;
    });
  }, [canFitWholeChartAtDefault, scrollContentWidth, scrollViewportWidth]);

  const showTooltip = useCallback(
    (candle: CandlePoint, centerX: number, highY: number, lowY: number) => {
      setTooltip({
        point: candle,
        left: centerX,
        top: Math.max(4, Math.min(highY, lowY) - 16)
      });
    },
    []
  );
  const handleCandlePress = useCallback(
    (candle: CandlePoint, centerX: number, highY: number, lowY: number) => {
      if (isPinching) {
        return;
      }
      showTooltip(candle, centerX, highY, lowY);
    },
    [isPinching, showTooltip]
  );

  return (
    <PinchGestureHandler
      onGestureEvent={handlePinchEvent}
      onHandlerStateChange={handlePinchStateChange}
    >
      <View style={styles.chartWrapper}>
        <View
          style={[
            styles.yAxis,
            {
              height: chartHeight,
              paddingVertical: verticalPadding,
              position: "relative"
            }
          ]}
        >
          {tickValues.map((val, idx) => {
            const labelTop = Math.max(0, valueToY(val) - 10);
            return (
              <Text
                key={idx}
                style={[
                  styles.yAxisLabel,
                  { position: "absolute", top: labelTop }
                ]}
              >
                {val.toFixed(2)}
              </Text>
            );
          })}
        </View>
        <ScrollView
          ref={scrollViewRef}
          horizontal
          scrollEnabled={!isPinching}
          showsHorizontalScrollIndicator={false}
          onScroll={(event) => setScrollOffset(event.nativeEvent.contentOffset.x)}
          onLayout={(event) => setScrollViewportWidth(event.nativeEvent.layout.width)}
          onContentSizeChange={(width) => setScrollContentWidth(width)}
          scrollEventThrottle={16}
          contentContainerStyle={styles.chartScrollContent}
        >
          <View>
            <View
              style={[
                styles.chartTrack,
                {
                  height: chartHeight,
                  width: chartWidth,
                  paddingVertical: verticalPadding
                }
              ]}
            >
              {tooltip && (
                <TouchableWithoutFeedback onPress={() => setTooltip(null)}>
                  <View style={styles.chartDismissLayer} />
                </TouchableWithoutFeedback>
              )}
              {series.map((candle, index) => {
                const highY = valueToY(candle.high);
                const lowY = valueToY(candle.low);
                const openY = valueToY(candle.open);
                const closeY = valueToY(candle.close);
                const wickHeight = Math.max(4, lowY - highY);
                const bodyTop = Math.min(openY, closeY);
                const bodyHeight = Math.max(6, Math.abs(closeY - openY));
                const color = !candle.hasData
                  ? "#94a3b8"
                  : candle.close >= candle.open
                  ? "#15803d"
                  : "#b91c1c";
                const centerX = index * slotWidth + slotWidth / 2;
                return (
                  <View
                    key={candle.date}
                    style={[
                      styles.candleContainer,
                      {
                        marginLeft: 0,
                        height: chartHeight,
                        width: slotWidth
                      }
                    ]}
                  >
                  <TouchableOpacity
                    style={styles.candleTouchArea}
                    activeOpacity={0.9}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    onPressIn={() =>
                      handleCandlePress(candle, centerX, highY, lowY)
                    }
                    onPress={() =>
                      handleCandlePress(candle, centerX, highY, lowY)
                    }
                  >
                      <View
                        style={[
                          styles.candleWick,
                          {
                            top: highY,
                            height: wickHeight,
                            width: wickWidth,
                            backgroundColor: color,
                            left: wickLeft
                          }
                        ]}
                      />
                      <View
                        style={[
                          styles.candleBody,
                          {
                            top: bodyTop,
                            height: bodyHeight,
                            backgroundColor: candle.hasData ? color : "#e5e7eb",
                            borderColor: candle.hasData
                              ? color === "#15803d"
                                ? "#0f5132"
                                : "#7f1d1d"
                              : "#cbd5e1",
                            borderWidth: 1,
                            width: candleWidth,
                            borderRadius: candleRadius,
                            left: (slotWidth - candleWidth) / 2
                          }
                        ]}
                      />
                    </TouchableOpacity>
                  </View>
                );
              })}
          {tooltip && (
            <View
              style={[
                styles.chartTooltip,
                {
                      left: Math.max(
                        4,
                        Math.min(chartWidth - 160, tooltip.left - 80)
                      ),
                      top: Math.max(4, tooltip.top)
                    }
                  ]}
                >
                  <Text style={styles.chartTooltipTitle}>{tooltip.point.date}</Text>
                  {tooltip.point.hasData && tooltip.point.dayMax !== undefined ? (
                    <Text style={styles.chartTooltipText}>
                      Score: {tooltip.point.dayScore ?? 0}/{tooltip.point.dayMax}
                    </Text>
                  ) : (
                    <Text style={styles.chartTooltipText}>No score recorded</Text>
                  )}
                  <Text style={styles.chartTooltipText}>
                    Overall: {tooltip.point.open.toFixed(2)} →{" "}
                    {tooltip.point.close.toFixed(2)} (
                    {tooltip.point.close - tooltip.point.open >= 0 ? "+" : ""}
                    {(tooltip.point.close - tooltip.point.open).toFixed(2)})
                  </Text>
                  <View style={styles.chartTooltipActions}>
                    {onSelectDay && (
                      <Pressable
                        onPress={() => {
                          setTooltip(null);
                          onSelectDay(tooltip.point.date);
                        }}
                        style={({ pressed }) => [
                          styles.chartTooltipPrimary,
                          pressed && styles.chartTooltipPrimaryPressed
                        ]}
                        accessibilityRole="button"
                      >
                        <Text style={styles.chartTooltipPrimaryText}>View day</Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => setTooltip(null)}
                      style={({ pressed }) => [
                        styles.chartTooltipClose,
                        pressed && styles.chartTooltipClosePressed
                      ]}
                      accessibilityRole="button"
                    >
                      <Text style={styles.chartTooltipCloseText}>Close</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </View>
        </ScrollView>
        <View
          style={[
            styles.chartXAxisOverlay,
            { width: chartViewportWidth, left: yAxisSpace - 20 }
          ]}
        >
          <Text style={styles.chartXAxisText}>{startDateLabel}</Text>
          <Text style={styles.chartXAxisText}>{endDateLabel}</Text>
        </View>
      </View>
    </PinchGestureHandler>
  );
};

const ScoreSlider: React.FC<ScoreSliderProps> = ({
  value,
  max,
  baseTarget,
  disabled,
  styles,
  onChange,
  onComplete
}) => {
  const [trackWidth, setTrackWidth] = useState(0);
  const safeMax = Math.max(0, max);
  const safeBaseTarget = Math.min(Math.max(baseTarget, 0), safeMax);
  const hasBonus = safeMax > 0 && safeBaseTarget < safeMax;
  const baseVisualRatio = hasBonus ? 0.8 : 1;
  const bonusVisualRatio = hasBonus ? 1 - baseVisualRatio : 0;

  const convertRatioToValue = useCallback(
    (ratio: number) => {
      if (safeMax === 0) {
        return 0;
      }
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      if (!hasBonus || clampedRatio <= baseVisualRatio || bonusVisualRatio === 0) {
        const baseRange = safeBaseTarget === 0 ? safeMax : safeBaseTarget;
        const normalized = clampedRatio / baseVisualRatio;
        return clampScoreValue(normalized * baseRange, safeMax);
      }
      const bonusRange = safeMax - safeBaseTarget;
      const normalized =
        bonusVisualRatio === 0
          ? 0
          : (clampedRatio - baseVisualRatio) / bonusVisualRatio;
      return clampScoreValue(safeBaseTarget + normalized * bonusRange, safeMax);
    },
    [safeMax, safeBaseTarget, hasBonus, baseVisualRatio, bonusVisualRatio]
  );

  const convertValueToRatio = useCallback(
    (val: number) => {
      if (safeMax === 0) {
        return 0;
      }
      const clamped = clampScoreValue(val, safeMax);
      if (!hasBonus || clamped <= safeBaseTarget || bonusVisualRatio === 0) {
        const baseRange = safeBaseTarget === 0 ? safeMax : safeBaseTarget;
        const normalized = baseRange === 0 ? 0 : clamped / baseRange;
        return normalized * baseVisualRatio;
      }
      const extra = clamped - safeBaseTarget;
      const bonusRange = safeMax - safeBaseTarget;
      const normalized = bonusRange === 0 ? 0 : extra / bonusRange;
      return baseVisualRatio + normalized * bonusVisualRatio;
    },
    [safeMax, safeBaseTarget, hasBonus, baseVisualRatio, bonusVisualRatio]
  );

  const updateFromX = useCallback(
    (x: number, finalize = false) => {
      if (disabled || max <= 0 || trackWidth <= 0) {
        return;
      }
      const ratio = Math.max(0, Math.min(1, x / trackWidth));
      const nextValue = convertRatioToValue(ratio);
      onChange(nextValue);
      if (finalize) {
        onComplete(nextValue);
      }
    },
    [convertRatioToValue, disabled, max, onChange, onComplete, trackWidth]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
          onStartShouldSetPanResponder: () => !disabled,
        onStartShouldSetPanResponderCapture: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (evt) => updateFromX(evt.nativeEvent.locationX),
        onPanResponderMove: (evt) => updateFromX(evt.nativeEvent.locationX),
        onPanResponderRelease: (evt) => updateFromX(evt.nativeEvent.locationX, true),
        onPanResponderTerminationRequest: () => true,
        onPanResponderTerminate: (evt) => updateFromX(evt.nativeEvent.locationX, true)
      }),
    [disabled, updateFromX]
  );

  const fillRatio = convertValueToRatio(value);
  const baseMarkerRatio = convertValueToRatio(safeBaseTarget);
  const fillBaseRatio = Math.min(fillRatio, baseVisualRatio);
  const fillBonusRatio = Math.max(0, fillRatio - baseVisualRatio);

  return (
    <View style={[styles.scoreSliderWrapper, disabled && styles.scoreSliderDisabled]}>
      <View
        style={styles.scoreSliderTrack}
        onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
        {...(!disabled ? panResponder.panHandlers : {})}
      >
        <View
          style={[
            styles.scoreSliderBaseRegion,
            { width: `${baseVisualRatio * 100}%` }
          ]}
        />
        {hasBonus && (
          <View
            style={[
              styles.scoreSliderBonusRegion,
              {
                left: `${baseVisualRatio * 100}%`,
                width: `${bonusVisualRatio * 100}%`
              }
            ]}
          />
        )}
        <View
          style={[
            styles.scoreSliderBaseFill,
            { width: `${fillBaseRatio * 100}%` }
          ]}
        />
        {hasBonus && fillBonusRatio > 0 && (
          <View
            style={[
              styles.scoreSliderBonusFill,
              {
                left: `${baseVisualRatio * 100}%`,
                width: `${fillBonusRatio * 100}%`
              }
            ]}
          />
        )}
        <View
          style={[styles.scoreSliderBaseMarker, { left: `${baseMarkerRatio * 100}%` }]}
        />
        <View style={[styles.scoreSliderThumb, { left: `${fillRatio * 100}%` }]} />
      </View>
    </View>
  );
};

export default function App() {
  const today = formatDate(new Date());
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isLandscape = screenWidth > screenHeight;
  const [theme, setTheme] = useState<ThemeName>("dark");
  const styles = useMemo(() => createStyles(THEME_CONFIG[theme]), [theme]);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [title, setTitle] = useState("");
  const [scoreMaxInput, setScoreMaxInput] = useState("10");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedDate, setSelectedDate] = useState(today);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    startOfMonth(parseISODate(today))
  );
  const [dayModalVisible, setDayModalVisible] = useState(false);
  const [chartModalVisible, setChartModalVisible] = useState(false);
  const [scoreDrafts, setScoreDrafts] = useState<Record<number, number>>({});
  const [stats, setStats] = useState<StatsResponse>({
    dailyResults: {},
    overallScore: 0
  });
  const [currentDataDate, setCurrentDataDate] = useState(today);
  const [weeklyMode, setWeeklyMode] = useState(false);
  const [weeklyDays, setWeeklyDays] = useState<number[]>([]);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authVisible, setAuthVisible] = useState(true);
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirm, setAuthConfirm] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [focusDayOnly, setFocusDayOnly] = useState(false);
  const [chartViewMode, setChartViewMode] = useState<ChartViewMode>("daily");
  const [chartModalBodyHeight, setChartModalBodyHeight] = useState<number | null>(null);
  const toggleTheme = useCallback(
    () => setTheme((prev) => (prev === "dark" ? "light" : "dark")),
    []
  );

  const calendarDays = useMemo(
    () => buildCalendarDays(visibleMonth),
    [visibleMonth]
  );

  const currentDayIsPast =
    currentDataDate !== undefined ? isDatePast(currentDataDate) : false;

  const statsForSelected = stats.dailyResults[selectedDate];
  const dayScoreActive = Boolean(statsForSelected) && isDatePast(selectedDate);
  const dayPercent = dayScoreActive ? statsForSelected.percent : 0;
  const dayPercentDisplay = Math.round(dayPercent * 100);
  const dayImproved = dayScoreActive && dayPercent >= 0.5;
  const overallScore = stats.overallScore;
  const candlestickSeries = useMemo(() => {
    const entries = Object.keys(stats.dailyResults);
    if (entries.length === 0) {
      return [];
    }
    const sorted = entries.slice().sort();
    const start = parseISODate(sorted[0]);
    const today = new Date();
    const todayIso = formatDate(today);
    const spanDays =
      Math.max(
        0,
        Math.round(
          (new Date(
            today.getFullYear(),
            today.getMonth(),
            today.getDate()
          ).getTime() -
            new Date(
              start.getFullYear(),
              start.getMonth(),
              start.getDate()
            ).getTime()) /
            (1000 * 60 * 60 * 24)
        )
      ) + 1;

    let rolling = 1;
    const series = [];
    for (let i = 0; i < spanDays; i++) {
      const dayIso = formatDate(addDays(start, i));
      const point = stats.dailyResults[dayIso];
      const open = rolling;
      if (point) {
        const close = Math.max(0, open * (1 + point.delta));
        series.push({
          date: dayIso,
          open,
          close,
          high: Math.max(open, close),
          low: Math.min(open, close),
          hasData: true,
          isToday: dayIso === todayIso,
          dayScore: point.totalScore,
          dayMax: point.totalMax
        });
        rolling = close;
      } else {
        series.push({
          date: dayIso,
          open,
          close: open,
          high: open,
          low: open,
          hasData: false,
          isToday: dayIso === todayIso
        });
      }
    }
    return series;
  }, [stats]);
  const overallScoreForSelected =
    candlestickSeries.find((c) => c.date === selectedDate)?.close ??
    overallScore;
  const dailyChartData = useMemo(
    () =>
      focusDayOnly
        ? candlestickSeries.filter((c) => c.date === selectedDate)
        : candlestickSeries,
    [candlestickSeries, focusDayOnly, selectedDate]
  );
  const weeklyChartData = useMemo(() => {
    if (dailyChartData.length === 0) {
      return [];
    }

    type WeeklyBucket = {
      open: number;
      close: number;
      high: number;
      low: number;
      hasData: boolean;
      isToday: boolean;
      firstDate: string;
      lastDate: string;
      totalScore: number;
      totalMax: number;
    };

    const buckets = new Map<string, WeeklyBucket>();
    const orderedWeekKeys: string[] = [];

    dailyChartData.forEach((point) => {
      const weekStartIso = formatDate(startOfWeek(parseISODate(point.date)));
      const existing = buckets.get(weekStartIso);
      if (!existing) {
        buckets.set(weekStartIso, {
          open: point.open,
          close: point.close,
          high: point.high,
          low: point.low,
          hasData: point.hasData,
          isToday: point.isToday,
          firstDate: point.date,
          lastDate: point.date,
          totalScore: point.dayScore ?? 0,
          totalMax: point.dayMax ?? 0
        });
        orderedWeekKeys.push(weekStartIso);
        return;
      }

      existing.close = point.close;
      existing.high = Math.max(existing.high, point.high);
      existing.low = Math.min(existing.low, point.low);
      existing.hasData = existing.hasData || point.hasData;
      existing.isToday = existing.isToday || point.isToday;
      existing.lastDate = point.date;
      existing.totalScore += point.dayScore ?? 0;
      existing.totalMax += point.dayMax ?? 0;
    });

    return orderedWeekKeys.map((weekKey) => {
      const bucket = buckets.get(weekKey)!;
      const rangeLabel =
        bucket.firstDate === bucket.lastDate
          ? bucket.firstDate
          : `${bucket.firstDate} to ${bucket.lastDate}`;
      return {
        date: rangeLabel,
        open: bucket.open,
        close: bucket.close,
        high: bucket.high,
        low: bucket.low,
        hasData: bucket.hasData,
        isToday: bucket.isToday,
        dayScore: bucket.totalMax > 0 ? bucket.totalScore : undefined,
        dayMax: bucket.totalMax > 0 ? bucket.totalMax : undefined
      };
    });
  }, [dailyChartData]);
  const chartData = chartViewMode === "weekly" ? weeklyChartData : dailyChartData;
  const modalChartHeight = useMemo(
    () =>
      isLandscape
        ? Math.max(
            (chartModalBodyHeight ?? Math.max(screenWidth, screenHeight)) - 48,
            250
          )
        : 260,
    [chartModalBodyHeight, isLandscape, screenHeight, screenWidth]
  );
  const loadTodos = useCallback(
    async (day: string, options: { showSpinner?: boolean } = {}) => {
      if (options.showSpinner !== false) {
        setLoading(true);
      }
      try {
        setError(null);
        const data = await fetchTodos(day);
        const safeList: Todo[] = Array.isArray(data) ? data : [];
        setTodos(safeList);
        setCurrentDataDate(day);
        setScoreDrafts((prev) => {
          const allowed = new Set(safeList.map((todo) => todo.id));
          const next: Record<number, number> = {};
          Object.entries(prev).forEach(([key, value]) => {
            const id = Number(key);
            if (allowed.has(id)) {
              next[id] = value;
            }
          });
          return next;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load todos");
      } finally {
        if (options.showSpinner !== false) {
          setLoading(false);
        }
        setRefreshing(false);
      }
    },
    []
  );

  const loadStats = useCallback(async () => {
    try {
      const data = await fetchStats();
      setStats(data);
    } catch (err) {
      console.warn("Failed to load stats", err);
    }
  }, []);

  useEffect(() => {
    setAuthUser(null);
  }, []);

  useEffect(() => {
    if (authVisible) {
      setAuthError(null);
    }
  }, [authVisible]);

  const handleAuthSubmit = useCallback(async () => {
    if (authSubmitting) {
      return;
    }
    if (!authUsername.trim() || !authPassword.trim()) {
      setAuthError("Username and password are required.");
      return;
    }
    if (authMode === "register" && authPassword !== authConfirm) {
      setAuthError("Passwords do not match.");
      return;
    }
    try {
      setAuthError(null);
      setAuthSubmitting(true);
      let user: AuthUser;
      if (authMode === "register") {
        user = await registerUser(authUsername.trim(), authPassword, authConfirm);
      } else {
        user = await loginUser(authUsername.trim(), authPassword);
      }
      setCurrentUser(user);
      setAuthUser(user.id);
      setAuthVisible(false);
      setAuthPassword("");
      setAuthConfirm("");
      await loadTodos(selectedDate);
      await loadStats();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthSubmitting(false);
    }
  }, [
    authConfirm,
    authMode,
    authPassword,
    authSubmitting,
    authUsername,
    loadStats,
    loadTodos,
    selectedDate
  ]);

  const handleContinueAsGuest = useCallback(async () => {
    setCurrentUser(null);
    setAuthUser(null);
    setAuthVisible(false);
    setAuthError(null);
    await loadTodos(selectedDate);
    await loadStats();
  }, [loadStats, loadTodos, selectedDate]);

  const handleLogout = useCallback(() => {
    setCurrentUser(null);
    setAuthUser(null);
    setAuthVisible(true);
    setScoreDrafts({});
    setTodos([]);
    setStats({ dailyResults: {}, overallScore: 0 });
  }, []);

  useEffect(() => {
    loadTodos(selectedDate);
  }, [selectedDate, loadTodos]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const handleAdd = async () => {
    if (!title.trim() || submitting) {
      return;
    }
    const parsedScoreMax = Number(scoreMaxInput);
    if (Number.isNaN(parsedScoreMax) || !Number.isFinite(parsedScoreMax)) {
      setError("Max score must be a number.");
      return;
    }
    if (!Number.isInteger(parsedScoreMax)) {
      setError("Max score must be a whole number.");
      return;
    }
    if (parsedScoreMax <= 0 || parsedScoreMax > 10) {
      setError("Max score must be between 1 and 10.");
      return;
    }
    if (weeklyMode && weeklyDays.length === 0) {
      setError("Select at least one day for the weekly task.");
      return;
    }
    try {
      setSubmitting(true);
      const trimmedTitle = title.trim();
      if (weeklyMode && weeklyDays.length > 0) {
        const selected = parseISODate(selectedDate);
        const weekStart = startOfWeek(selected);
        const groupId = generateWeeklyGroup();
        const sortedDays = [...weeklyDays].sort((a, b) => a - b);
        const createdForSelectedDay: Todo[] = [];
        for (const dayIndex of sortedDays) {
          const targetDate = formatDate(addDays(weekStart, dayIndex));
          const target = parseISODate(targetDate);
          if (target < selected) {
            continue;
          }
          const newTodo = await createTodo(
            trimmedTitle,
            targetDate,
            0,
            parsedScoreMax,
            groupId
          );
          if (targetDate === selectedDate) {
            createdForSelectedDay.push(newTodo);
          }
        }
        if (createdForSelectedDay.length > 0) {
          setTodos((current) => [...createdForSelectedDay, ...current]);
        } else {
          await loadTodos(selectedDate, { showSpinner: false });
        }
      } else {
        const newTodo = await createTodo(
          trimmedTitle,
          selectedDate,
          0,
          parsedScoreMax
        );
        setTodos((current) => [newTodo, ...current]);
      }
      setTitle("");
      setScoreMaxInput("10");
      await loadStats();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create todo");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (todo: Todo) => {
    try {
      const updated = await updateTodo(todo.id, {
        completed: !todo.completed
      });
      setTodos((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update todo");
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteTodo(id);
      setTodos((current) => current.filter((todo) => todo.id !== id));
      await loadStats();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete todo");
    }
  };

  const handleDeleteFuture = async (todo: Todo) => {
    try {
      await deleteTodo(todo.id, { future: true });
      await loadTodos(selectedDate, { showSpinner: false });
      await loadStats();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to delete weekly tasks going forward"
      );
    }
  };

  const handleScoreDraftChange = (id: number, value: number) => {
    setScoreDrafts((prev) => ({ ...prev, [id]: value }));
  };

  const handleScoreSubmit = async (todo: Todo, value: number) => {
    const baseTarget = getBaseTarget(todo.scoreMax);
    const completed = baseTarget > 0 ? value >= baseTarget : value > 0;
    if (value === todo.score) {
      setScoreDrafts((prev) => {
        const next = { ...prev };
        delete next[todo.id];
        return next;
      });
      return;
    }
    try {
      const updated = await updateTodo(todo.id, {
        score: value,
        completed
      });
      setTodos((current) =>
        current.map((item) => (item.id === updated.id ? updated : item))
      );
      setScoreDrafts((prev) => {
        const next = { ...prev };
        delete next[todo.id];
        return next;
      });
      await loadStats();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update score");
    }
  };

  const handleSelectDate = (iso: string) => {
    setSelectedDate(iso);
    setVisibleMonth(startOfMonth(parseISODate(iso)));
    setDayModalVisible(true);
  };

  const handleMonthChange = (offset: number) => {
    setVisibleMonth((current) => addMonths(current, offset));
  };

  const handleJumpToToday = () => {
    const next = formatDate(new Date());
    setSelectedDate(next);
    setVisibleMonth(startOfMonth(new Date()));
    setDayModalVisible(true);
  };

  const renderItem = ({ item }: { item: Todo }) => {
    const currentScore = scoreDrafts[item.id] ?? item.score;
    const baseTarget = getBaseTarget(item.scoreMax);
    const bonusSize = Math.max(item.scoreMax - baseTarget, 0);
    const basePercent =
      item.scoreMax > 0 ? Math.round((baseTarget / item.scoreMax) * 100) : 0;
    const bonusPercent =
      item.scoreMax > 0 ? Math.max(0, 100 - basePercent) : 0;
    const sliderDisabled = item.scoreMax <= 0;
    const statusMessage = getScoreStatusMessage(currentScore, item.scoreMax);
    const reachedGoal = currentScore >= baseTarget && baseTarget > 0;

    return (
      <View style={[styles.todoRow, reachedGoal && styles.todoRowGoal]}>
        <View style={styles.todoHeaderRow}>
          <TouchableOpacity
            style={[styles.checkbox, item.completed && styles.checkboxDone]}
            onPress={() => handleToggle(item)}
          >
            {item.completed && <Text style={styles.checkboxMark}>✓</Text>}
          </TouchableOpacity>
          <Text
            style={[styles.todoText, item.completed && styles.todoTextDone]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          <View style={styles.scorePill}>
            <Text style={styles.scorePillText}>
              {currentScore}/{item.scoreMax}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={() => handleDelete(item.id)}
          >
            <Text style={styles.deleteText}>Delete</Text>
          </TouchableOpacity>
        </View>
        <ScoreSlider
          value={currentScore}
          max={item.scoreMax}
          baseTarget={baseTarget}
          disabled={sliderDisabled}
          styles={styles}
          onChange={(value) => handleScoreDraftChange(item.id, value)}
          onComplete={(value) => handleScoreSubmit(item, value)}
        />
        <View style={styles.scoreMetaRow}>
          <Text style={styles.scoreMetaText}>
            Goal {baseTarget} pts ({basePercent}%)
          </Text>
          <Text style={styles.scoreMetaText}>
            Bonus {bonusSize} pts ({bonusPercent}%)
          </Text>
        </View>
        {item.weeklyGroup && (
          <TouchableOpacity
            onPress={() => handleDeleteFuture(item)}
            style={styles.weeklyDeleteButton}
          >
            <Text style={styles.weeklyDeleteButtonText}>
              Delete upcoming weekly tasks
            </Text>
          </TouchableOpacity>
        )}
        <Text style={styles.scoreStatusMessage}>{statusMessage}</Text>
      </View>
    );
  };

  const renderTaskPane = () => (
    <>
      <Text style={styles.selectedDateLabel}>
        Tasks for {formatDisplayDate(selectedDate)}
      </Text>
      <View style={styles.daySummaryRow}>
        <View
          style={[
            styles.daySummaryCard,
            !currentDayIsPast
              ? styles.daySummaryNeutral
              : dayScoreActive
              ? dayImproved
                ? styles.daySummaryPositive
                : styles.daySummaryNegative
              : styles.daySummaryNeutral
          ]}
        >
          <Text style={styles.daySummaryLabel}>Day Score</Text>
          <Text style={styles.daySummaryValue}>
            {!currentDayIsPast
              ? "In progress"
              : dayScoreActive
              ? `${dayPercentDisplay}%`
              : "--"}
          </Text>
          <Text style={styles.daySummaryMeta}>
            {!currentDayIsPast
              ? "Day has not finished yet"
              : dayScoreActive && statsForSelected
              ? `${statsForSelected.totalScore}/${statsForSelected.totalMax} pts`
              : "No scored tasks yet"}
          </Text>
        </View>
        <View style={styles.overallScoreCard}>
          <Text style={styles.overallScoreLabel}>Score after{"\n"}{formatDisplayDate(selectedDate)}</Text>
          <Text style={styles.overallScoreValue}>
            {overallScoreForSelected.toFixed(2)}
          </Text>
        </View>
      </View>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Add a new task"
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={handleAdd}
          returnKeyType="done"
        />
        <View style={styles.scoreInputWrapper}>
          <Text style={styles.scoreInputLabel}>Max score (1-10)</Text>
          <TextInput
            style={styles.scoreNumericInput}
            placeholder="10"
            value={scoreMaxInput}
            onChangeText={setScoreMaxInput}
            keyboardType="number-pad"
            maxLength={2}
          />
        </View>
        <TouchableOpacity
          style={[
            styles.addButton,
            (!title.trim() ||
              submitting ||
              (weeklyMode && weeklyDays.length === 0)) &&
              styles.addButtonDisabled
          ]}
          onPress={handleAdd}
          disabled={
            !title.trim() ||
            submitting ||
            (weeklyMode && weeklyDays.length === 0)
          }
        >
          <Text style={styles.addButtonText}>
            {submitting ? "..." : "Add"}
          </Text>
        </TouchableOpacity>
      </View>
      <View style={styles.weeklyControls}>
        <TouchableOpacity
          style={[
            styles.weeklyToggle,
            weeklyMode && styles.weeklyToggleActive
          ]}
          onPress={() => {
            setWeeklyMode((prev) => !prev);
            if (weeklyMode) {
              setWeeklyDays([]);
            }
          }}
        >
          <Text
            style={[
              styles.weeklyToggleText,
              weeklyMode && styles.weeklyToggleTextActive
            ]}
          >
            {weeklyMode ? "Weekly task enabled" : "Add as weekly task"}
          </Text>
        </TouchableOpacity>
        {weeklyMode && (
          <>
            <Text style={styles.weeklyHint}>
              Select days to repeat this task (weeks start on Sunday).
            </Text>
            <View style={styles.weeklyDaysRow}>
              {WEEKDAY_INDEXES.map((index) => {
                const selected = weeklyDays.includes(index);
                return (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.weeklyDayChip,
                      selected && styles.weeklyDayChipActive
                    ]}
                    onPress={() =>
                      setWeeklyDays((prev) => {
                        if (prev.includes(index)) {
                          return prev.filter((day) => day !== index);
                        }
                        return [...prev, index];
                      })
                    }
                  >
                    <Text
                      style={[
                        styles.weeklyDayChipText,
                        selected && styles.weeklyDayChipTextActive
                      ]}
                    >
                      {WEEKDAY_LABELS[index]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        )}
      </View>

      {error && <Text style={styles.errorText}>{error}</Text>}

      {loading ? (
        <ActivityIndicator size="large" style={styles.loader} />
      ) : (
        <FlatList
          data={todos}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderItem}
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadTodos(selectedDate, { showSpinner: false });
          }}
          ListEmptyComponent={
            <Text style={styles.emptyState}>Nothing here yet. Add a task!</Text>
          }
          contentContainerStyle={
            todos.length === 0 ? styles.emptyList : undefined
          }
        />
      )}
    </>
  );

  const closeModal = () => setDayModalVisible(false);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={styles.container}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Modal transparent animationType="fade" visible={authVisible}>
        <View style={styles.authModalBackdrop}>
          <View style={styles.authModalGlow} />
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>
              {authMode === "register" ? "Create your account" : "Welcome back"}
            </Text>
            <View style={styles.authToggleRow}>
              <TouchableOpacity
                style={[styles.authToggle, authMode === "login" && styles.authToggleActive]}
                onPress={() => {
                  setAuthMode("login");
                  setAuthError(null);
                }}
              >
                <Text
                  style={[
                    styles.authToggleText,
                    authMode === "login" && styles.authToggleTextActive
                  ]}
                >
                  Login
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.authToggle,
                  authMode === "register" && styles.authToggleActive
                ]}
                onPress={() => {
                  setAuthMode("register");
                  setAuthError(null);
                }}
              >
                <Text
                  style={[
                    styles.authToggleText,
                    authMode === "register" && styles.authToggleTextActive
                  ]}
                >
                  Register
                </Text>
              </TouchableOpacity>
            </View>
            <View style={styles.authInputGroup}>
              <Text style={styles.authInputLabel}>Username</Text>
              <TextInput
                value={authUsername}
                onChangeText={setAuthUsername}
                style={styles.authInput}
                placeholder="moonshot"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={styles.authInputGroup}>
              <Text style={styles.authInputLabel}>Password</Text>
              <TextInput
                value={authPassword}
                onChangeText={setAuthPassword}
                style={styles.authInput}
                placeholder="••••••••"
                secureTextEntry
              />
            </View>
            {authMode === "register" && (
              <View style={styles.authInputGroup}>
                <Text style={styles.authInputLabel}>Confirm Password</Text>
                <TextInput
                  value={authConfirm}
                  onChangeText={setAuthConfirm}
                  style={styles.authInput}
                  placeholder="••••••••"
                  secureTextEntry
                />
              </View>
            )}
            {authError && <Text style={styles.authErrorText}>{authError}</Text>}
            <TouchableOpacity
              style={[
                styles.authPrimaryButton,
                authSubmitting && styles.authPrimaryButtonDisabled
              ]}
              onPress={handleAuthSubmit}
              disabled={authSubmitting}
            >
              <Text style={styles.authPrimaryButtonText}>
                {authSubmitting
                  ? "Working..."
                  : authMode === "register"
                  ? "Create account"
                  : "Sign in"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.authSecondaryButton}
              onPress={handleContinueAsGuest}
            >
              <Text style={styles.authSecondaryButtonText}>Continue as guest</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <ScrollView
        contentContainerStyle={styles.pageScrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View style={styles.headerRow}>
          <View style={styles.headerOverallCard}>
            <View style={styles.headerIdentity}>
              <Text style={styles.authStatusLabel}>
                {currentUser ? "Username" : "Guest mode"}
              </Text>
              <Text style={styles.authStatusValue}>
                {currentUser ? currentUser.username : "No account linked"}
              </Text>
            </View>
            <View style={styles.headerScoreBlock}>
              <Text style={styles.overallScoreLabel}>Score</Text>
              <Text style={styles.overallScoreValue}>{overallScore.toFixed(2)}</Text>
            </View>
            <View style={styles.authStatusActions}>
              <TouchableOpacity style={styles.themeToggle} onPress={toggleTheme}>
                <Text style={styles.themeToggleText}>
                  {theme === "dark" ? "Light mode" : "Dark mode"}
                </Text>
              </TouchableOpacity>
              {currentUser ? (
                <TouchableOpacity style={styles.authChipSecondary} onPress={handleLogout}>
                  <Text style={styles.authChipSecondaryText}>Log out</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.authChipPrimary}
                  onPress={() => setAuthVisible(true)}
                >
                  <Text style={styles.authChipPrimaryText}>Login/Register</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
        <View style={styles.chartSection}>
          <View style={styles.chartHeaderRow}>
            <Text style={styles.chartTitle}>Progress Chart</Text>
            <View style={styles.chartHeaderActions}>
              <TouchableOpacity
                onPress={() => setChartViewMode("daily")}
                style={[
                  styles.chartToggleButton,
                  chartViewMode === "daily" && styles.chartToggleButtonActive
                ]}
              >
                <Text
                  style={[
                    styles.chartToggleText,
                    chartViewMode === "daily" && styles.chartToggleTextActive
                  ]}
                >
                  Daily
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setChartViewMode("weekly")}
                style={[
                  styles.chartToggleButton,
                  chartViewMode === "weekly" && styles.chartToggleButtonActive
                ]}
              >
                <Text
                  style={[
                    styles.chartToggleText,
                    chartViewMode === "weekly" && styles.chartToggleTextActive
                  ]}
                >
                  Weekly
                </Text>
              </TouchableOpacity>
              {candlestickSeries.length > 0 && (
                <TouchableOpacity onPress={() => setChartModalVisible(true)}>
                  <Text style={styles.chartActionText}>Full screen</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
          {chartData.length === 0 ? (
            <Text style={styles.chartEmpty}>
              {focusDayOnly
                ? chartViewMode === "weekly"
                  ? "No data for this week yet."
                  : "No data for this day yet."
                : chartViewMode === "weekly"
                ? "No scored weeks yet."
                : "No scored days yet."}
            </Text>
          ) : (
            <CandlestickChart
              series={chartData}
              onSelectDay={chartViewMode === "daily" ? handleSelectDate : undefined}
              styles={styles}
            />
          )}
        </View>

        <View style={styles.calendarSection}>
          <View style={styles.calendarHeader}>
            <TouchableOpacity
              onPress={() => handleMonthChange(-1)}
              style={styles.calendarNav}
            >
              <Text style={styles.calendarNavText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.calendarMonthLabel}>
              {formatMonthYear(visibleMonth)}
            </Text>
            <TouchableOpacity
              onPress={() => handleMonthChange(1)}
              style={styles.calendarNav}
            >
              <Text style={styles.calendarNavText}>›</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.calendarWeekdays}>
            {WEEKDAY_LABELS.map((label) => (
              <Text key={label} style={styles.calendarWeekdayLabel}>
                {label}
              </Text>
            ))}
          </View>
          <View style={styles.calendarGrid}>
            {calendarDays.map((day) => {
              const isSelected = day.iso === selectedDate;
              const performance = stats.dailyResults[day.iso];
              const dayPercentLabel =
                performance !== undefined
                  ? `${Math.round(performance.percent * 100)}%`
                  : "--";
              const isImproved = performance !== undefined && performance.percent >= 0.5;
              const needsWork = performance !== undefined && performance.percent < 0.5;
              const calendarStatusStyle =
                performance === undefined
                  ? null
                  : isImproved
                  ? styles.calendarDayImproved
                  : styles.calendarDayNeedsWork;
              return (
                <TouchableOpacity
                  key={day.iso}
                  style={[
                    styles.calendarDay,
                    calendarStatusStyle,
                    !day.isCurrentMonth && styles.calendarDayFaded,
                    isSelected && styles.calendarDaySelected
                  ]}
                  onPress={() => handleSelectDate(day.iso)}
                >
                  <Text
                    style={[
                      styles.calendarDayText,
                      !day.isCurrentMonth && styles.calendarDayTextFaded,
                      isSelected && styles.calendarDayTextSelected,
                      !isSelected && isImproved && styles.calendarDayTextImproved,
                      !isSelected && needsWork && styles.calendarDayTextNeedsWork
                    ]}
                  >
                    {day.label}
                  </Text>
                  <Text
                    style={[
                      styles.calendarDayScoreText,
                      isSelected && styles.calendarDayScoreSelected,
                      !isSelected && isImproved && styles.calendarDayScoreImproved,
                      !isSelected && needsWork && styles.calendarDayScoreNeedsWork
                    ]}
                  >
                    {dayPercentLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity style={styles.todayButton} onPress={handleJumpToToday}>
            <Text style={styles.todayButtonText}>Jump to today</Text>
          </TouchableOpacity>
          <Text style={styles.calendarHint}>
            Tap a day to open its tasks in a full-screen view.
          </Text>
        </View>
      </ScrollView>

      <Modal
        animationType="slide"
        visible={dayModalVisible}
        onRequestClose={closeModal}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <View>
              <Text style={styles.modalLabel}>Viewing</Text>
              <Text style={styles.modalTitle}>
                {formatDisplayDate(selectedDate)}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={closeModal}
              accessibilityRole="button"
            >
              <Text style={styles.closeButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
          {renderTaskPane()}
        </SafeAreaView>
      </Modal>
      <Modal
        animationType="fade"
        visible={chartModalVisible}
        onRequestClose={() => setChartModalVisible(false)}
      >
        <GestureHandlerRootView style={{ flex: 1 }}>
          <SafeAreaView
            style={[
              styles.chartModalContainer,
              isLandscape && styles.chartModalContainerFull
            ]}
          >
            <View
              style={[
                styles.chartModalHeader,
                isLandscape && styles.chartModalHeaderFull
              ]}
            >
              <Text style={styles.modalTitle}>Progress Chart</Text>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => setChartModalVisible(false)}
                accessibilityRole="button"
              >
                <Text style={styles.closeButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
            <View
              style={[
                styles.chartModalBody,
                isLandscape && styles.chartModalBodyFull
              ]}
              onLayout={(event) =>
                setChartModalBodyHeight(event.nativeEvent.layout.height)
              }
            >
              <CandlestickChart
                series={chartData}
                height={modalChartHeight}
                onSelectDay={chartViewMode === "daily" ? handleSelectDate : undefined}
                styles={styles}
              />
            </View>
          </SafeAreaView>
        </GestureHandlerRootView>
      </Modal>
    </SafeAreaView>
    </GestureHandlerRootView>
  );
}
