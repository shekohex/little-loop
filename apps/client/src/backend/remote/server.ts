/** Web: the app is served by its own server, and stays with it. */
import type { ServerApi } from "../types.ts";
import { serverOrigin } from "./auth/origin";
import { checkServer } from "./check.ts";

export const canChangeServer = false;

export const serverApi: ServerApi = {
  origin: serverOrigin,
  defaultOrigin: serverOrigin,
  check: checkServer,
  release: async () => {},
  use: async () => {},
};
