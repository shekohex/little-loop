/**
 * The library of the active child device, as the screens use it. Reads come
 * from the device when it answers and from the last answer when it does not.
 * Metadata edits (titles, albums, publishing) go to the device at once when it
 * is there and to the outbox when it is not; either way the copy kept here
 * changes immediately, so the screens show the edit and never wait for it.
 *
 * Conflicts: each edit carries only the fields that were changed, and the
 * outbox replays in the order the edits were made, so the last write wins, field
 * by field. An edit whose target is gone is dropped and counted.
 */
import type {
  AlbumDetail,
  AlbumInput,
  AlbumSummary,
  ChildFeed,
  ContentLanguage,
  Video,
  VideoDetails,
} from "@littleloop/shared";
import { randomUUID } from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { ApiError, isAlreadyAdded } from "../errors.ts";
import type { LibraryApi } from "../types.ts";
import { cache } from "./db.native.ts";
import {
  activeId,
  drain,
  enqueue,
  isUnreachable,
  onDrained,
  pendingCount,
  reachOf,
  refuse,
  send,
} from "./engine.native.ts";
import { pendingVideos, sendingFingerprints, transferQueue } from "./transfers.native.ts";

const keys = {
  videos: "videos",
  albums: "albums",
  order: (album: string) => `order:${album}`,
};

export const requireDevice = () => {
  const id = activeId();
  if (!id) throw new ApiError(404);
  return id;
};

const encode = encodeURIComponent;

/** A GET that falls back to the last answer when the device cannot be reached. */
export const read = async <T>(deviceId: string, key: string, path: string): Promise<T> => {
  if (pendingCount(deviceId) > 0) await drain(deviceId);
  // Still waiting after trying: what is kept already has the edits applied.
  const waiting = pendingCount(deviceId) > 0;
  if (!waiting) {
    try {
      const reply = await send(deviceId, { method: "GET", path });
      if (reply.status === 200) {
        cache.set(deviceId, key, reply.json);
        return reply.json as T;
      }
      throw refuse(reply);
    } catch (error) {
      if (!isUnreachable(error)) throw error;
    }
  }
  const kept = cache.get<T>(deviceId, key);
  if (kept !== null) return kept;
  throw new ApiError(503, { reason: "unreachable" });
};

/**
 * Sends the edit now if the device is there and nothing is queued ahead of it,
 * else queues it. `apply` changes the kept copy and says what the screen shows.
 * A refusal from a reachable device is the caller's to see, as it is on a server.
 */
export const mutate = async <T>(
  deviceId: string,
  call: { method: string; path: string; body?: unknown },
  apply: (reply: unknown | null) => T,
): Promise<T> => {
  if (pendingCount(deviceId) === 0 && reachOf(deviceId) !== "offline") {
    try {
      const reply = await send(deviceId, {
        method: call.method,
        path: call.path,
        ...(call.body === undefined ? {} : { bodyText: JSON.stringify(call.body) }),
      });
      if (reply.status < 300) return apply(reply.json);
      throw refuse(reply);
    } catch (error) {
      if (!isUnreachable(error)) throw error;
    }
  }
  // Applied first: if there is nothing kept to edit, nothing is queued.
  const result = apply(null);
  enqueue(deviceId, call.method, call.path, call.body);
  return result;
};

const cachedVideos = (deviceId: string): Video[] => cache.get<Video[]>(deviceId, keys.videos) ?? [];

const needVideos = (deviceId: string): Video[] => {
  const list = cache.get<Video[]>(deviceId, keys.videos);
  if (!list) throw new ApiError(503, { reason: "unreachable" });
  return list;
};

const recount = (deviceId: string, videos: ReadonlyArray<Video>) => {
  const albums = cache.get<AlbumSummary[]>(deviceId, keys.albums);
  if (!albums) return;
  cache.set(
    deviceId,
    keys.albums,
    albums.map((album) => {
      const inside = videos.filter((video) => video.albumKeys.includes(album.key));
      return {
        ...album,
        videoCount: inside.length,
        publishedCount: inside.filter((video) => video.status === "published").length,
      };
    }),
  );
};

const putVideos = (deviceId: string, videos: Video[]) => {
  cache.set(deviceId, keys.videos, videos);
  recount(deviceId, videos);
};

/** Replaces one video in the kept copy, and returns it. */
const putVideo = (deviceId: string, video: Video) => {
  const list = cachedVideos(deviceId);
  putVideos(
    deviceId,
    list.some((item) => item.id === video.id)
      ? list.map((item) => (item.id === video.id ? video : item))
      : [video, ...list],
  );
  return video;
};

