import { Slot, useFocusEffect, usePathname, useRouter } from "expo-router";
import { useCallback } from "react";
import { BackHandler } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard } from "../../account/Guard.tsx";
import { KeepStateArt } from "../../components/KeepStateArt.tsx";
import { WhoIsWatching } from "../../components/WhoIsWatching.tsx";
import { holdChild } from "../../pinning/childLock.ts";
import { ViewingTimeGate } from "../../viewing/ViewingTime.tsx";

/** Android's Back goes from a video to the albums, and no further. */
function useStayInChildMode() {
  const router = useRouter();
  const watching = usePathname().startsWith("/watch/");
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (watching) router.dismissTo("/albums");
        return true;
      });
      return () => subscription.remove();
    }, [router, watching]),
  );
}

/** Locks parent controls every time child mode comes into view. */
function LockParentControls() {
  const { enterChildMode } = useAccount();
  useStayInChildMode();
  useFocusEffect(
    useCallback(() => {
      void enterChildMode();
      holdChild();
    }, [enterChildMode]),
  );
  return (
    <>
      <KeepStateArt />
      <WhoIsWatching>
        <ViewingTimeGate>
          <Slot />
        </ViewingTimeGate>
      </WhoIsWatching>
    </>
  );
}

/** Child-facing routes: only for a device that is signed in and set up. */
export default function ChildLayout() {
  return (
    <Guard area="onboarded">
      <LockParentControls />
    </Guard>
  );
}
