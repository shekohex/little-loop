/**
 * "Copy my library", between this device's library and a server's.
 *
 * - `to-server`: every video on this device, with its title, translations,
 *   status (draft, published, hidden), albums, album order and its own picture,
 *   goes to the server by the same resumable upload the add-video screen uses.
 * - `to-device`: the server's published videos (and the albums they are in) are
 *   downloaded to this device, in parts that can be asked for again.
 *
 * Nothing is moved or deleted at the source. Each step is written to
 * `copy_item` as it happens, so an interruption (the app closing, the network
 * going, Cancel) is only a pause: starting again asks the server what it holds,
 * sends only what is missing, and skips what is already copied. A second copy
 * later copies only what was added since.
 */
import type { Video } from "@littleloop/shared";
import { File, FileMode, Paths } from "expo-file-system";
import { ApiError } from "../backend/errors.ts";
import { database } from "../backend/local/db.ts";
import { createLocalBackend } from "../backend/local/index.native";
import type { Backend } from "../backend/types.ts";
import { cachedFile } from "../upload/source.native";
import { sendUpload } from "../upload/uploader.ts";
import type { CopyContext, CopyDirection, CopyProgress, CopySummary } from "./types.ts";

export const copySupported = true;

/** What the screens may copy: a video that has been prepared, not one still arriving or failed. */
const ready = (video: Video) => ["draft", "published", "hidden"].includes(video.status);

const chunk = 4 * 1024 * 1024;
/** How long to wait for a server to prepare a video before moving on to the next. */
const prepareWaitMs = 10 * 60_000;

let local: Backend | null = null;
const device = () => {
  local ??= createLocalBackend();
  return local;
};

// --- What has been copied, kept in the device's own database -------------------------------

type Stage = "pending" | "sending" | "preparing" | "done" | "failed";

interface Item {
  readonly source_id: string;
  readonly target_id: string | null;
  readonly stage: Stage;
  readonly note: string | null;
}

const jobOf = (direction: CopyDirection, context: CopyContext) =>
  `${direction}|${context.origin}|${context.householdId}`;

/**
 * Videos the other direction made: a video sent to the server is on the server because
 * of this device, and one fetched from the server is here because of the server. Copying
 * back must not make a second one of it.
 */
const madeByOther = (direction: CopyDirection, context: CopyContext) =>
  new Set(
    items(jobOf(direction === "to-server" ? "to-device" : "to-server", context), "video")
      .filter((item) => item.stage === "done" && item.target_id)
      .map((item) => item.target_id as string),
  );

const items = (job: string, kind: "video" | "album") =>
  database().getAllSync<Item>(
    "select source_id, target_id, stage, note from copy_item where job_id = ? and kind = ?",
    job,
    kind,
  );

const save = (
  job: string,
  kind: "video" | "album",
  source: string,
  patch: { target?: string | null; stage: Stage; note?: string | null },
) => {
  database().runSync(
    `insert into copy_item (job_id, kind, source_id, target_id, stage, note, updated_at)
     values (?, ?, ?, ?, ?, ?, ?)
     on conflict (job_id, kind, source_id) do update set
       target_id = coalesce(?, copy_item.target_id), stage = excluded.stage,
       note = excluded.note, updated_at = excluded.updated_at`,
    job,
    kind,
    source,
    patch.target ?? null,
    patch.stage,
    patch.note ?? null,
    Date.now(),
    patch.target ?? null,
  );
};

const forgetTarget = (job: string, kind: "video" | "album", source: string) => {
  database().runSync(
    "update copy_item set target_id = null, stage = 'pending', note = null where job_id = ? and kind = ? and source_id = ?",
    job,
    kind,
    source,
  );
};

// --- Progress, as the screen sees it ------------------------------------------------------

const idle = (direction: CopyDirection): CopyProgress => ({
  direction,
  phase: "idle",
  total: 0,
  done: 0,
  failed: 0,
  waiting: 0,
  current: null,
  problem: null,
});

const progress = new Map<CopyDirection, CopyProgress>([
  ["to-server", idle("to-server")],
  ["to-device", idle("to-device")],
]);
const listeners = new Set<() => void>();
let active: { direction: CopyDirection; abort: AbortController } | null = null;

const publish = (direction: CopyDirection, patch: Partial<CopyProgress>) => {
  progress.set(direction, { ...(progress.get(direction) ?? idle(direction)), ...patch });
  for (const listener of listeners) listener();
};

