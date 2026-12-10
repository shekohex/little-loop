/**
 * The grown-up phone's backend (Android): the child device is the "server", over
 * the home network, and everything it needs from it goes through `engine.native`
 * with the phone's key and the device's pinned key. The library is
 * `library.native`; what is left here is who the grown-up is (the phone's owner,
 * as in Local), the household, settings, pairing and the list of devices.
 *
 * It has no accounts, no link importer, no admin and no downloads. What it adds
 * over a server is the outbox (`engine`), a queue of videos to send
 * (`transfers`), and the ability to manage several devices.
 */
import type { Household, Member, Overview, Video } from "@littleloop/shared";
import {
  decodePairingOffer,
  type LanHello,
  type LanViewing,
  lanApiVersion,
} from "@littleloop/shared/lan";
import type { Locale } from "@littleloop/shared/locale";
import { locales } from "@littleloop/shared/locale";
import { defaultMotion, type MotionSettings } from "@littleloop/shared/sprites";
import { reloadAppAsync } from "expo";
import { Directory, File, Paths } from "expo-file-system";
import { lanLink } from "../../lan/link.native.ts";
import type { Allowance } from "../../viewing/allowance.ts";
import type { VideoEnd } from "../../viewing/videoEnd.ts";
import { ApiError, deviceOutdated, NotImplementedError } from "../errors.ts";
import type {
  Backend,
  BackendCapabilities,
  ChildEntry,
  DownloadState,
  LanApi,
  MediaApi,
  PairingFailure,
  SettingsApi,
} from "../types.ts";
import { todo } from "../unimplemented.ts";
import { cache, lanDb, lanSetting } from "./db.native.ts";
import {
  activeId,
  deviceRow,
  discovered,
  drain,
  emit,
  hostsOf,
  isUnreachable,
  lanStatus,
  refuse,
  send,
  startLoop,
  subscribe,
  syncNow,
  Unreachable,
  watch,
} from "./engine.native.ts";
import { lanLibrary, mutate, read, requireDevice } from "./library.native.ts";
import { forgetTransfers } from "./transfers.native.ts";

const name = "lan";
const not = <F extends (...args: never[]) => unknown>(feature: string) => todo<F>(name, feature);
const never = (feature: string): never => {
  throw new NotImplementedError(name, feature);
};

export const lanCapabilities: BackendCapabilities = {
  // Everything it shows is kept here, so "no connection" is not a state of its own.
  needsNetwork: false,
  importer: false,
  admin: false,
  accounts: false,
  multiParent: false,
  linkPairing: false,
  serverUploadResume: false,
  offlineCopies: false,
  deviceLibrary: false,
  customServer: false,
  remoteSprites: false,
  lanRemote: true,
  lanHost: false,
  childMode: false,
  queuedUploads: true,
  multiChild: true,
};

/** The grown-up of a phone with no accounts: its owner, as in Local. */
const owner = "lan";

const storedLocale = (): Locale | null => {
  const value = lanSetting.get("locale");
  return locales.find((locale) => locale === value) ?? null;
};

const installedAt = () => {
  const kept = lanSetting.get("installed_at");
  if (kept) return Number(kept);
  const now = Date.now();
  lanSetting.set("installed_at", String(now));
  return now;
};

const session: Backend["session"] = {
  // Signed in as soon as one device is paired: the phone's owner is the grown-up.
  // Nothing here asks the network, so opening the app never waits on the home Wi-Fi.
  me: async (): Promise<Member | null> => {
    const id = activeId();
    if (!id) return null;
    return {
      userId: owner,
      email: "",
      name: "",
      isServerAdmin: false,
      householdId: deviceRow(id)?.household_id ?? null,
      signedInAt: installedAt(),
      signInAgeSeconds: 0,
      locale: storedLocale(),
    };
  },
  accountEmail: async () => null,
  signInWithGoogle: async () => {
    throw new ApiError(501);
  },
  // An old sign-in link replayed after a mode change is not for this mode.
  finishSignIn: async () => ({ returnTo: "/", problem: null }),
  signOut: async () => false,
};

