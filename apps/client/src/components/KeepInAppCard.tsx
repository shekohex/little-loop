/**
 * Settings: keeping the child inside the app. Android can pin it; on an iPhone
 * or iPad only the system's Guided Access can, so there it says how.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { devicePlatform } from "../device/platform";
import { canPin, openPinningSettings } from "../pinning/native";
import { readKeepInApp, saveKeepInApp } from "../pinning/setting.ts";
import { Toggle } from "./admin/parts.tsx";
import { SettingRow, SettingsCard } from "./Settings.tsx";
import { Txt } from "./Txt.tsx";

function SystemHelp() {
  const platform = devicePlatform();
  return (
    <SettingsCard
      icon="lockKeyhole"
      title={<Trans>Keep my child in LittleLoop</Trans>}
      detail={
        platform === "android" ? (
          <Trans>
            A web page can't lock this device. Turn on “App pinning” in Android's settings, then pin
            LittleLoop from your recent apps.
          </Trans>
        ) : (
          <Trans>
            On an iPhone or iPad, use Guided Access: turn it on in Settings › Accessibility › Guided
            Access, open LittleLoop in child mode, then press the side or Home button three times.
            Do the same and enter its passcode to leave.
          </Trans>
        )
      }
    />
  );
}

function AppPinning() {
  const { t } = useLingui();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void readKeepInApp().then(setOn);
  }, []);

  const change = (next: boolean) => {
    setOn(next);
    void saveKeepInApp(next);
  };

  return (
    <SettingsCard
      icon="lockKeyhole"
      title={<Trans>Keep my child in LittleLoop</Trans>}
      detail={
        <Trans>
          Uses Android's app pinning, so the Home and recent apps buttons don't leave LittleLoop in
          child mode. Android asks you to confirm each time. Your parent PIN unpins; if the phone
          has a screen lock, Android may ask for that too.
        </Trans>
      }
    >
      <View style={styles.row}>
        <Txt weight="label" style={styles.grow}>
          <Trans>Pin the app in child mode</Trans>
        </Txt>
        <Toggle
          label={t`Pin the app in child mode`}
          value={on === true}
          disabled={on === null}
          onChange={change}
        />
      </View>
      <Txt size="supporting">
        <Trans>
          In Android's settings, turn on “App pinning” and “Ask for PIN before unpinning”, so
          unpinning with Android's own gesture or buttons locks the phone.
        </Trans>
      </Txt>
      <SettingRow
        label={<Trans>Open Android settings</Trans>}
        onPress={() => void openPinningSettings()}
      />
    </SettingsCard>
  );
}

export function KeepInAppCard() {
  return canPin ? <AppPinning /> : <SystemHelp />;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
});
