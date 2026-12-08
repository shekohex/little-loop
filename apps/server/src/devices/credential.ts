/**
 * How a device credential travels. Browsers get a cookie that scripts cannot
 * read and that is only sent under `/api/child`; Android sends a bearer token it
 * keeps in the keystore.
 */
import { deviceTokenPrefix } from "@littleloop/shared/devices";
import type { HttpServerRequest } from "effect/http";

const cookie = "littleloop.device";
/** The longest browsers keep one. Renewed each time the app opens. */
const keepSeconds = 400 * 24 * 60 * 60;

const attributes = (origin: string) =>
  `Path=/api/child; HttpOnly; SameSite=Strict${origin.startsWith("https:") ? "; Secure" : ""}`;

export const deviceCookie = (origin: string, token: string) =>
  `${cookie}=${token}; Max-Age=${keepSeconds}; ${attributes(origin)}`;

export const clearedDeviceCookie = (origin: string) =>
  `${cookie}=; Max-Age=0; ${attributes(origin)}`;

export const readDeviceToken = (request: HttpServerRequest.HttpServerRequest) => {
  const header = request.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : undefined;
  const token = bearer ?? request.cookies[cookie];
  if (!token?.startsWith(deviceTokenPrefix)) return null;
  return { token, from: bearer ? ("header" as const) : ("cookie" as const) };
};
