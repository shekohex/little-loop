/**
 * Android. One expo-video player, its source replaced for each clip, with the
 * same rules as the web one.
 */
import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import { cappedBuffer } from "../media/buffer.ts";
import type { PlaybackStatus, Stage, StageOptions } from "./types.ts";

let wantsSilence = false;

/** Only the web needs preparing from a tap. */
export const primeStage = () => {};

export const useStage = ({ clip, active }: StageOptions): Stage => {
  const { media } = useBackend();
  const player = useVideoPlayer(null, (created) => {
    if (cappedBuffer) created.bufferOptions = cappedBuffer;
    created.timeUpdateEventInterval = 0.25;
    created.muted = wantsSilence;
  });
  const [status, setStatus] = useState<PlaybackStatus>("loading");
  const [showing, setShowing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [silent, setSilentState] = useState(wantsSilence);
  const [attempt, setAttempt] = useState(0);
  const held = useRef(false);
  const activeNow = useRef(active);
  activeNow.current = active;
  const path = clip?.mediaUrl ?? null;

  useEffect(() => {
    setStatus("loading");
    setShowing(false);
    setProgress(0);
    held.current = false;
    player.pause();
    let current = true;
    // `attempt` makes a retry load the same clip again.
    void player
      .replaceAsync(path && attempt >= 0 ? media.source(path) : null)
      .then(() => {
        if (current && path && activeNow.current) player.play();
      })
      .catch(() => current && setStatus("failed"));
    return () => {
      current = false;
    };
  }, [player, media, path, attempt]);

  useEffect(() => {
    if (!active) player.pause();
    else if (!held.current) player.play();
  }, [player, active]);

  useEventListener(player, "statusChange", (event) => {
    if (event.status === "error") setStatus("failed");
    else if (event.status === "loading") setStatus("loading");
  });
  useEventListener(player, "playingChange", ({ isPlaying }) => {
    setStatus((last) => (isPlaying ? "playing" : last === "playing" ? "paused" : last));
  });
  useEventListener(player, "playToEnd", () => setStatus("ended"));
  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    if (player.duration > 0) setProgress(currentTime / player.duration);
  });

  const setSilent = useCallback(
    (value: boolean) => {
      wantsSilence = value;
      player.muted = value;
      setSilentState(value);
    },
    [player],
  );

  const replay = useCallback(() => {
    held.current = false;
    setProgress(0);
    player.replay();
    player.play();
  }, [player]);

  const toggle = useCallback(() => {
    if (status === "ended") return replay();
    held.current = player.playing;
    if (player.playing) player.pause();
    else player.play();
  }, [player, replay, status]);

  return {
    status,
    showing,
    progress,
    silent,
    setSilent,
    toggle,
    replay,
    retry: useCallback(() => setAttempt((n) => n + 1), []),
    gesture: useCallback(() => false, []),
    surface: (
      <VideoView
        player={player}
        style={[StyleSheet.absoluteFill, { opacity: showing ? 1 : 0 }]}
        contentFit="contain"
        nativeControls={false}
        onFirstFrameRender={() => setShowing(true)}
      />
    ),
  };
};
