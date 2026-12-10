/**
 * Web. Three `<video>` elements for the whole app (see `slots.ts`): the one on
 * screen plays, its neighbours load and wait, paused. They are reused for every
 * clip, which is also what keeps sound working on an iPhone, which only allows
 * sound on an element a tap has already touched. Media is served
 * `private, no-store`, so what an element has buffered is all that is kept.
 */
import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  rewindAfterMs,
  type Slot,
  slotOf,
  slots,
  usePlaybacks,
  waiting,
  windowAt,
} from "./slots.ts";
import type { Stage, StageOptions } from "./types.ts";

/** A clip that shows nothing for this long is treated as unavailable. */
const patienceMs = 20_000;

let pool: ReadonlyArray<HTMLVideoElement> | null = null;
/** The child's choice, kept while the app is open. */
let wantsSilence = false;

const element = () => {
  const video = document.createElement("video");
  video.playsInline = true;
  video.preload = "auto";
  video.disablePictureInPicture = true;
  video.setAttribute("webkit-playsinline", "");
  video.setAttribute("disableremoteplayback", "");
  video.setAttribute("aria-hidden", "true");
  Object.assign(video.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "contain",
    pointerEvents: "none",
  });
  return video;
};

const thePool = () => {
  pool ??= slots.map(element);
  return pool;
};

/** Call from the tap that opens a feed, so its clips may play with sound. */
export const primeStage = () => {
  for (const video of thePool()) {
    if (!video.isConnected) video.load();
  }
};

const empty = (video: HTMLVideoElement) => {
  video.pause();
  if (!video.hasAttribute("src")) return;
  video.removeAttribute("src");
  video.load();
};

