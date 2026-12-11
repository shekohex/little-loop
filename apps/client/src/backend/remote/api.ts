// Types only: the schemas and the HTTP API runtime stay out of the bundle.
import type {
  AlbumAudience,
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  Child,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Device,
  DeviceSession,
  Household,
  HouseholdEntitlement,
  IssuedDevice,
  Member,
  NewDevice,
  NewUpload,
  Overview,
  PairingCode,
  PairRequest,
  Upload,
  Video,
  VideoDetails,
} from "@littleloop/shared";
import type { Locale } from "@littleloop/shared/locale";
import type { MotionSettings, SpriteManifest } from "@littleloop/shared/sprites";
import { accept, read, send, soon } from "./http.ts";
import { request } from "./request";

const household = (id: string) => `/api/households/${encodeURIComponent(id)}`;
const video = (h: string, id: string) => `${household(h)}/videos/${encodeURIComponent(id)}`;
const upload = (h: string, id: string) => `${household(h)}/uploads/${encodeURIComponent(id)}`;
const album = (h: string, key: string) => `${household(h)}/albums/${encodeURIComponent(key)}`;

export const api = {
  /** `null` without a session, or when the account is not on the allowlist. */
  me: async () => {
    const response = await request("/api/me", soon());
    return response.status === 401 ? null : read<Member>(response);
  },
  saveLocale: async (locale: Locale) => {
    await accept(await send("PUT", "/api/me/locale", { locale }));
  },
  createHousehold: async () => read<Household>(await send("POST", "/api/household")),
  household: async (id: string) => read<Household>(await request(household(id), soon())),
  saveChild: async (id: string, profile: ChildProfile | null) =>
    read<Household>(await send("PUT", `${household(id)}/child`, { profile })),
  children: async (h: string) => read<Child[]>(await request(`${household(h)}/children`, soon())),
  /** What a child's device asks, with its own credential. */
  childChildren: async () => read<Child[]>(await request("/api/child/children", soon())),
  addChild: async (h: string, profile: ChildProfile) =>
    read<Child>(await send("POST", `${household(h)}/children`, profile)),
  updateChild: async (h: string, id: string, profile: ChildProfile) =>
    read<Child>(await send("PUT", `${household(h)}/children/${encodeURIComponent(id)}`, profile)),
  removeChild: async (h: string, id: string) => {
    await accept(await send("DELETE", `${household(h)}/children/${encodeURIComponent(id)}`));
  },
  entitlement: async (h: string) =>
    read<HouseholdEntitlement>(await request(`${household(h)}/entitlement`, soon())),
  saveEntitlement: async (h: string, unlocked: boolean) =>
    read<HouseholdEntitlement>(await send("PUT", `${household(h)}/entitlement`, { unlocked })),
  overview: async (h: string) => read<Overview>(await request(`${household(h)}/overview`)),

  videos: async (h: string) => read<Video[]>(await request(`${household(h)}/videos`)),
  knownVideos: async (h: string, fingerprints: ReadonlyArray<string>) =>
    read<string[]>(await send("POST", `${household(h)}/videos/known`, { fingerprints })),
  video: async (h: string, id: string) => read<Video>(await request(video(h, id))),
  updateVideo: async (h: string, id: string, details: VideoDetails) =>
    read<Video>(await send("PATCH", video(h, id), details)),
  publish: async (
    h: string,
    id: string,
    choice: { albumKeys: ReadonlyArray<string>; contentLanguage: ContentLanguage },
  ) => read<Video>(await send("POST", `${video(h, id)}/publish`, choice)),
  unpublish: async (h: string, id: string) =>
    read<Video>(await send("POST", `${video(h, id)}/unpublish`)),
  hide: async (h: string, id: string) => read<Video>(await send("POST", `${video(h, id)}/hide`)),
  /** Without `permanent` nothing is deleted: the answer lists the affected albums. */
  deleteVideo: async (h: string, id: string, permanent: boolean) => {
    await accept(await send("DELETE", `${video(h, id)}${permanent ? "?confirm=permanent" : ""}`));
  },
  setThumbnail: async (h: string, id: string, picture: Blob | Uint8Array<ArrayBuffer>) =>
    read<Video>(await request(`${video(h, id)}/thumbnail`, { method: "PUT", body: picture })),
  resetThumbnail: async (h: string, id: string) =>
    read<Video>(await send("DELETE", `${video(h, id)}/thumbnail`)),

  startUpload: async (h: string, input: NewUpload) =>
    read<Upload>(await send("POST", `${household(h)}/uploads`, input)),
  upload: async (h: string, id: string) => read<Upload>(await request(upload(h, id))),
  sendPart: async (
    h: string,
    id: string,
    number: number,
    bytes: Blob | Uint8Array<ArrayBuffer>,
    signal: AbortSignal,
  ) => {
    await accept(
      await request(`${upload(h, id)}/parts/${number}`, { method: "PUT", body: bytes, signal }),
    );
  },
  completeUpload: async (h: string, id: string) =>
    read<Video>(await send("POST", `${upload(h, id)}/complete`)),
  cancelUpload: async (h: string, id: string) => {
    await accept(await send("DELETE", upload(h, id)));
  },

  albums: async (h: string) => read<AlbumSummary[]>(await request(`${household(h)}/albums`)),
  album: async (h: string, key: string) => read<AlbumDetail>(await request(album(h, key))),
  createAlbum: async (h: string, input: AlbumInput) =>
    read<AlbumSummary>(await send("POST", `${household(h)}/albums`, input)),
  updateAlbum: async (h: string, key: string, input: AlbumInput) =>
    read<AlbumSummary>(await send("PUT", album(h, key), input)),
  deleteAlbum: async (h: string, key: string) => {
    await accept(await send("DELETE", album(h, key)));
  },
  reorderAlbum: async (h: string, key: string, videoIds: ReadonlyArray<string>) =>
    read<AlbumDetail>(await send("PUT", `${album(h, key)}/order`, { videoIds })),
  audience: async (h: string) => read<AlbumAudience>(await request(`${household(h)}/audience`)),
  saveAudience: async (h: string, key: string, childIds: ReadonlyArray<string>) => {
    await accept(await send("PUT", `${album(h, key)}/audience`, { childIds }));
  },
  removeFromAlbum: async (h: string, key: string, videoId: string) =>
    read<AlbumDetail>(
      await send("DELETE", `${album(h, key)}/videos/${encodeURIComponent(videoId)}`),
    ),

  motion: async (h: string) => read<MotionSettings>(await request(`${household(h)}/motion`)),
  saveMotion: async (h: string, settings: MotionSettings) =>
    read<MotionSettings>(await send("PUT", `${household(h)}/motion`, settings)),
  childMotion: async () => read<MotionSettings>(await request("/api/child/motion")),

  /** `null` when there is nothing to give, which leaves what is kept as it is. */
  spriteManifest: async (audience: "parent" | "child") => {
    const response = await request(
      audience === "child" ? "/api/child/sprites/manifest" : "/api/sprites/manifest",
    );
    return response.ok ? ((await response.json()) as SpriteManifest) : null;
  },

  childFeed: async (childId?: string | null) =>
    read<ChildFeed>(
      await request(
        `/api/child/feed${childId ? `?child=${encodeURIComponent(childId)}` : ""}`,
        soon(),
      ),
    ),

  /** What this device's credential says, or `null` if it opens nothing. */
  deviceSession: async () => {
    const response = await request("/api/child/session", soon());
    return response.status === 401 ? null : read<DeviceSession>(response);
  },
  forgetDevice: async () => {
    await accept(await request("/api/child/session", { method: "DELETE", ...soon() }));
  },
  pair: async (input: PairRequest) =>
    read<IssuedDevice>(await send("POST", "/api/child/pair", input)),
  createOwnDevice: async (h: string, device: NewDevice) =>
    read<IssuedDevice>(await send("POST", `${household(h)}/devices/self`, device)),
  pairingCode: async (h: string) =>
    read<PairingCode>(await send("POST", `${household(h)}/pairing-codes`)),
  devices: async (h: string) => read<Device[]>(await request(`${household(h)}/devices`)),
  renameDevice: async (h: string, id: string, name: string) => {
    await accept(
      await send("PATCH", `${household(h)}/devices/${encodeURIComponent(id)}`, { name }),
    );
  },
  revokeDevice: async (h: string, id: string) => {
    await accept(await send("DELETE", `${household(h)}/devices/${encodeURIComponent(id)}`));
  },
};
