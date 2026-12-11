/**
 * The household's children, and who each screen is about. Two different "who"s:
 *
 * - `managed`: the child a grown-up is looking at on the parent screens (their
 *   albums, their time limit). Remembered on this device.
 * - `watching`: the child who is using the device right now, chosen on the child
 *   side when there is more than one. Forgotten whenever the grown-up side opens,
 *   so the next time the device goes back to the child it asks again.
 *
 * Only a backend with `multiChild` can hold several; the others show their one
 * child, and nothing here changes for them.
 */

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import type { ChildEntry } from "../backend/types.ts";
import { deviceStore } from "../device/store";
import { keepChildren, keptChildren } from "./kept.ts";

const managedKey = "littleloop.managed-child";

interface ChildrenState {
  readonly children: ReadonlyArray<ChildEntry>;
  /** The answer is in (even if it is none). Screens that need to know wait for this. */
  readonly loaded: boolean;
  /** More than one child, so the screens offer a choice. */
  readonly several: boolean;
  readonly refresh: () => Promise<void>;
  readonly managed: ChildEntry | null;
  readonly manage: (id: string) => void;
  readonly watching: ChildEntry | null;
  /** `null` goes back to asking who is watching. */
  readonly watch: (id: string | null) => void;
  /**
   * The id that time limits and feeds are kept under: the child's own when the
   * backend holds several, none otherwise (the device's one limit).
   */
  readonly scopeOf: (child: ChildEntry | null) => string | null;
}

const empty: ChildrenState = {
  children: [],
  loaded: false,
  several: false,
  refresh: async () => {},
  managed: null,
  manage: () => {},
  watching: null,
  watch: () => {},
  scopeOf: () => null,
};

const ChildrenContext = createContext<ChildrenState>(empty);

export function ChildrenProvider({ children: screens }: { children: ReactNode }) {
  const backend = useBackend();
  const { account, unlocked } = useAccount();
  const multi = backend.capabilities.multiChild;
  const householdId =
    account.status === "member"
      ? (account.member.householdId ?? null)
      : account.status === "paired"
        ? account.device.householdId
        : null;
  const [list, setList] = useState<ReadonlyArray<ChildEntry>>([]);
  const [loaded, setLoaded] = useState(false);
  const [managedId, setManagedId] = useState<string | null>(null);
  const [watchingId, setWatchingId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!householdId) {
      setList([]);
      setLoaded(account.status !== "loading");
      return;
    }
    const offline = backend.downloads.supported;
    try {
      const next = await backend.household.children(householdId, account.status === "paired");
      setList(next);
      if (offline) void keepChildren(householdId, next);
    } catch {
      // Out of reach: what was last known, from an earlier run too.
      const kept = offline ? await keptChildren(householdId) : null;
      if (kept) setList(kept);
    }
    setLoaded(true);
  }, [backend, householdId, account.status]);

  // The household record changes when the first child is saved during setup (and
  // when the account reloads), so the list is read again then.
  const household = account.status === "member" ? account.household : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `household` is the trigger.
  useEffect(() => {
    void refresh();
  }, [refresh, household]);

  useEffect(() => {
    void deviceStore.get(managedKey).then(
      (stored) => setManagedId(stored),
      () => {},
    );
  }, []);

  // The grown-up side opened: the next child session asks who is watching.
  useEffect(() => {
    if (unlocked) setWatchingId(null);
  }, [unlocked]);

  const manage = useCallback((id: string) => {
    setManagedId(id);
    void deviceStore.set(managedKey, id).catch(() => {});
  }, []);

  const managed = list.find((child) => child.id === managedId) ?? list[0] ?? null;
  const several = multi && list.length > 1;
  const watching = several
    ? (list.find((child) => child.id === watchingId) ?? null)
    : (list[0] ?? null);

  const scopeOf = useCallback(
    (child: ChildEntry | null) => (multi && child ? child.id : null),
    [multi],
  );

  return (
    <ChildrenContext.Provider
      value={{
        children: list,
        loaded,
        several,
        refresh,
        managed,
        manage,
        watching,
        watch: setWatchingId,
        scopeOf,
      }}
    >
      {screens}
    </ChildrenContext.Provider>
  );
}

export const useChildren = () => useContext(ChildrenContext);
