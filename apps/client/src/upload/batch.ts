/**
 * Several videos added at once. The queue lives outside any screen, so moving
 * around the app does not stop it; closing the app does, for whatever the backend
 * does not hold yet.
 *
 * At most two videos are being sent at a time, each read a part at a time. A video
 * that fails does not stop the others. What happens to a video once the backend has
 * it (being prepared, published if asked) is followed here until it is final.
 */
import type { ContentLanguage, MediaFailure, Video } from "@littleloop/shared";
import { isVideoFileName, maxUploadBytes, titleMaxLength } from "@littleloop/shared/library";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useSyncExternalStore } from "react";
import { ApiError, alreadyAdded, isAlreadyAdded } from "../backend/errors.ts";
import type { Backend } from "../backend/types.ts";
import { videoRoom } from "../entitlement/freeTier";
import { alreadyThere, fingerprintOf } from "./fingerprint.ts";
import { inspect } from "./inspect";
import { discardCopy, type PickedFile } from "./source";
import { cancelUpload, resumeUpload, settled, startUpload, transferOf } from "./uploader.ts";

/**
 * - `waiting`: its turn has not come
 * - `starting`: being checked and announced
 * - `sending`: bytes are on their way
 * - `preparing`: the backend has it, and is making it ready
 * - `done`: a draft, or published
 * - `failed`: `reason` says why; `retryable` whether trying again could help
 * - `locked`: over the free tier's limit; kept until the household is unlocked
 * - `skipped`: the library has this file already; kept in case it is wanted twice
 */
export type BatchState =
  | "waiting"
  | "starting"
  | "sending"
  | "preparing"
  | "done"
  | "failed"
  | "locked"
  | "skipped";

export interface BatchItem {
  readonly key: string;
  readonly householdId: string;
  readonly name: string;
  readonly size: number;
  readonly state: BatchState;
  readonly sent: number;
  /** A media failure, a server's reason, `offline` or `publish`; `already-added` when done. */
  readonly reason: string | null;
  readonly retryable: boolean;
  readonly videoId: string | null;
  /** Publish it once it is ready; otherwise it stays a draft. */
  readonly publish: boolean;
  /** LAN: the child's device is out of reach, and it will go by itself. */
  readonly awaitingDevice: boolean;
}

export interface Batch {
  readonly items: ReadonlyArray<BatchItem>;
  /** The server asked us to wait: too much is on its way already. */
  readonly holding: boolean;
}

export interface BatchChoice {
  readonly contentLanguage: ContentLanguage;
  readonly albumKeys: ReadonlyArray<string>;
  readonly publish: boolean;
}

interface Job {
  readonly file: PickedFile;
  readonly choice: BatchChoice;
  readonly householdId: string;
  readonly backend: Backend;
  /** Add it even if the library has this file already. */
  anyway?: boolean;
}

const concurrency = 2;
const holdMs = 15_000;
const followMs = 1500;
const keepAwakeTag = "littleloop.batch";

/** Trying these again would end the same way. */
const hopeless: ReadonlyArray<string> = [
  "unsupported-format",
  "no-video",
  "damaged",
  "too-large",
  "too-long",
];

let batch: Batch = { items: [], holding: false };
const jobs = new Map<string, Job>();
const listeners = new Set<() => void>();
let active = 0;
let count = 0;
let holdUntil = 0;
let holdTimer: ReturnType<typeof setTimeout> | null = null;
let followTimer: ReturnType<typeof setTimeout> | null = null;
let awake = false;

const warn = (event: { preventDefault: () => void }) => event.preventDefault();

/** Still being sent from this app, so leaving it now would lose something. */
export const needsApp = (item: BatchItem) => {
  if (item.state === "waiting" || item.state === "starting") return true;
  if (item.state !== "sending") return false;
  // A backend with its own queue keeps its copy, and carries on after a restart.
  return !jobs.get(item.key)?.backend.library.queue;
};

const guardLeaving = () => {
  const busy = batch.items.some(needsApp);
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    if (busy) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  }
  // A screen that sleeps stops the sending with it.
  if (busy === awake) return;
  awake = busy;
  if (busy) void activateKeepAwakeAsync(keepAwakeTag).catch(() => {});
  else void deactivateKeepAwake(keepAwakeTag).catch(() => {});
};

const publishState = (next: Partial<Batch>) => {
  batch = { ...batch, ...next };
  guardLeaving();
  for (const listener of listeners) listener();
};

const find = (key: string) => batch.items.find((item) => item.key === key);

