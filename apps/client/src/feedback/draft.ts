/**
 * An email draft for the owner: the app's version and mode, the Android version
 * and the language, so a report can be reproduced. Nothing about a child, no
 * name or address, no device or account identifier. The app makes no network
 * call of its own: the grown-up's mail app sends it, and only if they press send.
 */
import Constants from "expo-constants";
import { Linking, Platform } from "react-native";
import type { BackendMode } from "../backend/types.ts";
import { feedbackAddress } from "../config/feedback.ts";

const platformLine = () =>
  Platform.OS === "android"
    ? `Android ${String(Platform.constants.Release)} (API ${String(Platform.Version)})`
    : "Web browser";

export interface FeedbackFacts {
  readonly version: string;
  readonly mode: BackendMode;
  readonly platform: string;
  readonly language: string;
}

export const feedbackFacts = (mode: BackendMode, language: string): FeedbackFacts => {
  const config = Constants.expoConfig;
  const code = config?.android?.versionCode;
  return {
    version: `${config?.version ?? "unknown"}${code ? ` (${code})` : ""}`,
    mode,
    platform: platformLine(),
    language,
  };
};

export const feedbackSubject = "LittleLoop feedback";

/** The body the owner reads: room to write, then the facts. */
export const feedbackBody = (facts: FeedbackFacts) =>
  [
    "",
    "",
    "Tell us what you noticed above this line.",
    "---",
    `App version: ${facts.version}`,
    `Mode: ${facts.mode}`,
    `Platform: ${facts.platform}`,
    `Language: ${facts.language}`,
  ].join("\n");

/** The `mailto:` address, with a subject and a body that ends with the facts. */
export const feedbackLink = (facts: FeedbackFacts) =>
  `mailto:${feedbackAddress}?subject=${encodeURIComponent(feedbackSubject)}&body=${encodeURIComponent(feedbackBody(facts))}`;

/** False if no mail app could be opened. */
export const openFeedback = async (facts: FeedbackFacts) => {
  try {
    await Linking.openURL(feedbackLink(facts));
    return true;
  } catch {
    return false;
  }
};
