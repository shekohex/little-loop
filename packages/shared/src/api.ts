import { Context, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";
import {
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  AuditEntry,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Health,
  Household,
  ListedAdult,
  Member,
  NewUpload,
  Overview,
  ServerInfo,
  Upload,
  Video,
  VideoDetails,
} from "./domain.ts";
import {
  ConfirmationRequired,
  Conflict,
  Forbidden,
  NotFound,
  Unauthorized,
  UploadRejected,
} from "./errors.ts";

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

/** Public. Neither says anything about anyone. */
export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", { success: Health }),
  HttpApiEndpoint.get("serverInfo", "/api/server-info", { success: ServerInfo }),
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
    HttpApiEndpoint.get("overview", "/api/households/:householdId/overview", {
      params: householdParams,
      success: Overview,
      error: NotFound,
    }),
  )
  .middleware(Authentication) {}

const videoParams = { householdId: Schema.String, videoId: Schema.String };
const video = "/api/households/:householdId/videos/:videoId" as const;

/**
 * The parent's library. Publishing, hiding, removing from an album and
 * deleting from the server are four different requests on purpose.
 */
export class VideoGroup extends HttpApiGroup.make("videos")
  .add(
    HttpApiEndpoint.get("list", "/api/households/:householdId/videos", {
      params: householdParams,
      success: Schema.Array(Video),
      error: NotFound,
    }),
    HttpApiEndpoint.get("read", video, { params: videoParams, success: Video, error: NotFound }),
    HttpApiEndpoint.patch("update", video, {
      params: videoParams,
      payload: VideoDetails,
      success: Video,
      error: NotFound,
    }),
    HttpApiEndpoint.post("publish", `${video}/publish`, {
      params: videoParams,
      payload: Schema.Struct({
        albumKeys: Schema.Array(Schema.String),
        // Said again at publish time, so the parent checks it.
        contentLanguage: ContentLanguage,
      }),
      success: Video,
      error: [NotFound, Conflict],
    }),
    // Back to a private draft.
    HttpApiEndpoint.post("unpublish", `${video}/unpublish`, {
      params: videoParams,
      success: Video,
      error: [NotFound, Conflict],
    }),
    // Out of the child's feed, but still approved.
    HttpApiEndpoint.post("hide", `${video}/hide`, {
      params: videoParams,
      success: Video,
      error: [NotFound, Conflict],
    }),
    // Deletes the media bytes. Without `confirm=permanent` nothing happens.
    HttpApiEndpoint.delete("destroy", video, {
      params: videoParams,
      query: { confirm: Schema.optional(Schema.String) },
      error: [NotFound, ConfirmationRequired],
    }),
  )
  .middleware(Authentication) {}

const uploadParams = { householdId: Schema.String, videoId: Schema.String };
const upload = "/api/households/:householdId/uploads/:videoId" as const;

/**
 * Chunked upload. Parts go to `PUT {upload}/parts/{number}` as raw bytes,
 * outside this contract.
 */
export class UploadGroup extends HttpApiGroup.make("uploads")
  .add(
    HttpApiEndpoint.post("start", "/api/households/:householdId/uploads", {
      params: householdParams,
      payload: NewUpload,
      success: Upload,
      error: [NotFound, UploadRejected],
    }),
    HttpApiEndpoint.get("status", upload, {
      params: uploadParams,
      success: Upload,
      error: NotFound,
    }),
    HttpApiEndpoint.post("complete", `${upload}/complete`, {
      params: uploadParams,
      success: Video,
      error: [NotFound, Conflict, UploadRejected],
    }),
    HttpApiEndpoint.delete("cancel", upload, { params: uploadParams, error: NotFound }),
  )
  .middleware(Authentication) {}

const albumParams = { householdId: Schema.String, albumKey: Schema.String };
const album = "/api/households/:householdId/albums/:albumKey" as const;

export class AlbumGroup extends HttpApiGroup.make("albums")
  .add(
    HttpApiEndpoint.get("list", "/api/households/:householdId/albums", {
      params: householdParams,
      success: Schema.Array(AlbumSummary),
      error: NotFound,
    }),
    HttpApiEndpoint.post("create", "/api/households/:householdId/albums", {
      params: householdParams,
      payload: AlbumInput,
      success: AlbumSummary,
      error: [NotFound, Conflict],
    }),
    HttpApiEndpoint.get("read", album, {
      params: albumParams,
      success: AlbumDetail,
      error: NotFound,
    }),
    HttpApiEndpoint.put("update", album, {
      params: albumParams,
      payload: AlbumInput,
      success: AlbumSummary,
      error: [NotFound, Conflict],
    }),
    // Removes the album and what was listed in it. Never a video or its bytes.
    HttpApiEndpoint.delete("destroy", album, { params: albumParams, error: NotFound }),
    // The album's videos in their new order: all of them, each once.
    HttpApiEndpoint.put("reorder", `${album}/order`, {
      params: albumParams,
      payload: Schema.Struct({ videoIds: Schema.Array(Schema.String) }),
      success: AlbumDetail,
      error: [NotFound, Conflict],
    }),
    // Takes the video out of this album only. The video itself is untouched.
    HttpApiEndpoint.delete("removeVideo", `${album}/videos/:videoId`, {
      params: { ...albumParams, videoId: Schema.String },
      success: AlbumDetail,
      error: NotFound,
    }),
  )
  .middleware(Authentication) {}

/**
 * What child mode reads. The household comes from the credential, so a paired
 * child device (not built yet) needs only these and `/api/child/media`.
 */
export class ChildGroup extends HttpApiGroup.make("child")
  .add(
    HttpApiEndpoint.get("feed", "/api/child/feed", {
      success: ChildFeed,
      error: Forbidden,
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
  .add(VideoGroup)
  .add(UploadGroup)
  .add(AlbumGroup)
  .add(ChildGroup)
  .add(AdminGroup) {}
