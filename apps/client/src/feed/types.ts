/** The players of the child feed, the same shape on web and native. */
import type { ChildVideo } from "@littleloop/shared";
import type { ReactNode } from "react";
import type { Slot } from "./slots.ts";

export type PlaybackStatus = "loading" | "playing" | "paused" | "ended" | "failed";

export interface StageOptions {
  readonly videos: ReadonlyArray<ChildVideo>;
  /** The page on screen. Past the last video is the end page, which plays nothing. */
  readonly index: number;
  /** The feed is on screen and the app is in front. Otherwise nothing plays. */
  readonly active: boolean;
  /** Play the same video again at its end, instead of reporting it with `onEnded`. */
  readonly loop: boolean;
  /** The video on screen finished. */
  readonly onEnded: () => void;
}

/** One video's picture, to be drawn over the page it belongs to. */
export interface Surface {
  readonly key: Slot;
  readonly page: number;
  readonly node: ReactNode;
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
  /**
   * The child is going to `page`: whatever else is playing stops now, and this
   * one starts if it is ready. Does not wait for React to draw anything.
   */
  readonly turn: (page: number) => void;
  /** Silence the video while it is out of sight: dragged away, or under the gallery. */
  readonly hold: (held: boolean) => void;
  /** The videos on and next to the screen, the neighbours loaded and waiting. */
  readonly surfaces: ReadonlyArray<Surface>;
}
