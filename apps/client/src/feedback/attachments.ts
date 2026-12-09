/**
 * Web: a `mailto:` draft cannot carry files, so there is nothing to attach here.
 * The feedback screen says the screenshot can be added in the mail app.
 */
export interface Attachment {
  readonly id: string;
  /** `file://` URI of the temporary copy in the app's cache. */
  readonly uri: string;
  readonly origin: "screen" | "picked";
}

import type { FeedbackFacts } from "./draft.ts";

export const attachmentsSupported = false;
export const maxAttachments = 0;

export const captureThisScreen = async (): Promise<Attachment | null> => null;
export const pickScreenshots = async (_room: number): Promise<Attachment[]> => [];
export const discardAttachments = (_attachments: readonly Attachment[]) => {};
export const sweepAttachments = () => {};

/** False if no mail app could take it. */
export const sendWithAttachments = async (
  _facts: FeedbackFacts,
  _attachments: readonly Attachment[],
): Promise<boolean> => false;