const stopped = (error: unknown) =>
  error instanceof Error && (error.name === "AbortError" || error.message === "aborted");

const problemOf = (error: unknown): CopyProgress["problem"] => {
  if (error instanceof ApiError) {
    if (error.status === 413 || error.status === 507) return "full";
    if (error.status < 500 && error.status !== 408 && error.status !== 429) return "refused";
  }
  return "unreachable";
};

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      done();
    });
  });

const stem = (title: string) => title.replace(/[\\/:*?"<>|]/g, "_").slice(0, 80) || "video";

// --- Device -> server ---------------------------------------------------------------------

const localHousehold = async () => (await device().session.me())?.householdId ?? null;

const toServer = async (context: CopyContext, signal: AbortSignal) => {
  const { remote, householdId } = context;
  const mine = device();
  const localId = await localHousehold();
  if (!localId) {
    publish("to-server", { phase: "failed", problem: "no-library" });
    return;
  }
  const job = jobOf("to-server", context);
  const fromServer = madeByOther("to-server", context);
  const videos = (await mine.library.videos(localId))
    .filter(ready)
    .filter((video) => !fromServer.has(video.id));
  const have = new Map(items(job, "video").map((item) => [item.source_id, item]));

  // Albums first, so a video can be put in the right ones when it is sent.
  const albumTarget = new Map(items(job, "album").map((item) => [item.source_id, item.target_id]));
  const remoteAlbums = await remote.library.albums(householdId);
  for (const album of await mine.library.albums(localId)) {
    const known = albumTarget.get(album.key);
    if (known && remoteAlbums.some((one) => one.key === known)) continue;
    // The built-in collections have the same key on both sides.
    const same = remoteAlbums.find((one) => one.key === album.key);
    const target =
      same?.key ??
      (
        await remote.library.createAlbum(householdId, {
          artwork: album.artwork,
          labels: album.labels,
        })
      ).key;
    albumTarget.set(album.key, target);
    save(job, "album", album.key, { target, stage: "done" });
  }

  const wanted = videos.filter((video) => have.get(video.id)?.stage !== "done");
  const finished = videos.length - wanted.length;
  let done = finished;
  let failed = 0;
  publish("to-server", { total: videos.length, done, failed: 0, waiting: 0 });

  // Sent one at a time; the server prepares them while the next is on its way.
  const preparing: Array<{ video: Video; remoteId: string }> = [];
  for (const video of wanted) {
    if (signal.aborted) return;
    const uri = mine.media.source(mine.media.videoPath(video.id)).uri;
    const file = new File(uri);
    const name = `${stem(video.title)}.${uri.split(".").pop() ?? "mp4"}`;
    try {
      let remoteId = have.get(video.id)?.target_id ?? null;
      if (!remoteId) {
        const upload = await remote.library.uploads.start(householdId, {
          fileName: name,
          size: file.size,
          title: video.title,
          contentLanguage: video.contentLanguage,
          albumKeys: video.albumKeys.flatMap((key) => albumTarget.get(key) ?? []),
        });
        remoteId = upload.videoId;
        save(job, "video", video.id, { target: remoteId, stage: "sending" });
      }
      publish("to-server", { current: { name: video.title, sent: 0, size: file.size } });
      try {
        await sendUpload(remote, householdId, remoteId, cachedFile(uri, name), signal, (sent) =>
          publish("to-server", { current: { name: video.title, sent, size: file.size } }),
        );
      } catch (error) {
        if (signal.aborted) {
          // Throw away the half-sent copy: the next start sends it again from the beginning.
          await remote.library.uploads.cancel(householdId, remoteId).catch(() => {});
          forgetTarget(job, "video", video.id);
          return;
        }
        throw error;
      }
      save(job, "video", video.id, { target: remoteId, stage: "preparing" });
      preparing.push({ video, remoteId });
      publish("to-server", { waiting: preparing.length, current: null });
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && error.status < 500 && ![408, 429].includes(error.status)) {
        // This video is refused (too large, wrong kind): the rest go on.
        failed += 1;
        save(job, "video", video.id, {
          stage: "failed",
          note: error.refusal.reason ?? String(error.status),
        });
        publish("to-server", { failed, current: null, problem: problemOf(error) });
        continue;
      }
      publish("to-server", { phase: "stopped", problem: problemOf(error), current: null });
      return;
    }
  }

  // A video that was sent before an interruption but was not finished off yet.
  for (const item of have.values()) {
    if (item.stage === "preparing" && item.target_id) {
      const video = videos.find((one) => one.id === item.source_id);
      if (video && !preparing.some((one) => one.video.id === video.id)) {
        preparing.push({ video, remoteId: item.target_id });
      }
    }
  }
  publish("to-server", { waiting: preparing.length, current: null });

  // The server prepares each video; when it is ready it gets its details, status and picture.
  const started = Date.now();
  let queue = preparing;
  while (queue.length > 0 && !signal.aborted && Date.now() - started < prepareWaitMs) {
    const next: typeof queue = [];
    for (const entry of queue) {
      if (signal.aborted) return;
      try {
        const remoteVideo = await remote.library.video(householdId, entry.remoteId);
        if (remoteVideo.status === "failed") {
          failed += 1;
          save(job, "video", entry.video.id, {
            target: entry.remoteId,
            stage: "failed",
            note: remoteVideo.failure ?? "failed",
          });
          continue;
        }
        if (!ready(remoteVideo)) {
          next.push(entry);
          continue;
        }
        await finishOnServer(context, mine, entry.video, entry.remoteId, albumTarget);
        save(job, "video", entry.video.id, { target: entry.remoteId, stage: "done" });
        done += 1;
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) {
          // Gone from the server meanwhile: send it again next time.
          forgetTarget(job, "video", entry.video.id);
          continue;
        }
        publish("to-server", { phase: "stopped", problem: problemOf(error) });
        return;
      }
    }
    queue = next;
    publish("to-server", { done, failed, waiting: queue.length });
    if (queue.length > 0) await pause(2500, signal);
  }
  if (signal.aborted) return;

  await arrangeOnServer(context, mine, localId, albumTarget, job).catch(() => {});

  if (queue.length > 0) {
    // The server is still busy with them: a later start finishes them off.
    publish("to-server", { phase: "stopped", waiting: queue.length, problem: null });
  } else {
    publish("to-server", {
      phase: "done",
      done,
      failed,
      waiting: 0,
      current: null,
      problem: failed > 0 ? "refused" : null,
    });
  }
};

