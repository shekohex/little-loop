/**
 * Who is using this device: a signed-in adult or a paired child device, whether
 * it has a PIN, and whether parent controls are unlocked right now.
 */
import type { DeviceSession, Household, Member } from "@littleloop/shared";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "../api";
import { authClient } from "../auth/client";
import { useForeground, useOnline } from "../child/device.ts";
import { dropDeviceToken } from "../device/credential";
import { deviceStore } from "../device/store";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { choiceUnsaved, markChoiceSaved } from "../locale/storage";
import { deviceOwner } from "../pin/owner.ts";
import { clearPin, hasPin } from "../pin/pin.ts";
import { cancelPinReset } from "../pin/reset.ts";
import { forgetHouseholdData } from "./forget.ts";
import {
  forgetRemembered,
  householdOf,
  type Remembered,
  readRemembered,
  remember,
} from "./remembered.ts";

/** What the app was last doing here, so a child's device reopens for the child. */
export type Mode = "child" | "parent";

const modeKey = "littleloop.mode";

export type Account =
  | { readonly status: "loading" }
  | { readonly status: "unreachable" }
  | { readonly status: "signedOut" }
  /** Signed in with Google, but not on the allowlist any more. */
  | { readonly status: "notApproved"; readonly email: string }
  | {
      readonly status: "member";
      readonly member: Member;
      readonly household: Household | null;
      readonly hasPin: boolean;
      readonly mode: Mode;
      /** The server did not answer; this is what it said last time. */
      readonly offline: boolean;
    }
  /** A child's device, given access with a pairing code. */
  | {
      readonly status: "paired";
      readonly device: DeviceSession;
      readonly hasPin: boolean;
      readonly offline: boolean;
    }
  /** It was paired, and a grown-up has since taken its access away. */
  | { readonly status: "revoked" };

const asMember = async (
  member: Member,
  household: Household | null,
  offline: boolean,
): Promise<Account> => ({
  status: "member",
  member,
  household,
  hasPin: await hasPin(member.userId),
  mode: (await deviceStore.get(modeKey)) === "child" ? "child" : "parent",
  offline,
});

const asPaired = async (device: DeviceSession, offline: boolean): Promise<Account> => ({
  status: "paired",
  device,
  hasPin: await hasPin(deviceOwner),
  offline,
});

/** Asks the server who this is, and drops what is no longer theirs. */
const ask = async (before: Remembered | null): Promise<Account> => {
  const keep = async (next: Remembered) => {
    const was = householdOf(before);
    if (was !== null && was !== householdOf(next)) await forgetHouseholdData();
    await remember(next);
  };

  const member = await api.me();
  if (member) {
    const household = member.householdId ? await api.household(member.householdId) : null;
    await keep({ status: "member", member, household });
    return asMember(member, household, false);
  }

  const device = await api.deviceSession();
  if (device?.kind === "paired") {
    await keep({ status: "paired", device });
    return asPaired(device, false);
  }

  const session = await authClient.getSession();
  if (session.error) throw new Error("The server did not answer");

  if (before?.status === "paired" || before?.status === "revoked") {
    await forgetHouseholdData();
    await remember({ status: "revoked" });
    return { status: "revoked" };
  }
  if (before) await forgetHouseholdData();
  await forgetRemembered();
  return session.data
    ? { status: "notApproved", email: session.data.user.email }
    : { status: "signedOut" };
};

const load = async (): Promise<Account> => {
  const before = await readRemembered();
  try {
    return await ask(before);
  } catch {
    if (before?.status === "member") return asMember(before.member, before.household, true);
    if (before?.status === "paired") return asPaired(before.device, true);
    return before ?? { status: "unreachable" };
  }
};

