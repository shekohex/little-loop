/**
 * How lively this device is: the household's switches, under the system's own
 * reduce-motion setting, which always wins. It also keeps the sprites current,
 * since both are things a grown-up changes from somewhere else.
 */
import { defaultMotion, type MotionSettings } from "@littleloop/shared/sprites";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { useForeground, useOnline, useReducedMotion } from "../child/device.ts";
import { refreshSprites, showKeptSprites } from "../sprites/store.ts";
import { buzz, type Haptic } from "./haptics";
import { readMotion, writeMotion } from "./kept.ts";

export interface Motion {
  /** What the household chose. */
  readonly settings: MotionSettings;
  /** The system's reduce-motion setting. */
  readonly reduced: boolean;
  /** Calm mode or reduce motion: fades and still pictures only. */
  readonly still: boolean;
  readonly mascot: boolean;
  readonly celebrations: boolean;
  readonly transitions: boolean;
  /** Does nothing when haptics are off. */
  readonly haptic: (kind: Haptic) => void;
  /** For members. Rejects if the server could not be told. */
  readonly save: (settings: MotionSettings) => Promise<void>;
}

const MotionContext = createContext<Motion | null>(null);

/** How soon a change made on another device is picked up while the app is open. */
const everyMs = 30_000;

export function MotionProvider({ children }: { children: ReactNode }) {
  const backend = useBackend();
  const { account } = useAccount();
  const reduced = useReducedMotion();
  const online = useOnline();
  const foreground = useForeground();
  const [settings, setSettings] = useState<MotionSettings>(defaultMotion);
  /** Raised by a save, so an older answer still on its way is ignored. */
  const turn = useRef(0);

  const paired = account.status === "paired";
  const householdId = paired
    ? account.device.householdId
    : account.status === "member"
      ? (account.household?.id ?? null)
      : null;
  const known = account.status !== "loading" && account.status !== "unreachable";

  useEffect(() => {
    if (!known) return;
    if (householdId === null) {
      setSettings(defaultMotion);
      return;
    }
    let gone = false;
    void readMotion().then((kept) => {
      if (!gone && kept) setSettings(kept);
    });
    return () => {
      gone = true;
    };
  }, [known, householdId]);

  // Not waiting for a connection: the pack in use is already on the device.
  // Nothing is kept for anyone who has signed out.
  useEffect(() => {
    void showKeptSprites();
  }, []);

  const signedIn = account.status === "member" || paired;
  useEffect(() => {
    if (!signedIn || !online || !foreground) return;
    let gone = false;
    const ask = () => {
      if (backend.capabilities.remoteSprites) {
        void refreshSprites(backend, paired ? "child" : "parent");
      }
      if (householdId === null) return;
      const mine = turn.current;
      (paired ? backend.settings.childMotion() : backend.settings.motion(householdId)).then(
        (next) => {
          if (gone || mine !== turn.current) return;
          setSettings(next);
          void writeMotion(next);
        },
        () => {},
      );
    };
    ask();
    const timer = setInterval(ask, everyMs);
    return () => {
      gone = true;
      clearInterval(timer);
    };
  }, [backend, signedIn, paired, householdId, online, foreground]);

  const save = useCallback(
    async (next: MotionSettings) => {
      if (householdId === null) return;
      turn.current += 1;
      const before = settings;
      setSettings(next);
      try {
        await backend.settings.saveMotion(householdId, next);
        await writeMotion(next);
      } catch (error) {
        setSettings(before);
        throw error;
      }
    },
    [backend, householdId, settings],
  );

  const still = reduced || settings.calm;
  const haptics = settings.haptics && !settings.calm;
  const haptic = useCallback(
    (kind: Haptic) => {
      if (haptics) buzz(kind);
    },
    [haptics],
  );

  return (
    <MotionContext.Provider
      value={{
        settings,
        reduced,
        still,
        mascot: !still && settings.mascot,
        celebrations: !still && settings.celebrations,
        transitions: !still && settings.transitions,
        haptic,
        save,
      }}
    >
      {children}
    </MotionContext.Provider>
  );
}

export const useMotion = () => {
  const motion = useContext(MotionContext);
  if (!motion) throw new Error("useMotion outside MotionProvider");
  return motion;
};
