/**
 * What may be watched, from the backend's child feed. The last answer is kept in
 * memory so a feed opens at once from the picker, and stays usable if the
 * connection drops. It is asked for again whenever a screen is shown, the app
 * comes back to the front or the connection returns, so removed videos stop
 * being offered. Without a connection, Android offers what it has downloaded.
 *
 * Whatever the source, a store build whose household is not unlocked passes it
 * through the free tier (`entitlement/freeFeed.ts`) here and nowhere else.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { useBackend } from "../backend/BackendProvider.tsx";
import { ApiError } from "../backend/errors.ts";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { entitlement, isUnlocked, useEntitlement } from "../entitlement/entitlement.ts";
import { hiddenVideos, limitFeed } from "../entitlement/freeFeed.ts";
import { syncHouseholdUnlock } from "../entitlement/household.ts";
import { useForeground, useOnline } from "./device.ts";
import { dropKeptFeed, keepFeed, keptFeed } from "./keptFeed.ts";

export const useChildFeed = () => {
  const backend = useBackend();
  const { downloads } = backend;
  const { account, refresh: refreshAccount } = useAccount();
  const member = account.status === "member" ? account.member : null;
  const householdId =
    member?.householdId ?? (account.status === "paired" ? account.device.householdId : "");
  // With several children each has their own feed, kept apart.
  const { watching, scopeOf, several } = useChildren();
  const childId = scopeOf(watching);
  const keptAs = childId ? `${householdId}#${childId}` : householdId;
  const [heard, setHeard] = useState(() => keptFeed(keptAs));
  const unlocked = isUnlocked(useEntitlement());
  const [failed, setFailed] = useState(false);
  const online = useOnline();
  const foreground = useForeground();
  useSyncExternalStore(downloads.subscribe, downloads.state);

  // Only what identifies the sign-in, so reloading the account does not ask again.
  const signedInAt = member?.signedInAt ?? null;
  const refresh = useCallback(async () => {
    try {
      if (signedInAt !== null) await backend.devices.ensureOwn({ householdId, signedInAt });
      const [next] = await Promise.all([
        backend.library.childFeed(childId),
        // Self-hosted: has a parent unlocked the household? A child's device asks too.
        syncHouseholdUnlock(backend, householdId),
      ]);
      // With several children a child's feed holds only what their albums allow, so what
      // may stay on the device, and what the free tier chooses from, is the household's.
      const whole =
        childId && several && (downloads.supported || !entitlement.unlocked())
          ? await backend.library.childFeed(null)
          : next;
      keepFeed(keptAs, { feed: next, whole });
      downloads.reconcile(
        householdId,
        next,
        childId ? { childId, everything: whole } : undefined,
        hiddenVideos(whole, entitlement.unlocked()),
      );
      setHeard({ feed: next, whole });
      setFailed(false);
    } catch (error) {
      setFailed(true);
      // Access was withdrawn, which is not a bad connection: keep nothing.
      if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
        dropKeptFeed();
        setHeard(null);
        void refreshAccount();
      }
    }
  }, [backend, downloads, householdId, signedInAt, refreshAccount, childId, keptAs, several]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );
  const away = useRef(false);
  useEffect(() => {
    if (!online || !foreground) {
      away.current = true;
    } else if (away.current) {
      away.current = false;
      void refresh();
    }
  }, [online, foreground, refresh]);

  const saved = !online || failed ? downloads.offlineFeed(householdId, childId) : null;
  // The choice is made from everything last heard of, not only what was downloaded.
  const savedFrom = saved ? (downloads.heard(householdId) ?? saved) : null;
  // The same object until something changes: the player starts over on a new list.
  const feed = useMemo(() => {
    if (saved) return limitFeed(saved, savedFrom ?? saved, unlocked);
    return heard && limitFeed(heard.feed, heard.whole, unlocked);
  }, [saved, savedFrom, heard, unlocked]);

  return {
    householdId,
    feed,
    /** Only downloaded videos are being offered. */
    downloadedOnly: saved !== null,
    failed,
    online,
    refresh,
  };
};
