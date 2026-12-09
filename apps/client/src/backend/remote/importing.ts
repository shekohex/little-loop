/**
 * Link import on the self-hosted server: look a link up, start it, watch it. The
 * store build has none of this (`importing.store.ts` stands in for the file).
 */
import type { Import } from "@littleloop/shared";
import type { ImportingApi } from "../types.ts";
import { accept, read, send } from "./http.ts";
import { request } from "./request";

const household = (id: string) => `/api/households/${encodeURIComponent(id)}`;
const link = (h: string, id: string) => `${household(h)}/imports/${encodeURIComponent(id)}`;

export const importing: ImportingApi = {
  list: async (h) => read<Import[]>(await request(`${household(h)}/imports`)),
  get: async (h, id) => read<Import>(await request(link(h, id))),
  /** Looks the link up. Nothing is downloaded until `start`. */
  check: async (h, url) => read<Import>(await send("POST", `${household(h)}/imports`, { url })),
  start: async (h, id) => read<Import>(await send("POST", `${link(h, id)}/start`)),
  retry: async (h, id) => read<Import>(await send("POST", `${link(h, id)}/retry`)),
  discard: async (h, id) => {
    await accept(await send("DELETE", link(h, id)));
  },
};

/** The picture a site showed for a link, before anything is imported. */
export const previewPath = (importId: string) =>
  `/api/media/imports/${encodeURIComponent(importId)}`;
