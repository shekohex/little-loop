/** Web: nothing is shared to the page, so there is never a file waiting. */
import type { PickedFile } from "./source";

export interface Shared {
  readonly files: PickedFile[];
  readonly problem: "unreadable" | "storage" | null;
}

export const sharedFilesWaiting = () => false;
export const takeSharedFiles = async (): Promise<Shared | null> => null;
export const dropSharedFiles = () => {};
