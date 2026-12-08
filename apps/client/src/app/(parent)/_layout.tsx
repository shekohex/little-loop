import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";
import { useScreenOptions } from "../../motion/screenOptions.ts";

/** Parent routes: a session, a household and the PIN. */
export default function ParentLayout() {
  const screenOptions = useScreenOptions();
  return (
    <Guard area="parent">
      <Stack screenOptions={screenOptions} />
    </Guard>
  );
}
