/**
 * Android: screenshots for the feedback email. They are temporary copies in
 * `cache/feedback/` (the one folder `modules/feedback-mail` serves through its
 * FileProvider), made only on a grown-up's say-so:
 *
 * - `captureThisScreen` is taken once, as the parent-side screen that opens the
 *   feedback screen leaves. Child mode never reaches it (Settings is behind the PIN).
 * - `pickScreenshots` uses the system photo picker, which hands over only what was
 *   chosen and needs no permission.
 *
 * Nothing is uploaded: the files go to the mail app the grown-up picks, and are
 * removed when they are taken off, when the screen is left unsent, and by `sweep`
 * once they are an hour old (also at every app start, natively).
 */
import { requireNativeModule } from "expo";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { captureScreen } from "react-native-view-shot";
import { feedbackAddress } from "../config/feedback.ts";
import { type FeedbackFacts, feedbackBody, feedbackSubject } from "./draft.ts";

export interface Attachment {
  readonly id: string;
  readonly uri: string;
  readonly origin: "screen" | "picked";
}

export const attachmentsSupported = true;
export const maxAttachments = 3;

const native = requireNativeModule<{
  send(to: string, subject: string, body: string, uris: string[]): Promise<boolean>;
  sweep(maxAgeMs: number): void;
}>("FeedbackMail");

const folder = () => {
  const directory = new Directory(Paths.cache, "feedback");
  directory.create({ idempotent: true, intermediates: true });
  return directory;
};

let counter = 0;

/** Copies `uri` into the served folder, under a name of our own. */
const adopt = (uri: string, origin: Attachment["origin"], extension: string): Attachment => {
  counter += 1;
  const id = `${Date.now().toString(36)}-${counter}`;
  const target = new File(folder(), `${origin}-${id}.${extension}`);
  // Synchronous: the original is removed right after, and a queued copy would lose it.
  new File(uri).copySync(target);
  return { id, uri: target.uri, origin };
};

const removeFile = (uri: string) => {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone, or the system cleaned the cache.
  }
};

/** A JPEG of the screen that is showing now, or null if it could not be taken. */
export const captureThisScreen = async (): Promise<Attachment | null> => {
  try {
    const taken = await captureScreen({ format: "jpg", quality: 0.85, result: "tmpfile" });
    const attachment = adopt(taken, "screen", "jpg");
    removeFile(taken);
    return attachment;
  } catch {
    return null;
  }
};

const extensionOf = (asset: ImagePicker.ImagePickerAsset) => {
  const type = asset.mimeType ?? "";
  if (type === "image/png") return "png";
  if (type === "image/webp") return "webp";
  return "jpg";
};

/** Up to `room` images chosen in the system photo picker; none if cancelled. */
export const pickScreenshots = async (room: number): Promise<Attachment[]> => {
  if (room <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: room > 1,
    selectionLimit: room,
  });
  if (result.canceled) return [];
  const picked: Attachment[] = [];
  for (const asset of result.assets.slice(0, room)) {
    try {
      picked.push(adopt(asset.uri, "picked", extensionOf(asset)));
    } catch {
      // A file that could not be copied is left out; the rest still come.
    }
  }
  return picked;
};

export const discardAttachments = (attachments: readonly Attachment[]) => {
  for (const attachment of attachments) removeFile(attachment.uri);
};

/** Everything an hour old or more, as at every app start. */
export const sweepAttachments = () => {
  try {
    native.sweep(60 * 60 * 1000);
  } catch {
    // The cache is the system's to clear in the end.
  }
};

/** False if no mail app could take it. */
export const sendWithAttachments = (facts: FeedbackFacts, attachments: readonly Attachment[]) =>
  native.send(
    feedbackAddress,
    feedbackSubject,
    feedbackBody(facts),
    attachments.map((attachment) => attachment.uri),
  );
