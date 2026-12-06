import { JetBrainsMono_400Regular, JetBrainsMono_600SemiBold } from "@expo-google-fonts/jetbrains-mono";
import {
  SpaceGrotesk_400Regular,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold
} from "@expo-google-fonts/space-grotesk";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { AuthModal } from "./src/components/AuthModal";
import { ProfileSheet } from "./src/components/ProfileSheet";
import { TabBar, TabKey } from "./src/components/TabBar";
import { useAuth } from "./src/hooks/useAuth";
import { useStats } from "./src/hooks/useStats";
import { todayISO } from "./src/lib/dates";
import { wakeServer } from "./src/lib/network";
import { CalendarScreen } from "./src/screens/CalendarScreen";
import { ProgressScreen } from "./src/screens/ProgressScreen";
import { TodayScreen } from "./src/screens/TodayScreen";
import { ThemeProvider, useTheme } from "./src/theme/ThemeContext";

function Root() {
  const { colors, name } = useTheme();
  const auth = useAuth();
  const { stats, series, reload } = useStats(auth.ready, auth.sessionKey);
  const [tab, setTab] = useState<TabKey>("today");
  const [date, setDate] = useState(todayISO());
  const [profileOpen, setProfileOpen] = useState(false);

  const openDay = (iso: string) => {
    setDate(iso);
    setTab("today");
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style={name === "dark" ? "light" : "dark"} />
      <View style={{ flex: 1 }}>
        {tab === "today" && (
          <TodayScreen
            date={date}
            onChangeDate={setDate}
            dailyResults={stats.dailyResults}
            series={series}
            ready={auth.ready}
            sessionKey={auth.sessionKey}
            onDataChanged={reload}
          />
        )}
        {tab === "progress" && (
          <ProgressScreen
            overallScore={stats.overallScore}
            series={series}
            onOpenDay={openDay}
            onOpenProfile={() => setProfileOpen(true)}
          />
        )}
        {tab === "calendar" && (
          <CalendarScreen
            selectedDate={date}
            dailyResults={stats.dailyResults}
            onPickDay={openDay}
            onOpenProfile={() => setProfileOpen(true)}
          />
        )}
      </View>
      <TabBar active={tab} onChange={setTab} />
      <ProfileSheet
        visible={profileOpen}
        user={auth.user}
        onClose={() => setProfileOpen(false)}
        onLogin={auth.open}
        onLogout={auth.logout}
      />
      <AuthModal
        visible={auth.visible}
        mode={auth.mode}
        error={auth.error}
        notice={auth.notice}
        submitting={auth.submitting}
        onMode={auth.setMode}
        onSubmit={auth.submit}
        onGuest={auth.continueAsGuest}
      />
    </SafeAreaView>
  );
}

export default function App() {
  // Start waking the API while fonts load and the user types their password.
  useEffect(() => {
    wakeServer();
  }, []);

  const [fontsLoaded, fontError] = useFonts({
    SpaceGrotesk_400Regular,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular,
    JetBrainsMono_600SemiBold
  });

  if (!fontsLoaded && !fontError) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#0A0D13" }}>
        <ActivityIndicator color="#2BD47D" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <Root />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
