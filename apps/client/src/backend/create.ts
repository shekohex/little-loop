import { withFreeTier } from "../entitlement/freeTier.ts";
import { createLanBackend } from "./lan/index";
import { createLocalBackend } from "./local/index";
import { createRemoteBackend } from "./remote/index.ts";
import { createStubBackend } from "./stub.ts";
import type { Backend, BackendMode } from "./types.ts";

/** `cloud` is the same server run by us, which has no address to use yet. */
export const createBackend = (mode: BackendMode): Backend => withFreeTier(createBackendFor(mode));

const createBackendFor = (mode: BackendMode): Backend => {
  switch (mode) {
    case "self-hosted":
      return createRemoteBackend();
    case "local":
      return createLocalBackend();
    case "lan":
      return createLanBackend();
    case "cloud":
      return createStubBackend("cloud");
  }
};
