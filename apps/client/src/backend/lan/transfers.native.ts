/**
 * Videos on their way to a child device. The parent picks a clip with the system
 * picker; it is copied into this app's private storage at once (the picker's copy
 * is a cache Android may clear) and a row is written, so the send survives the app
 * closing. The send is three idempotent steps, each safe to repeat:
 *
 *   1. announce it (`POST /v1/uploads`, with an id this phone chose)
 *   2. send the bytes from whatever the device already holds (`PUT .../bytes`,
 *      `X-Offset`), a few megabytes per request, straight from the file
 *   3. complete it, which makes the draft on the device with that same id
 *
 * When the device cannot be reached the transfer just waits, and the engine's
 * loop starts it again the next time the device answers.
 */
import type { ContentLanguage, NewUpload, Video } from "@littleloop/shared";
import type { LanUpload } from "@littleloop/shared/lan";
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { lanLink } from "../../lan/link.native.ts";
import { takeFile } from "../../media/takeFile.ts";
import { ApiError, alreadyAdded } from "../errors.ts";
import type { DeviceFile, QueuedTransfer, TransferQueue } from "../types.ts";
import { lanDb } from "./db.native.ts";
import {
  activeId,
  deviceRow,
  drain,
  emit,
  enqueue,
  isUnreachable,
  onReachable,
  refreshCaches,
  send,
  subscribe,
} from "./engine.native.ts";

interface Row {
  readonly id: string;
  readonly device_id: string;
  readonly file_uri: string;
  readonly file_name: string;
  readonly size: number;
  readonly details: string;
  readonly state: "pending" | "done" | "refused";
  readonly sent: number;
  readonly reason: string | null;
  readonly created_at: number;
}

type Details = Omit<NewUpload, "fileName" | "size">;

const chunkBytes = 4 * 1024 * 1024;
const outgoing = new Directory(Paths.document, "lan", "outgoing");

const rows = (deviceId?: string) =>
  deviceId
    ? lanDb().getAllSync<Row>(
        "select * from transfer where device_id = ? order by created_at",
        deviceId,
      )
    : lanDb().getAllSync<Row>("select * from transfer order by created_at");

const find = (id: string) => lanDb().getFirstSync<Row>("select * from transfer where id = ?", id);

/** Of these, the ones already on their way to that device, from this phone. */
export const sendingFingerprints = (deviceId: string, fingerprints: ReadonlyArray<string>) => {
  const sending = new Set(
    rows(deviceId)
      .filter((row) => row.state !== "refused")
      .map((row) => detailsOf(row).fingerprint),
  );
  return fingerprints.filter((fingerprint) => sending.has(fingerprint));
};

const running = new Set<string>();
/** Completion requests on their way: the device may make the video any moment. */
const completing = new Map<string, Promise<unknown>>();
/** Sends the device has made into videos. Too late to cancel those. */
const accepted = new Set<string>();
/** Bytes of the request in flight, added to what the device already holds. */
const inFlight = new Map<string, number>();
let version = 0;

const touch = () => {
  version += 1;
  emit();
};

const update = (
  id: string,
  patch: { state?: Row["state"]; sent?: number; reason?: string | null },
) => {
  const row = find(id);
  if (!row) return;
  lanDb().runSync(
    "update transfer set state = ?, sent = ?, reason = ? where id = ?",
    patch.state ?? row.state,
    patch.sent ?? row.sent,
    patch.reason === undefined ? row.reason : patch.reason,
    id,
  );
  touch();
};

const dropFile = (row: Row) => {
  try {
    const file = new File(row.file_uri);
    if (file.exists) file.delete();
  } catch {
    // Nothing more to free.
  }
};

const detailsOf = (row: Row) => JSON.parse(row.details) as Details;

