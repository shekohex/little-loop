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
import { freeLimits, type LimitKind, overLimit, starterAlbumKeys } from "./limits.ts";

const guard = async (kind: LimitKind, count: () => Promise<number>) => {
  if (entitlement.unlocked()) return;
  let held: number;
  try {
    held = await count();
  } catch {
    return;
  }
  if (held >= freeLimits[kind]) throw overLimit(kind);
};

export const withFreeTier = (backend: Backend): Backend => {
  if (backend.mode !== "self-hosted" && backend.mode !== "lan") return backend;
  const { library, household, devices, lan } = backend;
  const queue = library.queue;

  const videos = async (householdId: string) => {
    const held = (await library.videos(householdId)).filter((video) => video.status !== "failed");
    const queued = [...(library.queue?.snapshot().values() ?? [])].filter(
      (transfer) =>
        transfer.householdId === householdId &&
        transfer.state !== "done" &&
        !held.some((video) => video.id === transfer.videoId),
    );
    return held.length + queued.length;
  };

  const wrapped: LibraryApi = {
    ...library,
    createAlbum: async (householdId, input, key) => {
      await guard(
        "albums",
        async () =>
          (await library.albums(householdId)).filter(
            (album) => !starterAlbumKeys.includes(album.key),
          ).length,
      );
      return library.createAlbum(householdId, input, key);
    },
    uploads: {
      ...library.uploads,
      start: async (householdId, input) => {
        await guard("videos", () => videos(householdId));
        return library.uploads.start(householdId, input);
      },
    },
    queue: queue && {
      ...queue,
      add: async (householdId, file, details) => {
        await guard("videos", () => videos(householdId));
        return queue.add(householdId, file, details);
      },
    },
  };

  return {
    ...backend,
    library: wrapped,
    household: {
      ...household,
      addChild: async (householdId, profile) => {
        await guard("children", async () => (await household.children(householdId)).length);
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
