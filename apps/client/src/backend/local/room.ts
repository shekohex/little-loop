/**
 * The free tier's limits as the on-device library applies them (store build; the
 * full build is always unlocked, `entitlement.full.ts`). This is the one place
 * both ways in meet: a grown-up adding something on this device, and a paired
 * phone adding something over the LAN (`lan/host/`). Counting is against the
 * database, so a video's slot frees the moment it is deleted.
 */
import { entitlement } from "../../entitlement/entitlement.ts";
import {
  freeLimits,
  type LimitKind,
  overLimit,
  starterAlbumKeys,
} from "../../entitlement/limits.ts";
import { database } from "./db.ts";

const held = (kind: LimitKind, pendingUploads: number): number => {
  const db = database();
  const one = (sql: string, ...params: string[]) =>
    db.getFirstSync<{ n: number }>(sql, ...params)?.n ?? 0;
  switch (kind) {
    case "videos":
      return one("select count(*) as n from video where status != 'failed'") + pendingUploads;
    case "albums":
      return one(
        `select count(*) as n from album where id not in (${starterAlbumKeys.map(() => "?").join(",")})`,
        ...starterAlbumKeys,
      );
    case "children":
      return one("select count(*) as n from child");
    default:
      return 0;
  }
};

/** Throws the household-limit refusal when this one more would pass the free tier. */
export const requireRoom = (kind: LimitKind, pendingUploads = 0) => {
  if (entitlement.unlocked()) return;
  if (held(kind, pendingUploads) >= freeLimits[kind]) throw overLimit(kind);
};
