import { Context, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";
import { Health, HouseholdName, LibrarySummary, Member } from "./domain.ts";
import { Forbidden, Unauthorized } from "./errors.ts";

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

export class LibraryGroup extends HttpApiGroup.make("library")
  .add(
    HttpApiEndpoint.get("summary", "/api/library", {
      success: LibrarySummary,
      error: Forbidden,
    }),
    HttpApiEndpoint.patch("rename", "/api/library", {
      payload: Schema.Struct({ name: HouseholdName }),
      success: LibrarySummary,
      error: Forbidden,
    }),
  )
  .middleware(Authentication) {}

export class LittleLoopApi extends HttpApi.make("littleloop")
  .add(SystemGroup)
  .add(SessionGroup)
  .add(LibraryGroup) {}
