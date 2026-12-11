/**
 * Google Play's in-app updates, for the Play build. It is only called from a
 * grown-up's screens, so Play never speaks up in child mode, and it also waits
 * while the app is pinned. A normal update downloads in the background and waits
 * for "Restart to update"; priority 4 or higher takes Play's full screen.
 * Elsewhere (the full build, an install that is not from Play) nothing happens.
 */
import { requireOptionalNativeModule } from "expo";
import { useNetworkState } from "expo-network";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useForeground } from "../child/device.ts";
import { isStore } from "../config/flavor.ts";
import { deviceStore } from "../device/store";
import { isPinned } from "../pinning/native";
import { useSending } from "../upload/sending.ts";
import type { NewVersion } from "./types.ts";

interface Update {
  readonly available: boolean;
  readonly inProgress: boolean;
  readonly downloaded: boolean;
  readonly priority: number;
  readonly flexibleAllowed: boolean;
  readonly immediateAllowed: boolean;
}

const native = isStore
  ? requireOptionalNativeModule<{
      status(): Promise<Update | null>;
      start(immediate: boolean): Promise<boolean>;
      complete(): Promise<void>;
      addListener(event: "onDownloaded", listener: () => void): { remove(): void };
    }>("AppUpdates")
  : null;

/** When Play was last asked. */
const checkedKey = "littleloop.update-checked";
/** Set while an update that was agreed to is still on its way. */
const startedKey = "littleloop.update-started";
const dayMs = 24 * 60 * 60 * 1000;
/** The pin is let go just after the PIN is typed: looked at once that is over. */
const settleMs = 1500;
const urgentPriority = 4;

/** Once per run, so leaving Play's full screen cannot bring it straight back. */
let resumed = false;

/** Whether a downloaded update is waiting. Asks about a new one once a day. */
const look = async (mayAsk: () => boolean, sending: () => boolean) => {
  if (!native || !mayAsk()) return false;
  const checked = Number(await deviceStore.get(checkedKey)) || 0;
  // A clock set back must not silence the check for good.
  const due = Math.abs(Date.now() - checked) >= dayMs;
  const started = (await deviceStore.get(startedKey)) !== null;
  if (!due && !started) return false;

  const update = await native.status();
  if (due) await deviceStore.set(checkedKey, String(Date.now()));
  if (!update) return false;
  if (update.downloaded) return true;
  if (!update.inProgress) await deviceStore.remove(startedKey);

  // Play's full screen restarts the app, which would lose what is still being sent.
  const urgent = update.priority >= urgentPriority && update.immediateAllowed && !sending();
  if (!mayAsk()) return false;
  if (update.inProgress) {
    if (urgent && !resumed) {
      resumed = true;
      await native.start(true);
    }
    return false;
  }
  if (!due || !update.available || !(urgent || update.flexibleAllowed)) return false;
  await deviceStore.set(startedKey, "1");
  if (!(await native.start(urgent))) await deviceStore.remove(startedKey);
  return false;
};

export function useNewVersion(): NewVersion {
  const [ready, setReady] = useState(false);
  const online = useNetworkState().isConnected !== false;
  const foreground = useForeground();
  const sending = useRef(false);
  sending.current = useSending();

  useEffect(() => {
    const listener = native?.addListener("onDownloaded", () => setReady(true));
    return () => listener?.remove();
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!native || !online || !foreground) return;
      let here = true;
      const mayAsk = () => here && !isPinned();
      const timer = setTimeout(() => {
        look(mayAsk, () => sending.current).then(
          (waiting) => {
            if (here && waiting) setReady(true);
          },
          // An update can wait; the screen it was asked from must not break.
          (error) => console.warn("[update] could not look for one", error),
        );
      }, settleMs);
      return () => {
        here = false;
        clearTimeout(timer);
      };
    }, [online, foreground]),
  );

  return { ready, apply: () => void native?.complete() };
}
