/**
 * The on-device backend (Android): the library is an SQLite file and some
 * private files, the grown-up is the device's owner behind the PIN, and nothing
 * needs a server, an account or a connection.
 *
 *   db.ts         the schema, migrations and the first albums
 *   storage.ts    where files live, and the `/local/...` paths that name them
 *   library.ts    videos, albums and the child feed, with the server's rules
 *   prepare.ts    length, size and the automatic picture, read on the device
 *   household.ts  the household, the child, the language and the motion switches
 *
 * What a device alone cannot do is off in `capabilities`, and the screens that
 * would show it are hidden by reading that. The methods below that belong only
 * to a server (links, admin, pairing, another address) reject with a
 * `NotImplementedError`, so one that was left visible fails loudly.
 */
import { NotImplementedError } from "../errors.ts";
import type { Backend, BackendCapabilities, DownloadState, MediaApi } from "../types.ts";
import { todo } from "../unimplemented.ts";
import { household, session, settings } from "./household.ts";
import { library } from "./library.ts";
import { resumePreparing } from "./prepare.ts";
import {
  ensureDirectories,
  markMissingVideos,
  resolve,
  sweepOrphans,
  thumbnailPath,
  videoPath,
} from "./storage.ts";

const name = "local";
const not = <F extends (...args: never[]) => unknown>(feature: string) => todo<F>(name, feature);

export const localCapabilities: BackendCapabilities = {
  needsNetwork: false,
  importer: false,
  admin: false,
  accounts: false,
  multiParent: false,
  linkPairing: false,
  serverUploadResume: false,
  offlineCopies: false,
  deviceLibrary: true,
  customServer: false,
  remoteSprites: false,
  lanRemote: false,
  lanHost: true,
  childMode: true,
  queuedUploads: false,
  multiChild: true,
};

const never = (feature: string): never => {
  throw new NotImplementedError(name, feature);
};

/** Pictures and video are files on this device: no address, no credential. */
const media: MediaApi = {
  source: (path) => ({ uri: resolve(path) ?? path }),
  fetch: async (path, init) => {
    const uri = resolve(path);
    if (!uri) return new Response(null, { status: 404 });
    return fetch(uri, init);
  },
  videoPath,
  previewPath: () => never("media.previewPath"),
  thumbnailPath,
};

export const createLocalBackend = (): Backend => {
  ensureDirectories();
  sweepOrphans();
  markMissingVideos();
  // A video that was being read when the app closed carries on.
  resumePreparing();
  return {
    mode: "local",
    capabilities: localCapabilities,
    session,
    household,
    library,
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
      // This device is the child's device and the parent's both: no credential.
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
    sprites: {
      // Only the pack built into the app is used.
      manifest: async () => null,
    },
    server: {
      origin: "",
      defaultOrigin: "",
      check: not("server.check"),
      release: async () => {},
      use: not("server.use"),
    },
    // Every video is already on the device.
    downloads: {
      supported: false,
      subscribe: () => () => {},
      state: () => emptyState,
      add: () => {},
      remove: () => {},
      removeAll: () => {},
      reconcile: () => {},
      offlineFeed: () => null,
      freeBytes: () => 0,
      clearCache: async () => {},
    },
    admin: adminUnavailable(),
    lan: null,
  };
};

const emptyState: DownloadState = {
  files: new Map(),
  waiting: new Set(),
  failed: new Set(),
};

/** Administration is a server's. A proxy keeps this file from listing 37 rejections. */
const adminUnavailable = (): Backend["admin"] =>
  new Proxy({} as Backend["admin"], {
    get: (_target, feature) =>
      feature === "reviewPaths"
        ? () => never("admin.reviewPaths")
        : not(`admin.${String(feature)}`),
  });
