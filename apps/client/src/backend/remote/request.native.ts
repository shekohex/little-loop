import { authClient } from "../auth/client.native";
import { serverOrigin } from "../auth/origin.native";
import { deviceToken } from "../device/credential.native";

/**
 * Native: both credentials live in the keystore, so they are attached by hand.
 * `/api/child` gets the device token and nothing else; the rest gets the
 * parent's session and never the token.
 */
const credentialFor = async (path: string): Promise<Record<string, string>> => {
  if (!path.startsWith("/api/child/")) return { cookie: await authClient.getCookie() };
  const token = deviceToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

export const request = async (path: string, init: RequestInit = {}) =>
  fetch(`${serverOrigin}${path}`, {
    ...init,
    headers: { ...init.headers, ...(await credentialFor(path)) },
    credentials: "omit",
  });
