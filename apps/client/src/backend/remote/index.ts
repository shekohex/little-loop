/**
 * The self-hosted backend: the Effect server, over HTTP. The browser sends its
 * session cookie by itself; Android attaches the session and the device token.
 */

import { isStore } from "../../config/flavor.ts";
import { adoptLegacyViewing, deviceViewing, dropAllowance } from "../../viewing/allowance.ts";
import type {
  AdminApi,
  Backend,
  ChildEntry,
  DevicesApi,
  HouseholdApi,
  LibraryApi,
  MediaApi,
  SessionApi,
  SettingsApi,
  SpritesApi,
} from "../types.ts";
import { todo } from "../unimplemented.ts";
import { adminApi } from "./admin.ts";
import { api } from "./api.ts";
import { authClient } from "./auth/client";
import { finishSignIn, signInWithGoogle } from "./auth/google";
import { serverOrigin } from "./auth/origin";
import { credentialDelivery, dropDeviceToken, keepDeviceToken } from "./credential";
import { downloads } from "./downloads";
import { importing, previewPath } from "./importing.ts";
import { privateSource, thumbnailPath, videoPath } from "./media";
import { ensureOwnDevice } from "./ownDevice.ts";
import { request } from "./request";
import { canChangeServer, serverApi } from "./server";

const session: SessionApi = {
  me: api.me,
  accountEmail: async () => {
    const current = await authClient.getSession();
    if (current.error) throw new Error("The server did not answer");
    return current.data?.user.email ?? null;
  },
  signInWithGoogle,
  finishSignIn,
  signOut: async () => {
    const result = await authClient.signOut().catch(() => ({ error: true }));
    return !result.error;
  },
};

const household: HouseholdApi = {
  create: api.createHousehold,
  get: api.household,
  saveChild: api.saveChild,
  overview: api.overview,
  // A grown-up reads the list with their session; a paired child's device has none and
  // asks with its own credential.
  children: async (id, asDevice) => {
    const list: ChildEntry[] = asDevice ? await api.childChildren() : await api.children(id);
    // From before a household could have several children the limit was the device's
    // own. The first child takes it over, once, so a limit already set keeps working.
    if (list[0]) await adoptLegacyViewing(list[0].id);
    return list;
  },
  addChild: api.addChild,
  updateChild: api.updateChild,
  removeChild: async (id, childId) => {
    await api.removeChild(id, childId);
    // Their time limit on this device goes with them; other devices drop theirs too late
    // to matter, since nothing reads a removed child's record.
    await dropAllowance(childId);
  },
  unlock: { read: api.entitlement, save: api.saveEntitlement },
};

const library: LibraryApi = {
  videos: api.videos,
  known: api.knownVideos,
  video: api.video,
  updateVideo: api.updateVideo,
  publish: api.publish,
  unpublish: api.unpublish,
  hide: api.hide,
  deleteVideo: api.deleteVideo,
  setThumbnail: api.setThumbnail,
  resetThumbnail: api.resetThumbnail,
  albums: api.albums,
  album: api.album,
  createAlbum: api.createAlbum,
  updateAlbum: api.updateAlbum,
  deleteAlbum: api.deleteAlbum,
  reorderAlbum: api.reorderAlbum,
  removeFromAlbum: api.removeFromAlbum,
  uploads: {
    start: api.startUpload,
    status: api.upload,
    sendPart: api.sendPart,
    complete: api.completeUpload,
    cancel: api.cancelUpload,
  },
  queue: null,
  addFromDevice: todo<LibraryApi["addFromDevice"]>("self-hosted", "library.addFromDevice"),
  childFeed: api.childFeed,
  albumAudience: api.audience,
  setAlbumAudience: api.saveAudience,
};

const media: MediaApi = {
  source: privateSource,
  fetch: (path, init) => request(path, init),
  videoPath,
  previewPath,
  thumbnailPath,
};

const devices: DevicesApi = {
  session: api.deviceSession,
  leave: api.forgetDevice,
  dropCredential: dropDeviceToken,
  pair: async (input) => {
    const issued = await api.pair({ ...input, credential: credentialDelivery });
    await keepDeviceToken(issued.token);
    return issued.session;
  },
  ensureOwn: ensureOwnDevice,
  pairingCode: api.pairingCode,
  pairingLink: (code) => `${serverOrigin}/pair?code=${code}`,
  list: api.devices,
  rename: api.renameDevice,
  revoke: api.revokeDevice,
};

const settings: SettingsApi = {
  saveLocale: api.saveLocale,
  motion: api.motion,
  saveMotion: api.saveMotion,
  childMotion: api.childMotion,
  ...deviceViewing,
};

const sprites: SpritesApi = { manifest: api.spriteManifest };

const admin: AdminApi = adminApi;

export const createRemoteBackend = (): Backend => ({
  mode: "self-hosted",
  capabilities: {
    needsNetwork: true,
    importer: !isStore,
    admin: !isStore,
    accounts: true,
    multiParent: true,
    linkPairing: true,
    serverUploadResume: true,
    offlineCopies: true,
    deviceLibrary: false,
    customServer: canChangeServer,
    remoteSprites: true,
    lanRemote: false,
    lanHost: false,
    childMode: true,
    queuedUploads: false,
    multiChild: true,
  },
  session,
  household,
  library,
  media,
  importing,
  devices,
  settings,
  sprites,
  server: serverApi,
  downloads,
  admin,
  lan: null,
});
