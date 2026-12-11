/**
 * Web and the Home Screen app: whether the server now has a newer build than the
 * one running. Nothing of the app is cached, so a reload is all it takes; the
 * Home Screen app can sit in memory for days without one.
 *
 * The page the server serves names the build's scripts, whose names change with
 * their contents. The service worker cannot say this: it takes over at once, so
 * there is never a waiting one, and it also changes under a page that has just
 * loaded the new build.
 */
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useForeground } from "../child/device.ts";
import type { NewVersion } from "./types.ts";

const script = /<script[^>]*\ssrc="(\/_expo\/static\/js\/[^"]+)"/g;

const newerBuild = async () => {
  const running = [...document.scripts].map((tag) => tag.getAttribute("src"));
  const response = await fetch("/", { cache: "no-store" });
  if (!response.ok) return false;
  // Anything else answering for the server names no script of ours.
  return [...(await response.text()).matchAll(script)].some(
    ([, src]) => src !== undefined && !running.includes(src),
  );
};

/** Once there is one, there is: kept across screens. */
let found = false;

export function useNewVersion(): NewVersion {
  const [ready, setReady] = useState(found);
  const foreground = useForeground();

  useFocusEffect(
    useCallback(() => {
      // Metro serves its own bundle, which is never the one the page names.
      if (__DEV__ || !foreground) return;
      if (found) return setReady(true);
      let here = true;
      newerBuild().then(
        (newer) => {
          found ||= newer;
          if (here && newer) setReady(true);
        },
        // Offline: looked at again the next time.
        () => {},
      );
      return () => {
        here = false;
      };
    }, [foreground]),
  );

  return { ready, apply: () => location.reload() };
}
