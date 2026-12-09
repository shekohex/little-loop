/**
 * The screen the grown-up was on when they opened the feedback screen, kept in
 * memory until the feedback screen takes it or leaves. Settings sets it (a
 * parent-side screen behind the PIN); nothing sets it in child mode.
 */
import type { Attachment } from "./attachments";

let held: Attachment | null = null;

export const holdLastScreen = (attachment: Attachment | null) => {
  held = attachment;
};

export const takeLastScreen = () => {
  const taken = held;
  held = null;
  return taken;
};
