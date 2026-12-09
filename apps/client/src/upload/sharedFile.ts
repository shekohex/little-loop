/** Web: nothing is shared to the page, so there is never a file waiting. */
import type { PickedFile } from "./source";

export const stageSharedFile = async (_uri: string, _name: string | undefined) => false;
export const takeSharedFile = (): PickedFile | null => null;
export const dropSharedFile = () => {};
