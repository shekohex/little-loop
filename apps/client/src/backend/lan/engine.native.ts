/**
 * The grown-up phone's link to its child devices: who they are, whether they can
 * be reached now, requests with the pinned key, the outbox that is replayed in
 * order, and the little loop that looks for a device and drains the outbox
 * while the app is in front.
 *
 * Reachability is only ever learned from an answer: any HTTP answer, even a
 * refusal, proves the device is there; a refused connection or a silence proves
 * nothing but "not now", and nothing is lost by it.
 */
import type { LanHello } from "@littleloop/shared/lan";
import { AppState } from "react-native";
import { entitlement } from "../../entitlement/entitlement.ts";
import { limitOf, overLimit } from "../../entitlement/limits.ts";
import { type FoundService, lanLink, type NativeRequest } from "../../lan/link.native.ts";
import { ApiError } from "../errors.ts";
import type { LanDevice, LanStatus, Reachability } from "../types.ts";
import { cache, lanDb, lanSetting } from "./db.native.ts";

interface DeviceRow {
  readonly id: string;
  readonly name: string;
  readonly hosts: string;
  readonly port: number;
  readonly fingerprint: string;
  readonly household_id: string | null;
  readonly paired_at: number;
  readonly last_seen: number | null;
  readonly problem: "removed" | "key-changed" | null;
  readonly skipped: number;
}

export const deviceRows = () =>
  lanDb().getAllSync<DeviceRow>("select * from device order by paired_at, id");

export const deviceRow = (id: string) =>
  lanDb().getFirstSync<DeviceRow>("select * from device where id = ?", id);

export const hostsOf = (row: DeviceRow) => JSON.parse(row.hosts) as string[];

const reach = new Map<string, Reachability>();
const listeners = new Set<() => void>();
let status: LanStatus = { activeId: null, devices: [] };

const count = (sql: string, id: string) => lanDb().getFirstSync<{ n: number }>(sql, id)?.n ?? 0;

export const activeId = (): string | null => {
  const rows = deviceRows();
  const chosen = lanSetting.get("active");
  return rows.find((row) => row.id === chosen)?.id ?? rows[0]?.id ?? null;
};

const toDevice = (row: DeviceRow): LanDevice => ({
  id: row.id,
  name: row.name,
  householdId: row.household_id,
  fingerprint: row.fingerprint,
  reachability: reach.get(row.id) ?? "unknown",
  pending: count("select count(*) as n from outbox where device_id = ?", row.id),
  sending: count(
    "select count(*) as n from transfer where device_id = ? and state = 'pending'",
    row.id,
  ),
  skipped: row.skipped,
  problem: row.problem,
  lastSeen: row.last_seen,
});

/** Recomputes what the screens see, and tells them. */
export const emit = () => {
  status = { activeId: activeId(), devices: deviceRows().map(toDevice) };
  pushProxyTargets();
  for (const listener of listeners) listener();
};

export const lanStatus = () => status;

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const pushProxyTargets = () => {
  try {
    lanLink.setProxyTargets(
      deviceRows().map((row) => ({
        deviceId: row.id,
        hosts: hostsOf(row),
        port: row.port,
        fingerprint: row.fingerprint,
      })),
    );
  } catch {
    // Not fatal: pictures just do not load until the next change.
  }
};

export const setReach = (id: string, value: Reachability) => {
  if (reach.get(id) === value) return;
  reach.set(id, value);
  emit();
};

export const reachOf = (id: string): Reachability => reach.get(id) ?? "unknown";

/** A failed connection. Distinguishes "not there" from "there, but not who it was". */
export class Unreachable extends Error {
  readonly code: "unreachable" | "pin-mismatch";
  constructor(code: "unreachable" | "pin-mismatch") {
    super(`LAN: ${code}`);
    this.code = code;
  }
}

export interface Reply {
  readonly status: number;
  readonly json: unknown;
}

