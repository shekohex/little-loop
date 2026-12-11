/**
 * What the app needs from wherever its library lives. Screens and hooks only
 * ever talk to a `Backend`; which one is active is decided once, by the mode.
 *
 * - `self-hosted`: the Effect server, over HTTP (`remote/`).
 * - `local`: an on-device library (`local/`): SQLite and app-private files, no account.
 * - `cloud`: the same server, run by us (reserved).
 *
 * Every domain is always present. What a backend cannot provide is listed in
 * `capabilities`, and the UI hides those features by reading it, never by
 * asking which mode is active.
 */
// Types only: the schemas stay out of the bundle.
import type {
  AdminHousehold,
  AdminImportDetail,
  AdminImportPage,
  AdminLibrary,
  AdminOverview,
  AdminSprites,
  AdminStorage,
  AdminUser,
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  AuditPage,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Device,
  DeviceSession,
  Household,
  HouseholdEntitlement,
  Import,
  ImporterSettings,
  Member,
  NewUpload,
  OrphanReport,
  Overview,
  PairingCode,
  ServerInfo,
  Upload,
  Video,
  VideoDetails,
} from "@littleloop/shared";
import type { DevicePlatform } from "@littleloop/shared/devices";
import type { Locale } from "@littleloop/shared/locale";
import type { MotionSettings, SpriteManifest } from "@littleloop/shared/sprites";
import type { Allowance } from "../viewing/allowance.ts";
import type { VideoEnd } from "../viewing/videoEnd.ts";
import type { Downloads } from "./downloads.ts";

export type { DownloadState, Downloads } from "./downloads.ts";
export type { Refusal } from "./errors.ts";

/**
 * `lan` is a grown-up's phone managing a child's device (which runs `local`)
 * over the home network. `cloud` is reserved: nothing implements it yet.
 */
export type BackendMode = "self-hosted" | "local" | "lan" | "cloud";

export const backendModes: ReadonlyArray<BackendMode> = ["self-hosted", "local", "lan", "cloud"];

/** Binary content, as a screen holds it before it is sent. */
export type Bytes = Blob | Uint8Array<ArrayBuffer>;

export interface BackendCapabilities {
  /** Data and media come over a network, so "no connection" is a state the screens must show. */
  readonly needsNetwork: boolean;
  /** Videos can be imported from a link (YouTube, Instagram, Facebook). Needs a server. */
  readonly importer: boolean;
  /** The server administration dashboard, `/admin`. */
  readonly admin: boolean;
  /** Grown-ups sign in with an account (Google). Without it the device's owner is the grown-up. */
  readonly accounts: boolean;
  /** Other grown-ups can have their own sign-in and share one household. */
  readonly multiParent: boolean;
  /** Child devices are paired with a short code or link, listed, renamed and revoked. */
  readonly linkPairing: boolean;
  /** An interrupted upload continues from the parts the backend already has. */
  readonly serverUploadResume: boolean;
  /** Media comes over a network, so a device can keep offline copies of it. */
  readonly offlineCopies: boolean;
  /** The library lives on this device: a picked file is copied in, not uploaded (`addFromDevice`). */
  readonly deviceLibrary: boolean;
  /** The address of the server can be changed (Android; the web app stays with its server). */
  readonly customServer: boolean;
  /** Animation packs are managed on, and fetched from, the backend. Otherwise only the bundled pack is used. */
  readonly remoteSprites: boolean;
  /** This phone manages one or more child devices over the home network (`lan`). */
  readonly lanRemote: boolean;
  /** This device can let a paired grown-up's phone manage it over the home network. */
  readonly lanHost: boolean;
  /** The child feed can be played on this device (not on a phone that only manages another). */
  readonly childMode: boolean;
  /** Videos are handed to the backend, which keeps them, sends them when it can and resumes them (`library.queue`). */
  readonly queuedUploads: boolean;
  /**
   * A household can hold several child profiles, each with its own albums and time
   * limit (`household.children`, `library.albumAudience`, per-child `settings.viewing`).
   * Without it the household has the one child its contract has always had.
   */
  readonly multiChild: boolean;
}

/** One child profile of a household. `id` is stable; the name is optional by design. */
export interface ChildEntry {
  readonly id: string;
  readonly name: string | null;
  readonly avatar: ChildProfile["avatar"];
}

export interface MediaSource {
  readonly uri: string;
  readonly headers?: Record<string, string>;
}

