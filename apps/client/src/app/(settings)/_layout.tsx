import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";
import { RefreshPurchase } from "../../entitlement/RefreshPurchase.tsx";
import { useScreenOptions } from "../../motion/screenOptions.ts";

/**
 * This device's settings, behind the PIN: for a parent's device and for a paired
 * child device alike. Nothing here changes the household's library. The unlock
 * is here too, so that a child's device can be where it is bought.
 */
export default function SettingsLayout() {
  const screenOptions = useScreenOptions();
  return (
    <Guard area="settings">
      <RefreshPurchase />
      <Stack screenOptions={screenOptions} />
    </Guard>
  );
}