const parse = (text: string): unknown => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** One request to a device, with its pinned key. Marks it reachable on any answer. */
export const send = async (
  deviceId: string,
  request: Pick<NativeRequest, "method" | "path"> &
    Partial<Omit<NativeRequest, "hosts" | "port" | "fingerprint" | "method" | "path">>,
): Promise<Reply> => {
  const row = deviceRow(deviceId);
  if (!row) throw new ApiError(404);
  if (row.problem) throw new ApiError(row.problem === "removed" ? 401 : 495);
  try {
    const response = await lanLink.request({
      ...request,
      hosts: hostsOf(row),
      port: row.port,
      fingerprint: row.fingerprint,
      headers: {
        ...(request.bodyText ? { "Content-Type": "application/json" } : {}),
        ...request.headers,
      },
    });
    setReach(deviceId, "online");
    lanDb().runSync("update device set last_seen = ? where id = ?", Date.now(), deviceId);
    if (response.status === 401) {
      // The child device no longer lists this phone.
      lanDb().runSync("update device set problem = 'removed' where id = ?", deviceId);
      emit();
      throw new ApiError(401);
    }
    return { status: response.status, json: parse(response.bodyText) };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const code = String((error as { code?: unknown })?.code ?? "");
    if (code.includes("PIN_MISMATCH")) {
      lanDb().runSync("update device set problem = 'key-changed' where id = ?", deviceId);
      setReach(deviceId, "offline");
      emit();
      throw new Unreachable("pin-mismatch");
    }
    setReach(deviceId, "offline");
    throw new Unreachable("unreachable");
  }
};

/** A refusal from the device, as the screens already know it. */
export const refuse = (reply: Reply): ApiError => {
  const body = (reply.json ?? {}) as { reason?: string; albums?: never };
  const refusal = new ApiError(reply.status, body);
  // The device is over the free tier's limit: the grown-up is shown the unlock.
  const kind = limitOf(refusal);
  return kind ? overLimit(kind) : refusal;
};

export const isUnreachable = (error: unknown): error is Unreachable => error instanceof Unreachable;

// ---- Where a device is, as learned from DNS-SD ----

const addHost = (id: string, host: string, port: number) => {
  const row = deviceRow(id);
  if (!row) return;
  const hosts = [host, ...hostsOf(row).filter((known) => known !== host)].slice(0, 6);
  if (hosts[0] === hostsOf(row)[0] && row.port === port && hosts.length === hostsOf(row).length)
    return;
  lanDb().runSync(
    "update device set hosts = ?, port = ? where id = ?",
    JSON.stringify(hosts),
    port,
    id,
  );
  emit();
};

/** Seen on the network, by the beacon each device advertises (never its id). */
const found = new Map<string, FoundService>();
export const discovered = (deviceId: string) => found.get(lanLink.beaconOf(deviceId));

const onFound = (service: FoundService) => {
  found.set(service.beacon, service);
  const known = lanDb().getAllSync<{ id: string }>("select id from device");
  const id = known.find((row) => lanLink.beaconOf(row.id) === service.beacon)?.id;
  if (!id) return;
  addHost(id, service.host, service.port);
  void sync(id);
};

let watchers = 0;
let browsing = false;

const startBrowsing = () => {
  if (browsing) return;
  browsing = true;
  try {
    lanLink.startDiscovery();
  } catch {
    browsing = false;
  }
};

const stopBrowsing = () => {
  if (!browsing) return;
  browsing = false;
  try {
    lanLink.stopDiscovery();
  } catch {
    // Already stopped.
  }
};

/** Browsing runs while a screen that lists devices is open, or the app is syncing in front. */
export const watch = () => {
  watchers += 1;
  startBrowsing();
  return () => {
    watchers -= 1;
    if (watchers <= 0 && AppState.currentState !== "active") stopBrowsing();
  };
};

// ---- The outbox ----

interface OutboxRow {
  readonly seq: number;
  readonly device_id: string;
  readonly method: string;
  readonly path: string;
  readonly body: string | null;
  readonly attempts: number;
}

export const enqueue = (deviceId: string, method: string, path: string, body?: unknown) => {
  lanDb().runSync(
    "insert into outbox (device_id, method, path, body, created_at) values (?, ?, ?, ?, ?)",
    deviceId,
    method,
    path,
    body === undefined ? null : JSON.stringify(body),
    Date.now(),
  );
  emit();
};

export const pendingCount = (deviceId: string) =>
  count("select count(*) as n from outbox where device_id = ?", deviceId);

const draining = new Map<string, Promise<void>>();
const refreshers = new Set<(deviceId: string) => Promise<void>>();
/** Whoever keeps a copy of the device's answers registers here, to refresh it after a replay. */
export const onDrained = (refresh: (deviceId: string) => Promise<void>) => {
  refreshers.add(refresh);
};
/** Takes the device's answers again, so what was only a guess becomes what it says. */
export const refreshCaches = async (deviceId: string) => {
  for (const refresh of refreshers) await refresh(deviceId).catch(() => {});
};
const transferKickers = new Set<(deviceId: string) => void>();
export const onReachable = (kick: (deviceId: string) => void) => {
  transferKickers.add(kick);
};