/** Signing in and out of the backend, and who is signed in. */
export interface SessionApi {
  /** `null` without a session, or when the account is not on the allowlist. */
  readonly me: () => Promise<Member | null>;
  /** The email of the signed-in account, even if it is not allowed in. `null` if there is none. Rejects if the backend did not answer. */
  readonly accountEmail: () => Promise<string | null>;
  readonly signInWithGoogle: (returnTo?: string) => Promise<SignInStart>;
  /** What `/app/auth` finds: where to go, and why not signed in if so. */
  readonly finishSignIn: (
    code: string | undefined,
    error: string | undefined,
  ) => Promise<{ returnTo: string; problem: string | null }>;
  /** False if the backend could not be told, in which case nothing changed. */
  readonly signOut: () => Promise<boolean>;
}

/** The server will not take a Google sign-in from this build of the app. */
export type SignInRefusal = "server-outdated" | "app-refused";

export type SignInStart = "started" | "unreachable" | SignInRefusal;

/** A file on this device, as a picker handed it over. */
export interface DeviceFile {
  readonly uri: string;
  readonly name: string;
  readonly size: number;
}

/**
 * Self-hosted only: the household's unlock, as its parents' apps said it. A yes or a
 * no per parent, never a purchase token or any billing identifier.
 */
export interface HouseholdUnlockApi {
  readonly read: (householdId: string) => Promise<HouseholdEntitlement>;
  /** Sets or clears this parent's own word. Another parent's is never touched. */
  readonly save: (householdId: string, unlocked: boolean) => Promise<HouseholdEntitlement>;
}

export interface HouseholdApi {
  readonly create: () => Promise<Household>;
  readonly get: (id: string) => Promise<Household>;
  /** The child's profile, or `null` to skip it. */
  readonly saveChild: (id: string, profile: ChildProfile | null) => Promise<Household>;
  readonly overview: (householdId: string) => Promise<Overview>;
  /**
   * Only with `capabilities.multiChild`; otherwise the household's one child, if it has one.
   * `asDevice`: the caller is a paired child device, which has a device credential and no
   * grown-up's session.
   */
  readonly children: (householdId: string, asDevice?: boolean) => Promise<ChildEntry[]>;
  readonly addChild: (householdId: string, profile: ChildProfile) => Promise<ChildEntry>;
  readonly updateChild: (
    householdId: string,
    id: string,
    profile: ChildProfile,
  ) => Promise<ChildEntry>;
  /** Their own albums' audience and time limit go with them. Videos and albums stay. */
  readonly removeChild: (householdId: string, id: string) => Promise<void>;
  /** Only the self-hosted backend has one: Local and the LAN remote keep the unlock on the phone. */
  readonly unlock?: HouseholdUnlockApi;
}

export interface UploadsApi {
  readonly start: (householdId: string, input: NewUpload) => Promise<Upload>;
  /** Which parts the backend already has. */
  readonly status: (householdId: string, id: string) => Promise<Upload>;
  readonly sendPart: (
    householdId: string,
    id: string,
    number: number,
    bytes: Bytes,
    signal: AbortSignal,
  ) => Promise<void>;
  readonly complete: (householdId: string, id: string) => Promise<Video>;
  readonly cancel: (householdId: string, id: string) => Promise<void>;
}

/** A video being sent by a backend that keeps its own queue of sends. */
export interface QueuedTransfer {
  readonly videoId: string;
  readonly householdId: string;
  readonly name: string;
  readonly size: number;
  readonly sent: number;
  /**
   * `waiting`: the other device cannot be reached; it is sent by itself when it can.
   * `refused`: the other device said no (`reason`).
   */
  readonly state: "sending" | "waiting" | "refused" | "done";
  readonly reason: string | null;
}

export interface TransferQueue {
  /** Keeps a private copy of the file and starts sending it. Returns the new video's id. */
  readonly add: (
    householdId: string,
    file: DeviceFile,
    details: Omit<NewUpload, "fileName" | "size">,
  ) => Promise<string>;
  readonly subscribe: (listener: () => void) => () => void;
  readonly snapshot: () => ReadonlyMap<string, QueuedTransfer>;
  /** Try again now, instead of waiting for the next time the device is seen. */
  readonly retry: (videoId: string) => Promise<void>;
  /**
   * Throws the copy away, and asks the device to throw away what arrived. Rejects as
   * `isAlreadyAdded` if the device already made it into a video.
   */
  readonly cancel: (videoId: string) => Promise<void>;
}

