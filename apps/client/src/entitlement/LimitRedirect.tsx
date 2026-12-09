/**
 * When anything on this device reaches the free tier's limit while a grown-up is
 * using the parent side, open the unlock screen. A child's feed and a device
 * that is only being managed over the LAN are not the parent side, so they never
 * show it (`unlocked` is false there).
 */
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { useAccount } from "../account/AccountProvider.tsx";
import { onLimitReached } from "./limits.ts";

export function LimitRedirect() {
  const router = useRouter();
  const { unlocked } = useAccount();
  useEffect(
    () =>
      onLimitReached((kind) => {
        if (unlocked) router.push({ pathname: "/unlock-everything", params: { why: kind } });
      }),
    [router, unlocked],
  );
  return null;
}
