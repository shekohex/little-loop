// Types only: the schemas and the HTTP API runtime stay out of the bundle.
import type {
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Device,
  DeviceSession,
  Household,
  Import,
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
import type { MotionSettings } from "@littleloop/shared/sprites";
import { request } from "./request";

/** What the server said, when it said no. */
export interface Refusal {
  readonly reason?: string;
  readonly albums?: ReadonlyArray<{ key: string; labels: Record<string, string> }>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly refusal: Refusal;

  constructor(status: number, refusal: Refusal = {}) {
    super(`The server answered ${status}`);
    this.status = status;
    this.refusal = refusal;
  }
}

export const accept = async (response: Response) => {
  if (!response.ok) {
    throw new ApiError(response.status, await response.json().catch(() => ({})));
  }
  return response;
};

export const read = async <T>(response: Response) => (await (await accept(response)).json()) as T;

export const send = (method: string, path: string, body?: unknown) =>
  request(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

/** For the questions asked while opening: better to say "no connection" than wait. */
const soon = () => {
  const abort = new AbortController();
  setTimeout(() => abort.abort(), 10_000);
  return { signal: abort.signal };
};

const household = (id: string) => `/api/households/${encodeURIComponent(id)}`;
const video = (h: string, id: string) => `${household(h)}/videos/${encodeURIComponent(id)}`;
const upload = (h: string, id: string) => `${household(h)}/uploads/${encodeURIComponent(id)}`;
const album = (h: string, key: string) => `${household(h)}/albums/${encodeURIComponent(key)}`;
const link = (h: string, id: string) => `${household(h)}/imports/${encodeURIComponent(id)}`;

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
  overview: async (h: string) => read<Overview>(await request(`${household(h)}/overview`)),

  videos: async (h: string) => read<Video[]>(await request(`${household(h)}/videos`)),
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

  imports: async (h: string) => read<Import[]>(await request(`${household(h)}/imports`)),
  import: async (h: string, id: string) => read<Import>(await request(link(h, id))),
  /** Looks the link up. Nothing is downloaded until `startImport`. */
  checkLink: async (h: string, url: string) =>
    read<Import>(await send("POST", `${household(h)}/imports`, { url })),
  startImport: async (h: string, id: string) =>
    read<Import>(await send("POST", `${link(h, id)}/start`)),
  retryImport: async (h: string, id: string) =>
    read<Import>(await send("POST", `${link(h, id)}/retry`)),
  discardImport: async (h: string, id: string) => {
    await accept(await send("DELETE", link(h, id)));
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
  removeFromAlbum: async (h: string, key: string, videoId: string) =>
    read<AlbumDetail>(
      await send("DELETE", `${album(h, key)}/videos/${encodeURIComponent(videoId)}`),
    ),

  motion: async (h: string) => read<MotionSettings>(await request(`${household(h)}/motion`)),
  saveMotion: async (h: string, settings: MotionSettings) =>
    read<MotionSettings>(await send("PUT", `${household(h)}/motion`, settings)),
  childMotion: async () => read<MotionSettings>(await request("/api/child/motion")),

  childFeed: async () => read<ChildFeed>(await request("/api/child/feed", soon())),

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
