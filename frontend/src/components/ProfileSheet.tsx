import React from "react";
import { Modal, Pressable, Switch, View } from "react-native";
import { AuthUser } from "../api";
import { makeStyles, useTheme } from "../theme/ThemeContext";
import { RADIUS, SPACE } from "../theme/tokens";
import { AppText } from "./AppText";
import { IconButton } from "./IconButton";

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
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 44 },
  button: { minHeight: 52, borderRadius: RADIUS.pill, alignItems: "center", justifyContent: "center", borderWidth: 1 }
}));

type Props = {
  visible: boolean;
  user: AuthUser | null;
  onClose: () => void;
  onLogin: () => void;
  onLogout: () => void;
};

export function ProfileSheet({ visible, user, onClose, onLogin, onLogout }: Props) {
  const s = useStyles();
  const { colors, name, toggle } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={s.sheet} onPress={() => {}}>
          <View style={s.row}>
            <View>
              <AppText variant="caption" color="muted">{user ? "Signed in as" : "Guest mode"}</AppText>
              <AppText variant="h2">{user ? user.username : "No account linked"}</AppText>
            </View>
            <IconButton icon="x" label="Close" onPress={onClose} />
          </View>
          <View style={s.row}>
            <AppText variant="label">Dark mode</AppText>
            <Switch
              value={name === "dark"}
              onValueChange={toggle}
              trackColor={{ true: colors.up, false: colors.chip }}
              accessibilityLabel="Dark mode"
            />
          </View>
          {user ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onLogout();
              }}
              style={[s.button, { borderColor: colors.down }]}
            >
              <AppText variant="h3" color="down">Log out</AppText>
            </Pressable>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                onClose();
                onLogin();
              }}
              style={[s.button, { borderColor: colors.up, backgroundColor: colors.up }]}
            >
              <AppText variant="h3" color="accentInk">Log in or register</AppText>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
