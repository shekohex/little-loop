import { Stack } from "expo-router";
import { Guard } from "../../account/Guard.tsx";
import { RefreshPurchase } from "../../entitlement/RefreshPurchase.tsx";
import { useScreenOptions } from "../../motion/screenOptions.ts";

/** Parent routes: a session, a household and the PIN. */
export default function ParentLayout() {
  const screenOptions = useScreenOptions();
  return (
    <Guard area="parent">
      <RefreshPurchase />
      <Stack screenOptions={screenOptions} />
    </Guard>
  );
}
