/** The store build: there is no link importer, so nothing here can be called. */
import type { ImportingApi } from "../types.ts";
import { todo } from "../unimplemented.ts";

const not = <F extends (...args: never[]) => unknown>(feature: string) =>
  todo<F>("self-hosted", feature);

export const importing: ImportingApi = {
  list: not("importing.list"),
  get: not("importing.get"),
  check: not("importing.check"),
  start: not("importing.start"),
  retry: not("importing.retry"),
  discard: not("importing.discard"),
};

export const previewPath = (_importId: string) => "";
