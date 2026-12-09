/**
 * Pins the app while the device is the child's. Android asks the person once per
 * stay in child mode. If the system unpins (its own gesture), nothing here moves
 * the screen: child mode stays, and it asks again only after the app has been
 * left and opened again.
 */
import { AppState, type NativeEventSubscription } from "react-native";
import { canPin, isPinned, pin, unpin } from "./native";
import { readKeepInApp } from "./setting.ts";

let held = false;
/** Pinned when last looked at, so an unpin by the system can be told apart. */
let pinned = false;
/** The system has just unpinned: leaving the app was that, so do not ask yet. */
let justUnpinned = false;
let watching: ReturnType<typeof setInterval> | undefined;
let subscription: NativeEventSubscription | undefined;

const ask = async () => {
  // `held` again after the read: a grown-up may have passed the gate meanwhile.
  if ((await readKeepInApp()) && held && !isPinned()) await pin();
};

const look = () => {
  const now = isPinned();
  const lost = pinned && !now;
  pinned = now;
  return lost;
};

/** Child mode has opened. */
export const holdChild = () => {
  if (!canPin || held) return;
  held = true;
  justUnpinned = false;
  pinned = isPinned();
  // Android tells an app nothing about pinning, so it has to look.
  watching = setInterval(look, 1000);
  subscription = AppState.addEventListener("change", (state) => {
    if (state === "background") {
      // Unpinning can lock the phone, which sends the app away in the same step.
      if (look()) justUnpinned = true;
    } else if (state === "active") {
      look();
      if (justUnpinned) justUnpinned = false;
      else void ask();
    }
  });
  void ask();
};

/** A grown-up has passed the gate (or the device is nobody's): let go. */
export const releaseChild = () => {
  if (!canPin) return;
  held = false;
  pinned = false;
  clearInterval(watching);
  subscription?.remove();
  subscription = undefined;
  if (isPinned()) void unpin();
};