const household: Backend["household"] = {
  create: not("household.create"),
  get: async () => read<Household>(requireDevice(), "household", "/v1/household"),
  saveChild: async (_id, profile) => {
    const id = requireDevice();
    const reply = await send(id, {
      method: "PUT",
      path: "/v1/household/child",
      bodyText: JSON.stringify({ profile }),
    });
    if (reply.status >= 300) throw refuse(reply);
    cache.set(id, "household", reply.json);
    return reply.json as Household;
  },
  children: async () => read<ChildEntry[]>(requireDevice(), "children", "/v1/children"),
  addChild: async (_id, profile) => {
    const id = requireDevice();
    const reply = await send(id, {
      method: "POST",
      path: "/v1/children",
      bodyText: JSON.stringify(profile),
    });
    if (reply.status >= 300) throw refuse(reply);
    const entry = reply.json as ChildEntry;
    cache.set(id, "children", [...(cache.get<ChildEntry[]>(id, "children") ?? []), entry]);
    cache.remove(id, "household");
    return entry;
  },
  updateChild: async (_id, childId, profile) => {
    const id = requireDevice();
    const reply = await send(id, {
      method: "PUT",
      path: `/v1/children/${encodeURIComponent(childId)}`,
      bodyText: JSON.stringify(profile),
    });
    if (reply.status >= 300) throw refuse(reply);
    const entry = reply.json as ChildEntry;
    cache.set(
      id,
      "children",
      (cache.get<ChildEntry[]>(id, "children") ?? []).map((child) =>
        child.id === childId ? entry : child,
      ),
    );
    cache.remove(id, "household");
    return entry;
  },
  removeChild: async (_id, childId) => {
    const id = requireDevice();
    const reply = await send(id, {
      method: "DELETE",
      path: `/v1/children/${encodeURIComponent(childId)}`,
    });
    if (reply.status >= 300) throw refuse(reply);
    cache.set(
      id,
      "children",
      (cache.get<ChildEntry[]>(id, "children") ?? []).filter((child) => child.id !== childId),
    );
    cache.remove(id, "audience");
    cache.remove(id, "household");
  },
  overview: async () => {
    const id = requireDevice();
    try {
      return await read<Overview>(id, "overview", "/v1/overview");
    } catch (error) {
      // Out of reach with nothing kept: count what the copy of the library holds.
      const videos = cache.get<Video[]>(id, "videos");
      if (!videos) throw error;
      const count = (status: Video["status"]) =>
        videos.filter((video) => video.status === status).length;
      return {
        published: count("published"),
        draft: count("draft"),
        hidden: count("hidden"),
        processing: count("processing") + count("uploading"),
        failed: count("failed"),
        albums: cache.get<unknown[]>(id, "albums")?.length ?? 0,
        storageBytes: videos.reduce((total, video) => total + video.storedBytes, 0),
      };
    }
  },
};

/** A route added to the child's app after its first release: an older one has none. */
const sinceUpdate = (error: unknown): never => {
  if (error instanceof ApiError && error.status === 404 && error.refusal.reason === "not-found") {
    throw new ApiError(404, { reason: deviceOutdated });
  }
  throw error;
};

const motionOf = (value: Partial<MotionSettings> | null): MotionSettings => ({
  ...defaultMotion,
  ...value,
});

const settings: SettingsApi = {
  saveLocale: async (locale) => lanSetting.set("locale", locale),
  motion: async () =>
    motionOf(await read<Partial<MotionSettings>>(requireDevice(), "motion", "/v1/settings/motion")),
  saveMotion: async (_h, next) => {
    const id = requireDevice();
    return mutate(id, { method: "PUT", path: "/v1/settings/motion", body: next }, () => {
      cache.set(id, "motion", next);
      return next;
    });
  },
  childMotion: async () =>
    motionOf(await read<Partial<MotionSettings>>(requireDevice(), "motion", "/v1/settings/motion")),
  viewing: async (_h, childId) => {
    const id = requireDevice();
    const query = childId ? `?child=${encodeURIComponent(childId)}` : "";
    return read<Allowance>(id, `viewing${query}`, `/v1/settings/viewing${query}`);
  },
  startViewing: async (_h, limitMinutes, childId) => {
    const id = requireDevice();
    const body: Pick<LanViewing, "limitMinutes"> & { childId?: string | null } = {
      limitMinutes,
      ...(childId ? { childId } : {}),
    };
    const key = `viewing${childId ? `?child=${encodeURIComponent(childId)}` : ""}`;
    return mutate(id, { method: "PUT", path: "/v1/settings/viewing", body }, (reply) => {
      const next: Allowance = reply
        ? (reply as Allowance)
        : { limitMinutes, sessionId: "pending", usedMs: 0 };
      cache.set(id, key, next);
      return next;
    });
  },
  videoEnd: async (_h, childId) => {
    const id = requireDevice();
    const query = childId ? `?child=${encodeURIComponent(childId)}` : "";
    return read<VideoEnd>(id, `videoEnd${query}`, `/v1/settings/video-end${query}`).catch(
      sinceUpdate,
    );
  },
  saveVideoEnd: async (_h, value, childId) => {
    const id = requireDevice();
    const body = { value, ...(childId ? { childId } : {}) };
    const key = `videoEnd${childId ? `?child=${encodeURIComponent(childId)}` : ""}`;
    return mutate(id, { method: "PUT", path: "/v1/settings/video-end", body }, () => {
      cache.set(id, key, value);
      return value;
    }).catch(sinceUpdate);
  },
};

const proxyBase = () => lanLink.proxyBase();

const media: MediaApi = {
  // Loaders cannot present the phone's key, so they talk to a loopback relay that does.
  source: (path) => ({ uri: `${proxyBase()}/${activeId() ?? "none"}${path}` }),
  fetch: (path, init) => fetch(`${proxyBase()}/${activeId() ?? "none"}${path}`, init),
  videoPath: (id) => `/v1/media/videos/${encodeURIComponent(id)}`,
  previewPath: () => never("media.previewPath"),
  thumbnailPath: (video) =>
    `/v1/media/thumbnails/${encodeURIComponent(video.id)}/${video.thumbnailVersion}`,
};

