/**
 * The free tier on the grown-up's phone, for the backends whose library lives
 * somewhere else: Self-hosted (the server) and LAN (a child device). Adding a
 * video, an album, a child or a playback device is checked here, before anything
 * is sent, and a household at its limit gets the same refusal everywhere
 * (`overLimit`, which also opens the unlock screen).
 *
 * Local needs no wrapper: its library is the one on this device, and it checks
 * itself (`backend/local/library.ts`, `household.ts`). That same check is what
 * a child device in Local mode applies when a paired phone adds something, so
 * a phone that is not unlocked cannot get around the limits by sending over
 * the LAN.
 *
 * Counting never blocks an add that cannot be counted: offline, a video goes to
 * the queue and the child device decides when it arrives.
 */
import type { Backend, LibraryApi } from "../backend/types.ts";
import { entitlement } from "./entitlement.ts";
import { unlockedByHousehold } from "./household.ts";
import { freeLimits, type LimitKind, overLimit, starterAlbumKeys } from "./limits.ts";

const guard = async (
  kind: LimitKind,
  count: () => Promise<number>,
  /** Self-hosted: has another parent unlocked the household since this phone last looked? */
  recheck?: () => Promise<boolean>,
) => {
  if (entitlement.unlocked()) return;
  let held: number;
  try {
    held = await count();
  } catch {
    return;
  }
  if (held < freeLimits[kind]) return;
  if (recheck && (await recheck())) return;
  throw overLimit(kind);
};

/** Videos a household has, counting the ones still on their way. */
const videosHeld = async (library: LibraryApi, householdId: string) => {
  const held = (await library.videos(householdId)).filter((video) => video.status !== "failed");
  // One the device refused holds no slot until it is sent again.
  const queued = [...(library.queue?.snapshot().values() ?? [])].filter(
    (transfer) =>
      transfer.householdId === householdId &&
      (transfer.state === "sending" || transfer.state === "waiting") &&
      !held.some((video) => video.id === transfer.videoId),
  );
  return held.length + queued.length;
};

/**
 * How many more videos fit, for adding several at once. `Infinity` when unlocked,
 * and when they cannot be counted: whoever keeps the library decides then.
 */
export const videoRoom = async (
  backend: Backend,
  householdId: string,
  wanted = 1,
): Promise<number> => {
  if (entitlement.unlocked()) return Number.POSITIVE_INFINITY;
  let held: number;
  try {
    held = await videosHeld(backend.library, householdId);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
  const room = Math.max(freeLimits.videos - held, 0);
  // Self-hosted: another parent may have unlocked the household since this phone last looked.
  if (room < wanted && backend.household.unlock) {
    if (await unlockedByHousehold(backend, householdId)) return Number.POSITIVE_INFINITY;
  }
  return room;
};

export const withFreeTier = (backend: Backend): Backend => {
  if (backend.mode !== "self-hosted" && backend.mode !== "lan") return backend;
  const { library, household, devices, lan } = backend;
  const queue = library.queue;
  // Only Self-hosted keeps the household's unlock on the server.
  const again = (householdId: string) =>
    household.unlock ? () => unlockedByHousehold(backend, householdId) : undefined;

  const videos = (householdId: string) => videosHeld(library, householdId);

  const wrapped: LibraryApi = {
    ...library,
    createAlbum: async (householdId, input, key) => {
      await guard(
        "albums",
        async () =>
          (await library.albums(householdId)).filter(
            (album) => !starterAlbumKeys.includes(album.key),
          ).length,
        again(householdId),
      );
      return library.createAlbum(householdId, input, key);
    },
    uploads: {
      ...library.uploads,
      start: async (householdId, input) => {
        await guard("videos", () => videos(householdId), again(householdId));
        return library.uploads.start(householdId, input);
      },
    },
    queue: queue && {
      ...queue,
      add: async (householdId, file, details) => {
        await guard("videos", () => videos(householdId), again(householdId));
        return queue.add(householdId, file, details);
      },
      retry: async (videoId) => {
        const transfer = queue.snapshot().get(videoId);
        // Sending a refused one again takes a slot again.
        if (transfer?.state === "refused") {
          const { householdId } = transfer;
          await guard("videos", () => videos(householdId), again(householdId));
        }
        await queue.retry(videoId);
      },
    },
  };

  return {
    ...backend,
    library: wrapped,
    household: {
      ...household,
      addChild: async (householdId, profile) => {
        await guard(
          "children",
          async () => (await household.children(householdId)).length,
          again(householdId),
        );
        return household.addChild(householdId, profile);
      },
    },
    devices: {
      ...devices,
      pairingCode: async (householdId) => {
        // The parent's own phone in child mode is the free default, so only paired devices count.
        await guard(
          "devices",
          async () =>
            (await devices.list(householdId)).filter((device) => device.kind !== "own").length,
          again(householdId),
        );
        return devices.pairingCode(householdId);
      },
    },
    lan: lan && {
      ...lan,
      pair: async (code, name) => {
        await guard("devices", async () => lan.status().devices.length);
        return lan.pair(code, name);
      },
    },
  };
};
