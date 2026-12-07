// Types only: the schemas and the HTTP API runtime stay out of the bundle.
import type {
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  ChildFeed,
  ChildProfile,
  ContentLanguage,
  Household,
  Member,
  NewUpload,
  Overview,
  Upload,
  Video,
  VideoDetails,
} from "@littleloop/shared";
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

const accept = async (response: Response) => {
  if (!response.ok) {
    throw new ApiError(response.status, await response.json().catch(() => ({})));
  }
  return response;
};

const read = async <T>(response: Response) => (await (await accept(response)).json()) as T;

const send = (method: string, path: string, body?: unknown) =>
  request(path, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });

const household = (id: string) => `/api/households/${encodeURIComponent(id)}`;
const video = (h: string, id: string) => `${household(h)}/videos/${encodeURIComponent(id)}`;
const upload = (h: string, id: string) => `${household(h)}/uploads/${encodeURIComponent(id)}`;
const album = (h: string, key: string) => `${household(h)}/albums/${encodeURIComponent(key)}`;

export const api = {
  /** `null` without a session, or when the account is not on the allowlist. */
  me: async () => {
    const response = await request("/api/me");
    return response.status === 401 ? null : read<Member>(response);
  },
  createHousehold: async () => read<Household>(await send("POST", "/api/household")),
  household: async (id: string) => read<Household>(await request(household(id))),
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

  childFeed: async () => read<ChildFeed>(await request("/api/child/feed")),
};