const fail = (code: PairingFailure) => new Error(code);

const pair = async (code: string, deviceName: string) => {
  const offer = decodePairingOffer(code);
  if (!offer) throw fail("invalid-code");
  lanLink.clientFingerprint();
  const found = discovered(offer.id);
  const hosts = [...new Set([...(found ? [found.host] : []), ...offer.hosts])];
  const port = found?.port ?? offer.port;
  let paired: { status: number; bodyText: string };
  try {
    paired = await lanLink.request({
      hosts,
      port,
      fingerprint: offer.fp,
      method: "POST",
      path: "/v1/pair",
      headers: { "Content-Type": "application/json" },
      bodyText: JSON.stringify({ secret: offer.secret, name: deviceName, platform: "android" }),
      connectMs: 4000,
      timeoutMs: 10_000,
    });
  } catch (error) {
    throw fail(
      String((error as { code?: unknown })?.code ?? "").includes("PIN_MISMATCH")
        ? "wrong-device"
        : "unreachable",
    );
  }
  if (paired.status === 401) throw fail("expired");
  if (paired.status !== 200) throw fail("other");

  const db = lanDb();
  db.runSync(
    `insert into device (id, name, hosts, port, fingerprint, household_id, paired_at)
     values (?, ?, ?, ?, ?, null, ?)
     on conflict (id) do update set name = excluded.name, hosts = excluded.hosts, port = excluded.port,
       fingerprint = excluded.fingerprint, problem = null`,
    offer.id,
    offer.name.slice(0, 60),
    JSON.stringify(hosts),
    port,
    offer.fp,
    Date.now(),
  );
  try {
    const hello = await send(offer.id, { method: "GET", path: "/v1/hello", connectMs: 4000 });
    const body = hello.json as LanHello | null;
    if (hello.status !== 200 || !body || body.apiVersion > lanApiVersion) throw fail("other");
    db.runSync(
      "update device set household_id = ?, name = ? where id = ?",
      body.householdId,
      (body.deviceName || offer.name).slice(0, 60),
      offer.id,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "other") throw error;
    if (isUnreachable(error)) throw fail("unreachable");
    throw fail("other");
  }
  if (!lanSetting.get("active")) lanSetting.set("active", offer.id);
  emit();
  void drain(offer.id);
  return lanStatus().devices.find((device) => device.id === offer.id) ?? never("lan.pair");
};

const lan: LanApi = {
  status: lanStatus,
  subscribe,
  pair,
  forget: async (id) => {
    const wasActive = activeId() === id;
    forgetTransfers(id);
    const db = lanDb();
    db.runSync("delete from outbox where device_id = ?", id);
    db.runSync("delete from cache where device_id = ?", id);
    db.runSync("delete from device where id = ?", id);
    lanSetting.remove("active");
    emit();
    // Another device may now be the active one: the screens start over on it.
    if (wasActive) await reloadAppAsync("Forgetting a child device");
  },
  use: async (id) => {
    lanSetting.set("active", id);
    emit();
    await reloadAppAsync("Switching child device");
  },
  syncNow,
  clearSkipped: (id) => {
    lanDb().runSync("update device set skipped = 0 where id = ?", id);
    emit();
  },
  watch,
};

const emptyDownloads: DownloadState = { files: new Map(), waiting: new Set(), failed: new Set() };

export const createLanBackend = (): Backend => {
  // Private copies of videos on their way live here; make sure the folder is there.
  new Directory(Paths.document, "lan").create({ intermediates: true, idempotent: true });
  void File;
  emit();
  startLoop();
  return {
    mode: "lan",
    capabilities: lanCapabilities,
    session,
    household,
    library: lanLibrary,
    media,
    importing: {
      list: not("importing.list"),
      get: not("importing.get"),
      check: not("importing.check"),
      start: not("importing.start"),
      retry: not("importing.retry"),
      discard: not("importing.discard"),
    },
    devices: {
      session: async () => null,
      leave: async () => {},
      dropCredential: async () => {},
      ensureOwn: async () => {},
      pair: not("devices.pair"),
      pairingCode: not("devices.pairingCode"),
      pairingLink: () => never("devices.pairingLink"),
      list: not("devices.list"),
      rename: not("devices.rename"),
      revoke: not("devices.revoke"),
    },
    settings,
    sprites: { manifest: async () => null },
    server: {
      origin: "",
      defaultOrigin: "",
      check: not("server.check"),
      release: async () => {},
      use: not("server.use"),
    },
    downloads: {
      supported: false,
      subscribe: () => () => {},
      state: () => emptyDownloads,
      add: () => {},
      remove: () => {},
      removeAll: () => {},
      reconcile: () => {},
      offlineFeed: () => null,
      freeBytes: () => 0,
      clearCache: async () => {},
    },
    admin: new Proxy({} as Backend["admin"], {
      get: (_target, feature) =>
        feature === "reviewPaths"
          ? () => never("admin.reviewPaths")
          : not(`admin.${String(feature)}`),
    }),
    lan,
  };
};

export { hostsOf, Unreachable };
