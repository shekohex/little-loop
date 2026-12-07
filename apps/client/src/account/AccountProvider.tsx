/**
 * Who is using this device: the session, their household, whether this device
 * has a PIN, and whether parent controls are unlocked right now.
 */
import type { Household, Member } from "@littleloop/shared";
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
import { deviceStore } from "../device/store";
import { clearPin, hasPin } from "../pin/pin.ts";
import { cancelPinReset, finishPinReset } from "../pin/reset.ts";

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
    };

const load = async (): Promise<Account> => {
  const member = await api.me();
  if (!member) {
    const session = await authClient.getSession();
    if (session.error) return { status: "unreachable" };
    return session.data
      ? { status: "notApproved", email: session.data.user.email }
      : { status: "signedOut" };
  }
  await finishPinReset(member);
  return {
    status: "member",
    member,
    household: member.householdId ? await api.household(member.householdId) : null,
    hasPin: await hasPin(member.userId),
    mode: (await deviceStore.get(modeKey)) === "child" ? "child" : "parent",
  };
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
  readonly signOut: () => Promise<void>;
}

const AccountContext = createContext<AccountState | null>(null);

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

  const setHousehold = useCallback((household: Household) => {
    setAccount((current) =>
      current.status === "member"
        ? {
            ...current,
            member: { ...current.member, householdId: household.id },
            household,
          }
        : current,
    );
  }, []);

  const setMode = useCallback(async (mode: Mode) => {
    setAccount((current) => (current.status === "member" ? { ...current, mode } : current));
    await deviceStore.set(modeKey, mode);
  }, []);

  const unlock = useCallback(async () => {
    setUnlocked(true);
    setAccount((current) => (current.status === "member" ? { ...current, hasPin: true } : current));
    await setMode("parent");
  }, [setMode]);

  const enterChildMode = useCallback(async () => {
    setUnlocked(false);
    await setMode("child");
  }, [setMode]);

  const userId = account.status === "member" ? account.member.userId : null;
  const signOut = useCallback(async () => {
    await authClient.signOut();
    if (userId) await clearPin(userId);
    await cancelPinReset();
    await deviceStore.remove(modeKey);
    setUnlocked(false);
    await refresh();
  }, [refresh, userId]);

  return (
    <AccountContext.Provider
      value={{ account, unlocked, refresh, setHousehold, unlock, enterChildMode, signOut }}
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
