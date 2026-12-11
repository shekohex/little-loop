/** Whether restarting the app now would lose something that is still being sent. */
import { needsApp, useBatch } from "./batch.ts";
import { useSendingFile } from "./uploader.ts";

export const useSending = () => {
  const batched = useBatch().items.some(needsApp);
  const single = useSendingFile();
  return batched || single;
};
