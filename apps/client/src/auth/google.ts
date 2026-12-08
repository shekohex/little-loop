import { authClient } from "./client";

/**
 * Starts Google sign-in and comes back to `returnTo`. On web the page leaves
 * for Google; Android has its own ways (`google.native.ts`).
 */
export const signInWithGoogle = async (returnTo = "/") => {
  const result = await authClient.signIn.social({
    provider: "google",
    callbackURL: returnTo,
    errorCallbackURL: returnTo,
  });
  return result.error ? ("unreachable" as const) : ("started" as const);
};

/** Web comes back from Google by itself; only Android finishes a sign-in. */
export const finishSignIn = async (_code: string | undefined, _error: string | undefined) => ({
  returnTo: "/",
  problem: null as string | null,
});
