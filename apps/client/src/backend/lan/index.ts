/**
 * Web: a page cannot hold the TLS identity a paired phone needs, so the LAN
 * remote is built only for Android (`index.native.ts`). Never chosen here,
 * because `mode.ts` always answers `self-hosted`.
 */
import { createStubBackend } from "../stub.ts";
import type { Backend } from "../types.ts";

export const createLanBackend = (): Backend => createStubBackend("lan");