export interface LibraryApi {
  readonly videos: (householdId: string) => Promise<Video[]>;
  /** Which of these fingerprints (`upload/fingerprint.ts`) the library already has. */
  readonly known: (householdId: string, fingerprints: ReadonlyArray<string>) => Promise<string[]>;
  readonly video: (householdId: string, id: string) => Promise<Video>;
  readonly updateVideo: (householdId: string, id: string, details: VideoDetails) => Promise<Video>;
  readonly publish: (
    householdId: string,
    id: string,
    choice: { albumKeys: ReadonlyArray<string>; contentLanguage: ContentLanguage },
  ) => Promise<Video>;
  readonly unpublish: (householdId: string, id: string) => Promise<Video>;
  readonly hide: (householdId: string, id: string) => Promise<Video>;
  /** Without `permanent` nothing is deleted: the refusal lists the affected albums. */
  readonly deleteVideo: (householdId: string, id: string, permanent: boolean) => Promise<void>;
  readonly setThumbnail: (householdId: string, id: string, picture: Bytes) => Promise<Video>;
  readonly resetThumbnail: (householdId: string, id: string) => Promise<Video>;

  readonly albums: (householdId: string) => Promise<AlbumSummary[]>;
  readonly album: (householdId: string, key: string) => Promise<AlbumDetail>;
  /** `key` lets a device that was offline choose it, so replaying the call twice makes one album. */
  readonly createAlbum: (
    householdId: string,
    input: AlbumInput,
    key?: string,
  ) => Promise<AlbumSummary>;
  readonly updateAlbum: (
    householdId: string,
    key: string,
    input: AlbumInput,
  ) => Promise<AlbumSummary>;
  readonly deleteAlbum: (householdId: string, key: string) => Promise<void>;
  readonly reorderAlbum: (
    householdId: string,
    key: string,
    videoIds: ReadonlyArray<string>,
  ) => Promise<AlbumDetail>;
  readonly removeFromAlbum: (
    householdId: string,
    key: string,
    videoId: string,
  ) => Promise<AlbumDetail>;

  readonly uploads: UploadsApi;

  /** Only with `capabilities.queuedUploads`. */
  readonly queue: TransferQueue | null;

  /**
   * Takes a file from this device into the library, as a draft that is being
   * prepared. Only with `capabilities.deviceLibrary`; the rest upload instead.
   */
  readonly addFromDevice: (
    householdId: string,
    file: DeviceFile,
    details: Omit<NewUpload, "fileName" | "size">,
  ) => Promise<Video>;

  /**
   * What this device may watch, for child mode. With several children (`multiChild`)
   * `childId` narrows it to what that child's albums allow.
   */
  readonly childFeed: (childId?: string | null) => Promise<ChildFeed>;

  /**
   * Which children can see which album, as `albumKey → childIds`. An album that is
   * absent (or empty) is for every child. Only with `capabilities.multiChild`.
   */
  readonly albumAudience: (
    householdId: string,
  ) => Promise<Readonly<Record<string, ReadonlyArray<string>>>>;
  /** An empty list makes the album visible to every child again. */
  readonly setAlbumAudience: (
    householdId: string,
    key: string,
    childIds: ReadonlyArray<string>,
  ) => Promise<void>;
}

/** Where pictures and video come from, and how a player or loader is allowed to read them. */
export interface MediaApi {
  /** What an image or video loader needs: the address, and the credential if there is one. */
  readonly source: (path: string) => MediaSource;
  /** Reads `path` as itself: for the few places that need the bytes, not a player. */
  readonly fetch: (
    path: string,
    init?: { headers?: Record<string, string>; signal?: AbortSignal },
  ) => Promise<Response>;
  readonly videoPath: (id: string) => string;
  /** The picture a site showed for a link, before anything is imported. */
  readonly previewPath: (importId: string) => string;
  readonly thumbnailPath: (video: { id: string; thumbnailVersion: number }) => string;
}

export interface ImportingApi {
  readonly list: (householdId: string) => Promise<Import[]>;
  readonly get: (householdId: string, id: string) => Promise<Import>;
  /** Looks the link up. Nothing is downloaded until `start`. */
  readonly check: (householdId: string, url: string) => Promise<Import>;
  readonly start: (householdId: string, id: string) => Promise<Import>;
  readonly retry: (householdId: string, id: string) => Promise<Import>;
  readonly discard: (householdId: string, id: string) => Promise<void>;
}

