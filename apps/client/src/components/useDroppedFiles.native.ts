/** A phone has nothing to drag onto the page. */
import type { PickedFile } from "../upload/source";

export const canDropFiles = false;

export const useDroppedFiles = (_onFiles: (files: PickedFile[]) => void) => false;
