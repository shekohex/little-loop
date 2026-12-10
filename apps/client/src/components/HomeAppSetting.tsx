/**
 * "Make LittleLoop the Home screen in child mode", beside pinning. Only Android
 * can make an app the Home app, so this says where to do that and whether it was.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { spacing } from "@littleloop/ui-tokens";
import { type ReactNode, useState } from "react";
import { StyleSheet, View } from "react-native";
import { homeApp, openHomeSettings, setHomeApp } from "../pinning/native";
import { useOnReturn } from "../pinning/useOnReturn.ts";
import { Pill, Toggle } from "./admin/parts.tsx";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { SettingRow } from "./Settings.tsx";
import { Txt } from "./Txt.tsx";

/** What is left for the grown-up to do on Android's page. */
function ToHomeSettings({
  title,
  children,
  later,
  onClose,
}: {
  title: string;
  children: ReactNode;
  later: ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onDismiss={onClose}>
      <Txt>{children}</Txt>
      <Button
        label={<Trans>Open Home settings</Trans>}
        onPress={() => {
          onClose();
          void openHomeSettings();
        }}
      />
      <Button look="quiet" label={later} onPress={onClose} />
    </Dialog>
  );
}

export function HomeAppSetting() {
  const { t } = useLingui();
  const [{ on, isDefault }, again] = useOnReturn(homeApp);
  const [asking, setAsking] = useState<"choose" | "usual" | null>(null);
  const close = () => setAsking(null);

  const change = (next: boolean) => {
    setHomeApp(next);
    again();
    // Turning it off: Android falls back to a Home app of its own choosing.
    if (next ? !isDefault : isDefault) setAsking(next ? "choose" : "usual");
  };

  return (
    <>
      <View style={styles.row}>
        <Txt weight="label" style={styles.grow}>
          <Trans>Make LittleLoop the Home screen in child mode</Trans>
        </Txt>
        <Toggle
          label={t`Make LittleLoop the Home screen in child mode`}
          value={on}
          onChange={change}
        />
      </View>
      <Txt size="supporting">
        <Trans>
          With this on, pressing Home in child mode brings LittleLoop back, even after an unpin.
          Outside child mode, Home opens your usual Home screen.
        </Trans>
      </Txt>
      {on && isDefault && <Pill tone="good" label={<Trans>LittleLoop is the Home app</Trans>} />}
      {on && !isDefault && (
        <>
          <Pill tone="warn" icon="alert" label={<Trans>LittleLoop isn't the Home app yet</Trans>} />
          <SettingRow
            label={<Trans>Choose the Home app</Trans>}
            onPress={() => setAsking("choose")}
          />
        </>
      )}

      {asking === "choose" && (
        <ToHomeSettings
          title={t`Choose LittleLoop as the Home app`}
          later={<Trans>Not now</Trans>}
          onClose={close}
        >
          <Trans>
            On the next screen, pick LittleLoop. On Samsung you will find it under Apps › Choose
            default apps › Home app.
          </Trans>
        </ToHomeSettings>
      )}
      {asking === "usual" && (
        <ToHomeSettings
          title={t`Check your Home screen`}
          later={<Trans>Done</Trans>}
          onClose={close}
        >
          <Trans>
            LittleLoop is no longer the Home app. If Android did not go back to the one you use,
            pick it there.
          </Trans>
        </ToHomeSettings>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  grow: { flex: 1 },
});
