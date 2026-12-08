import { colors } from "@littleloop/ui-tokens";
import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";

/**
 * This device's settings, behind the PIN: for a parent's device and for a paired
 * child device alike. Nothing here reaches the household's library.
 */
export default function SettingsLayout() {
  return (
    <Guard area="settings">
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surfaceCream },
        }}
      />
    </Guard>
  );
}