const change = (key: string, patch: Partial<BatchItem>) => {
  if (!find(key)) return;
  publishState({
    items: batch.items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
  });
};

const fail = (key: string, reason: string, retryable = !hopeless.includes(reason)) =>
  change(key, { state: "failed", reason, retryable, awaitingDevice: false });

const drop = (key: string) => {
  const job = jobs.get(key);
  if (job) discardCopy(job.file);
  jobs.delete(key);
  publishState({ items: batch.items.filter((item) => item.key !== key) });
};

const finish = (key: string, video: Video) => {
  const job = jobs.get(key);
  if (job) discardCopy(job.file);
  change(key, {
    state: "done",
    reason: null,
    sent: find(key)?.size ?? 0,
    publish: video.status === "published",
    awaitingDevice: false,
  });
};

/** The free tier is full: this one and everything behind it waits for the unlock. */
const lock = (key: string) => {
  publishState({
    items: batch.items.map((item) =>
      item.key === key || item.state === "waiting"
        ? { ...item, state: "locked" as const, reason: "limit-videos" }
        : item,
    ),
  });
};

const hold = () => {
  holdUntil = Date.now() + holdMs;
  if (holdTimer) clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    holdTimer = null;
    publishState({ holding: false });
    pump();
  }, holdMs);
  publishState({ holding: true });
};

const failedWith = (key: string, error: unknown) => {
  if (!(error instanceof ApiError)) return fail(key, "offline", true);
  const { reason } = error.refusal;
  if (error.status === 429 && (reason === "uploads-busy" || reason === "jobs-busy")) {
    change(key, { state: "waiting" });
    return hold();
  }
  if (error.status === 402) return lock(key);
  // A proxy or tunnel answers for a server that is not there, and gives no reason.
  if (error.status >= 500 && !reason) return fail(key, "offline", true);
  fail(key, reason ?? "internal");
};

/** Room is checked and taken one video at a time, or two could take the last place. */
let admitting: Promise<unknown> = Promise.resolve();
const admit = <T>(work: () => Promise<T>) => {
  const next = admitting.then(work, work);
  admitting = next.catch(() => {});
  return next;
};

const titleOf = (name: string) => name.replace(/\.[^.]*$/, "").slice(0, titleMaxLength);

const precheck = async (file: PickedFile): Promise<MediaFailure | null> => {
  if (!isVideoFileName(file.name)) return "unsupported-format";
  if (file.size > maxUploadBytes) return "too-large";
  if (file.size === 0) return "damaged";
  const looked = await inspect(file).catch(() => null);
  return looked && !looked.ok ? looked.failure : null;
};

/** Waits for an upload in parts to stop, and says what became of it. */
const followUpload = async (key: string, videoId: string) => {
  const transfer = await settled(videoId);
  // Cancelled: whoever removed it has dealt with the item.
  if (!transfer) return;
  if (transfer.state === "done") {
    change(key, { state: "preparing", sent: transfer.size });
    follow();
  } else if (transfer.state === "refused") {
    // The server threw away what it had, so a retry starts over.
    change(key, { videoId: null, sent: 0 });
    fail(key, transfer.reason ?? "internal");
  } else {
    fail(key, "offline", true);
  }
};

const send = async (key: string) => {
  const job = jobs.get(key);
  const item = find(key);
  if (!job || !item) return;
  const { backend, householdId, file, choice } = job;
  /** Removed while we were waiting for something. */
  const removed = () => !jobs.has(key);

  try {
    // Stopped half way: only what the server does not have yet is sent.
    if (item.videoId && transferOf(item.videoId)?.state === "stopped") {
      change(key, { state: "sending", reason: null });
      resumeUpload(item.videoId);
      await followUpload(key, item.videoId);
      return;
    }

    const problem = await precheck(file);
    if (removed()) return;
    if (problem) return fail(key, problem);

    const fingerprint = await fingerprintOf(file);
    if (removed()) return;

    // Asked in turn too, so the second of two identical files finds the first.
    const videoId = await admit(async () => {
      if (removed()) return null;
      if (fingerprint && !job.anyway && (await alreadyThere(backend, householdId, fingerprint))) {
        return "skip" as const;
      }
      if ((await videoRoom(backend, householdId)) < 1) return null;
      return startUpload(backend, householdId, file, {
        title: titleOf(file.name),
        contentLanguage: choice.contentLanguage,
        albumKeys: [...choice.albumKeys],
        ...(choice.publish ? { publish: true } : {}),
        ...(fingerprint ? { fingerprint } : {}),
      });
    });
    if (videoId === "skip") {
      change(key, { state: "skipped" });
      return;
    }
    if (videoId === null) {
      if (!removed()) lock(key);
      return;
    }
    if (removed()) {
      await discardVideo(backend, householdId, videoId);
      return;
    }

    if (backend.library.queue) {
      change(key, { videoId, state: "sending" });
      follow();
    } else if (backend.capabilities.deviceLibrary) {
      change(key, { videoId, state: "preparing", sent: file.size });
      follow();
    } else {
      change(key, { videoId, state: "sending" });
      const stop = watchProgress(key, videoId);
      try {
        await followUpload(key, videoId);
      } finally {
        stop();
      }
    }
  } catch (error) {
    if (!removed()) failedWith(key, error);
  }
};

