import {
  Authentication,
  CurrentMember,
  Forbidden,
  type LibrarySummary,
  LittleLoopApi,
  type Member,
  Unauthorized,
} from "@littleloop/shared";
import * as Effect from "effect/Effect";
import { HttpServer, type HttpServerRequest } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";
import * as Layer from "effect/Layer";

/** What the API needs from the Durable Objects. */
export interface ApiBackend {
  readonly member: Effect.Effect<Member | null, never, HttpServerRequest.HttpServerRequest>;
  readonly ready: Effect.Effect<unknown>;
  readonly summary: (householdId: string) => Effect.Effect<LibrarySummary>;
  readonly rename: (householdId: string, name: string) => Effect.Effect<LibrarySummary>;
}

/** The member's own household; the only library they may ever address. */
const ownHousehold = Effect.gen(function* () {
  const { householdId } = yield* CurrentMember;
  if (!householdId) return yield* new Forbidden();
  return householdId;
});

export const apiLayer = (backend: ApiBackend) => {
  const authentication = Layer.succeed(Authentication)((httpEffect) =>
    Effect.gen(function* () {
      const member = yield* backend.member;
      if (!member) return yield* new Unauthorized();
      return yield* Effect.provideService(httpEffect, CurrentMember, member);
    }),
  );

  const system = HttpApiBuilder.group(LittleLoopApi, "system", (handlers) =>
    handlers.handle("health", () => Effect.as(backend.ready, { status: "ok" as const })),
  );

  const session = HttpApiBuilder.group(LittleLoopApi, "session", (handlers) =>
    handlers.handle("me", () => CurrentMember),
  );

  const library = HttpApiBuilder.group(LittleLoopApi, "library", (handlers) =>
    handlers
      .handle("summary", () => Effect.flatMap(ownHousehold, backend.summary))
      .handle("rename", ({ payload }) =>
        Effect.flatMap(ownHousehold, (householdId) => backend.rename(householdId, payload.name)),
      ),
  );

  return HttpApiBuilder.layer(LittleLoopApi).pipe(
    Layer.provide([system, session, library]),
    Layer.provide(authentication),
    Layer.provide(HttpServer.layerServices),
  );
};
