/**
 * The requests that hand out, describe and drop a device credential. Outside
 * the API contract because they set cookies.
 */
import {
  type IssuedDevice,
  type Member,
  NewDevice,
  NotFound,
  PairingRejected,
  PairRequest,
  TooManyAttempts,
  Unauthorized,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServerRequest, HttpServerResponse } from "effect/http";
import type * as Schema from "effect/Schema";
import { clearedDeviceCookie, deviceCookie, readDeviceToken } from "./credential.ts";
import type * as Devices from "./repository.ts";

type Issued = Effect.Success<ReturnType<typeof Devices.createOwnDevice>>;
type Claimed = Effect.Success<ReturnType<typeof Devices.claimPairingCode>>;
type Found = Effect.Success<ReturnType<typeof Devices.findDevice>>;

export interface DeviceBackend {
  readonly member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>;
  readonly claim: (request: PairRequest, source: string) => Effect.Effect<Claimed>;
  readonly createOwn: (
    headers: Array<[string, string]>,
    householdId: string,
    device: NewDevice,
  ) => Effect.Effect<Issued | null>;
  readonly find: (token: string) => Effect.Effect<Found>;
  readonly forget: (token: string) => Effect.Effect<unknown>;
}

const json = (body: unknown, status = 200, setCookie?: string) =>
  HttpServerResponse.jsonUnsafe(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...(setCookie ? { "Set-Cookie": setCookie } : {}),
    },
  });

const empty = (status: number, headers: Record<string, string> = {}) =>
  HttpServerResponse.empty({ status, headers: { "Cache-Control": "no-store", ...headers } });

/**
 * Who the limit counts against: the address Cloudflare saw, or for IPv6 its
 * /64, which one household or one attacker holds whole.
 */
const sourceOf = (address: string | undefined) => {
  if (!address) return "direct";
  if (!address.includes(":")) return address;
  const [head = "", tail] = address.split("::");
  const front = head.split(":").filter(Boolean);
  const back = tail?.split(":").filter(Boolean) ?? [];
  const zeros = Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0");
  return [...front, ...zeros, ...back].slice(0, 4).join(":");
};

export const makeDeviceRoutes = (origin: string, backend: DeviceBackend) => {
  const issued = (result: Issued, delivery: NewDevice["credential"]) => {
    const body: IssuedDevice = {
      session: result.session,
      token: delivery === "token" ? result.token : null,
    };
    return json(body, 200, delivery === "cookie" ? deviceCookie(origin, result.token) : undefined);
  };

  const body = <A>(schema: Schema.ConstraintDecoder<A, never>) =>
    HttpServerRequest.schemaBodyJson(schema).pipe(Effect.catch(() => Effect.succeed(null)));

  /** Public: the code is the proof. */
  const pair = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const input = yield* body(PairRequest);
    if (!input) return empty(400);
    const source = sourceOf(request.headers["cf-connecting-ip"]);
    const previous = readDeviceToken(request);
    const result = yield* backend.claim(input, source);
    if (result === "limited") return json(new TooManyAttempts(), 429);
    if (result === "rejected") return json(new PairingRejected(), 404);
    // Pairing again replaces what this device had.
    if (previous) yield* backend.forget(previous.token);
    return issued(result, input.credential);
  });

  const session = Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const credential = readDeviceToken(request);
    if (request.method === "DELETE") {
      // A device may give up its own access, and nothing else.
      if (credential) yield* backend.forget(credential.token);
      return empty(204, { "Set-Cookie": clearedDeviceCookie(origin) });
    }
    if (request.method !== "GET") return empty(405, { Allow: "GET, DELETE" });
    const found = credential ? yield* backend.find(credential.token) : null;
    if (!found) return json(new Unauthorized(), 401);
    return json(
      found,
      200,
      credential?.from === "cookie" ? deviceCookie(origin, credential.token) : undefined,
    );
  });

  /** A parent's own device, about to show child mode. */
  const own = (householdId: string) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const caller = yield* backend.member;
      if (!caller) return json(new Unauthorized(), 401);
      if (caller.householdId !== householdId) return json(new NotFound(), 404);
      const input = yield* body(NewDevice);
      if (!input) return empty(400);
      const headers = Object.entries(request.headers) as Array<[string, string]>;
      const result = yield* backend.createOwn(headers, householdId, input);
      return result ? issued(result, input.credential) : json(new Unauthorized(), 401);
    });

  /** `null` when the path is not one of these. */
  return (url: URL) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const { method } = request;
      if (url.pathname === "/api/child/pair") {
        return method === "POST" ? yield* pair : empty(405, { Allow: "POST" });
      }
      if (url.pathname === "/api/child/session") return yield* session;
      const [, householdId] =
        /^\/api\/households\/([\w-]+)\/devices\/self$/.exec(url.pathname) ?? [];
      if (householdId && method === "POST") return yield* own(householdId);
      return null;
    });
};