/** Titles, translations, status, albums and the parent's own picture, on the server's copy. */
const finishOnServer = async (
  context: CopyContext,
  mine: Backend,
  video: Video,
  remoteId: string,
  albumTarget: ReadonlyMap<string, string | null>,
) => {
  const { remote, householdId } = context;
  const albumKeys = video.albumKeys.flatMap((key) => albumTarget.get(key) ?? []);
  await remote.library.updateVideo(householdId, remoteId, {
    title: video.title,
    description: video.description,
    titles: video.titles,
    descriptions: video.descriptions,
    contentLanguage: video.contentLanguage,
    albumKeys,
  });
  if (video.status === "published" || video.status === "hidden") {
    await remote.library.publish(householdId, remoteId, {
      albumKeys,
      contentLanguage: video.contentLanguage,
    });
    if (video.status === "hidden") await remote.library.hide(householdId, remoteId);
  }
  if (video.customThumbnail) {
    const picture = await mine.media.fetch(mine.media.thumbnailPath(video));
    if (picture.ok) {
      await remote.library.setThumbnail(
        householdId,
        remoteId,
        new Uint8Array(await picture.arrayBuffer()),
      );
    }
  }
};

/** Puts each album's videos in the order they have here. Videos the server already had come after. */
const arrangeOnServer = async (
  context: CopyContext,
  mine: Backend,
  localId: string,
  albumTarget: ReadonlyMap<string, string | null>,
  job: string,
) => {
  const { remote, householdId } = context;
  const copied = new Map(items(job, "video").map((item) => [item.source_id, item.target_id]));
  for (const [localKey, remoteKey] of albumTarget) {
    if (!remoteKey) continue;
    const here = (await mine.library.album(localId, localKey)).videos.flatMap(
      (video) => copied.get(video.id) ?? [],
    );
    if (here.length < 2) continue;
    const there = (await remote.library.album(householdId, remoteKey)).videos.map(
      (video) => video.id,
    );
    const known = new Set(there);
    const order = [
      ...here.filter((id) => known.has(id)),
      ...there.filter((id) => !here.includes(id)),
    ];
    if (order.join() !== there.join()) {
      await remote.library.reorderAlbum(householdId, remoteKey, order);
    }
  }
};

// --- Server -> device ---------------------------------------------------------------------

