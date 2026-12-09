/**
 * Android signs in with Google through Credential Manager: the phone shows its
 * own account sheet, and the server trades the ID token for a session.
 *
 * Google gives a token only to an app whose signing key is registered in the
 * project of the client asked for. A build with a client of its own
 * (`config/google.ts`) asks with that one, which the server has to accept;
 * otherwise it asks with the server's.
 *
 * Where the phone cannot do that (no Play services, or an error from Credential
 * Manager), sign-in happens in the browser and comes back through the App Link
 * `/app/auth` with a one-time code. The code is only worth a session together
 * with a secret made here. A build the client's Google project does not know may
 * be reported as a closed sheet instead, which does nothing.
 *
 * Both ways end on `/app/auth`, which reloads the account and goes back.
 */
import { boundNoncePrefix, boundNonceText } from "@littleloop/shared/google";
import * as Crypto from "expo-crypto";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
} from "react-native-nitro-google-signin";
import { googleAppClientId } from "../../../config/google.ts";
import { checkServer } from "../check.ts";
import { authClient } from "./client.native";
import { serverOrigin } from "./origin.native";

const key = "littleloop.sign-in";

type Pending =
  | { readonly returnTo: string; readonly verifier: string }
  | { readonly returnTo: string; readonly problem: string | null };

const remember = (pending: Pending) => SecureStore.setItemAsync(key, JSON.stringify(pending));

const refusal = (error: { code?: string; message?: string }) =>
  [error.code, error.message].includes("account_not_approved")
    ? "account_not_approved"
    : "sign_in_failed";

/**
 * Ties the token to the address this app is talking to. A server could hand out
 * another server's challenge, but the nonce made here would still name its own.
 */
const boundNonce = async (challenge: string) =>
  boundNoncePrefix +
  (await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    boundNonceText(serverOrigin, challenge),
  ));

/**
 * `null` when this phone cannot do it, so the browser should. `bind` is false
 * for a server that would not understand a bound nonce.
 */
const onDevice = async (bind: boolean) => {
  try {
    const issued = await authClient.$fetch<{ nonce: string; clientId: string }>(
      "/app/google/nonce",
      { method: "POST" },
    );
    if (!issued.data) return null;
    const { nonce: challenge, clientId } = issued.data;
    // Passed on as it is to an older server, so it must not pass for a bound one.
    if (!/^[0-9a-f]{64}$/.test(challenge)) return null;
    const webClientId = googleAppClientId || clientId;
    if (__DEV__) {
      const whose = googleAppClientId ? "the app's" : "the server's";
      console.log(`Google sign-in asks with ${whose} client: ${webClientId}, bound: ${bind}`);
    }
    await GoogleOneTapSignIn.checkPlayServices(false);
    GoogleOneTapSignIn.configure({
      webClientId,
      nonce: bind ? await boundNonce(challenge) : challenge,
    });
    let response = await GoogleOneTapSignIn.createAccount();
    // No account to offer: Google's button flow can add one.
    if (isNoSavedCredentialFoundResponse(response)) {
      response = await GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (isCancelledResponse(response)) return "cancelled" as const;
    if (!isSuccessResponse(response) || !response.data.idToken) return null;
    // The server is sent its challenge back; the nonce is in the token.
    return { token: response.data.idToken, nonce: challenge };
  } catch (error) {
    if (__DEV__)
      console.warn("Google sign-in on the device failed", (error as { code?: string }).code);
    return null;
  }
};

const inBrowser = async (returnTo: string) => {
  const urlSafe = (base64: string) =>
    base64.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  const verifier = urlSafe(btoa(String.fromCharCode(...Crypto.getRandomBytes(32))));
  const challenge = urlSafe(
    await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64,
    }),
  );
  await remember({ returnTo, verifier });
  // In this task, so coming back through the link closes the tab.
  await WebBrowser.openBrowserAsync(`${serverOrigin}/api/auth/app/start?challenge=${challenge}`, {
    createTask: false,
  });
};

export const signInWithGoogle = async (returnTo = "/") => {
  // An error from Google or a browser would say less than the app can.
  const server = await checkServer(serverOrigin);
  if (!server.ok) return "unreachable" as const;
  const { appSignIn } = server;
  if (googleAppClientId) {
    if (appSignIn && !appSignIn.enabled) return "app-refused" as const;
    if (!appSignIn?.googleAudiences.includes(googleAppClientId)) return "server-outdated" as const;
  }
  const credential = await onDevice(appSignIn !== undefined);
  if (credential === null) {
    await inBrowser(returnTo);
  } else if (credential !== "cancelled") {
    const result = await authClient.signIn
      .social({ provider: "google", idToken: credential })
      .catch(() => ({ error: { code: "sign_in_failed" } }));
    // The module keeps a copy of the token and profile; the app has no use for it.
    await GoogleOneTapSignIn.signOut().catch(() => {});
    await remember({ returnTo, problem: result.error ? refusal(result.error) : null });
    router.push("/app/auth");
  }
  return "started" as const;
};

/** What `/app/auth` finds: where to go, and why not signed in if so. */
export const finishSignIn = async (code: string | undefined, error: string | undefined) => {
  const value = await SecureStore.getItemAsync(key);
  // A link nobody here asked for changes nothing.
  if (!value) return { returnTo: "/", problem: null };
  const pending = JSON.parse(value) as Pending;
  await SecureStore.deleteItemAsync(key);
  const { returnTo } = pending;
  if (!("verifier" in pending)) return { returnTo, problem: pending.problem };
  if (!code) return { returnTo, problem: error ?? "sign_in_failed" };
  const result = await authClient
    .$fetch("/app/exchange", { method: "POST", body: { code, verifier: pending.verifier } })
    .catch(() => ({ error: {} }));
  if (!result.error) return { returnTo, problem: null };
  const reason = (result.error as { code?: string }).code;
  return { returnTo, problem: reason ?? "sign_in_failed" };
};
