import { NoRoom, TooManyUploads } from "@littleloop/shared";
import type { Refusal } from "../jobs/room.ts";

export const refusedFor = (reason: Refusal) =>
  reason === "uploads-busy" || reason === "jobs-busy"
    ? new TooManyUploads({ reason })
    : new NoRoom({ reason });
