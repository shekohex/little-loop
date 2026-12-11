import { Context, Schema } from "effect";
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware } from "effect/http-api";
import {
  AdminHousehold,
  AdminImportDetail,
  AdminImportPage,
  AdminLibrary,
  AdminOverview,
  AdminStorage,
  AdminUser,
  AuditPage,
  CookieSite,
  ImporterSettings,
  OrphanReport,
} from "./admin.ts";
import {
  AlbumAudience,
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  Child,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Device,
  DeviceName,
  type DeviceSession,
  Fingerprint,
  fingerprintsMax,
  Health,
  Household,
  HouseholdEntitlement,
  Import,
  Member,
  NewImport,
  NewUpload,
  Overview,
  PairingCode,
  ServerInfo,
  UiLocale,
  Upload,
  Video,
  VideoDetails,
} from "./domain.ts";
import {
  AdminRefused,
  ConfirmationRequired,
  Conflict,
  Forbidden,
  NoRoom,
  NotFound,
  TooManyImports,
  TooManyUploads,
  Unauthorized,
  UploadRejected,
} from "./errors.ts";
import { AdminSprites, MotionSettingsSchema, SpriteVersion } from "./sprite-schemas.ts";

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

export class CurrentDevice extends Context.Service<CurrentDevice, DeviceSession>()(
  "littleloop/CurrentDevice",
) {}

/**
 * Resolves a device credential: a bearer token, or the cookie only sent under
 * `/api/child`. An adult session is not one, and a device credential is
 * accepted by nothing that uses {@link Authentication}.
 */
export class DeviceAuthentication extends HttpApiMiddleware.Service<
  DeviceAuthentication,
  { provides: CurrentDevice }
>()("littleloop/DeviceAuthentication", {
  error: Unauthorized,
}) {}

/**
 * Who is saying the household is unlocked: a signed-in parent, or a paired child
 * device, where an iPhone-only family buys.
 */
export class CurrentUnlocker extends Context.Service<
  CurrentUnlocker,
  { readonly householdId: string | null; readonly mark: string }
>()("littleloop/CurrentUnlocker") {}

/** A parent's session, or else a device credential. Only for {@link UnlockGroup}. */
export class UnlockAuthentication extends HttpApiMiddleware.Service<
  UnlockAuthentication,
  { provides: CurrentUnlocker }
>()("littleloop/UnlockAuthentication", {
  error: Unauthorized,
}) {}

/** Public. Neither says anything about anyone. */
export class SystemGroup extends HttpApiGroup.make("system").add(
  HttpApiEndpoint.get("health", "/health", { success: Health }),
  HttpApiEndpoint.get("serverInfo", "/api/server-info", { success: ServerInfo }),
) {}

export class SessionGroup extends HttpApiGroup.make("session")
  .add(
    HttpApiEndpoint.get("me", "/api/me", { success: Member }),
    HttpApiEndpoint.put("saveLocale", "/api/me/locale", {
      payload: Schema.Struct({ locale: UiLocale }),
    }),
  )
  .middleware(Authentication) {}

