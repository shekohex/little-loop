import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../backend/errors.ts";

/**
 * Something from the server, asked for again each time the screen is shown, and
 * every `every(data)` milliseconds while that gives a number.
 */
export const useLoad = <T>(load: () => Promise<T>, every?: (data: T) => number | null) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<"missing" | "unreachable" | null>(null);
  const [focused, setFocused] = useState(false);
  const latest = useRef(load);
  latest.current = load;

  const reload = useCallback(async () => {
    try {
      setData(await latest.current());
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.status === 404 ? "missing" : "unreachable");
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void reload();
      return () => setFocused(false);
    }, [reload]),
  );

  const wait = data === null || !every ? null : every(data);
  useEffect(() => {
    if (!focused || wait === null) return;
    const timer = setInterval(() => void reload(), wait);
    return () => clearInterval(timer);
  }, [focused, wait, reload]);

  return { data, error, reload, setData };
};

/** Back, or somewhere sensible when the screen was opened by its address. */
export const useBack = (
  fallback: "/parent" | "/library" | "/collections" | "/settings" | "/imports",
) => {
  const router = useRouter();
  return useCallback(
    () => (router.canGoBack() ? router.back() : router.replace(fallback)),
    [router, fallback],
  );
};
