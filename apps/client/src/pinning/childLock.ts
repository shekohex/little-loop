/**
 * Pins the app while the device is the child's. Android asks the person to
 * confirm each time. The system's own gesture can always unpin, so nothing here
 * moves the screen when it does: child mode stays, the unpin is noted for the
 * grown-up, and the app asks to be pinned again as soon as it is in front.
 */
import { AppState, type NativeEventSubscription } from "react-native";
import { canPin, isPinned, pin, setChildAtHome, unpin } from "./native";
import { readKeepInApp } from "./setting.ts";
import { noteUnpin } from "./unpins.ts";

/**
 * How long before asking again. An unpin that locks the phone has sent the app
 * away by then, and a request made while the lock screen is still leaving is
 * dropped without a word.
 */
const settleMs = 1000;

let held = false;
/** Pinned when last looked at, so an unpin by the system can be told apart. */
let pinned = false;
let watching: ReturnType<typeof setInterval> | undefined;
let again: ReturnType<typeof setTimeout> | undefined;
let subscription: NativeEventSubscription | undefined;

const ask = async () => {
  // `held` again after the read: a grown-up may have passed the gate meanwhile.
  if ((await readKeepInApp()) && held && !isPinned()) await pin();
};

const note = async () => {
  if (!(await readKeepInApp())) return;
  console.info("[child-lock] unpinned during child mode");
  await noteUnpin();
};

/** True once, when a pin that was there has gone without the app letting go. */
const look = () => {
  const now = isPinned();
  const lost = pinned && !now;
  pinned = now;
  if (lost) void note();
  return lost;
};

/** Asks once the screen has settled, if the app is still in front by then. */
const askSoon = () => {
  clearTimeout(again);
  again = setTimeout(() => {
    if (AppState.currentState === "active") void ask();
  }, settleMs);
};

/** Child mode has opened. */
export const holdChild = () => {
  if (!canPin || held) return;
  held = true;
  // For the Home app: from here on, Home comes back to the child's screen.
  setChildAtHome(true);
  pinned = isPinned();
  // Android tells an app nothing about pinning, so it has to look.
  watching = setInterval(() => {
    // Unpinned and still on screen: ask again, with no return to wait for.
    if (look()) askSoon();
  }, 1000);
  subscription = AppState.addEventListener("change", (state) => {
    if (state === "background") look();
    else if (state === "active") {
      look();
      askSoon();
    }
  });
  void ask();
};

/** A grown-up has passed the gate (or the device is nobody's): let go. */
export const releaseChild = () => {
  if (!canPin) return;
  held = false;
  setChildAtHome(false);
  pinned = false;
  clearInterval(watching);
  clearTimeout(again);
  subscription?.remove();
  subscription = undefined;
  if (isPinned()) void unpin();
};
