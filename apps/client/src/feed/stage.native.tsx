/**
 * Android. Three expo-video players (see `slots.ts`): the one on screen plays,
 * its neighbours hold their first frame, paused, so a swipe shows them at once.
 * The same rules as the web one.
 */
import { useEventListener } from "expo";
import { useVideoPlayer, type VideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { cappedBuffer, preloadBuffer } from "../media/buffer.ts";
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

let wantsSilence = false;

/** Only the web needs preparing from a tap. */
export const primeStage = () => {};

const setUp = (player: VideoPlayer) => {
  if (preloadBuffer) player.bufferOptions = preloadBuffer;
  player.timeUpdateEventInterval = 0.25;
  player.muted = wantsSilence;
};

interface Events {
  readonly onStatus: (slot: Slot, status: string) => void;
  readonly onPlaying: (slot: Slot, playing: boolean) => void;
  readonly onEnd: (slot: Slot) => void;
  readonly onTime: (slot: Slot, seconds: number) => void;
}

const usePlayerEvents = (player: VideoPlayer, slot: Slot, events: Events) => {
  useEventListener(player, "statusChange", (event) => events.onStatus(slot, event.status));
  useEventListener(player, "playingChange", (event) => events.onPlaying(slot, event.isPlaying));
  useEventListener(player, "playToEnd", () => events.onEnd(slot));
  useEventListener(player, "timeUpdate", (event) => events.onTime(slot, event.currentTime));
};

export const useStage = ({ videos, index, active, loop, onEnded }: StageOptions): Stage => {
  const { media } = useBackend();
  const first = useVideoPlayer(null, setUp);
  const second = useVideoPlayer(null, setUp);
  const third = useVideoPlayer(null, setUp);
  const players = useMemo(() => [first, second, third], [first, second, third]);
  const [playbacks, update] = usePlaybacks();
  const [silent, setSilentState] = useState(wantsSilence);

  /** What should be playing, as it is now: `turn` and `hold` change it at once. */
  const intent = useRef({ videos, page: index, active, loop });
  intent.current = { videos, page: index, active, loop };
  /** Out of sight for the moment. */
  const away = useRef(false);
  /** The child stopped this video, so coming back must not restart it. */
  const held = useRef(false);
  /** What each player holds, whether it has been on screen, and where it was left. */
  const loaded = useRef<Array<string | null>>(slots.map(() => null));
  const used = useRef(slots.map(() => false));
  const left = useRef(slots.map(() => false));
  const failed = useRef(slots.map(() => false));
  /** Counts the loads of each player, so a late answer to an earlier one is ignored. */
  const loads = useRef(slots.map(() => 0));
  /** Whether the player has the video of its latest load, and not still the one before. */
  const holds = useRef(slots.map(() => false));
  const onScreen = useRef<string | null>(null);

  const isCurrent = useCallback((slot: Slot) => {
    const { videos, page } = intent.current;
    const clip = videos[page];
    return (
      clip !== undefined &&
      slot === slotOf(page) &&
      loaded.current[slot] === clip.id &&
      holds.current[slot] === true
    );
  }, []);

  const rewind = useCallback(
    (slot: Slot) => {
      const player = players[slot];
      if (!player || !left.current[slot]) return;
      left.current[slot] = false;
      player.currentTime = 0;
    },
    [players],
  );

  /** Makes the players match the intent: one may play, the others never. */
  const apply = useCallback(() => {
    const clip = intent.current.videos[intent.current.page]?.id ?? null;
    if (onScreen.current !== clip) {
      onScreen.current = clip;
      held.current = false;
    }
    // Quietened first, so two are never heard together.
    for (const slot of slots) {
      const player = players[slot];
      if (!player || isCurrent(slot)) continue;
      player.pause();
      if (used.current[slot]) {
        used.current[slot] = false;
        left.current[slot] = true;
        if (preloadBuffer) player.bufferOptions = preloadBuffer;
        update(slot, { status: "loading", progress: 0 });
      }
    }
    for (const slot of slots) {
      const player = players[slot];
      if (!player || !isCurrent(slot)) continue;
      if (!used.current[slot]) {
        rewind(slot);
        used.current[slot] = true;
        if (cappedBuffer) player.bufferOptions = cappedBuffer;
      }
      if (!intent.current.active || away.current) player.pause();
      else if (!held.current) player.play();
    }
  }, [players, isCurrent, update, rewind]);

  const load = useCallback(
    (slot: Slot, id: string | null, path: string | null) => {
      const player = players[slot];
      if (!player) return;
      player.pause();
      loaded.current[slot] = id;
      used.current[slot] = false;
      left.current[slot] = false;
      failed.current[slot] = false;
      holds.current[slot] = false;
      loads.current[slot] = (loads.current[slot] ?? 0) + 1;
      const turn = loads.current[slot];
      const failure = () => {
        failed.current[slot] = true;
        update(slot, { status: "failed" });
      };
      update(slot, waiting(id));
      if (preloadBuffer) player.bufferOptions = preloadBuffer;
      void player
        .replaceAsync(path ? media.source(path) : null)
        .then(() => {
          if (loads.current[slot] !== turn) return;
          // Only now: asked to play before, the player would play what it had.
          holds.current[slot] = true;
          if (player.status === "error") failure();
          apply();
        })
        .catch(() => {
          if (loads.current[slot] === turn) failure();
        });
    },
    [players, media, update, apply],
  );

  const wanted = windowAt(videos, index);
  const wantedNow = useRef(wanted);
  wantedNow.current = wanted;
  const wantedIds = wanted.map(({ clip }) => clip?.id ?? "").join(" ");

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

  // Leaving the feed and backgrounding stop the sound.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `active` is read through `intent`
  useEffect(() => apply(), [active, apply]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: each page turn starts the wait
  useEffect(() => {
    const timer = setTimeout(() => slots.forEach(rewind), rewindAfterMs);
    return () => clearTimeout(timer);
  }, [index, rewind]);

  useEffect(() => {
    for (const player of players) player.loop = loop;
  }, [players, loop]);

  const ended = useRef(onEnded);
  ended.current = onEnded;
  const events: Events = {
    onStatus: (slot, status) => {
      // What the player says until then is about the video before.
      if (!holds.current[slot]) return;
      if (status === "error") {
        failed.current[slot] = true;
        update(slot, { status: "failed" });
      } else if (status === "loading" && isCurrent(slot)) {
        update(slot, { status: "loading" });
      }
    },
    onPlaying: (slot, playing) => {
      if (!isCurrent(slot)) return;
      // Not from what was last drawn: "ended" may have arrived since.
      update(slot, (last) => ({
        status: playing ? "playing" : last.status === "playing" ? "paused" : last.status,
      }));
    },
    onEnd: (slot) => {
      // A looping player reports each time round.
      if (!isCurrent(slot) || intent.current.loop) return;
      update(slot, { status: "ended", progress: 1 });
      ended.current();
    },
    onTime: (slot, seconds) => {
      const duration = players[slot]?.duration ?? 0;
      if (isCurrent(slot) && duration > 0) update(slot, { progress: seconds / duration });
    },
  };
  usePlayerEvents(first, 0, events);
  usePlayerEvents(second, 1, events);
  usePlayerEvents(third, 2, events);

  const clip = videos[index] ?? null;
  const slot = slotOf(index);
  const mine = playbacks[slot];
  // Until this video's player reports in, it is loading, whatever it did before.
  const current = mine && mine.id === (clip?.id ?? null) ? mine : waiting(clip?.id ?? null);

  const player = players[slot] ?? first;
  const setSilent = useCallback(
    (value: boolean) => {
      wantsSilence = value;
      for (const each of players) each.muted = value;
      setSilentState(value);
    },
    [players],
  );

  const replay = useCallback(() => {
    held.current = false;
    update(slot, { progress: 0 });
    player.replay();
    player.play();
  }, [player, slot, update]);

  const status = current.status;
  const toggle = useCallback(() => {
    if (status === "ended") return replay();
    held.current = player.playing;
    if (player.playing) player.pause();
    else player.play();
  }, [player, replay, status]);

  const retry = useCallback(() => {
    for (const { slot, page, clip } of wantedNow.current) {
      if (clip && (page === intent.current.page || failed.current[slot])) {
        load(slot, clip.id, clip.mediaUrl);
      }
    }
  }, [load]);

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

  return {
    status: current.status,
    showing: current.showing,
    progress: current.progress,
    silent,
    setSilent,
    toggle,
    replay,
    retry,
    gesture: useCallback(() => false, []),
    turn,
    hold,
    surfaces: wanted.flatMap(({ slot, page, clip }) => {
      const player = players[slot];
      if (!clip || !player) return [];
      const playback = playbacks[slot];
      const showing = playback?.id === clip.id && playback.showing;
      return [
        {
          key: slot,
          page,
          node: (
            <VideoView
              player={player}
              // A texture moves with the page; a surface view would not.
              surfaceType="textureView"
              // Not quite zero: an invisible view is never drawn, so gets no frame.
              style={[StyleSheet.absoluteFill, { opacity: showing ? 1 : 0.01 }]}
              contentFit="contain"
              nativeControls={false}
              onFirstFrameRender={() => {
                if (holds.current[slot]) update(slot, { showing: true });
              }}
            />
          ),
        },
      ];
    }),
  };
};
