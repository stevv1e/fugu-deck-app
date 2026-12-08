import "@/platform/polyfill";

import * as Notifications from "expo-notifications";
import { router, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { routeFor, startPush } from "@/platform/push";
import { ClientExperienceProvider, useClientExperience } from "@/state/clientExperience";
import { ServersProvider } from "@/state/servers";
import { DeviceTerminalProvider } from "@/state/deviceTerminal";
import { ModuleSyncProvider } from "@/state/moduleSync";
import { useRememberWorkspace } from "@/state/workspaceContext";
import { Client1DesktopShell } from "@/ui/Client1DesktopShell";
import { Client1MobileShell } from "@/ui/Client1MobileShell";
import { DesktopShell } from "@/ui/DesktopShell";
import { MobileShell } from "@/ui/MobileShell";
import { ThemeProvider, useTheme } from "@/ui/theme";

function Themed() {
  const { p } = useTheme();
  const { experience } = useClientExperience();
  useRememberWorkspace();
  const Desktop = experience === "client1" ? Client1DesktopShell : DesktopShell;
  const Mobile = experience === "client1" ? Client1MobileShell : MobileShell;
  return (
    <>
      <StatusBar style={p.dark ? "light" : "dark"} />
      <Desktop>
        <Mobile>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg }, animation: "slide_from_right" }} />
        </Mobile>
      </Desktop>
    </>
  );
}

/** Уведомления: токен — кластерам при запуске; нажатие на уведомление — в нужный чат. */
function PushRouter() {
  const last = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    let stop: (() => void) | undefined;
    startPush().then((f) => (stop = f), () => {});
    return () => stop?.();
  }, []);
  useEffect(() => {
    const id = last?.notification.request.identifier;
    if (!last || !id || handled.current === id) return;
    handled.current = id;
    routeFor(last.notification.request.content.data as Record<string, unknown>).then((to) => {
      if (to) router.push(to as never);
      Notifications.clearLastNotificationResponse();
    }, () => {});
  }, [last]);
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <ClientExperienceProvider>
          <ServersProvider>
            <DeviceTerminalProvider>
              <ModuleSyncProvider>
                <Themed />
                {Platform.OS === "web" ? null : <PushRouter />}
              </ModuleSyncProvider>
            </DeviceTerminalProvider>
          </ServersProvider>
        </ClientExperienceProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
