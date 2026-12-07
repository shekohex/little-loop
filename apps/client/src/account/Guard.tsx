/**
 * The session gate. Every screen that needs more than a visitor is wrapped in
 * one of these, so a typed URL or the back button lands where it should.
 * The server checks the same things again on every request.
 */
import { Redirect } from "expo-router";
import type { ReactNode } from "react";
import { Loading, NotAllowed, Unreachable } from "../components/Status.tsx";
import { type Account, useAccount } from "./AccountProvider.tsx";

type Member = Extract<Account, { status: "member" }>;

/** Where this person belongs right now. */
export const homeFor = (account: Account) => {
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
 * - `pin`: step 3
 * - `onboarded`: child mode and the PIN screens
 * - `parent`: parent screens, behind the PIN
 * - `admin`: server administrators, behind the PIN where this device has one.
 *   Anyone else who is signed in is told they are not allowed.
 */
export type Area = "household" | "child" | "pin" | "onboarded" | "parent" | "admin";

/** `denied` is an answer of its own, not a place to be sent. */
const redirectFor = (area: Area, account: Account, unlocked: boolean) => {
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
    case "parent":
      if (!onboarded(account)) return home;
      return unlocked ? null : "/unlock";
    case "admin":
      if (!account.member.isServerAdmin) return "denied";
      // Unlock comes back here; a typed address always starts locked.
      return onboarded(account) && !unlocked ? "/unlock?next=/admin" : null;
  }
};

export function Guard({ area, children }: { area: Area; children: ReactNode }) {
  const { account, unlocked, refresh } = useAccount();
  if (account.status === "loading") return <Loading />;
  if (account.status === "unreachable") return <Unreachable onRetry={refresh} />;
  const target = redirectFor(area, account, unlocked);
  if (target === "denied") return <NotAllowed />;
  return target ? <Redirect href={target} /> : children;
}

/** For screens inside a guard, which only renders them for a member. */
export const useMember = () => {
  const { account } = useAccount();
  if (account.status !== "member") throw new Error("useMember outside a Guard");
  return account;
};