/** A transfer as a video in the list, until the device has the real one. */
export const pendingVideos = (deviceId: string): Video[] =>
  rows(deviceId)
    .filter((row) => row.state !== "done")
    .map((row): Video => {
      const details = detailsOf(row);
      return {
        id: row.id,
        title: (details.title || row.file_name.replace(/\.[^.]*$/, "")).slice(0, 120) || "Video",
        description: null,
        titles: {},
        descriptions: {},
        contentLanguage: details.contentLanguage as ContentLanguage,
        status: row.state === "refused" ? "failed" : "uploading",
        failure: row.state === "refused" ? ((row.reason ?? "internal") as Video["failure"]) : null,
        storedBytes: (inFlight.get(row.id) ?? 0) + row.sent,
        thumbnailVersion: 1,
        customThumbnail: false,
        sourceBytes: row.size,
        durationMs: null,
        width: null,
        height: null,
        albumKeys: [...details.albumKeys],
        createdAt: row.created_at,
        updatedAt: row.created_at,
        publishedAt: null,
      };
    });

const announce = async (row: Row): Promise<LanUpload> => {
  const details = detailsOf(row);
  const reply = await send(row.device_id, {
    method: "POST",
    path: "/v1/uploads",
    bodyText: JSON.stringify({
      id: row.id,
      fileName: row.file_name,
      size: row.size,
      ...(details.title ? { title: details.title } : {}),
      contentLanguage: details.contentLanguage,
      albumKeys: details.albumKeys,
      ...(details.publish ? { publish: true } : {}),
      ...(details.fingerprint ? { fingerprint: details.fingerprint } : {}),
    }),
  });
  if (reply.status >= 300) {
    const body = (reply.json ?? {}) as { reason?: string };
    throw new ApiError(reply.status, body);
  }
  return reply.json as LanUpload;
};

const transmit = async (row: Row) => {
  const file = new File(row.file_uri);
  if (!file.exists || file.size !== row.size) {
    update(row.id, { state: "refused", reason: "damaged" });
    return;
  }
  /** The parent can cancel between any two of these steps. */
  const cancelled = () => !find(row.id);
  let state = await announce(row);
  let reannounced = false;
  while (!cancelled() && !state.complete && state.received < row.size) {
    const length = Math.min(chunkBytes, row.size - state.received);
    inFlight.set(row.id, 0);
    const reply = await send(row.device_id, {
      method: "PUT",
      path: `/v1/uploads/${row.id}/bytes`,
      headers: { "X-Offset": String(state.received), "Content-Type": "application/octet-stream" },
      bodyFile: file.uri,
      bodyOffset: state.received,
      bodyLength: length,
      requestId: row.id,
      timeoutMs: 120_000,
    });
    inFlight.delete(row.id);
    // Announcing it again would bring back what was just cancelled.
    if (cancelled()) return;
    const body = (reply.json ?? {}) as { received?: number };
    if (reply.status === 200 || reply.status === 409) {
      state = { ...state, received: body.received ?? state.received };
      update(row.id, { sent: state.received });
    } else if (reply.status === 404 && !reannounced) {
      // The device forgot it (it was cleared, or swept): announce it again.
      reannounced = true;
      state = await announce(row);
    } else {
      throw new ApiError(reply.status, reply.json as { reason?: string });
    }
  }
  if (cancelled()) return;
  const request = send(row.device_id, { method: "POST", path: `/v1/uploads/${row.id}/complete` })
    .then((done) => {
      if (done.status >= 300) {
        throw new ApiError(done.status, (done.json ?? {}) as { reason?: string });
      }
      accepted.add(row.id);
      touch();
    })
    .finally(() => completing.delete(row.id));
  completing.set(
    row.id,
    request.catch(() => {}),
  );
  await request;
  await delivered(row);
};

/** The device has the video: the stand-in and this phone's copy go. */
const delivered = async (row: Row) => {
  // The real draft is in the list before the stand-in leaves it.
  await refreshCaches(row.device_id);
  dropFile(row);
  lanDb().runSync("delete from transfer where id = ?", row.id);
  touch();
};

/**
 * Whether the device already made this send into a video, asked when an answer to
 * `complete` may have been lost on the way back.
 */
const arrived = async (row: Row) => {
  if (row.sent < row.size) return false;
  const reply = await send(row.device_id, {
    method: "GET",
    path: `/v1/uploads/${row.id}`,
    connectMs: 2000,
    timeoutMs: 5000,
  }).catch(() => null);
  return reply?.status === 200 && (reply.json as LanUpload).complete;
};