const householdParams = { householdId: Schema.String };
const childParams = { householdId: Schema.String, childId: Schema.String };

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
    // The household's children. Removing one removes their profile and their place
    // in the albums' audiences, never a video or an album.
    HttpApiEndpoint.get("children", "/api/households/:householdId/children", {
      params: householdParams,
      success: Schema.Array(Child),
      error: NotFound,
    }),
    HttpApiEndpoint.post("addChild", "/api/households/:householdId/children", {
      params: householdParams,
      payload: ChildProfile,
      success: Child,
      error: NotFound,
    }),
    HttpApiEndpoint.put("updateChild", "/api/households/:householdId/children/:childId", {
      params: childParams,
      payload: ChildProfile,
      success: Child,
      error: NotFound,
    }),
    HttpApiEndpoint.delete("removeChild", "/api/households/:householdId/children/:childId", {
      params: childParams,
      error: NotFound,
    }),
    HttpApiEndpoint.get("overview", "/api/households/:householdId/overview", {
      params: householdParams,
      success: Overview,
      error: NotFound,
    }),
    // "Motion & celebrations": every device of the household follows it.
    HttpApiEndpoint.get("motion", "/api/households/:householdId/motion", {
      params: householdParams,
      success: MotionSettingsSchema,
      error: NotFound,
    }),
    HttpApiEndpoint.put("saveMotion", "/api/households/:householdId/motion", {
      params: householdParams,
      payload: MotionSettingsSchema,
      success: MotionSettingsSchema,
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
    // Which of these files the library already has.
    HttpApiEndpoint.post("known", "/api/households/:householdId/videos/known", {
      params: householdParams,
      payload: Schema.Struct({
        fingerprints: Schema.Array(Fingerprint).check(Schema.isMaxLength(fingerprintsMax)),
      }),
      success: Schema.Array(Fingerprint),
      error: NotFound,
    }),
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
      error: [NotFound, UploadRejected, NoRoom, TooManyUploads],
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

const importParams = { householdId: Schema.String, importId: Schema.String };
const imports = "/api/households/:householdId/imports" as const;
const oneImport = "/api/households/:householdId/imports/:importId" as const;

/**
 * Links. Adding one only looks at it; `start` is the parent's explicit
 * confirmation that downloads it. The picture is at `/api/media/imports/:id`.
 */
export class ImportGroup extends HttpApiGroup.make("imports")
  .add(
    HttpApiEndpoint.get("list", imports, {
      params: householdParams,
      success: Schema.Array(Import),
      error: NotFound,
    }),
    // The same link again, while it is still going, answers with that import.
    HttpApiEndpoint.post("create", imports, {
      params: householdParams,
      payload: NewImport,
      success: Import,
      error: [NotFound, TooManyImports, NoRoom, TooManyUploads],
    }),
    HttpApiEndpoint.get("read", oneImport, {
      params: importParams,
      success: Import,
      error: NotFound,
    }),
    HttpApiEndpoint.post("start", `${oneImport}/start`, {
      params: importParams,
      success: Import,
      error: [NotFound, Conflict, TooManyImports, NoRoom, TooManyUploads],
    }),
    HttpApiEndpoint.post("retry", `${oneImport}/retry`, {
      params: importParams,
      success: Import,
      error: [NotFound, Conflict, TooManyImports, NoRoom, TooManyUploads],
    }),
    // Stops it and forgets it. A draft it already made stays in the library.
    HttpApiEndpoint.delete("discard", oneImport, { params: importParams, error: NotFound }),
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
    // Which children each limited album is for. Albums not listed are for everyone.
    HttpApiEndpoint.get("audience", "/api/households/:householdId/audience", {
      params: householdParams,
      success: AlbumAudience,
      error: NotFound,
    }),
    // An empty list makes the album visible to every child again.
    HttpApiEndpoint.put("saveAudience", `${album}/audience`, {
      params: albumParams,
      payload: Schema.Struct({ childIds: Schema.Array(Schema.String) }),
      error: NotFound,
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
 * What child mode reads, with a device credential and nothing else. The
 * household comes from the credential. Media is under `/api/child/media`.
 *
 * Three more requests live outside this contract because they set cookies:
 * `POST /api/child/pair`, `GET` and `DELETE /api/child/session`, and
 * `POST /api/households/:householdId/devices/self` for a parent's own device.
 */
export class ChildGroup extends HttpApiGroup.make("child")
  .add(
    // With `child`, only what that child's albums allow.
    HttpApiEndpoint.get("feed", "/api/child/feed", {
      query: { child: Schema.optional(Schema.String) },
      success: ChildFeed,
    }),
    // The household's children, for the device to ask who is watching.
    HttpApiEndpoint.get("children", "/api/child/children", { success: Schema.Array(Child) }),
    HttpApiEndpoint.get("motion", "/api/child/motion", { success: MotionSettingsSchema }),
  )
  .middleware(DeviceAuthentication) {}

/** The store build's unlock, as a yes or a no the household's other devices read. */
export class UnlockGroup extends HttpApiGroup.make("unlock")
  .add(
    HttpApiEndpoint.get("entitlement", "/api/households/:householdId/entitlement", {
      params: householdParams,
      success: HouseholdEntitlement,
      error: NotFound,
    }),
    // Marks or clears the caller's own word that the household is unlocked.
    HttpApiEndpoint.put("saveEntitlement", "/api/households/:householdId/entitlement", {
      params: householdParams,
      payload: Schema.Struct({ unlocked: Schema.Boolean }),
      success: HouseholdEntitlement,
      error: NotFound,
    }),
  )
  .middleware(UnlockAuthentication) {}

const deviceParams = { householdId: Schema.String, deviceId: Schema.String };
const device = "/api/households/:householdId/devices/:deviceId" as const;

/** The parents' control over which devices can watch. */
export class DeviceGroup extends HttpApiGroup.make("devices")
  .add(
    // Replaces any code the household had waiting.
    HttpApiEndpoint.post("pairingCode", "/api/households/:householdId/pairing-codes", {
      params: householdParams,
      success: PairingCode,
      error: NotFound,
    }),
    HttpApiEndpoint.get("list", "/api/households/:householdId/devices", {
      params: householdParams,
      success: Schema.Array(Device),
      error: NotFound,
    }),
    HttpApiEndpoint.patch("rename", device, {
      params: deviceParams,
      payload: Schema.Struct({ name: DeviceName }),
      error: NotFound,
    }),
    // Its next request gets 401. A parent's own device is signed out too.
    HttpApiEndpoint.delete("revoke", device, { params: deviceParams, error: NotFound }),
  )
  .middleware(Authentication) {}

/**
 * A signed-in server administrator, or nothing: no session and device
 * credentials get 401, any other adult 403.
 */
export class AdminAuthentication extends HttpApiMiddleware.Service<
  AdminAuthentication,
  { provides: CurrentMember }
>()("littleloop/AdminAuthentication", {
  error: [Unauthorized, Forbidden],
}) {}

const email = Schema.Struct({ email: Schema.String });
const userAction = { payload: email, success: AdminUser, error: [NotFound, AdminRefused] };
const oneHousehold = "/api/admin/households/:householdId" as const;
const adminImport = "/api/admin/imports/:householdId/:importId" as const;
const householdName = Schema.Struct({ name: Schema.Trim.check(Schema.isMaxLength(60)) });

/**
 * The server dashboard. Every change is written to the audit log. Three kinds of
 * request live outside this contract: the bytes of a video under review
 * (`GET {household}/videos/:videoId/media` and `/thumbnail`), setting a secret
 * (`PUT /api/admin/importer/cookies/:site` and `/proxy`), whose body must never
 * be echoed by a validation error, and a sprite pack's zip
 * (`POST /api/admin/sprites`).
 */
export class AdminGroup extends HttpApiGroup.make("admin")
  .add(
    HttpApiEndpoint.get("overview", "/api/admin/overview", { success: AdminOverview }),

    HttpApiEndpoint.get("users", "/api/admin/users", { success: Schema.Array(AdminUser) }),
    // Approves an exact Google address before its first sign-in. No email is sent.
    HttpApiEndpoint.post("addUser", "/api/admin/users", {
      payload: Schema.Struct({ ...email.fields, householdId: Schema.NullOr(Schema.String) }),
      success: AdminUser,
      error: [NotFound, AdminRefused],
    }),
    // Ends every sign-in at once.
    HttpApiEndpoint.post("suspend", "/api/admin/users/suspend", userAction),
    HttpApiEndpoint.post("reactivate", "/api/admin/users/reactivate", userAction),
    HttpApiEndpoint.post("signOut", "/api/admin/users/sign-out", userAction),
    // Takes the address off the list. Their household and its videos stay.
    HttpApiEndpoint.post("removeUser", "/api/admin/users/remove", {
      payload: email,
      error: [NotFound, AdminRefused],
    }),
    HttpApiEndpoint.put("setAdmin", "/api/admin/users/admin", {
      payload: Schema.Struct({ ...email.fields, admin: Schema.Boolean }),
      success: AdminUser,
      error: [NotFound, AdminRefused],
    }),
    // Puts a listed adult in an existing household, e.g. the second parent.
    HttpApiEndpoint.put("assignHousehold", "/api/admin/users/household", {
      payload: Schema.Struct({ ...email.fields, householdId: Schema.NullOr(Schema.String) }),
      success: AdminUser,
      error: [NotFound, AdminRefused],
    }),

    HttpApiEndpoint.get("households", "/api/admin/households", {
      success: Schema.Array(AdminHousehold),
    }),
    HttpApiEndpoint.post("addHousehold", "/api/admin/households", {
      payload: householdName,
      success: AdminHousehold,
    }),
    HttpApiEndpoint.get("library", oneHousehold, {
      params: householdParams,
      success: AdminLibrary,
      error: NotFound,
    }),
    HttpApiEndpoint.patch("renameHousehold", oneHousehold, {
      params: householdParams,
      payload: householdName,
      success: AdminHousehold,
      error: NotFound,
    }),
    /** `null` goes back to the server's usual quota. */
    HttpApiEndpoint.put("setQuota", `${oneHousehold}/quota`, {
      params: householdParams,
      payload: Schema.Struct({
        bytes: Schema.NullOr(
          Schema.Number.check(
            Schema.isInt(),
            Schema.isGreaterThanOrEqualTo(0),
            Schema.isLessThanOrEqualTo(2 ** 50),
          ),
        ),
      }),
      success: AdminHousehold,
      error: NotFound,
    }),
    HttpApiEndpoint.post("unpublishVideo", `${oneHousehold}/videos/:videoId/unpublish`, {
      params: videoParams,
      success: Video,
      error: [NotFound, AdminRefused],
    }),
    // The same confirmation the parents' delete asks for.
    HttpApiEndpoint.delete("destroyVideo", `${oneHousehold}/videos/:videoId`, {
      params: videoParams,
      query: { confirm: Schema.optional(Schema.String) },
      error: [NotFound, ConfirmationRequired],
    }),
    HttpApiEndpoint.delete("destroyAlbum", `${oneHousehold}/albums/:albumKey`, {
      params: albumParams,
      error: NotFound,
    }),
    HttpApiEndpoint.delete("removeFromAlbum", `${oneHousehold}/albums/:albumKey/videos/:videoId`, {
      params: { ...albumParams, videoId: Schema.String },
      error: NotFound,
    }),

    HttpApiEndpoint.get("imports", "/api/admin/imports", {
      query: {
        state: Schema.optional(Schema.String),
        householdId: Schema.optional(Schema.String),
        before: Schema.optional(Schema.String),
      },
      success: AdminImportPage,
    }),
    HttpApiEndpoint.get("readImport", adminImport, {
      params: importParams,
      success: AdminImportDetail,
      error: NotFound,
    }),
    HttpApiEndpoint.post("retryImport", `${adminImport}/retry`, {
      params: importParams,
      success: AdminImportDetail,
      error: [NotFound, AdminRefused],
    }),
    HttpApiEndpoint.post("cancelImport", `${adminImport}/cancel`, {
      params: importParams,
      success: AdminImportDetail,
      error: [NotFound, AdminRefused],
    }),

    HttpApiEndpoint.get("storage", "/api/admin/storage", { success: AdminStorage }),
    HttpApiEndpoint.get("orphans", "/api/admin/storage/orphans", { success: OrphanReport }),
    // Only keys that are still orphans when asked are removed.
    HttpApiEndpoint.post("removeOrphans", "/api/admin/storage/orphans/remove", {
      payload: Schema.Struct({ keys: Schema.Array(Schema.String) }),
      success: Schema.Struct({ removed: Schema.Number, bytes: Schema.Number }),
    }),

    HttpApiEndpoint.get("importer", "/api/admin/importer", { success: ImporterSettings }),
    HttpApiEndpoint.delete("clearCookies", "/api/admin/importer/cookies/:site", {
      params: { site: CookieSite },
      success: ImporterSettings,
    }),
    HttpApiEndpoint.delete("clearProxy", "/api/admin/importer/proxy", {
      success: ImporterSettings,
    }),
    HttpApiEndpoint.put("setTokenServer", "/api/admin/importer/token-server", {
      payload: Schema.Struct({ enabled: Schema.Boolean }),
      success: ImporterSettings,
    }),

    HttpApiEndpoint.get("sprites", "/api/admin/sprites", { success: AdminSprites }),
    // `slots: null` turns the pack on for every slot it draws.
    HttpApiEndpoint.put("activateSprites", "/api/admin/sprites/active", {
      payload: Schema.Struct({
        packId: Schema.String,
        version: SpriteVersion,
        slots: Schema.NullOr(Schema.Array(Schema.String)),
      }),
      success: AdminSprites,
      error: NotFound,
    }),
    // Back to the art the app ships with.
    HttpApiEndpoint.delete("resetSpriteSlot", "/api/admin/sprites/active/:slot", {
      params: { slot: Schema.String },
      success: AdminSprites,
      error: NotFound,
    }),
    // Refused while any slot shows it.
    HttpApiEndpoint.delete("destroySpritePack", "/api/admin/sprites/packs/:packId/:version", {
      params: { packId: Schema.String, version: Schema.NumberFromString },
      success: AdminSprites,
      error: [NotFound, AdminRefused],
    }),

    HttpApiEndpoint.get("audit", "/api/admin/audit", {
      query: {
        actor: Schema.optional(Schema.String),
        action: Schema.optional(Schema.String),
        q: Schema.optional(Schema.String),
        before: Schema.optional(Schema.String),
      },
      success: AuditPage,
    }),
  )
  .middleware(AdminAuthentication) {}

export class LittleLoopApi extends HttpApi.make("littleloop")
  .add(SystemGroup)
  .add(SessionGroup)
  .add(HouseholdGroup)
  .add(UnlockGroup)
  .add(VideoGroup)
  .add(UploadGroup)
  .add(ImportGroup)
  .add(AlbumGroup)
  .add(ChildGroup)
  .add(DeviceGroup)
  .add(AdminGroup) {}
