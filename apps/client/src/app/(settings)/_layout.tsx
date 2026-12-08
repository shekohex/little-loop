import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";
import { useScreenOptions } from "../../motion/screenOptions.ts";

/**
 * This device's settings, behind the PIN: for a parent's device and for a paired
 * child device alike. Nothing here reaches the household's library.
 */
export default function SettingsLayout() {
  const screenOptions = useScreenOptions();
  return (
    <Guard area="settings">
      <Stack screenOptions={screenOptions} />
    </Guard>
  );
}
