/** Web: files dragged onto the page, while this screen is the one shown. */
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { fileFrom, type PickedFile } from "../upload/source";

export const canDropFiles = true;

const carriesFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

/** `true` while files are being held over the page. */
export const useDroppedFiles = (onFiles: (files: PickedFile[]) => void) => {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;

  useFocusEffect(
    useCallback(() => {
      // Each element the pointer crosses sends its own enter and leave.
      let depth = 0;
      const enter = (event: DragEvent) => {
        if (!carriesFiles(event)) return;
        depth += 1;
        setOver(true);
      };
      const leave = (event: DragEvent) => {
        if (!carriesFiles(event)) return;
        depth = Math.max(depth - 1, 0);
        if (depth === 0) setOver(false);
      };
      // Without this the browser opens the file instead of giving it to us.
      const allow = (event: DragEvent) => {
        if (carriesFiles(event)) event.preventDefault();
      };
      const drop = (event: DragEvent) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        depth = 0;
        setOver(false);
        const files = [...(event.dataTransfer?.files ?? [])];
        if (files.length > 0) latest.current(files.map(fileFrom));
      };
      window.addEventListener("dragenter", enter);
      window.addEventListener("dragleave", leave);
      window.addEventListener("dragover", allow);
      window.addEventListener("drop", drop);
      return () => {
        window.removeEventListener("dragenter", enter);
        window.removeEventListener("dragleave", leave);
        window.removeEventListener("dragover", allow);
        window.removeEventListener("drop", drop);
        setOver(false);
      };
    }, []),
  );

  return over;
};
