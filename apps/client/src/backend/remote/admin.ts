// Types only: the schemas stay out of the bundle.
import type {
  AdminHousehold,
  AdminImportDetail,
  AdminImportPage,
  AdminLibrary,
  AdminOverview,
  AdminSprites,
  AdminStorage,
  AdminUser,
  AuditPage,
  ImporterSettings,
  OrphanReport,
  Video,
} from "@littleloop/shared";
import { accept, read, send } from "./http.ts";
import { request } from "./request";

const user = async (action: string, email: string) =>
  read<AdminUser>(await send("POST", `/api/admin/users/${action}`, { email }));

const household = (id: string) => `/api/admin/households/${encodeURIComponent(id)}`;
const video = (h: string, id: string) => `${household(h)}/videos/${encodeURIComponent(id)}`;
const album = (h: string, key: string) => `${household(h)}/albums/${encodeURIComponent(key)}`;
const link = (h: string, id: string) =>
  `/api/admin/imports/${encodeURIComponent(h)}/${encodeURIComponent(id)}`;

/** Where the administrator watches a video from. */
const reviewPaths = (h: string, entry: { id: string; thumbnailVersion: number }) => ({
  video: `${video(h, entry.id)}/media`,
  thumbnail: `${video(h, entry.id)}/thumbnail?v=${entry.thumbnailVersion}`,
});

const query = (values: Record<string, string | undefined>) => {
  const search = new URLSearchParams(
    Object.entries(values).flatMap(([key, value]) => (value ? [[key, value]] : [])),
  ).toString();
  return search ? `?${search}` : "";
};

export const adminApi = {
  reviewPaths,
  overview: async () => read<AdminOverview>(await request("/api/admin/overview")),

  users: async () => read<AdminUser[]>(await request("/api/admin/users")),
  addUser: async (email: string, householdId: string | null) =>
    read<AdminUser>(await send("POST", "/api/admin/users", { email, householdId })),
  suspend: (email: string) => user("suspend", email),
  reactivate: (email: string) => user("reactivate", email),
  signOutUser: (email: string) => user("sign-out", email),
  removeUser: async (email: string) => {
    await accept(await send("POST", "/api/admin/users/remove", { email }));
  },
  setAdmin: async (email: string, admin: boolean) =>
    read<AdminUser>(await send("PUT", "/api/admin/users/admin", { email, admin })),
  assignHousehold: async (email: string, householdId: string | null) =>
    read<AdminUser>(await send("PUT", "/api/admin/users/household", { email, householdId })),

  households: async () => read<AdminHousehold[]>(await request("/api/admin/households")),
  addHousehold: async (name: string) =>
    read<AdminHousehold>(await send("POST", "/api/admin/households", { name })),
  renameHousehold: async (id: string, name: string) =>
    read<AdminHousehold>(await send("PATCH", household(id), { name })),
  library: async (id: string) => read<AdminLibrary>(await request(household(id))),
  setQuota: async (id: string, bytes: number | null) =>
    read<AdminHousehold>(await send("PUT", `${household(id)}/quota`, { bytes })),
  unpublish: async (h: string, id: string) =>
    read<Video>(await send("POST", `${video(h, id)}/unpublish`)),
  /** Without `permanent` nothing is deleted: the answer lists the affected albums. */
  deleteVideo: async (h: string, id: string, permanent: boolean) => {
    await accept(await send("DELETE", `${video(h, id)}${permanent ? "?confirm=permanent" : ""}`));
  },
  deleteAlbum: async (h: string, key: string) => {
    await accept(await send("DELETE", album(h, key)));
  },
  removeFromAlbum: async (h: string, key: string, id: string) => {
    await accept(await send("DELETE", `${album(h, key)}/videos/${encodeURIComponent(id)}`));
  },

  imports: async (filter: { state?: string; householdId?: string; before?: string }) =>
    read<AdminImportPage>(await request(`/api/admin/imports${query(filter)}`)),
  import: async (h: string, id: string) => read<AdminImportDetail>(await request(link(h, id))),
  retryImport: async (h: string, id: string) =>
    read<AdminImportDetail>(await send("POST", `${link(h, id)}/retry`)),
  cancelImport: async (h: string, id: string) =>
    read<AdminImportDetail>(await send("POST", `${link(h, id)}/cancel`)),

  storage: async () => read<AdminStorage>(await request("/api/admin/storage")),
  orphans: async () => read<OrphanReport>(await request("/api/admin/storage/orphans")),
  removeOrphans: async (keys: ReadonlyArray<string>) =>
    read<{ removed: number; bytes: number }>(
      await send("POST", "/api/admin/storage/orphans/remove", { keys }),
    ),

  importer: async () => read<ImporterSettings>(await request("/api/admin/importer")),
  /** `target` is a site, or `proxy`. The value is sent once and never comes back. */
  setSecret: async (target: string, value: string) =>
    read<ImporterSettings>(await send("PUT", secretPath(target), { value })),
  clearSecret: async (target: string) =>
    read<ImporterSettings>(await send("DELETE", secretPath(target))),
  setTokenServer: async (enabled: boolean) =>
    read<ImporterSettings>(await send("PUT", "/api/admin/importer/token-server", { enabled })),

  sprites: async () => read<AdminSprites>(await request("/api/admin/sprites")),
  /** The server answers once the processor has checked the zip. */
  uploadSpritePack: async (zip: Blob | Uint8Array<ArrayBuffer>) =>
    read<{ id: string; version: number }>(
      await request("/api/admin/sprites", { method: "POST", body: zip }),
    ),
  /** `slots` of `null` means every slot the pack draws. */
  activateSprites: async (packId: string, version: number, slots: string[] | null) =>
    read<AdminSprites>(await send("PUT", "/api/admin/sprites/active", { packId, version, slots })),
  resetSpriteSlot: async (slot: string) =>
    read<AdminSprites>(
      await send("DELETE", `/api/admin/sprites/active/${encodeURIComponent(slot)}`),
    ),
  deleteSpritePack: async (id: string, version: number) =>
    read<AdminSprites>(
      await send("DELETE", `/api/admin/sprites/packs/${encodeURIComponent(id)}/${version}`),
    ),

  audit: async (filter: { actor?: string; action?: string; q?: string; before?: string }) =>
    read<AuditPage>(await request(`/api/admin/audit${query(filter)}`)),
};

const secretPath = (target: string) =>
  target === "proxy"
    ? "/api/admin/importer/proxy"
    : `/api/admin/importer/cookies/${encodeURIComponent(target)}`;
