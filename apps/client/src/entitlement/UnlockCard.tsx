/** Settings: where the unlock is, and what the household has. Behind the PIN. */
import { Trans } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { SettingRow, SettingsCard } from "../components/Settings.tsx";
import { useEntitlement } from "./entitlement.ts";

export function UnlockCard() {
  const router = useRouter();
  const { purchased, told } = useEntitlement();
  return (
    <SettingsCard
      icon="sparkles"
      title={<Trans>Unlock everything</Trans>}
      detail={<Trans>A single payment lifts the free limits for your whole household.</Trans>}
    >
      <SettingRow
        label={<Trans>Unlock everything</Trans>}
        value={purchased || told ? <Trans>Unlocked</Trans> : <Trans>Free</Trans>}
        onPress={() => router.push("/unlock-everything")}
      />
    </SettingsCard>
  );
}
