/** The one video player of the child feed, the same shape on web and native. */
import type { ChildVideo } from "@littleloop/shared";
import type { ReactNode } from "react";

export type PlaybackStatus = "loading" | "playing" | "paused" | "ended" | "failed";

export interface StageOptions {
  /** `null` on the end page: nothing is loaded. */
  readonly clip: ChildVideo | null;
  /** Its start may be fetched ahead, so a swipe is quick. */
  readonly next: ChildVideo | null;
  readonly previous: ChildVideo | null;
  /** The feed is on screen and the app is in front. Otherwise nothing plays. */
  readonly active: boolean;
}

export interface Stage {
  readonly status: PlaybackStatus;
  /** A frame of this clip is on screen, covering its picture. */
  readonly showing: boolean;
  /** 0 to 1. */
  readonly progress: number;
  /** No sound: the child's choice, or the browser refused to start with it. */
  readonly silent: boolean;
  readonly setSilent: (silent: boolean) => void;
  readonly toggle: () => void;
  readonly replay: () => void;
  readonly retry: () => void;
  /**
   * Call from a tap or swipe: browsers only give sound back from one. True if
   * this one did.
   */
  readonly gesture: () => boolean;
  /** The video itself, to be drawn over the clip's picture. */
  readonly surface: ReactNode;
}
