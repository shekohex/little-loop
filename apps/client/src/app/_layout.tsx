import "../locale/intl";
import { fonts } from "@littleloop/ui-tokens";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccountProvider } from "../account/AccountProvider.tsx";
import { BackendProvider } from "../backend/BackendProvider.tsx";
import { ChildrenProvider } from "../children/ChildrenProvider.tsx";
import { LimitRedirect } from "../entitlement/LimitRedirect.tsx";
import { LanHostProvider } from "../lan/host/Provider.tsx";
import { LocaleProvider } from "../locale/LocaleProvider.tsx";
import { MotionProvider } from "../motion/MotionProvider.tsx";
import { useScreenOptions } from "../motion/screenOptions.ts";
import { ToastProvider } from "../motion/Toast.tsx";
import { registerOfflineScreen } from "../pwa/register";

registerOfflineScreen();

function Screens() {
  return (
    <>
      <LimitRedirect />
      <Stack screenOptions={useScreenOptions()} />
    </>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    [fonts.latin.body]: require("../../assets/fonts/Nunito-SemiBold.ttf"),
    [fonts.latin.label]: require("../../assets/fonts/Nunito-Bold.ttf"),
    [fonts.latin.heading]: require("../../assets/fonts/Nunito-ExtraBold.ttf"),
    [fonts.arabicAdult.body]: require("../../assets/fonts/Rubik-Medium.ttf"),
    [fonts.arabicAdult.label]: require("../../assets/fonts/Rubik-SemiBold.ttf"),
    [fonts.arabicAdult.heading]: require("../../assets/fonts/Rubik-Bold.ttf"),
    [fonts.arabicChild.heading]: require("../../assets/fonts/BalooBhaijaan2-Bold.ttf"),
  });
  // A font that fails to load falls back to the system face.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <BackendProvider>
        <LocaleProvider>
          <LanHostProvider>
            <AccountProvider>
              <ChildrenProvider>
                <MotionProvider>
                  <ToastProvider>
                    <StatusBar style="dark" />
                    <Screens />
                  </ToastProvider>
                </MotionProvider>
              </ChildrenProvider>
            </AccountProvider>
          </LanHostProvider>
        </LocaleProvider>
      </BackendProvider>
    </SafeAreaProvider>
  );
}