/** Asks for a file in parts and writes each at its place, so what is already here is kept. */
const download = async (
  remote: Backend,
  path: string,
  target: File,
  signal: AbortSignal,
  onBytes: (have: number, total: number) => void,
) => {
  if (!target.exists) target.create({ intermediates: true });
  let have = target.size;
  let total = Number.POSITIVE_INFINITY;
  const handle = target.open(FileMode.WriteOnly);
  try {
    while (have < total) {
      const reply = await remote.media.fetch(path, {
        headers: { Range: `bytes=${have}-${have + chunk - 1}` },
        signal,
      });
      if (reply.status === 416) break;
      if (reply.status !== 206 && reply.status !== 200) throw new ApiError(reply.status);
      const bytes = new Uint8Array(await reply.arrayBuffer());
      const range = /\/(\d+)$/.exec(reply.headers.get("content-range") ?? "");
      if (reply.status === 200) {
        // The server sent the whole file: start over with it.
        handle.offset = 0;
        have = 0;
        total = bytes.length;
      } else {
        total = range ? Number(range[1]) : have + bytes.length;
      }
      if (bytes.length === 0) break;
      handle.offset = have;
      await handle.writeBytes(bytes);
      have += bytes.length;
      onBytes(have, total);
    }
  } finally {
    handle.close();
  }
  return have;
};

const toDevice = async (context: CopyContext, signal: AbortSignal) => {
  const { remote, householdId } = context;
  const mine = device();
  const localId = (await localHousehold()) ?? (await mine.household.create()).id;
  const job = jobOf("to-device", context);
  const sentFromHere = madeByOther("to-device", context);
  const videos = (await remote.library.videos(householdId))
    .filter((video) => video.status === "published")
    .filter((video) => !sentFromHere.has(video.id));
  const have = new Map(items(job, "video").map((item) => [item.source_id, item]));

  // The albums those videos are in. The same key means the same album, so asking twice makes one.
  const wantedKeys = new Set(videos.flatMap((video) => video.albumKeys));
  for (const album of await remote.library.albums(householdId)) {
    if (!wantedKeys.has(album.key)) continue;
    await mine.library.createAlbum(
      localId,
      { artwork: album.artwork, labels: album.labels },
      album.key,
    );
    save(job, "album", album.key, { target: album.key, stage: "done" });
  }

  const wanted = videos.filter((video) => have.get(video.id)?.stage !== "done");
  let done = videos.length - wanted.length;
  let failed = 0;
  publish("to-device", { total: videos.length, done, failed: 0, waiting: 0 });

  for (const video of wanted) {
    if (signal.aborted) return;
    const name = `${stem(video.title)}.mp4`;
    // One partial file per remote video, so an interrupted download carries on.
    const part = new File(Paths.cache, `copy-in-${video.id}.part`);
    try {
      let localVideoId = have.get(video.id)?.target_id ?? null;
      if (!localVideoId) {
        const size = await download(
          remote,
          remote.media.videoPath(video.id),
          part,
          signal,
          (sent, size) => publish("to-device", { current: { name: video.title, sent, size } }),
        );
        const added = await mine.library.addFromDevice(
          localId,
          { uri: part.uri, name, size },
          {
            title: video.title,
            contentLanguage: video.contentLanguage,
            albumKeys: video.albumKeys.filter((key) => wantedKeys.has(key)),
          },
        );
        localVideoId = added.id;
        save(job, "video", video.id, { target: localVideoId, stage: "preparing" });
      }
      publish("to-device", { current: null, waiting: 1 });
      await finishOnDevice(context, mine, localId, video, localVideoId, signal);
      if (signal.aborted) return;
      save(job, "video", video.id, { target: localVideoId, stage: "done" });
      done += 1;
      publish("to-device", { done, current: null, waiting: 0 });
    } catch (error) {
      if (signal.aborted || stopped(error)) return;
      if (error instanceof ApiError && error.status === 404) {
        failed += 1;
        save(job, "video", video.id, { stage: "failed", note: "missing" });
        publish("to-device", { failed, current: null });
        continue;
      }
      if (error instanceof ApiError && error.status === 422) {
        failed += 1;
        save(job, "video", video.id, { stage: "failed", note: "unsupported" });
        publish("to-device", { failed, current: null, problem: "refused" });
        continue;
      }
      publish("to-device", {
        phase: "stopped",
        problem: problemOf(error),
        current: null,
        waiting: 0,
      });
      return;
    }
  }
  if (signal.aborted) return;

  // Album order, as it is on the server.
  const copied = new Map(items(job, "video").map((item) => [item.source_id, item.target_id]));
  for (const key of wantedKeys) {
    try {
      const there = (await remote.library.album(householdId, key)).videos.flatMap(
        (video) => copied.get(video.id) ?? [],
      );
      const here = (await mine.library.album(localId, key)).videos.map((video) => video.id);
      if (there.length < 2) continue;
      const order = [
        ...there.filter((id) => here.includes(id)),
        ...here.filter((id) => !there.includes(id)),
      ];
      if (order.join() !== here.join()) await mine.library.reorderAlbum(localId, key, order);
    } catch {
      // Order is a nicety: the videos are all here.
    }
  }

  publish("to-device", {
    phase: "done",
    done,
    failed,
    waiting: 0,
    current: null,
    problem: failed > 0 ? "refused" : null,
  });
};

