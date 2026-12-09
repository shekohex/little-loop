/**
 * Web. One `<video>` element for the whole app, re-pointed at each clip in turn
 * and never one per page. Recycling it is also what keeps sound working on an
 * iPhone, which only allows sound on an element a tap has already touched.
 */
import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { useBackend } from "../backend/BackendProvider.tsx";
import { fetchAhead, keepOnly, sourceFor } from "./ahead.ts";
import type { PlaybackStatus, Stage, StageOptions } from "./types.ts";

/** A clip that shows nothing for this long is treated as unavailable. */
const patienceMs = 20_000;

let element: HTMLVideoElement | null = null;
/** The child's choice, kept while the app is open. */
let wantsSilence = false;

const theElement = () => {
  if (element) return element;
  element = document.createElement("video");
  element.playsInline = true;
  element.preload = "auto";
  element.disablePictureInPicture = true;
  element.setAttribute("webkit-playsinline", "");
  element.setAttribute("disableremoteplayback", "");
  element.setAttribute("aria-hidden", "true");
  Object.assign(element.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "contain",
    pointerEvents: "none",
  });
  return element;
};

/** Call from the tap that opens a feed, so its first clip may play with sound. */
export const primeStage = () => {
  const video = theElement();
  if (!video.isConnected) video.load();
};

const empty = (video: HTMLVideoElement) => {
  video.pause();
  video.removeAttribute("src");
  video.load();
};

interface Playback {
  readonly clipId: string | null;
  readonly status: PlaybackStatus;
  readonly showing: boolean;
  readonly progress: number;
}

const waiting = (clipId: string | null): Playback => ({
  clipId,
  status: "loading",
  showing: false,
  progress: 0,
});

export const useStage = ({ clip, next, previous, active }: StageOptions): Stage => {
  const { media } = useBackend();
  // The host appears only once the pager knows its size.
  const attach = useCallback((host: HTMLDivElement | null) => host?.append(theElement()), []);
  const [playback, setPlayback] = useState<Playback>(() => waiting(null));
  const [silent, setSilentState] = useState(wantsSilence);
  const [attempt, setAttempt] = useState(0);
  /** The child stopped this clip, so coming back must not restart it. */
  const held = useRef(false);
  const activeNow = useRef(active);
  activeNow.current = active;

  const clipId = clip?.id ?? null;
  const path = clip?.mediaUrl ?? null;
  const nextPath = next?.mediaUrl ?? null;
  const previousPath = previous?.mediaUrl ?? null;
  const ready = playback.clipId === clipId && playback.showing;

  const update = useCallback((change: Partial<Playback>) => {
    setPlayback((current) => ({ ...current, ...change }));
  }, []);

  /** Starts the clip, silently if the browser will not allow sound yet. */
  const start = useCallback(() => {
    const video = theElement();
    if (!video.getAttribute("src") || !activeNow.current) return;
    video.play().catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== "NotAllowedError") return;
      if (video.muted) return update({ status: "paused" });
      video.muted = true;
      setSilentState(true);
      video.play().catch(() => update({ status: "paused" }));
    });
  }, [update]);

  useEffect(
    () => () => {
      const video = theElement();
      empty(video);
      video.remove();
      keepOnly([]);
    },
    [],
  );

  useEffect(() => {
    const video = theElement();
    setPlayback(waiting(clipId));
    held.current = false;
    if (!path) {
      empty(video);
      return;
    }
    const listeners = new AbortController();
    const on = (event: string, run: () => void) =>
      video.addEventListener(event, run, { signal: listeners.signal });
    const fail = () => {
      clearTimeout(patience);
      listeners.abort();
      empty(video);
      update({ status: "failed", showing: false });
    };
    const patience = setTimeout(fail, patienceMs);

    // `attempt` makes a retry load the same clip again.
    video.dataset.attempt = String(attempt);
    video.src = sourceFor(path);
    video.muted = wantsSilence;
    setSilentState(wantsSilence);

    on("loadeddata", () => {
      clearTimeout(patience);
      update({ showing: true });
    });
    on("playing", () => update({ status: "playing", showing: true }));
    on("waiting", () => update({ status: "loading" }));
    on("pause", () => {
      if (!video.ended) update({ status: "paused" });
    });
    on("ended", () => update({ status: "ended", progress: 1 }));
    on("timeupdate", () => {
      if (video.duration > 0) update({ progress: video.currentTime / video.duration });
    });
    on("error", () => {
      if (video.getAttribute("src")) fail();
    });
    start();

    return () => {
      clearTimeout(patience);
      listeners.abort();
      video.pause();
    };
  }, [clipId, path, attempt, start, update]);

  // Leaving the feed, hiding the tab and backgrounding all stop the sound.
  useEffect(() => {
    const video = theElement();
    if (!active) video.pause();
    else if (!held.current && !video.ended) start();
  }, [active, start]);

  // Fetch ahead only once this clip has something to show, so they don't race.
  useEffect(() => {
    keepOnly([previousPath, path, nextPath].filter((item) => item !== null));
    if (ready && nextPath) void fetchAhead(media, nextPath);
  }, [media, ready, previousPath, path, nextPath]);

  const setSilent = useCallback((value: boolean) => {
    wantsSilence = value;
    theElement().muted = value;
    setSilentState(value);
  }, []);

  const replay = useCallback(() => {
    const video = theElement();
    held.current = false;
    video.currentTime = 0;
    update({ progress: 0 });
    start();
  }, [start, update]);

  const toggle = useCallback(() => {
    const video = theElement();
    if (video.ended) return replay();
    if (video.paused) {
      held.current = false;
      start();
    } else {
      held.current = true;
      video.pause();
    }
  }, [replay, start]);

  const gesture = useCallback(() => {
    const video = theElement();
    if (!video.muted || wantsSilence) return false;
    video.muted = false;
    setSilentState(false);
    return true;
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  // Until this clip reports in, it is loading, whatever the last one was doing.
  const current = playback.clipId === clipId ? playback : waiting(clipId);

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
    surface: createElement("div", {
      ref: attach,
      style: { position: "absolute", inset: 0, opacity: current.showing ? 1 : 0 },
    }),
  };
};
