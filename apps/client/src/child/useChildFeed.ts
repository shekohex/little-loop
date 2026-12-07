/**
 * What may be watched, from `/api/child/feed`. The last answer is kept in
 * memory so a feed opens at once from the picker, and stays usable if the
 * connection drops. It is asked for again whenever a screen is shown, the app
 * comes back to the front or the connection returns, so removed videos stop
 * being offered.
 */
import type { ChildFeed } from "@littleloop/shared";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { useMember } from "../account/Guard.tsx";
import { ApiError, api } from "../api";
import { useForeground, useOnline } from "./device.ts";

let kept: { readonly householdId: string; readonly feed: ChildFeed } | null = null;

export const useChildFeed = () => {
  const householdId = useMember().household?.id ?? "";
  const { refresh: refreshAccount } = useAccount();
  const [feed, setFeed] = useState(() => (kept?.householdId === householdId ? kept.feed : null));
  const [failed, setFailed] = useState(false);
  const online = useOnline();
  const foreground = useForeground();

  const refresh = useCallback(() => {
    api.childFeed().then(
      (next) => {
        kept = { householdId, feed: next };
        setFeed(next);
        setFailed(false);
      },
      (error: unknown) => {
        setFailed(true);
        // Access was withdrawn, which is not a bad connection: keep nothing.
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          kept = null;
          setFeed(null);
          void refreshAccount();
        }
      },
    );
  }, [householdId, refreshAccount]);

  useFocusEffect(refresh);
  const away = useRef(false);
  useEffect(() => {
    if (!online || !foreground) {
      away.current = true;
    } else if (away.current) {
      away.current = false;
      refresh();
    }
  }, [online, foreground, refresh]);

  return { feed, failed, online, refresh };
};
