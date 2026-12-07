import { colors } from "@littleloop/ui-tokens";
import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";

/** Parent routes: a session, a household and the PIN. */
export default function ParentLayout() {
  return (
    <Guard area="parent">
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surfaceCream },
        }}
      />
    </Guard>
  );
}
