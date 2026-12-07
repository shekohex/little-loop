import { authClient } from "./client";

/**
 * Starts Google sign-in and comes back to `returnTo`. On web the page leaves
 * for Google; on Android this resolves once the app has been returned to.
 */
export const signInWithGoogle = async (returnTo = "/") => {
  const result = await authClient.signIn.social({
    provider: "google",
    callbackURL: returnTo,
    errorCallbackURL: returnTo,
  });
  return result.error ? ("unreachable" as const) : ("started" as const);
};