export interface DevicesApi {
  /** What this device's credential says, or `null` if it opens nothing. */
  readonly session: () => Promise<DeviceSession | null>;
  /** Tells the backend this device's credential is finished. */
  readonly leave: () => Promise<void>;
  /** Removes the credential kept on this device, which belongs to nobody afterwards. */
  readonly dropCredential: () => Promise<void>;
  /** Pairs this device with a household and keeps its credential. */
  readonly pair: (input: {
    code: string;
    name: string;
    platform: DevicePlatform;
  }) => Promise<DeviceSession>;
  /**
   * A parent's own device shows child mode with a device credential too. This
   * asks for one the first time, and again after a new sign-in.
   */
  readonly ensureOwn: (member: Pick<Member, "householdId" | "signedInAt">) => Promise<void>;

  readonly pairingCode: (householdId: string) => Promise<PairingCode>;
  /** What the QR code holds, so a camera opens the app on the pairing screen. */
  readonly pairingLink: (code: string) => string;
  readonly list: (householdId: string) => Promise<Device[]>;
  readonly rename: (householdId: string, id: string, name: string) => Promise<void>;
  readonly revoke: (householdId: string, id: string) => Promise<void>;
}

export interface SettingsApi {
  readonly saveLocale: (locale: Locale) => Promise<void>;
  readonly motion: (householdId: string) => Promise<MotionSettings>;
  readonly saveMotion: (householdId: string, settings: MotionSettings) => Promise<MotionSettings>;
  /** For a child device, which has no account. */
  readonly childMotion: () => Promise<MotionSettings>;
  /**
   * The viewing limit and how much of the session is used, of the device that plays.
   * With several children (`multiChild`) each has their own, named by `childId`.
   */
  readonly viewing: (householdId: string, childId?: string | null) => Promise<Allowance>;
  /** Sets the limit and starts the session again from zero. */
  readonly startViewing: (
    householdId: string,
    limitMinutes: number | null,
    childId?: string | null,
  ) => Promise<Allowance>;
  /** What the device that plays does when a video ends, per child like the viewing limit. */
  readonly videoEnd: (householdId: string, childId?: string | null) => Promise<VideoEnd>;
  readonly saveVideoEnd: (
    householdId: string,
    value: VideoEnd,
    childId?: string | null,
  ) => Promise<VideoEnd>;
}

/** Whether the grown-up's phone can see a child device, and what is waiting for it. */
export type Reachability = "unknown" | "online" | "offline";

export interface LanDevice {
  readonly id: string;
  readonly name: string;
  readonly householdId: string | null;
  readonly fingerprint: string;
  readonly reachability: Reachability;
  /** Edits made while it was out of reach, waiting to be replayed in order. */
  readonly pending: number;
  /** Videos waiting to be sent, or being sent. */
  readonly sending: number;
  /** Edits that were dropped because what they changed was gone (reset by `clearSkipped`). */
  readonly skipped: number;
  /**
   * `removed`: the child device no longer lists this phone. `key-changed`: it
   * answers with a different key than the one paired. Both need a new pairing.
   */
  readonly problem: "removed" | "key-changed" | null;
  readonly lastSeen: number | null;
}

export interface LanStatus {
  readonly activeId: string | null;
  readonly devices: ReadonlyArray<LanDevice>;
}

export type PairingFailure = "invalid-code" | "expired" | "unreachable" | "wrong-device" | "other";

/** A grown-up's phone managing child devices over the home network. Only with `capabilities.lanRemote`. */
export interface LanApi {
  readonly status: () => LanStatus;
  readonly subscribe: (listener: () => void) => () => void;
  /** Pairs with what a QR code or a pasted code held. Rejects with a `PairingFailure` in `message`. */
  readonly pair: (code: string, name: string) => Promise<LanDevice>;
  /** Forgets a device on this phone; the child device still lists this phone until it is removed there. */
  readonly forget: (id: string) => Promise<void>;
  /** Makes another device the one the screens manage, and starts the app again. */
  readonly use: (id: string) => Promise<void>;
  /** Looks for the active device and replays what is waiting, now. */
  readonly syncNow: () => void;
  readonly clearSkipped: (id: string) => void;
  /** Browse the home network for child devices while the pairing screens or the list are open. */
  readonly watch: () => () => void;
}

export interface SpritesApi {
  /** Which sheet each slot draws, for a grown-up's session or a child device's. */
  readonly manifest: (audience: "parent" | "child") => Promise<SpriteManifest | null>;
}

export type ServerCheck =
  | {
      readonly ok: true;
      readonly origin: string;
      /** Absent on a server from before the app had a Google client of its own. */
      readonly appSignIn?: ServerInfo["appSignIn"];
    }
  | { readonly ok: false; readonly reason: "address" | "unreachable" | "other" | "incompatible" };