interface AccountState {
  readonly account: Account;
  /** Held in memory only: reopening or reloading locks again. */
  readonly unlocked: boolean;
  readonly refresh: () => Promise<void>;
  readonly setHousehold: (household: Household) => void;
  /** The PIN was just chosen or typed correctly. */
  readonly unlock: () => Promise<void>;
  readonly enterChildMode: () => Promise<void>;
  /** False if the server could not be told, in which case nothing changed. */
  readonly signOut: () => Promise<boolean>;
  /** Stops a child device being one. False as for `signOut`. */
  readonly unpair: () => Promise<boolean>;
}

const AccountContext = createContext<AccountState | null>(null);

/**
 * The account's language wins, unless a choice made on this device has not
 * reached the account yet.
 */
function useAccountLanguage(account: Account, onSaved: (member: Member) => void) {
  const { locale, adoptLocale } = useLocale();
  const member = account.status === "member" && !account.offline ? account.member : null;
  useEffect(() => {
    if (!member) return;
    if (choiceUnsaved()) {
      api.saveLocale(locale).then(
        () => {
          markChoiceSaved(locale);
          onSaved({ ...member, locale });
        },
        // Stays unsaved, and is tried again next time.
        () => {},
      );
    } else if (member.locale && member.locale !== locale) {
      adoptLocale(member.locale);
    }
  }, [member, locale, adoptLocale, onSaved]);
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account>({ status: "loading" });
  const [unlocked, setUnlocked] = useState(false);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    latest.current += 1;
    const turn = latest.current;
    const next = await load().catch((): Account => ({ status: "unreachable" }));
    if (turn === latest.current) setAccount(next);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Opened without the server: keep asking, and at once when the network returns.
  const online = useOnline();
  const foreground = useForeground();
  const away = (account.status === "member" || account.status === "paired") && account.offline;
  useEffect(() => {
    if (!away || !online || !foreground) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [away, online, foreground, refresh]);

  const setMember = useCallback((member: Member) => {
    setAccount((current) => {
      if (current.status !== "member") return current;
      void remember({ status: "member", member, household: current.household });
      return { ...current, member };
    });
  }, []);
  useAccountLanguage(account, setMember);

  const setHousehold = useCallback((household: Household) => {
    setAccount((current) => {
      if (current.status !== "member") return current;
      const member = { ...current.member, householdId: household.id };
      void remember({ status: "member", member, household });
      return { ...current, member, household };
    });
  }, []);

  const setMode = useCallback(async (mode: Mode) => {
    setAccount((current) => (current.status === "member" ? { ...current, mode } : current));
    await deviceStore.set(modeKey, mode);
  }, []);

  const unlock = useCallback(async () => {
    setUnlocked(true);
    setAccount((current) =>
      current.status === "member" || current.status === "paired"
        ? { ...current, hasPin: true }
        : current,
    );
    await setMode("parent");
  }, [setMode]);

  const enterChildMode = useCallback(async () => {
    setUnlocked(false);
    await setMode("child");
  }, [setMode]);

  /** Back to a device that belongs to nobody. */
  const clear = useCallback(
    async (owner: string | null) => {
      if (owner) await clearPin(owner);
      await cancelPinReset();
      await deviceStore.remove(modeKey);
      await dropDeviceToken();
      await forgetRemembered();
      await forgetHouseholdData();
      setUnlocked(false);
      await refresh();
    },
    [refresh],
  );

  const userId = account.status === "member" ? account.member.userId : null;
  const signOut = useCallback(async () => {
    // First, while it can still be named: this device's own credential.
    await api.forgetDevice().catch(() => {});
    const result = await authClient.signOut().catch(() => ({ error: true }));
    if (result.error) return false;
    await clear(userId);
    return true;
  }, [clear, userId]);

  const unpair = useCallback(async () => {
    try {
      await api.forgetDevice();
    } catch {
      return false;
    }
    await clear(deviceOwner);
    return true;
  }, [clear]);

  return (
    <AccountContext.Provider
      value={{
        account,
        unlocked,
        refresh,
        setHousehold,
        unlock,
        enterChildMode,
        signOut,
        unpair,
      }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export const useAccount = () => {
  const state = useContext(AccountContext);
  if (!state) throw new Error("useAccount outside AccountProvider");
  return state;
};
