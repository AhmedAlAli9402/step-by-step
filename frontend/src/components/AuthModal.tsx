import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, TextInput, View } from "react-native";
import { AuthMode } from "../hooks/useAuth";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { FONTS, RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";
import { Segmented } from "./Segmented";

const useStyles = makeStyles((c) => ({
  scrim: { flex: 1, backgroundColor: c.scrim, alignItems: "center", justifyContent: "center", padding: SPACE.xl },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: c.card,
    borderColor: c.line,
    borderWidth: 1,
    borderRadius: 16,
    padding: SPACE.xl,
    gap: SPACE.lg
  },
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
  primary: { minHeight: 52, borderRadius: RADIUS.pill, backgroundColor: c.up, alignItems: "center", justifyContent: "center" },
  secondary: { minHeight: 44, alignItems: "center", justifyContent: "center" }
}));

const MODES = ["Login", "Register"] as const;

type Props = {
  visible: boolean;
  mode: AuthMode;
  error: string | null;
  /** Non-error status, e.g. while the server wakes up. */
  notice?: string | null;
  submitting: boolean;
  onMode: (m: AuthMode) => void;
  onSubmit: (u: string, p: string, c: string) => void;
  onGuest: () => void;
};

export function AuthModal({ visible, mode, error, notice, submitting, onMode, onSubmit, onGuest }: Props) {
  const s = useStyles();
  const { colors } = useTheme();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  // Clear secrets once the modal closes (successful login or guest), not on a failed attempt.
  useEffect(() => {
    if (!visible) {
      setPassword("");
      setConfirm("");
    }
  }, [visible]);

  const field = (id: string, label: string, value: string, set: (v: string) => void, secure: boolean, placeholder: string) => (
    <View style={{ gap: 6 }}>
      <AppText variant="label" color="muted" nativeID={id}>{label}</AppText>
      <TextInput
        accessibilityLabelledBy={id}
        value={value}
        onChangeText={set}
        secureTextEntry={secure}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={s.input}
      />
    </View>
  );

  return (
    <Modal transparent animationType="fade" visible={visible}>
      <View style={s.scrim}>
        <View style={s.card}>
          <AppText variant="h2">{mode === "register" ? "Create your account" : "Welcome back"}</AppText>
          <Segmented
            label="Account mode"
            options={MODES}
            value={mode === "login" ? "Login" : "Register"}
            onChange={(v) => onMode(v === "Login" ? "login" : "register")}
          />
          {field("authUser", "Username", username, setUsername, false, "moonshot")}
          {field("authPass", "Password", password, setPassword, true, "••••••••")}
          {mode === "register" && field("authConfirm", "Confirm password", confirm, setConfirm, true, "••••••••")}
          {notice && !error && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={colors.up} />
              <AppText variant="label" color="muted" style={{ flex: 1 }}>{notice}</AppText>
            </View>
          )}
          {error && <AppText variant="label" color="down">{error}</AppText>}
          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() => onSubmit(username, password, confirm)}
            style={[s.primary, submitting && { opacity: 0.6 }]}
          >
            <AppText variant="h3" color="accentInk">
              {submitting ? "Working…" : mode === "register" ? "Create account" : "Sign in"}
            </AppText>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onGuest} style={s.secondary}>
            <AppText variant="label" color="muted">Continue as guest</AppText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