/** Copies an upload's bytes into its item, a few times a second at most. */
const watchProgress = (key: string, videoId: string) => {
  const timer = setInterval(() => {
    const transfer = transferOf(videoId);
    if (transfer && transfer.sent !== find(key)?.sent) change(key, { sent: transfer.sent });
  }, 400);
  return () => clearInterval(timer);
};

const pump = () => {
  while (active < concurrency && Date.now() >= holdUntil) {
    const next = batch.items.find((item) => item.state === "waiting");
    if (!next) return;
    active += 1;
    change(next.key, { state: "starting", reason: null });
    void send(next.key).finally(() => {
      active -= 1;
      pump();
    });
  }
};

/** What a queue of the backend's own says about the videos it is sending. */
const followQueue = (item: BatchItem, job: Job) => {
  const queue = job.backend.library.queue;
  if (!queue || !item.videoId) return;
  const transfer = queue.snapshot().get(item.videoId);
  // Gone from the queue, or about to go: delivered.
  if (!transfer || transfer.state === "done") {
    change(item.key, { state: "preparing", sent: item.size, awaitingDevice: false });
  } else if (transfer.state === "refused") {
    // The queue keeps the copy, so trying again (after making room there) is possible.
    fail(item.key, transfer.reason ?? "internal");
  } else if (
    transfer.sent !== item.sent ||
    (transfer.state === "waiting") !== item.awaitingDevice
  ) {
    change(item.key, { sent: transfer.sent, awaitingDevice: transfer.state === "waiting" });
  }
};

/** Videos the backend is making ready: drafts to publish, failures to report. */
const followPreparing = async () => {
  const preparing = batch.items.filter((item) => item.state === "preparing");
  const libraries = new Map<string, Video[] | null>();
  for (const item of preparing) {
    const job = jobs.get(item.key);
    if (!job || !item.videoId) continue;
    let videos = libraries.get(job.householdId);
    if (videos === undefined) {
      // Not answering is not a failure: asked again next time.
      videos = await job.backend.library.videos(job.householdId).catch(() => null);
      libraries.set(job.householdId, videos);
    }
    if (!videos || find(item.key)?.state !== "preparing") continue;
    const video = videos.find((entry) => entry.id === item.videoId);
    if (!video) {
      // Deleted from the library in the meantime.
      drop(item.key);
    } else if (video.status === "failed") {
      // Only a copy this app still holds can be sent again.
      const kept = !job.backend.capabilities.deviceLibrary && !job.backend.library.queue;
      const reason = video.failure ?? "internal";
      fail(item.key, reason, kept && !hopeless.includes(reason));
    } else if (video.status === "draft" && item.publish && video.publishWhenReady === undefined) {
      // A backend that predates publishing by itself: the request is still unfinished.
      // One that knows of it has published already, so a draft here was a parent's choice.
      try {
        finish(
          item.key,
          await job.backend.library.publish(job.householdId, video.id, {
            albumKeys: video.albumKeys,
            contentLanguage: video.contentLanguage,
          }),
        );
      } catch {
        fail(item.key, "publish", true);
      }
    } else if (video.status !== "processing" && video.status !== "uploading") {
      finish(item.key, video);
    }
  }
};

const following = () =>
  batch.items.some(
    (item) =>
      item.state === "preparing" ||
      (item.state === "sending" && jobs.get(item.key)?.backend.library.queue),
  );

const follow = () => {
  if (followTimer) return;
  followTimer = setTimeout(async () => {
    for (const item of batch.items) {
      const job = jobs.get(item.key);
      if (item.state === "sending" && job) followQueue(item, job);
    }
    await followPreparing().catch(() => {});
    followTimer = null;
    if (following()) follow();
  }, followMs);
};

