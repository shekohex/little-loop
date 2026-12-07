import { Slot, useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard } from "../../account/Guard.tsx";

/** Locks parent controls every time child mode comes into view. */
function LockParentControls() {
  const { enterChildMode } = useAccount();
  useFocusEffect(
    useCallback(() => {
      void enterChildMode();
    }, [enterChildMode]),
  );
  return <Slot />;
}

/** Child-facing routes: only for a device that is signed in and set up. */
export default function ChildLayout() {
  return (
    <Guard area="onboarded">
      <LockParentControls />
    </Guard>
  );
}