const change = (deviceId: string, id: string, patch: (video: Video) => Video) => {
  const list = needVideos(deviceId);
  const current = list.find((video) => video.id === id);
  if (!current) throw new ApiError(404);
  return putVideo(deviceId, { ...patch(current), updatedAt: Date.now() });
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Only what differs from the kept copy goes out, so edits never undo each other. */
const difference = (video: Video, details: VideoDetails): VideoDetails => {
  const out: { -readonly [K in keyof VideoDetails]: VideoDetails[K] } = {};
  if (details.title?.trim() && details.title.trim() !== video.title) {
    out.title = details.title.trim();
  }
  if (details.description !== undefined && (details.description ?? null) !== video.description) {
    out.description = details.description;
  }
  if (details.titles && !same({ ...video.titles }, { ...details.titles }))
    out.titles = details.titles;
  if (details.descriptions && !same({ ...video.descriptions }, { ...details.descriptions })) {
    out.descriptions = details.descriptions;
  }
  if (details.contentLanguage && details.contentLanguage !== video.contentLanguage) {
    out.contentLanguage = details.contentLanguage;
  }
  if (details.albumKeys && !same([...video.albumKeys].sort(), [...details.albumKeys].sort())) {
    out.albumKeys = details.albumKeys;
  }
  return out;
};

const clean = (text: string | undefined | null) => (text ? text.trim() || null : null);

const withDetails = (video: Video, details: VideoDetails): Video => ({
  ...video,
  title: details.title ?? video.title,
  description: details.description === undefined ? video.description : clean(details.description),
  titles: details.titles
    ? {
        ...(clean(details.titles["ar-EG"])
          ? { "ar-EG": clean(details.titles["ar-EG"]) as string }
          : {}),
        ...(clean(details.titles.en) ? { en: clean(details.titles.en) as string } : {}),
      }
    : video.titles,
  descriptions: details.descriptions
    ? {
        ...(clean(details.descriptions["ar-EG"])
          ? { "ar-EG": clean(details.descriptions["ar-EG"]) as string }
          : {}),
        ...(clean(details.descriptions.en) ? { en: clean(details.descriptions.en) as string } : {}),
      }
    : video.descriptions,
  contentLanguage: details.contentLanguage ?? video.contentLanguage,
  albumKeys: details.albumKeys ?? video.albumKeys,
});

const labelsOf = (input: AlbumInput) => ({
  ...(input.labels["ar-EG"]?.trim() ? { "ar-EG": input.labels["ar-EG"].trim() } : {}),
  ...(input.labels.en?.trim() ? { en: input.labels.en.trim() } : {}),
});

const albumList = (deviceId: string) => cache.get<AlbumSummary[]>(deviceId, keys.albums);

const albumDetail = (deviceId: string, key: string): AlbumDetail => {
  const album = albumList(deviceId)?.find((item) => item.key === key);
  if (!album) throw new ApiError(404);
  const order = cache.get<string[]>(deviceId, keys.order(key)) ?? [];
  const inside = cachedVideos(deviceId).filter((video) => video.albumKeys.includes(key));
  const rank = (video: Video) => {
    const at = order.indexOf(video.id);
    return at < 0 ? order.length + video.createdAt / 1e15 : at;
  };
  return { album, videos: [...inside].sort((a, b) => rank(a) - rank(b)) };
};

/** Videos on their way here are shown as uploads, in front of the ones already there. */
const withPending = (deviceId: string, videos: ReadonlyArray<Video>) => {
  const have = new Set(videos.map((video) => video.id));
  return [...pendingVideos(deviceId).filter((video) => !have.has(video.id)), ...videos];
};

// A replay changed the device: take its answers again, then forget what was only a guess.
onDrained(async (deviceId) => {
  const videos = await send(deviceId, { method: "GET", path: "/v1/videos" });
  if (videos.status === 200) putVideos(deviceId, videos.json as Video[]);
  const albums = await send(deviceId, { method: "GET", path: "/v1/albums" });
  if (albums.status === 200) {
    cache.set(deviceId, keys.albums, albums.json);
    recount(deviceId, cachedVideos(deviceId));
  }
  for (const key of ["household", "overview", "motion", "viewing"] as const) {
    const path = key === "motion" || key === "viewing" ? `/v1/settings/${key}` : `/v1/${key}`;
    const reply = await send(deviceId, { method: "GET", path });
    if (reply.status === 200) cache.set(deviceId, key, reply.json);
  }
});

export const lanLibrary: LibraryApi = {
  videos: async () => {
    const id = requireDevice();
    const list = await read<Video[]>(id, keys.videos, "/v1/videos");
    recount(id, list);
    return withPending(id, list);
  },
  video: async (_h, videoId) => {
    const id = requireDevice();
    const pending = pendingVideos(id).find((video) => video.id === videoId);
    const list = await read<Video[]>(id, keys.videos, "/v1/videos");
    const found = list.find((video) => video.id === videoId) ?? pending;
    if (!found) throw new ApiError(404);
    return found;
  },
  updateVideo: async (_h, videoId, details) => {
    const id = requireDevice();
    const video = needVideos(id).find((item) => item.id === videoId);
    if (!video) throw new ApiError(404);
    const diff = difference(video, details);
    if (Object.keys(diff).length === 0) return video;
    return mutate(
      id,
      { method: "PATCH", path: `/v1/videos/${encode(videoId)}`, body: diff },
      (reply) =>
        reply
          ? putVideo(id, reply as Video)
          : change(id, videoId, (current) => withDetails(current, diff)),
    );
  },
  publish: async (_h, videoId, choice) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "POST", path: `/v1/videos/${encode(videoId)}/publish`, body: choice },
      (reply) =>
        reply
          ? putVideo(id, reply as Video)
          : change(id, videoId, (video) => ({
              ...video,
              status: "published",
              contentLanguage: choice.contentLanguage,
              albumKeys: [...choice.albumKeys],
              publishedAt: video.publishedAt ?? Date.now(),
            })),
    );
  },
  unpublish: async (_h, videoId) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "POST", path: `/v1/videos/${encode(videoId)}/unpublish` },
      (reply) =>
        reply
          ? putVideo(id, reply as Video)
          : change(id, videoId, (video) => ({ ...video, status: "draft", publishedAt: null })),
    );
  },
  hide: async (_h, videoId) => {
    const id = requireDevice();
    return mutate(id, { method: "POST", path: `/v1/videos/${encode(videoId)}/hide` }, (reply) =>
      reply
        ? putVideo(id, reply as Video)
        : change(id, videoId, (video) => ({ ...video, status: "hidden" })),
    );
  },
  // Deleting for good needs the device's answer: no queueing, no guess.
  deleteVideo: async (_h, videoId, permanent) => {
    const id = requireDevice();
    // Still on its way: nothing exists on the device to delete, only the send to drop.
    if (transferQueue.snapshot().has(videoId)) {
      try {
        await transferQueue.cancel(videoId);
        return;
      } catch (error) {
        // It got there first: deleting goes to the device after all.
        if (!isAlreadyAdded(error)) throw error;
      }
    }
    const reply = await send(id, {
      method: "DELETE",
      path: `/v1/videos/${encode(videoId)}${permanent ? "?confirm=permanent" : ""}`,
    });
    if (reply.status >= 300) throw refuse(reply);
    putVideos(
      id,
      cachedVideos(id).filter((video) => video.id !== videoId),
    );
  },
  setThumbnail: async (_h, videoId, picture) => {
    const id = requireDevice();
    const file = new File(Paths.cache, `lan-thumbnail-${randomUUID()}.jpg`);
    file.write(
      picture instanceof Uint8Array ? picture : new Uint8Array(await picture.arrayBuffer()),
    );
    try {
      const reply = await send(id, {
        method: "PUT",
        path: `/v1/videos/${encode(videoId)}/thumbnail`,
        bodyFile: file.uri,
        headers: { "Content-Type": "image/jpeg" },
      });
      if (reply.status >= 300) throw refuse(reply);
      return putVideo(id, reply.json as Video);
    } finally {
      try {
        file.delete();
      } catch {
        // A cache file.
      }
    }
  },
  resetThumbnail: async (_h, videoId) => {
    const id = requireDevice();
    const reply = await send(id, {
      method: "DELETE",
      path: `/v1/videos/${encode(videoId)}/thumbnail`,
    });
    if (reply.status >= 300) throw refuse(reply);
    return putVideo(id, reply.json as Video);
  },

  albums: async () => {
    const id = requireDevice();
    const list = await read<AlbumSummary[]>(id, keys.albums, "/v1/albums");
    return list;
  },
  album: async (_h, key) => {
    const id = requireDevice();
    // The kept videos and albums are enough to draw it, and already include queued edits.
    if (pendingCount(id) > 0 || reachOf(id) === "offline") return albumDetail(id, key);
    try {
      const detail = await read<AlbumDetail>(id, `album:${key}`, `/v1/albums/${encode(key)}`);
      cache.set(
        id,
        keys.order(key),
        detail.videos.map((video) => video.id),
      );
      return detail;
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) return albumDetail(id, key);
      throw error;
    }
  },
  createAlbum: async (_h, input) => {
    const id = requireDevice();
    const key = randomUUID();
    const body = { ...input, key };
    return mutate(id, { method: "POST", path: "/v1/albums", body }, (reply) => {
      const list = albumList(id) ?? [];
      const summary: AlbumSummary = reply
        ? (reply as AlbumSummary)
        : {
            key,
            artwork: input.artwork,
            labels: labelsOf(input),
            videoCount: 0,
            publishedCount: 0,
          };
      cache.set(id, keys.albums, [...list.filter((album) => album.key !== summary.key), summary]);
      return summary;
    });
  },
  updateAlbum: async (_h, key, input) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "PUT", path: `/v1/albums/${encode(key)}`, body: input },
      (reply) => {
        const list = albumList(id) ?? [];
        const found = list.find((album) => album.key === key);
        if (!found) throw new ApiError(404);
        const next: AlbumSummary = reply
          ? (reply as AlbumSummary)
          : { ...found, artwork: input.artwork, labels: labelsOf(input) };
        cache.set(
          id,
          keys.albums,
          list.map((album) => (album.key === key ? next : album)),
        );
        return next;
      },
    );
  },
  deleteAlbum: async (_h, key) => {
    const id = requireDevice();
    await mutate(id, { method: "DELETE", path: `/v1/albums/${encode(key)}` }, () => {
      cache.set(
        id,
        keys.albums,
        (albumList(id) ?? []).filter((album) => album.key !== key),
      );
      putVideos(
        id,
        cachedVideos(id).map((video) => ({
          ...video,
          albumKeys: video.albumKeys.filter((albumKey) => albumKey !== key),
        })),
      );
    });
  },
  reorderAlbum: async (_h, key, videoIds) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "PUT", path: `/v1/albums/${encode(key)}/order`, body: { videoIds } },
      () => {
        cache.set(id, keys.order(key), [...videoIds]);
        return albumDetail(id, key);
      },
    );
  },
  removeFromAlbum: async (_h, key, videoId) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "DELETE", path: `/v1/albums/${encode(key)}/videos/${encode(videoId)}` },
      () => {
        change(id, videoId, (video) => ({
          ...video,
          albumKeys: video.albumKeys.filter((albumKey) => albumKey !== key),
        }));
        return albumDetail(id, key);
      },
    );
  },

  // What is queued here counts too. A device out of reach, or from before this, says nothing.
  known: async (_h, fingerprints) => {
    const id = requireDevice();
    const there = await send(id, {
      method: "POST",
      path: "/v1/videos/known",
      bodyText: JSON.stringify({ fingerprints }),
    })
      .then((reply) => (reply.status === 200 ? (reply.json as string[]) : []))
      .catch(() => []);
    return [...new Set([...there, ...sendingFingerprints(id, fingerprints)])];
  },

  // A video goes through the queue (`queue`), which keeps the file and resumes.
  uploads: {
    start: async () => {
      throw new ApiError(501);
    },
    status: async () => {
      throw new ApiError(501);
    },
    sendPart: async () => {
      throw new ApiError(501);
    },
    complete: async () => {
      throw new ApiError(501);
    },
    cancel: async () => {},
  },
  queue: transferQueue,
  addFromDevice: async () => {
    throw new ApiError(501);
  },

  childFeed: async (childId): Promise<ChildFeed> => {
    const id = requireDevice();
    const query = childId ? `?child=${encode(childId)}` : "";
    const reply = await send(id, { method: "GET", path: `/v1/child-feed${query}` });
    if (reply.status !== 200) throw refuse(reply);
    return reply.json as ChildFeed;
  },

  albumAudience: async () =>
    read<Record<string, string[]>>(requireDevice(), "audience", "/v1/audience"),
  setAlbumAudience: async (_h, key, childIds) => {
    const id = requireDevice();
    return mutate(
      id,
      { method: "PUT", path: `/v1/albums/${encode(key)}/audience`, body: { childIds } },
      () => {
        const kept = { ...(cache.get<Record<string, string[]>>(id, "audience") ?? {}) };
        if (childIds.length > 0) kept[key] = [...childIds];
        else delete kept[key];
        cache.set(id, "audience", kept);
      },
    );
  },
};

export type { ContentLanguage };
