/**
 * The window of players: the page on screen and its two neighbours, never more,
 * whatever the length of the album. Page p always uses player p % 3, so a swipe
 * keeps two of the three as they are and reuses the third for the new neighbour.
 */
import type { ChildVideo } from "@littleloop/shared";
import { useCallback, useState } from "react";
import type { PlaybackStatus } from "./types.ts";

export const slots = [0, 1, 2] as const;
export type Slot = (typeof slots)[number];

export const slotOf = (page: number) => (page % slots.length) as Slot;

/**
 * A video swiped away goes back to its start only once it has slid off, so it
 * is not seen to jump on the way.
 */
export const rewindAfterMs = 700;

/** Which page and video each player belongs to while `index` is on screen. */
export const windowAt = (videos: ReadonlyArray<ChildVideo>, index: number) =>
  slots.map((slot) => {
    const first = index - 1;
    const page = first + ((((slot - first) % slots.length) + slots.length) % slots.length);
    return { slot, page, clip: videos[page] ?? null };
  });

export interface Playback {
  /** The video this is about. */
  readonly id: string | null;
  readonly status: PlaybackStatus;
  /** A frame of it has been drawn. */
  readonly showing: boolean;
  readonly progress: number;
}

export const waiting = (id: string | null): Playback => ({
  id,
  status: "loading",
  showing: false,
  progress: 0,
});

export const usePlaybacks = () => {
  const [playbacks, setPlaybacks] = useState(() => slots.map(() => waiting(null)));
  const update = useCallback(
    (slot: Slot, to: Partial<Playback> | ((last: Playback) => Partial<Playback>)) => {
      setPlaybacks((all) => {
        const last = all[slot] ?? waiting(null);
        const change = typeof to === "function" ? to(last) : to;
        const same = Object.entries(change).every(
          ([key, value]) => last[key as keyof Playback] === value,
        );
        return same ? all : all.map((item, at) => (at === slot ? { ...item, ...change } : item));
      });
    },
    [],
  );
  return [playbacks, update] as const;
};
