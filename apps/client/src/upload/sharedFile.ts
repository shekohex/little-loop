/** Web: nothing is shared to the page, so there is never a file waiting. */
import type { PickedFile } from "./source";

export interface SharedItem {
  readonly uri: string;
  readonly name: string | undefined;
}

export const stageSharedFiles = async (_items: ReadonlyArray<SharedItem>) => false;
export const takeSharedFiles = (): PickedFile[] => [];
export const dropSharedFiles = () => {};
