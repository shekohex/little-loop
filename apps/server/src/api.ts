import {
  type Album,
  type AuditEntry,
  Authentication,
  type ChildProfile,
  CurrentMember,
  Forbidden,
  type Household,
  type ListedAdult,
  LittleLoopApi,
  type Member,
  NotFound,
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
  readonly createHousehold: (email: string) => Effect.Effect<string>;
  readonly household: (householdId: string) => Effect.Effect<Household>;
  readonly saveChild: (
    householdId: string,
    profile: ChildProfile | null,
  ) => Effect.Effect<Household>;
  readonly albums: (householdId: string) => Effect.Effect<ReadonlyArray<Album>>;
  readonly adults: Effect.Effect<ReadonlyArray<ListedAdult>>;
  readonly audit: Effect.Effect<ReadonlyArray<AuditEntry>>;
  readonly assignHousehold: (
    actorEmail: string,
    email: string,
    householdId: string | null,
  ) => Effect.Effect<ListedAdult | null>;
}

/**
 * The only way a household id from a request becomes usable: it has to be the
 * caller's own. Anyone else's looks exactly like one that does not exist, and
 * being a server administrator changes nothing here.
 */
const ownHousehold = (householdId: string) =>
  Effect.gen(function* () {
    const member = yield* CurrentMember;
    if (member.householdId !== householdId) return yield* new NotFound();
    return householdId;
  });

const serverAdmin = Effect.gen(function* () {
  const member = yield* CurrentMember;
  if (!member.isServerAdmin) return yield* new Forbidden();
  return member;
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

  const household = HttpApiBuilder.group(LittleLoopApi, "household", (handlers) =>
    handlers
      .handle("create", () =>
        Effect.flatMap(CurrentMember, (member) =>
          Effect.flatMap(backend.createHousehold(member.email), backend.household),
        ),
      )
      .handle("read", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), backend.household),
      )
      .handle("saveChild", ({ params, payload }) =>
        Effect.flatMap(ownHousehold(params.householdId), (id) =>
          backend.saveChild(id, payload.profile),
        ),
      )
      .handle("albums", ({ params }) =>
        Effect.flatMap(ownHousehold(params.householdId), backend.albums),
      ),
  );

  const admin = HttpApiBuilder.group(LittleLoopApi, "admin", (handlers) =>
    handlers
      .handle("adults", () => Effect.andThen(serverAdmin, backend.adults))
      .handle("audit", () => Effect.andThen(serverAdmin, backend.audit))
      .handle("assignHousehold", ({ payload }) =>
        Effect.gen(function* () {
          const actor = yield* serverAdmin;
          const adult = yield* backend.assignHousehold(
            actor.email,
            payload.email,
            payload.householdId,
          );
          if (!adult) return yield* new NotFound();
          return adult;
        }),
      ),
  );

  return HttpApiBuilder.layer(LittleLoopApi).pipe(
    Layer.provide([system, session, household, admin]),
    Layer.provide(authentication),
    Layer.provide(HttpServer.layerServices),
  );
};