/** Waits for the device to read the file, then gives it its details and status. */
const finishOnDevice = async (
  context: CopyContext,
  mine: Backend,
  localId: string,
  video: Video,
  localVideoId: string,
  signal: AbortSignal,
) => {
  for (let tries = 0; tries < 240 && !signal.aborted; tries += 1) {
    const now = await mine.library.video(localId, localVideoId);
    if (now.status === "failed") throw new ApiError(422);
    if (ready(now)) break;
    await pause(1000, signal);
  }
  if (signal.aborted) return;
  const albumKeys = video.albumKeys;
  await mine.library.updateVideo(localId, localVideoId, {
    title: video.title,
    description: video.description,
    titles: video.titles,
    descriptions: video.descriptions,
    contentLanguage: video.contentLanguage,
    albumKeys,
  });
  await mine.library.publish(localId, localVideoId, {
    albumKeys,
    contentLanguage: video.contentLanguage,
  });
  if (video.customThumbnail) {
    const picture = await context.remote.media.fetch(context.remote.media.thumbnailPath(video));
    if (picture.ok) {
      await mine.library.setThumbnail(
        localId,
        localVideoId,
        new Uint8Array(await picture.arrayBuffer()),
      );
    }
  }
};

// --- The way in ---------------------------------------------------------------------------

export const copyLibrary = {
  progress: (direction: CopyDirection): CopyProgress => progress.get(direction) ?? idle(direction),
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  running: (): CopyDirection | null => active?.direction ?? null,

  /** What a copy would do now, from what this device and the earlier run know. */
  summary: async (direction: CopyDirection, context: CopyContext): Promise<CopySummary> => {
    const job = jobOf(direction, context);
    const earlier = items(job, "video");
    const copied = earlier.filter((item) => item.stage === "done");
    let eligible: ReadonlyArray<Video>;
    if (direction === "to-server") {
      const localId = await localHousehold();
      const fromServer = madeByOther("to-server", context);
      eligible = localId
        ? (await device().library.videos(localId))
            .filter(ready)
            .filter((v) => !fromServer.has(v.id))
        : [];
    } else {
      const sentFromHere = madeByOther("to-device", context);
      eligible = (await context.remote.library.videos(context.householdId))
        .filter((video) => video.status === "published")
        .filter((video) => !sentFromHere.has(video.id));
    }
    const doneIds = new Set(copied.map((item) => item.source_id));
    const pending = eligible.filter((video) => !doneIds.has(video.id)).length;
    return {
      eligible: eligible.length,
      copied: eligible.length - pending,
      pending,
      interrupted: earlier.some((item) => item.stage === "sending" || item.stage === "preparing"),
    };
  },

  /** Starts, or carries on. One copy at a time. */
  start: (direction: CopyDirection, context: CopyContext) => {
    if (active) return;
    const abort = new AbortController();
    active = { direction, abort };
    publish(direction, { ...idle(direction), phase: "running" });
    void (async () => {
      try {
        await (direction === "to-server" ? toServer : toDevice)(context, abort.signal);
      } catch (error) {
        if (!abort.signal.aborted && !stopped(error)) {
          publish(direction, { phase: "stopped", problem: problemOf(error), current: null });
        }
      } finally {
        // Whatever the work left, a cancel is a stop, not an error.
        if (abort.signal.aborted) {
          publish(direction, { phase: "stopped", problem: null, current: null, waiting: 0 });
        }
        active = null;
        for (const listener of listeners) listener();
      }
    })();
  },

  /** Stops after the part in flight; what was copied stays, and the next start goes on from there. */
  cancel: async () => {
    active?.abort.abort();
  },
};
