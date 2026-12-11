/**
 * Uploads in progress. They live outside any screen, so moving around the app
 * does not stop one. A part that fails is retried; an upload that stops can be
 * continued and only sends what the server does not have yet.
 */
import type { NewUpload } from "@littleloop/shared";
import { useSyncExternalStore } from "react";
import { useBackend } from "../backend/BackendProvider.tsx";
import { ApiError } from "../backend/errors.ts";
import type { Backend } from "../backend/types.ts";
import type { PickedFile } from "./source";

export interface Transfer {
  readonly videoId: string;
  readonly householdId: string;
  readonly name: string;
  readonly size: number;
  readonly sent: number;
  /**
   * `stopped` can be continued; `refused` is gone from the server; `waiting` is
   * held by the backend, which sends it by itself when the device is in reach.
   */
  readonly state: "sending" | "stopped" | "waiting" | "refused" | "done";
  /** Why the server refused it. */
  readonly reason: string | null;
}

let transfers: ReadonlyMap<string, Transfer> = new Map();
const listeners = new Set<() => void>();
const files = new Map<string, PickedFile>();
const aborts = new Map<string, AbortController>();
/** Where each upload goes, so it carries on to the same place after a screen is gone. */
const backends = new Map<string, Backend>();

const warn = (event: { preventDefault: () => void }) => event.preventDefault();

const publish = (next: ReadonlyMap<string, Transfer>) => {
  transfers = next;
  // Closing the tab would lose the file we are reading from.
  const busy = [...next.values()].some((transfer) => transfer.state === "sending");
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    if (busy) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  }
  for (const listener of listeners) listener();
};

const change = (videoId: string, patch: Partial<Transfer>) => {
  const transfer = transfers.get(videoId);
  if (transfer) publish(new Map(transfers).set(videoId, { ...transfer, ...patch }));
};

const forget = (videoId: string) => {
  files.delete(videoId);
  aborts.delete(videoId);
  backends.delete(videoId);
  const next = new Map(transfers);
  next.delete(videoId);
  publish(next);
};

const pause = (milliseconds: number) => new Promise((done) => setTimeout(done, milliseconds));

/** A refusal will be refused again; a dropped connection may not be. */
const final = (error: unknown) =>
  error instanceof ApiError && error.status < 500 && ![408, 429].includes(error.status);

/**
 * Sends every part the backend does not have yet and finishes the upload, so a
 * retry (or a new start after the app closed) only sends what is missing. The
 * file is read a part at a time; `sent` is called with the bytes the backend now
 * holds. Used by the upload screens and by "Copy my library".
 */
export const sendUpload = async (
  backend: Backend,
  householdId: string,
  videoId: string,
  file: Pick<PickedFile, "read">,
  signal: AbortSignal,
  sent: (bytes: number) => void,
) => {
  const upload = await backend.library.uploads.status(householdId, videoId);
  const have = new Set(upload.received);
  const length = (part: number) =>
    Math.min(upload.partBytes, upload.size - (part - 1) * upload.partBytes);
  let total = upload.received.reduce((sum, part) => sum + length(part), 0);
  sent(total);

  for (let part = 1; part <= upload.partCount; part += 1) {
    if (have.has(part)) continue;
    const start = (part - 1) * upload.partBytes;
    const bytes = await file.read(start, start + length(part));
    for (let attempt = 1; ; attempt += 1) {
      try {
        await backend.library.uploads.sendPart(householdId, videoId, part, bytes, signal);
        break;
      } catch (error) {
        if (signal.aborted || final(error) || attempt === 4) throw error;
        await pause(attempt * 1000);
      }
    }
    total += length(part);
    sent(total);
  }

  await backend.library.uploads.complete(householdId, videoId);
};

const run = async (videoId: string) => {
  const transfer = transfers.get(videoId);
  const file = files.get(videoId);
  const backend = backends.get(videoId);
  if (!transfer || !file || !backend) return;
  const { householdId } = transfer;
  const abort = new AbortController();
  aborts.set(videoId, abort);
  change(videoId, { state: "sending", reason: null });

  try {
    await sendUpload(backend, householdId, videoId, file, abort.signal, (sent) =>
      change(videoId, { sent }),
    );
    change(videoId, { state: "done" });
    files.delete(videoId);
  } catch (error) {
    if (abort.signal.aborted) return;
    if (error instanceof ApiError && (error.status === 422 || error.status === 404)) {
      change(videoId, { state: "refused", reason: error.refusal.reason ?? null });
      files.delete(videoId);
    } else {
      change(videoId, { state: "stopped" });
    }
  }
};

/**
 * A backend that keeps the library on this device takes the file in at once.
 * Otherwise this tells the server about the file and starts sending it.
 */
export const startUpload = async (
  backend: Backend,
  householdId: string,
  file: PickedFile,
  details: Omit<NewUpload, "fileName" | "size">,
) => {
  // A backend with its own queue keeps the file and the progress itself.
  if (backend.library.queue && file.uri) {
    return backend.library.queue.add(
      householdId,
      { uri: file.uri, name: file.name, size: file.size },
      details,
    );
  }
  if (backend.capabilities.deviceLibrary && file.uri) {
    const video = await backend.library.addFromDevice(
      householdId,
      { uri: file.uri, name: file.name, size: file.size },
      details,
    );
    return video.id;
  }
  const upload = await backend.library.uploads.start(householdId, {
    ...details,
    fileName: file.name,
    size: file.size,
  });
  const { videoId } = upload;
  files.set(videoId, file);
  backends.set(videoId, backend);
  publish(
    new Map(transfers).set(videoId, {
      videoId,
      householdId,
      name: file.name,
      size: file.size,
      sent: 0,
      state: "sending",
      reason: null,
    }),
  );
  void run(videoId);
  return videoId;
};

export const resumeUpload = (videoId: string) => void run(videoId);

export const transferOf = (videoId: string) => transfers.get(videoId) ?? null;

/** Once an upload stops sending: done, stopped or refused. `null` if it was cancelled. */
export const settled = (videoId: string) =>
  new Promise<Transfer | null>((resolve) => {
    const check = () => {
      const transfer = transferOf(videoId);
      if (transfer?.state === "sending") return;
      listeners.delete(check);
      resolve(transfer);
    };
    listeners.add(check);
    check();
  });

/** Stops sending and has the server throw away what arrived. */
export const cancelUpload = async (backend: Backend, householdId: string, videoId: string) => {
  // The queue says so itself if it is too late to cancel.
  if (backend.library.queue) {
    await backend.library.queue.cancel(videoId);
    return;
  }
  aborts.get(videoId)?.abort();
  try {
    await backend.library.uploads.cancel(householdId, videoId);
  } catch (error) {
    // Already gone is as good as cancelled.
    if (!(error instanceof ApiError && error.status === 404)) {
      change(videoId, { state: "stopped" });
      throw error;
    }
  }
  forget(videoId);
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Some file is being read and sent from this app right now. */
export const useSendingFile = () =>
  useSyncExternalStore(
    subscribe,
    () => [...transfers.values()].some((transfer) => transfer.state === "sending"),
    () => false,
  );

const noop = () => () => {};

export const useTransfer = (videoId: string | null | undefined) => {
  const queue = useBackend().library.queue;
  const own = useSyncExternalStore(
    subscribe,
    () => (videoId ? (transfers.get(videoId) ?? null) : null),
    () => null,
  );
  const queued = useSyncExternalStore(
    queue?.subscribe ?? noop,
    () => (videoId ? (queue?.snapshot().get(videoId) ?? null) : null),
    () => null,
  );
  return own ?? queued;
};
