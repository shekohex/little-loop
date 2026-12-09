/**
 * The on-device backend: an SQLite library with the photo picker and thumbnails
 * made on the device. Nothing is built yet. Every method rejects with a
 * `NotImplementedError`, and every capability is off, so the screens that need a
 * server are already hidden when this is chosen.
 *
 * To build it, replace each `todo(...)` below with the real thing. A capability
 * is switched on only when the screens it unhides work.
 */
import { NotImplementedError } from "../errors.ts";
import type { Backend, BackendCapabilities } from "../types.ts";
import { todo } from "../unimplemented.ts";

const name = "local";
const not = <F extends (...args: never[]) => unknown>(feature: string) => todo<F>(name, feature);

export const localCapabilities: BackendCapabilities = {
  importer: false,
  admin: false,
  multiParent: false,
  linkPairing: false,
  serverUploadResume: false,
  offlineCopies: false,
  customServer: false,
  remoteSprites: false,
};

const never = (feature: string): never => {
  throw new NotImplementedError(name, feature);
};

export const createLocalBackend = (): Backend => ({
  mode: "local",
  capabilities: localCapabilities,
  session: {
    me: not("session.me"),
    accountEmail: not("session.accountEmail"),
    signInWithGoogle: not("session.signInWithGoogle"),
    finishSignIn: not("session.finishSignIn"),
    signOut: not("session.signOut"),
  },
  household: {
    create: not("household.create"),
    get: not("household.get"),
    saveChild: not("household.saveChild"),
    overview: not("household.overview"),
  },
  library: {
    videos: not("library.videos"),
    video: not("library.video"),
    updateVideo: not("library.updateVideo"),
    publish: not("library.publish"),
    unpublish: not("library.unpublish"),
    hide: not("library.hide"),
    deleteVideo: not("library.deleteVideo"),
    setThumbnail: not("library.setThumbnail"),
    resetThumbnail: not("library.resetThumbnail"),
    albums: not("library.albums"),
    album: not("library.album"),
    createAlbum: not("library.createAlbum"),
    updateAlbum: not("library.updateAlbum"),
    deleteAlbum: not("library.deleteAlbum"),
    reorderAlbum: not("library.reorderAlbum"),
    removeFromAlbum: not("library.removeFromAlbum"),
    uploads: {
      start: not("library.uploads.start"),
      status: not("library.uploads.status"),
      sendPart: not("library.uploads.sendPart"),
      complete: not("library.uploads.complete"),
      cancel: not("library.uploads.cancel"),
    },
    childFeed: not("library.childFeed"),
  },
  media: {
    source: () => never("media.source"),
    fetch: not("media.fetch"),
    videoPath: () => never("media.videoPath"),
    previewPath: () => never("media.previewPath"),
    thumbnailPath: () => never("media.thumbnailPath"),
  },
  importing: {
    list: not("importing.list"),
    get: not("importing.get"),
    check: not("importing.check"),
    start: not("importing.start"),
    retry: not("importing.retry"),
    discard: not("importing.discard"),
  },
  devices: {
    session: not("devices.session"),
    leave: not("devices.leave"),
    dropCredential: not("devices.dropCredential"),
    pair: not("devices.pair"),
    ensureOwn: not("devices.ensureOwn"),
    pairingCode: not("devices.pairingCode"),
    pairingLink: () => never("devices.pairingLink"),
    list: not("devices.list"),
    rename: not("devices.rename"),
    revoke: not("devices.revoke"),
  },
  settings: {
    saveLocale: not("settings.saveLocale"),
    motion: not("settings.motion"),
    saveMotion: not("settings.saveMotion"),
    childMotion: not("settings.childMotion"),
  },
  sprites: { manifest: not("sprites.manifest") },
  server: {
    origin: "",
    defaultOrigin: "",
    check: not("server.check"),
    release: not("server.release"),
    use: not("server.use"),
  },
  downloads: {
    supported: false,
    subscribe: () => () => {},
    state: () => ({ files: new Map(), waiting: new Set(), failed: new Set() }),
    add: () => {},
    remove: () => {},
    removeAll: () => {},
    reconcile: () => {},
    offlineFeed: () => null,
    freeBytes: () => 0,
    clearCache: async () => {},
  },
  admin: {
    overview: not("admin.overview"),
    users: not("admin.users"),
    addUser: not("admin.addUser"),
    suspend: not("admin.suspend"),
    reactivate: not("admin.reactivate"),
    signOutUser: not("admin.signOutUser"),
    removeUser: not("admin.removeUser"),
    setAdmin: not("admin.setAdmin"),
    assignHousehold: not("admin.assignHousehold"),
    households: not("admin.households"),
    addHousehold: not("admin.addHousehold"),
    renameHousehold: not("admin.renameHousehold"),
    library: not("admin.library"),
    setQuota: not("admin.setQuota"),
    unpublish: not("admin.unpublish"),
    deleteVideo: not("admin.deleteVideo"),
    deleteAlbum: not("admin.deleteAlbum"),
    removeFromAlbum: not("admin.removeFromAlbum"),
    reviewPaths: () => never("admin.reviewPaths"),
    imports: not("admin.imports"),
    import: not("admin.import"),
    retryImport: not("admin.retryImport"),
    cancelImport: not("admin.cancelImport"),
    storage: not("admin.storage"),
    orphans: not("admin.orphans"),
    removeOrphans: not("admin.removeOrphans"),
    importer: not("admin.importer"),
    setSecret: not("admin.setSecret"),
    clearSecret: not("admin.clearSecret"),
    setTokenServer: not("admin.setTokenServer"),
    sprites: not("admin.sprites"),
    uploadSpritePack: not("admin.uploadSpritePack"),
    activateSprites: not("admin.activateSprites"),
    resetSpriteSlot: not("admin.resetSpriteSlot"),
    deleteSpritePack: not("admin.deleteSpritePack"),
    audit: not("admin.audit"),
  },
});