export const useStage = ({ videos, index, active, loop, onEnded }: StageOptions): Stage => {
  const [playbacks, update] = usePlaybacks();
  /** Counts the loads of each element, so every load gets its own patience. */
  const [loads, setLoads] = useState(() => slots.map(() => 0));
  const [silent, setSilentState] = useState(wantsSilence);

  /** What should be playing, as it is now: `turn` and `hold` change it at once. */
  const intent = useRef({ videos, page: index, active, loop });
  intent.current = { videos, page: index, active, loop };
  /** Out of sight for the moment. */
  const away = useRef(false);
  /** The child stopped this video, so coming back must not restart it. */
  const held = useRef(false);
  /** What each element holds, whether it has been on screen, and where it was left. */
  const loaded = useRef<Array<string | null>>(slots.map(() => null));
  const used = useRef(slots.map(() => false));
  const left = useRef(slots.map(() => false));
  const failed = useRef(slots.map(() => false));
  const listeners = useRef<Array<AbortController | null>>(slots.map(() => null));
  const onScreen = useRef<string | null>(null);
  const ended = useRef(onEnded);
  ended.current = onEnded;

  const isCurrent = useCallback((slot: Slot) => {
    const { videos, page } = intent.current;
    const clip = videos[page];
    return clip !== undefined && slot === slotOf(page) && loaded.current[slot] === clip.id;
  }, []);

  /** Starts the clip, silently if the browser will not allow sound yet. */
  const start = useCallback(
    (slot: Slot) => {
      const video = thePool()[slot];
      if (!video?.getAttribute("src") || video.ended || !video.paused) return;
      video.muted = wantsSilence;
      setSilentState(wantsSilence);
      video.play().catch((error: unknown) => {
        if (!(error instanceof DOMException) || error.name !== "NotAllowedError") return;
        if (video.muted) return update(slot, { status: "paused" });
        video.muted = true;
        setSilentState(true);
        video.play().catch(() => update(slot, { status: "paused" }));
      });
    },
    [update],
  );

  const rewind = useCallback((slot: Slot) => {
    const video = thePool()[slot];
    if (!video || !left.current[slot]) return;
    left.current[slot] = false;
    video.currentTime = 0;
  }, []);

  /** Makes the elements match the intent: one may play, the others never. */
  const apply = useCallback(() => {
    const clip = intent.current.videos[intent.current.page]?.id ?? null;
    if (onScreen.current !== clip) {
      onScreen.current = clip;
      held.current = false;
    }
    // Quietened first, so two are never heard together.
    for (const slot of slots) {
      const video = thePool()[slot];
      if (!video || isCurrent(slot)) continue;
      video.pause();
      if (used.current[slot]) {
        used.current[slot] = false;
        left.current[slot] = true;
        update(slot, { status: "loading", progress: 0 });
      }
    }
    for (const slot of slots) {
      const video = thePool()[slot];
      if (!video || !isCurrent(slot)) continue;
      rewind(slot);
      used.current[slot] = true;
      if (!intent.current.active || away.current) video.pause();
      else if (!held.current) start(slot);
    }
  }, [isCurrent, start, update, rewind]);

  const load = useCallback(
    (slot: Slot, id: string | null, path: string | null) => {
      const video = thePool()[slot];
      if (!video) return;
      listeners.current[slot]?.abort();
      video.pause();
      setLoads((all) => all.map((count, at) => (at === slot ? count + 1 : count)));
      loaded.current[slot] = id;
      used.current[slot] = false;
      left.current[slot] = false;
      failed.current[slot] = false;
      update(slot, waiting(id));
      if (!path) return empty(video);

      const listening = new AbortController();
      listeners.current[slot] = listening;
      const on = (event: string, run: () => void) =>
        video.addEventListener(event, run, { signal: listening.signal });
      const mine = (change: Parameters<typeof update>[1]) => {
        if (isCurrent(slot)) update(slot, change);
      };
      video.src = path;
      video.muted = wantsSilence;
      video.loop = intent.current.loop;
      on("loadeddata", () => update(slot, { showing: true }));
      on("playing", () => mine({ status: "playing", showing: true }));
      on("waiting", () => mine({ status: "loading" }));
      on("pause", () => {
        if (!video.ended) mine({ status: "paused" });
      });
      on("ended", () => {
        if (!isCurrent(slot)) return;
        update(slot, { status: "ended", progress: 1 });
        ended.current();
      });
      on("timeupdate", () => {
        if (video.duration > 0) mine({ progress: video.currentTime / video.duration });
      });
      on("error", () => {
        if (!video.getAttribute("src")) return;
        failed.current[slot] = true;
        listening.abort();
        empty(video);
        update(slot, { status: "failed", showing: false });
      });
    },
    [update, isCurrent],
  );

  const wanted = windowAt(videos, index);
  const wantedNow = useRef(wanted);
  wantedNow.current = wanted;
  const wantedIds = wanted.map(({ clip }) => clip?.id ?? "").join(" ");

  useEffect(
    () => () => {
      for (const slot of slots) {
        listeners.current[slot]?.abort();
        const video = thePool()[slot];
        if (!video) continue;
        empty(video);
        video.remove();
        loaded.current[slot] = null;
      }
    },
    [],
  );

  // Loads what is new in the window, and tries again a neighbour that failed while waiting.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `wantedIds` stands for the window
  useEffect(() => {
    for (const { slot, page, clip } of wantedNow.current) {
      const id = clip?.id ?? null;
      if (loaded.current[slot] !== id || (page === index && failed.current[slot])) {
        load(slot, id, clip?.mediaUrl ?? null);
      }
    }
    apply();
  }, [wantedIds, index, load, apply]);

  // Leaving the feed, hiding the tab and backgrounding all stop the sound.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `active` is read through `intent`
  useEffect(() => apply(), [active, apply]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each page turn starts the wait
  useEffect(() => {
    const timer = setTimeout(() => slots.forEach(rewind), rewindAfterMs);
    return () => clearTimeout(timer);
  }, [index, rewind]);

  useEffect(() => {
    for (const video of thePool()) video.loop = loop;
  }, [loop]);

  const clip = videos[index] ?? null;
  const slot = slotOf(index);
  const mine = playbacks[slot];
  // Until this clip reports in, it is loading, whatever its element did before.
  const current = mine && mine.id === (clip?.id ?? null) ? mine : waiting(clip?.id ?? null);

  // Only the clip on screen runs out of patience: a neighbour may load slowly.
  const stuck = clip !== null && !current.showing && current.status !== "failed";
  const attempt = loads[slot];
  // biome-ignore lint/correctness/useExhaustiveDependencies: each load starts the wait again
  useEffect(() => {
    if (!stuck) return;
    const timer = setTimeout(() => {
      const video = thePool()[slot];
      failed.current[slot] = true;
      listeners.current[slot]?.abort();
      if (video) empty(video);
      update(slot, { status: "failed", showing: false });
    }, patienceMs);
    return () => clearTimeout(timer);
  }, [stuck, slot, attempt, update]);

  const setSilent = useCallback((value: boolean) => {
    wantsSilence = value;
    for (const video of thePool()) video.muted = value;
    setSilentState(value);
  }, []);

  const replay = useCallback(() => {
    const video = thePool()[slot];
    if (!video) return;
    held.current = false;
    video.currentTime = 0;
    update(slot, { progress: 0 });
    start(slot);
  }, [slot, start, update]);

  const toggle = useCallback(() => {
    const video = thePool()[slot];
    if (!video) return;
    if (video.ended) return replay();
    if (video.paused) {
      held.current = false;
      start(slot);
    } else {
      held.current = true;
      video.pause();
    }
  }, [slot, replay, start]);

  const gesture = useCallback(() => {
    const video = thePool()[slotOf(intent.current.page)];
    if (!video?.muted || wantsSilence) return false;
    video.muted = false;
    setSilentState(false);
    return true;
  }, []);

  const retry = useCallback(() => {
    for (const { slot, page, clip } of wantedNow.current) {
      if (clip && (page === intent.current.page || failed.current[slot])) {
        load(slot, clip.id, clip.mediaUrl);
      }
    }
    apply();
  }, [load, apply]);

  const turn = useCallback(
    (page: number) => {
      intent.current = { ...intent.current, page };
      away.current = false;
      apply();
    },
    [apply],
  );

  const hold = useCallback(
    (value: boolean) => {
      if (away.current === value) return;
      away.current = value;
      apply();
    },
    [apply],
  );

  // One callback each for the life of the feed, so an element is put in place once.
  const attach = useMemo(
    () =>
      slots.map((slot) => (host: HTMLDivElement | null) => {
        const video = thePool()[slot];
        if (video && host) host.append(video);
      }),
    [],
  );

  return {
    status: current.status,
    showing: current.showing,
    progress: current.progress,
    silent,
    setSilent,
    toggle,
    replay,
    retry,
    gesture,
    turn,
    hold,
    surfaces: wanted.flatMap(({ slot, page, clip }) => {
      if (!clip) return [];
      const playback = playbacks[slot];
      const showing = playback?.id === clip.id && playback.showing;
      return [
        {
          key: slot,
          page,
          node: createElement("div", {
            ref: attach[slot],
            style: { position: "absolute", inset: 0, opacity: showing ? 1 : 0 },
          }),
        },
      ];
    }),
  };
};
