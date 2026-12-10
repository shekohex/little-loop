/**
 * Settings: keeping the child inside the app. Android can pin it; on an iPhone
 * or iPad only the system's Guided Access can, so there it says how.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { formattingLocale } from "@littleloop/i18n";
import { spacing } from "@littleloop/ui-tokens";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { devicePlatform } from "../device/platform";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { canPin, openPinningSettings } from "../pinning/native";
import { readKeepInApp, saveKeepInApp } from "../pinning/setting.ts";
import { clearUnpins, readUnpins, type Unpins } from "../pinning/unpins.ts";
import { Toggle } from "./admin/parts.tsx";
import { HomeAppSetting } from "./HomeAppSetting.tsx";
import { PinProtection, useProtection } from "./PinProtection.tsx";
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

/** What was seen while the phone was the child's. */
function UnpinNote() {
  const { locale } = useLocale();
  const [unpins, setUnpins] = useState<Unpins | null>(null);
  useFocusEffect(
    useCallback(() => {
      void readUnpins().then(setUnpins);
    }, []),
  );
  if (!unpins) return null;
  const when = new Date(unpins.last).toLocaleString(formattingLocale[locale], {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <>
      <Txt weight="label">
        <Plural
          value={unpins.count}
          one="LittleLoop was unpinned # time in child mode."
          other="LittleLoop was unpinned # times in child mode."
        />
      </Txt>
      <Txt size="supporting">
        <Trans>Last time: {when}</Trans>
      </Txt>
      <SettingRow
        label={<Trans>Clear this note</Trans>}
        onPress={() => {
          setUnpins(null);
          void clearUnpins();
        }}
      />
    </>
  );
}

function AppPinning() {
  const state = useProtection();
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
          child mode. Android asks you to confirm each time, and your parent PIN unpins. Android
          also has its own way to unpin, a swipe up and hold or Back with Recents, and no app can
          block it.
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
      {on && (
        <>
          <PinProtection state={state} />
          <SettingRow
            label={<Trans>Open Android settings</Trans>}
            onPress={() => void openPinningSettings()}
          />
        </>
      )}
      <UnpinNote />
      <HomeAppSetting />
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
