export type ThemeName = "dark" | "light";

export type Colors = {
  bg: string;
  card: string;
  chip: string;
  line: string;
  grid: string;
  ink: string;
  muted: string;
  up: string;
  down: string;
  upSoft: string;
  downSoft: string;
  accentInk: string;
  scrim: string;
  /** Month and year goal results on the chart: lighter and deeper shades of up/down. */
  monthUp: string;
  monthDown: string;
  yearUp: string;
  yearDown: string;
};

export const COLORS: Record<ThemeName, Colors> = {
  dark: {
    bg: "#0A0D13",
    card: "#121722",
    chip: "#1A2130",
    line: "#222A38",
    grid: "#1A2130",
    ink: "#E8ECF3",
    muted: "#8D97AA",
    up: "#2BD47D",
    down: "#FF5C6C",
    upSoft: "#10301F",
    downSoft: "#3A1519",
    accentInk: "#06140C",
    scrim: "rgba(0,0,0,0.6)",
    monthUp: "#7CF0B4",
    monthDown: "#FF9AA4",
    yearUp: "#00A86B",
    yearDown: "#C2185B"
  },
  light: {
    bg: "#F5F7FA",
    card: "#FFFFFF",
    chip: "#E9EDF3",
    line: "#DCE2EA",
    grid: "#E9EDF3",
    ink: "#0E131C",
    muted: "#566072",
    up: "#0E8A4F",
    down: "#C9303F",
    upSoft: "#DDF5E8",
    downSoft: "#FBE1E4",
    accentInk: "#FFFFFF",
    scrim: "rgba(14,19,28,0.45)",
    monthUp: "#3DBE7D",
    monthDown: "#E46A76",
    yearUp: "#00603A",
    yearDown: "#8E1047"
  }
};

export const FONTS = {
  regular: "SpaceGrotesk_400Regular",
  medium: "SpaceGrotesk_500Medium",
  semibold: "SpaceGrotesk_600SemiBold",
  bold: "SpaceGrotesk_700Bold",
  mono: "JetBrainsMono_400Regular",
  monoBold: "JetBrainsMono_600SemiBold"
} as const;

export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20 } as const;
export const RADIUS = { card: 12, chip: 8, pill: 999 } as const;