/** Sends what is waiting for one device, one video at a time. */
const kick = (deviceId: string) => {
  if (running.has(deviceId)) return;
  const next = rows(deviceId).find((row) => row.state === "pending");
  if (!next || !deviceRow(deviceId) || deviceRow(deviceId)?.problem) return;
  running.add(deviceId);
  touch();
  void (async () => {
    try {
      await transmit(next);
    } catch (error) {
      inFlight.delete(next.id);
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        ![401, 408, 429, 495].includes(error.status)
      ) {
        update(next.id, { state: "refused", reason: error.refusal.reason ?? null });
      } else if (!isUnreachable(error) && !(error instanceof ApiError)) {
        // Something unexpected: leave it pending, and try again at the next sighting.
      }
    } finally {
      running.delete(deviceId);
      touch();
    }
    // The next one, if the device is still there.
    if (!deviceRow(deviceId)?.problem && rows(deviceId).some((row) => row.state === "pending")) {
      setTimeout(() => kick(deviceId), 300);
    }
  })();
};

onReachable(kick);

let wired = false;
const wire = () => {
  if (wired) return;
  wired = true;
  lanLink.addListener("onProgress", ({ requestId, sent }) => {
    if (inFlight.has(requestId)) {
      inFlight.set(requestId, sent);
      touch();
    }
  });
};

let snapshot: { at: number; value: ReadonlyMap<string, QueuedTransfer> } = {
  at: -1,
  value: new Map(),
};

export const transferQueue: TransferQueue = {
  add: async (householdId: string, file: DeviceFile, details: Details) => {
    const deviceId = activeId();
    if (!deviceId) throw new ApiError(404);
    wire();
    outgoing.create({ intermediates: true, idempotent: true });
    const id = randomUUID();
    const dot = file.name.lastIndexOf(".");
    const extension =
      dot < 0
        ? "mp4"
        : file.name
            .slice(dot + 1)
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 5) || "mp4";
    const target = new File(outgoing, `${id}.${extension}`);
    if (!(file.size > 0)) throw new ApiError(422, { reason: "damaged" });
    try {
      await takeFile(new File(file.uri), target);
    } catch {
      throw new ApiError(422, { reason: "storage" });
    }
    lanDb().runSync(
      `insert into transfer (id, device_id, file_uri, file_name, size, details, state, created_at)
       values (?, ?, ?, ?, ?, ?, 'pending', ?)`,
      id,
      deviceId,
      target.uri,
      file.name.slice(0, 255),
      file.size,
      JSON.stringify(details),
      Date.now(),
    );
    void householdId;
    touch();
    kick(deviceId);
    return id;
  },
  subscribe,
  snapshot: () => {
    if (snapshot.at === version) return snapshot.value;
    const value = new Map<string, QueuedTransfer>();
    for (const row of rows()) {
      const device = deviceRow(row.device_id);
      value.set(row.id, {
        videoId: row.id,
        householdId: device?.household_id ?? "",
        name: row.file_name,
        size: row.size,
        sent: (inFlight.get(row.id) ?? 0) + row.sent,
        state:
          row.state === "refused"
            ? "refused"
            : row.state === "done" || accepted.has(row.id)
              ? "done"
              : running.has(row.device_id)
                ? "sending"
                : "waiting",
        reason: row.reason,
      });
    }
    snapshot = { at: version, value };
    return value;
  },
  retry: async (videoId) => {
    const row = find(videoId);
    if (!row) return;
    if (row.state === "refused") update(videoId, { state: "pending", reason: null });
    kick(row.device_id);
  },
  cancel: async (videoId) => {
    // A completion already on its way settles it first.
    await completing.get(videoId);
    const row = find(videoId);
    if (row && !accepted.has(videoId) && (await arrived(row))) {
      accepted.add(videoId);
      await delivered(row);
    }
    if (accepted.has(videoId)) throw new ApiError(409, { reason: alreadyAdded });
    if (!row) return;
    dropFile(row);
    lanDb().runSync("delete from transfer where id = ?", videoId);
    touch();
    // What the device already holds goes too, whenever it can be told.
    enqueue(row.device_id, "DELETE", `/v1/uploads/${videoId}`);
    void drain(row.device_id);
  },
};

/** Files whose rows are gone (the device was forgotten, a send was cancelled). */
export const forgetTransfers = (deviceId: string) => {
  for (const row of rows(deviceId)) dropFile(row);
  lanDb().runSync("delete from transfer where device_id = ?", deviceId);
};
