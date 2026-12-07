/** HTTP byte ranges (RFC 9110 §14), single range only. */
export type ByteRange =
  /** Send the whole representation. */
  | { readonly type: "full" }
  /** Send `start`..`end`, both inclusive, as 206. */
  | { readonly type: "partial"; readonly start: number; readonly end: number }
  /** Answer 416. */
  | { readonly type: "unsatisfiable" };

const full: ByteRange = { type: "full" };
const unsatisfiable: ByteRange = { type: "unsatisfiable" };

/**
 * Resolves a `Range` header against a representation of `size` bytes. Headers
 * that are malformed, use another unit or ask for several ranges are ignored,
 * which the specification permits.
 */
export const resolveRange = (header: string | null, size: number): ByteRange => {
  const match = header === null ? null : /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return full;
  const [, first = "", last = ""] = match;

  if (first === "") {
    if (last === "") return full;
    const length = Number(last);
    if (length === 0 || size === 0) return unsatisfiable;
    return { type: "partial", start: Math.max(size - length, 0), end: size - 1 };
  }

  const start = Number(first);
  const end = last === "" ? size - 1 : Number(last);
  if (last !== "" && end < start) return full;
  if (start >= size) return unsatisfiable;
  return { type: "partial", start, end: Math.min(end, size - 1) };
};
