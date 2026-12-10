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
import { ApiError } from "../errors.ts";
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

const running = new Set<string>();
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
  // A copy that has only just been made can take a moment to show up.
  for (let attempt = 0; attempt < 10 && !(file.exists && file.size === row.size); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  if (!file.exists || file.size !== row.size) {
    update(row.id, { state: "refused", reason: "damaged" });
    return;
  }
  let state = await announce(row);
  let reannounced = false;
  while (!state.complete && state.received < row.size) {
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
  const done = await send(row.device_id, {
    method: "POST",
    path: `/v1/uploads/${row.id}/complete`,
  });
  if (done.status >= 300) throw new ApiError(done.status, (done.json ?? {}) as { reason?: string });
  // The real draft is in the list before the stand-in leaves it.
  await refreshCaches(row.device_id);
  dropFile(row);
  lanDb().runSync("delete from transfer where id = ?", row.id);
  touch();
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
    const source = new File(file.uri);
    try {
      try {
        source.move(target);
      } catch {
        source.copy(target);
        try {
          source.delete();
        } catch {
          // A document the app may read but not remove.
        }
      }
    } catch {
      throw new ApiError(422, { reason: "storage" });
    }
    // The picker's size is the file's size; the copy above may still be settling, so the check
    // that the stored copy is whole happens when it is sent, with a short wait for it.
    if (!(file.size > 0)) throw new ApiError(422, { reason: "damaged" });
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
            : row.state === "done"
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
  retry: (videoId) => {
    const row = find(videoId);
    if (!row) return;
    if (row.state === "refused") update(videoId, { state: "pending", reason: null });
    kick(row.device_id);
  },
  cancel: async (videoId) => {
    const row = find(videoId);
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
