/**
 * Web: the page belongs to its server, so the on-device backend is only built
 * for Android (`index.native.ts`). This one is never chosen, because
 * `mode.ts` always answers `self-hosted`.
 */
import { createStubBackend } from "../stub.ts";
import type { Backend } from "../types.ts";

export const createLocalBackend = (): Backend => createStubBackend("local");
