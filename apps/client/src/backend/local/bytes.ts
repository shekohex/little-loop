import type { Bytes } from "../types.ts";

/** Binary content as plain bytes, for writing to a file. */
export const toBytes = async (content: Bytes): Promise<Uint8Array<ArrayBuffer>> =>
  content instanceof Uint8Array ? content : new Uint8Array(await content.arrayBuffer());