/** Which server this install talks to. Self-hosted only; see `capabilities.customServer`. */
export interface ServerApi {
  readonly origin: string;
  /** The one this build ships with. */
  readonly defaultOrigin: string;
  /** Is there a LittleLoop server at what was typed? */
  readonly check: (typed: string) => Promise<ServerCheck>;
  /** Tells the old server, without waiting long on one that does not answer, and drops this install's credentials. */
  readonly release: () => Promise<void>;
  /** Stores the new address and starts the app again. */
  readonly use: (origin: string) => Promise<void>;
}

/** Admin stays remote-only: see `capabilities.admin`. */
export interface AdminApi {
  readonly overview: () => Promise<AdminOverview>;

  readonly users: () => Promise<AdminUser[]>;
  readonly addUser: (email: string, householdId: string | null) => Promise<AdminUser>;
  readonly suspend: (email: string) => Promise<AdminUser>;
  readonly reactivate: (email: string) => Promise<AdminUser>;
  readonly signOutUser: (email: string) => Promise<AdminUser>;
  readonly removeUser: (email: string) => Promise<void>;
  readonly setAdmin: (email: string, admin: boolean) => Promise<AdminUser>;
  readonly assignHousehold: (email: string, householdId: string | null) => Promise<AdminUser>;

  readonly households: () => Promise<AdminHousehold[]>;
  readonly addHousehold: (name: string) => Promise<AdminHousehold>;
  readonly renameHousehold: (id: string, name: string) => Promise<AdminHousehold>;
  readonly library: (id: string) => Promise<AdminLibrary>;
  readonly setQuota: (id: string, bytes: number | null) => Promise<AdminHousehold>;
  readonly unpublish: (householdId: string, id: string) => Promise<Video>;
  readonly deleteVideo: (householdId: string, id: string, permanent: boolean) => Promise<void>;
  readonly deleteAlbum: (householdId: string, key: string) => Promise<void>;
  readonly removeFromAlbum: (householdId: string, key: string, id: string) => Promise<void>;
  /** Where the administrator watches a video from. */
  readonly reviewPaths: (
    householdId: string,
    entry: { id: string; thumbnailVersion: number },
  ) => { video: string; thumbnail: string };

  readonly imports: (filter: {
    state?: string;
    householdId?: string;
    before?: string;
  }) => Promise<AdminImportPage>;
  readonly import: (householdId: string, id: string) => Promise<AdminImportDetail>;
  readonly retryImport: (householdId: string, id: string) => Promise<AdminImportDetail>;
  readonly cancelImport: (householdId: string, id: string) => Promise<AdminImportDetail>;

  readonly storage: () => Promise<AdminStorage>;
  readonly orphans: () => Promise<OrphanReport>;
  readonly removeOrphans: (
    keys: ReadonlyArray<string>,
  ) => Promise<{ removed: number; bytes: number }>;

  readonly importer: () => Promise<ImporterSettings>;
  /** `target` is a site, or `proxy`. The value is sent once and never comes back. */
  readonly setSecret: (target: string, value: string) => Promise<ImporterSettings>;
  readonly clearSecret: (target: string) => Promise<ImporterSettings>;
  readonly setTokenServer: (enabled: boolean) => Promise<ImporterSettings>;

  readonly sprites: () => Promise<AdminSprites>;
  /** The backend answers once the processor has checked the zip. */
  readonly uploadSpritePack: (zip: Bytes) => Promise<{ id: string; version: number }>;
  /** `slots` of `null` means every slot the pack draws. */
  readonly activateSprites: (
    packId: string,
    version: number,
    slots: string[] | null,
  ) => Promise<AdminSprites>;
  readonly resetSpriteSlot: (slot: string) => Promise<AdminSprites>;
  readonly deleteSpritePack: (id: string, version: number) => Promise<AdminSprites>;

  readonly audit: (filter: {
    actor?: string;
    action?: string;
    q?: string;
    before?: string;
  }) => Promise<AuditPage>;
}

export interface Backend {
  readonly mode: BackendMode;
  readonly capabilities: BackendCapabilities;
  readonly session: SessionApi;
  readonly household: HouseholdApi;
  readonly library: LibraryApi;
  readonly media: MediaApi;
  readonly importing: ImportingApi;
  readonly devices: DevicesApi;
  readonly settings: SettingsApi;
  readonly sprites: SpritesApi;
  readonly server: ServerApi;
  /** Videos kept on this device. Only meaningful with `capabilities.offlineCopies`. */
  readonly downloads: Downloads;
  readonly admin: AdminApi;
  /** Only with `capabilities.lanRemote`. */
  readonly lan: LanApi | null;
}
