import { authClient } from "../auth/client.native";
import { serverOrigin } from "../auth/origin.native";

/** Native: the session cookie lives in the keystore, so it is attached by hand. */
export const request = async (path: string, init: RequestInit = {}) =>
  fetch(`${serverOrigin}${path}`, {
    ...init,
    headers: { ...init.headers, cookie: await authClient.getCookie() },
    credentials: "omit",
  });
