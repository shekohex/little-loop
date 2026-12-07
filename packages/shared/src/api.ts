import { Context, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";
import {
  Album,
  AuditEntry,
  ChildProfile,
  Health,
  Household,
  ListedAdult,
  Member,
} from "./domain.ts";
import { Forbidden, NotFound, Unauthorized } from "./errors.ts";

export class CurrentMember extends Context.Service<CurrentMember, Member>()(
  "littleloop/CurrentMember",
) {}

/** Resolves the Better Auth session cookie into an allowlisted {@link Member}. */
export class Authentication extends HttpApiMiddleware.Service<
  Authentication,
  { provides: CurrentMember }
>()("littleloop/Authentication", {
  error: Unauthorized,
}) {}

export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", { success: Health }),
) {}

export class SessionGroup extends HttpApiGroup.make("session")
  .add(HttpApiEndpoint.get("me", "/api/me", { success: Member }))
  .middleware(Authentication) {}

const householdParams = { householdId: Schema.String };

/** Any household that is not the caller's own answers 404. */
export class HouseholdGroup extends HttpApiGroup.make("household")
  .add(
    // Creates the caller's household, or returns the one they already have.
    HttpApiEndpoint.post("create", "/api/household", { success: Household }),
    HttpApiEndpoint.get("read", "/api/households/:householdId", {
      params: householdParams,
      success: Household,
      error: NotFound,
    }),
    HttpApiEndpoint.put("saveChild", "/api/households/:householdId/child", {
      params: householdParams,
      // `null` skips the step.
      payload: Schema.Struct({ profile: Schema.NullOr(ChildProfile) }),
      success: Household,
      error: NotFound,
    }),
    HttpApiEndpoint.get("albums", "/api/households/:householdId/albums", {
      params: householdParams,
      success: Schema.Array(Album),
      error: NotFound,
    }),
  )
  .middleware(Authentication) {}

/** Server administrators only; everyone else gets 403. */
export class AdminGroup extends HttpApiGroup.make("admin")
  .add(
    HttpApiEndpoint.get("adults", "/api/admin/adults", {
      success: Schema.Array(ListedAdult),
      error: Forbidden,
    }),
    // The latest administrative changes, newest first.
    HttpApiEndpoint.get("audit", "/api/admin/audit", {
      success: Schema.Array(AuditEntry),
      error: Forbidden,
    }),
    // Puts a listed adult in an existing household, e.g. the second parent.
    HttpApiEndpoint.put("assignHousehold", "/api/admin/adults/household", {
      payload: Schema.Struct({
        email: Schema.String,
        householdId: Schema.NullOr(Schema.String),
      }),
      success: ListedAdult,
      error: [Forbidden, NotFound],
    }),
  )
  .middleware(Authentication) {}

export class LittleLoopApi extends HttpApi.make("littleloop")
  .add(SystemGroup)
  .add(SessionGroup)
  .add(HouseholdGroup)
  .add(AdminGroup) {}
