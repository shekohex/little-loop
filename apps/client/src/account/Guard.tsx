/**
 * The session gate. Every screen that needs more than a visitor is wrapped in
 * one of these, so a typed URL or the back button lands where it should.
 * The server checks the same things again on every request.
 */
import { Redirect, usePathname } from "expo-router";
import type { ReactNode } from "react";
import { useCapabilities } from "../backend/BackendProvider.tsx";
import { Loading, NotAllowed, Unreachable } from "../components/Status.tsx";
import { pairingGraceSeconds } from "../pin/owner.ts";
import { type Account, useAccount } from "./AccountProvider.tsx";

type Member = Extract<Account, { status: "member" }>;
type Paired = Extract<Account, { status: "paired" }>;

/** A child device may choose its PIN only soon after the pairing code. */
export const mayChoosePin = (account: Paired) =>
  !account.offline && account.device.pairedSecondsAgo < pairingGraceSeconds;

/** Where this person belongs right now. */
export const homeFor = (account: Account) => {
  if (account.status === "paired") {
    return !account.hasPin && mayChoosePin(account) ? "/setup/pin" : "/albums";
  }
  if (account.status !== "member") return "/";
  if (!account.household) return "/setup/household";
  if (!account.household.childSetupDone) return "/setup/child";
  if (!account.hasPin) return "/setup/pin";
  return account.mode === "child" ? "/albums" : "/parent";
};

const onboarded = (account: Member) => account.household?.childSetupDone === true && account.hasPin;

/**
 * - `household`: step 1 of setup
 * - `child`: step 2
 * - `pin`: step 3, and the PIN of a newly paired device
 * - `onboarded`: child mode and the PIN screens, for parents and child devices
 * - `settings`: this device's settings, behind the PIN
 * - `parent`: the household's library and devices, for adults behind the PIN
 * - `admin`: server administrators, behind the PIN where this device has one.
 *   Anyone else who is signed in is told they are not allowed.
 */
export type Area = "household" | "child" | "pin" | "onboarded" | "settings" | "parent" | "admin";

const forPaired = (area: Area, account: Paired, unlocked: boolean) => {
  switch (area) {
    case "pin":
      // Just chosen: on to this device's settings.
      return account.hasPin ? (unlocked ? "/settings" : "/albums") : null;
    case "onboarded":
      return null;
    case "settings":
      return account.hasPin && unlocked ? null : "/unlock";
    default:
      return "/";
  }
};

/** `denied` is an answer of its own, not a place to be sent. */
const redirectFor = (area: Area, account: Account, unlocked: boolean, path: string) => {
  if (account.status === "paired") return forPaired(area, account, unlocked);
  if (account.status !== "member") return "/";
  const home = homeFor(account);
  switch (area) {
    case "household":
      return account.household ? home : null;
    case "child":
      return account.household && !account.household.childSetupDone ? null : home;
    case "pin":
      return account.household?.childSetupDone && !account.hasPin ? null : home;
    case "onboarded":
      return onboarded(account) ? null : home;
    case "settings":
    case "parent":
      if (!onboarded(account)) return home;
      return unlocked ? null : "/unlock";
    case "admin":
      if (!account.member.isServerAdmin) return "denied";
      // Unlock comes back here; a typed address always starts locked.
      return onboarded(account) && !unlocked ? (`/unlock?next=${path}` as const) : null;
  }
};

export function Guard({ area, children }: { area: Area; children: ReactNode }) {
  const { account, unlocked, refresh } = useAccount();
  const path = usePathname();
  const capabilities = useCapabilities();
  if (account.status === "loading") return <Loading />;
  if (account.status === "unreachable") return <Unreachable onRetry={refresh} leave />;
  // A backend without an admin dashboard has nothing to show anyone here.
  if (area === "admin" && !capabilities.admin) return <NotAllowed />;
  const target = redirectFor(area, account, unlocked, path);
  if (target === "denied") return <NotAllowed />;
  return target ? <Redirect href={target} /> : children;
}

/** For screens inside a guard that only lets adults through. */
export const useMember = () => {
  const { account } = useAccount();
  if (account.status !== "member") throw new Error("useMember outside a Guard");
  return account;
};