export const addBatch = (
  backend: Backend,
  householdId: string,
  files: ReadonlyArray<PickedFile>,
  choice: BatchChoice,
) => {
  const added = files.map((file): BatchItem => {
    count += 1;
    const key = `batch-${count}`;
    jobs.set(key, { file, choice, householdId, backend });
    return {
      key,
      householdId,
      name: file.name,
      size: file.size,
      state: "waiting",
      sent: 0,
      reason: null,
      retryable: false,
      videoId: null,
      publish: choice.publish,
      awaitingDevice: false,
    };
  });
  // An earlier batch's finished videos are not news any more.
  clearFinished();
  publishState({ items: [...batch.items, ...added] });
  pump();
};

/** Throws away a video that was started here and is not wanted any more. */
const discardVideo = async (backend: Backend, householdId: string, videoId: string) => {
  try {
    if (backend.library.queue || transferOf(videoId)) {
      await cancelUpload(backend, householdId, videoId);
    } else {
      await backend.library.deleteVideo(householdId, videoId, true);
    }
  } catch {
    // Out of reach: the backend drops an unfinished upload by itself.
  }
};

export const retryItem = async (key: string) => {
  const job = jobs.get(key);
  const item = find(key);
  if (!job || item?.state !== "failed" || !item.retryable) return;
  const { backend, householdId } = job;
  const { videoId } = item;

  if (videoId && item.reason === "publish") {
    change(key, { state: "preparing", reason: null });
    follow();
    return;
  }
  const queue = backend.library.queue;
  if (videoId && queue?.snapshot().has(videoId)) {
    change(key, { state: "sending", reason: null });
    try {
      // One at a time with the others, as this takes a place in the library again.
      await admit(() => queue.retry(videoId));
    } catch (error) {
      // No room: it stays listed, to try again once there is some.
      fail(key, (error instanceof ApiError && error.refusal.reason) || "internal", true);
      return;
    }
    follow();
    return;
  }
  if (videoId && transferOf(videoId)?.state !== "stopped") {
    // It arrived and then failed: that record goes before it is sent again.
    change(key, { state: "starting", reason: null, videoId: null, sent: 0 });
    await backend.library.deleteVideo(householdId, videoId, true).catch(() => {});
  }
  change(key, { state: "waiting", reason: null });
  pump();
};

export const retryFailed = () => {
  for (const item of batch.items) {
    if (item.state === "failed" && item.retryable) void retryItem(item.key);
  }
};

/** After unlocking, or after deleting something made room. */
export const addLocked = () => {
  publishState({
    items: batch.items.map((item) =>
      item.state === "locked" ? { ...item, state: "waiting" as const, reason: null } : item,
    ),
  });
  pump();
};

/** A file the library already has, wanted a second time. */
export const addAnyway = (key: string) => {
  const job = jobs.get(key);
  if (!job || find(key)?.state !== "skipped") return;
  job.anyway = true;
  change(key, { state: "waiting" });
  pump();
};

/** Takes one off the list, and out of the backend if it had not finished arriving. */
export const removeItem = async (key: string) => {
  const job = jobs.get(key);
  const item = find(key);
  if (!job || !item) return;
  const finished = item.state === "done" || item.state === "preparing";
  const queue = job.backend.library.queue;
  if (!finished && queue && item.videoId) {
    // The row stays until the queue has answered: the video may have got there first.
    try {
      await queue.cancel(item.videoId);
    } catch (error) {
      if (isAlreadyAdded(error)) {
        discardCopy(job.file);
        change(key, {
          state: "done",
          reason: alreadyAdded,
          sent: item.size,
          awaitingDevice: false,
        });
        return;
      }
    }
    drop(key);
    return;
  }
  drop(key);
  if (!finished && item.videoId) {
    await discardVideo(job.backend, job.householdId, item.videoId);
  }
};

/** Everything not yet with the backend. Videos that arrived stay. */
export const cancelRest = () => {
  const rest = batch.items.filter((item) =>
    ["waiting", "starting", "sending", "locked"].includes(item.state),
  );
  // Waiting ones first, so a slot that frees takes none of them up again.
  rest.sort((a, b) => Number(a.state !== "waiting") - Number(b.state !== "waiting"));
  for (const item of rest) void removeItem(item.key);
};

export const clearFinished = () => {
  for (const item of batch.items) {
    if (item.state === "done" || item.state === "skipped") drop(item.key);
  }
};

/** Access to the household ended: the list means nothing any more. */
export const forgetBatch = () => {
  for (const item of batch.items) drop(item.key);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const snapshot = () => batch;

export const useBatch = () => useSyncExternalStore(subscribe, snapshot, snapshot);