/**
 * Replays the outbox in the order it was written. A connection that fails
 * stops it and leaves everything where it was. A refusal that cannot succeed
 * (the video or album is gone, the input is no longer valid) drops that one
 * edit and counts it, so one dead edit never blocks the ones behind it.
 */
export const drain = (deviceId: string): Promise<void> => {
  const running = draining.get(deviceId);
  if (running) return running;
  const run = (async () => {
    let replayed = false;
    for (;;) {
      const op = lanDb().getFirstSync<OutboxRow>(
        "select * from outbox where device_id = ? order by seq limit 1",
        deviceId,
      );
      if (!op) break;
      let reply: Reply;
      try {
        reply = await send(deviceId, {
          method: op.method,
          path: op.path,
          ...(op.body ? { bodyText: op.body } : {}),
        });
      } catch {
        break;
      }
      if (reply.status < 300) {
        lanDb().runSync("delete from outbox where seq = ?", op.seq);
        replayed = true;
      } else if (reply.status >= 500 || reply.status === 408 || reply.status === 429) {
        lanDb().runSync("update outbox set attempts = attempts + 1 where seq = ?", op.seq);
        break;
      } else {
        lanDb().runSync("delete from outbox where seq = ?", op.seq);
        lanDb().runSync("update device set skipped = skipped + 1 where id = ?", deviceId);
        replayed = true;
      }
      emit();
    }
    if (replayed) await refreshCaches(deviceId);
    emit();
  })().finally(() => void draining.delete(deviceId));
  draining.set(deviceId, run);
  return run;
};

const revokedTold = new Set<string>();

/**
 * Household unlock, both ways, as a yes or a no. A phone that owns the purchase
 * tells the device; a device that says it is unlocked unlocks this phone too (a
 * second grown-up never buys again); a phone whose purchase was refunded says so
 * once. Nothing else about the purchase is ever sent.
 */
const shareEntitlement = async (deviceId: string, hello: LanHello | null) => {
  if (!hello || hello.unlocked === undefined) return;
  const own = entitlement.owns();
  try {
    if (own && !hello.unlocked) {
      await send(deviceId, {
        method: "PUT",
        path: "/v1/entitlement",
        headers: { "Content-Type": "application/json" },
        bodyText: JSON.stringify({ unlocked: true }),
      });
      entitlement.setTold(true);
    } else if (
      !own &&
      entitlement.snapshot().revoked &&
      hello.unlocked &&
      !revokedTold.has(deviceId)
    ) {
      revokedTold.add(deviceId);
      await send(deviceId, {
        method: "PUT",
        path: "/v1/entitlement",
        headers: { "Content-Type": "application/json" },
        bodyText: JSON.stringify({ unlocked: false }),
      });
      entitlement.setTold(false);
    } else if (!own) {
      entitlement.setTold(hello.unlocked);
    }
  } catch {
    // The next time the device answers tries again.
  }
};

/** Is it there? If it is, replays what is waiting and lets the senders know. */
export const sync = async (deviceId: string) => {
  const row = deviceRow(deviceId);
  if (!row || row.problem) return;
  try {
    const reply = await send(deviceId, {
      method: "GET",
      path: "/v1/hello",
      connectMs: 2500,
      timeoutMs: 8000,
    });
    if (reply.status !== 200) return;
    void shareEntitlement(deviceId, reply.json as LanHello | null);
  } catch {
    return;
  }
  await drain(deviceId);
  for (const kick of transferKickers) kick(deviceId);
};

let timer: ReturnType<typeof setInterval> | null = null;

/** Looks for the devices that have something waiting, and for the active one, while in front. */
export const startLoop = () => {
  if (timer) return;
  const tick = () => {
    if (AppState.currentState !== "active") return;
    const wanted = new Set<string>();
    const active = activeId();
    if (active) wanted.add(active);
    for (const row of deviceRows()) {
      if (
        pendingCount(row.id) > 0 ||
        count(
          "select count(*) as n from transfer where device_id = ? and state = 'pending'",
          row.id,
        ) > 0
      ) {
        wanted.add(row.id);
      }
    }
    for (const id of wanted) void sync(id);
  };
  timer = setInterval(tick, 7000);
  startBrowsing();
  lanLink.addListener("onPeerFound", onFound);
  AppState.addEventListener("change", (state) => {
    if (state === "active") {
      startBrowsing();
      tick();
    } else if (watchers <= 0) {
      stopBrowsing();
    }
  });
  tick();
};

export const syncNow = () => {
  for (const row of deviceRows()) void sync(row.id);
};

export const readCache = cache;
