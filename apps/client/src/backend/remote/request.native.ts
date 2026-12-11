import { authClient } from "./auth/client.native";
import { serverOrigin } from "./auth/origin.native";
import { deviceToken } from "./credential.native";

const unlockPath = /^\/api\/households\/[^/]+\/entitlement$/;

/**
 * Native: both credentials live in the keystore, so they are attached by hand.
 * `/api/child` gets the device token and nothing else; the rest gets the
 * parent's session and never the token, with one exception: a paired child's
 * device has no session and still reads and marks the household's unlock.
 */
const credentialFor = async (path: string): Promise<Record<string, string>> => {
  const token = deviceToken();
  const device: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (path.startsWith("/api/child/")) return device;
  const session = { cookie: await authClient.getCookie() };
  // The server takes the session where there is one.
  return unlockPath.test(path) ? { ...device, ...session } : session;
};

export const request = async (path: string, init: RequestInit = {}) =>
  fetch(`${serverOrigin}${path}`, {
    ...init,
    headers: { ...init.headers, ...(await credentialFor(path)) },
    credentials: "omit",
  });
