import { Trans, useLingui } from "@lingui/react/macro";
import type { Video } from "@littleloop/shared";
import { maxThumbnailBytes, thumbnailTypes } from "@littleloop/shared/library";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../../../account/Guard.tsx";
import { useBackend } from "../../../../backend/BackendProvider.tsx";
import { ApiError } from "../../../../backend/errors.ts";
import { Button } from "../../../../components/Button.tsx";
import { Icon } from "../../../../components/Icon.tsx";
import { Illustrated } from "../../../../components/Illustrated.tsx";
import { Page } from "../../../../components/Page.tsx";
import { Scrubber } from "../../../../components/Scrubber.tsx";
import { Loading, Problem, Unreachable } from "../../../../components/Status.tsx";
import { Txt } from "../../../../components/Txt.tsx";
import { hasMedia } from "../../../../components/VideoThumb.tsx";
import { useRoomText } from "../../../../components/words.ts";
import { type Frames, openFrames, type Still } from "../../../../frames/frames";
import { duration } from "../../../../media/format.ts";
import { useBack, useLoad } from "../../../../media/useLoad.ts";
import { Tick } from "../../../../motion/Tick.tsx";
import { pickPicture } from "../../../../upload/source";

/** Spread across the video, away from the very start and end. */
const suggestions = [0.05, 0.2, 0.35, 0.5, 0.7, 0.9];

interface Moment extends Still {
  readonly seconds: number;
}

function FramePicker({
  video,
  onUse,
}: {
  video: Video;
  onUse: (picture: Still["picture"]) => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const [frames, setFrames] = useState<Frames | "opening" | "unavailable">("opening");
  const [offered, setOffered] = useState<Moment[]>([]);
  const [position, setPosition] = useState(0);
  const [chosen, setChosen] = useState<Moment | null>(null);
  const wanted = useRef<number | null>(null);
  const decoding = useRef(false);

  useEffect(() => {
    let opened: Frames | null = null;
    let left = false;
    openFrames(backend.media.source(backend.media.videoPath(video.id))).then(
      async (next) => {
        if (left) return next?.close();
        if (!next) return setFrames("unavailable");
        opened = next;
        setFrames(next);
        for (const share of suggestions) {
          const seconds = next.seconds * share;
          const still = await next.at(seconds);
          if (left) return;
          if (still) setOffered((all) => [...all, { ...still, seconds }]);
        }
      },
      () => setFrames("unavailable"),
    );
    return () => {
      left = true;
      opened?.close();
    };
  }, [backend, video.id]);

  /** Decodes where the handle is now, skipping positions it has already left. */
  const scrub = async (seconds: number) => {
    setPosition(seconds);
    wanted.current = seconds;
    if (decoding.current || typeof frames === "string") return;
    decoding.current = true;
    while (wanted.current !== null) {
      const next = wanted.current;
      wanted.current = null;
      const still = await frames.at(next).catch(() => null);
      if (still) setChosen({ ...still, seconds: next });
    }
    decoding.current = false;
  };

  if (frames === "unavailable") {
    return (
      <Txt size="supporting">
        <Trans>This device can't take frames from the video. You can upload a picture.</Trans>
      </Txt>
    );
  }
  if (frames === "opening") {
    return <ActivityIndicator color={colors.brandPlum} aria-label={t`Loading`} />;
  }

  return (
    <View style={styles.group}>
      <Txt weight="label">
        <Trans>Suggested frames</Trans>
      </Txt>
      <View style={styles.grid} role="radiogroup" aria-label={t`Suggested frames`}>
        {offered.map((moment) => {
          const at = duration(moment.seconds * 1000);
          const selected = chosen?.uri === moment.uri;
          return (
            <Pressable
              key={moment.uri}
              role="radio"
              aria-checked={selected}
              aria-label={t`Frame at ${at}`}
              onPress={() => {
                setChosen(moment);
                setPosition(moment.seconds);
              }}
              style={[styles.option, selected && styles.selected]}
            >
              <Image source={{ uri: moment.uri }} style={styles.fill} contentFit="cover" alt="" />
            </Pressable>
          );
        })}
      </View>
      <Txt weight="label">
        <Trans>Or choose the exact moment</Trans>
      </Txt>
      <Scrubber
        label={t`Position in the video`}
        seconds={position}
        total={frames.seconds}
        onChange={scrub}
      />
      <Txt size="supporting" style={styles.centred}>
        {/* Left to right like the timeline above it, in both languages. */}
        {`\u2066${duration(position * 1000)} / ${duration(frames.seconds * 1000)}\u2069`}
      </Txt>
      {chosen && (
        <>
          <Image source={{ uri: chosen.uri }} style={styles.preview} contentFit="contain" alt="" />
          <Button
            label={<Trans>Use this frame</Trans>}
            icon={(color) => <Icon name="check" color={color} />}
            onPress={() => onUse(chosen.picture)}
          />
        </>
      )}
    </View>
  );
}

/** The picture shown for a video here and in child mode. */
export default function Thumbnail() {
  const backend = useBackend();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const back = useBack("/library");
  const { t } = useLingui();
  const roomText = useRoomText();
  const {
    data: video,
    error,
    reload,
    setData,
  } = useLoad(() => backend.library.video(householdId, id));
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);

  if (!video) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  if (!hasMedia(video)) {
    return (
      <Page onBack={back}>
        <Illustrated
          picture="video-unavailable"
          title={<Trans>This video isn't ready yet</Trans>}
        />
      </Page>
    );
  }

  const tooBig = t`The picture is too large. The limit is 5 MB.`;
  const notAPicture = t`Choose a JPEG, PNG or WebP picture.`;

  const save = async (change: () => Promise<Video>) => {
    setState("saving");
    setProblem(null);
    try {
      setData(await change());
      setState("saved");
    } catch (cause) {
      setState("idle");
      const reason = cause instanceof ApiError ? cause.refusal.reason : undefined;
      setProblem(
        roomText(reason) ??
          (reason === "too-large"
            ? tooBig
            : reason === "unsupported-format" || reason === "damaged"
              ? notAPicture
              : t`We couldn't save the changes. Try again.`),
      );
    }
  };

  const upload = async () => {
    const file = await pickPicture();
    if (!file) return;
    setProblem(null);
    if (file.size > maxThumbnailBytes) return setProblem(tooBig);
    const extension = file.name.slice(file.name.lastIndexOf(".") + 1).toLowerCase();
    const allowed = thumbnailTypes.map((type) => type.replace("image/", ""));
    if (!allowed.includes(extension === "jpg" ? "jpeg" : (extension as never))) {
      return setProblem(notAPicture);
    }
    await save(async () =>
      backend.library.setThumbnail(
        householdId,
        video.id,
        file.blob ?? (await file.read(0, file.size)),
      ),
    );
  };

  return (
    <Page title={<Trans>Thumbnail</Trans>} onBack={back}>
      <View style={styles.group}>
        <Image
          source={backend.media.source(backend.media.thumbnailPath(video))}
          style={styles.preview}
          contentFit="contain"
          cachePolicy="memory"
          alt={t`Current thumbnail`}
        />
        <Txt size="supporting" style={styles.centred}>
          {video.customThumbnail ? (
            <Trans>Chosen by you</Trans>
          ) : (
            <Trans>Taken from the video automatically</Trans>
          )}
        </Txt>
        {state === "saving" && <ActivityIndicator color={colors.brandPlum} />}
        {state === "saved" && (
          <View style={styles.done}>
            <Tick />
            <Txt role="status" weight="label" style={styles.saved}>
              <Trans>Thumbnail updated</Trans>
            </Txt>
          </View>
        )}
        {problem && <Problem>{problem}</Problem>}
      </View>
      <FramePicker
        video={video}
        onUse={(picture) =>
          save(() => backend.library.setThumbnail(householdId, video.id, picture))
        }
      />
      <Button
        look="outline"
        label={<Trans>Upload a picture</Trans>}
        icon={(color) => <Icon name="image" color={color} />}
        onPress={upload}
      />
      <Txt size="supporting" style={styles.centred}>
        <Trans>JPEG, PNG or WebP, up to 5 MB.</Trans>
      </Txt>
      {video.customThumbnail && (
        <Button
          look="quiet"
          label={<Trans>Use the automatic picture</Trans>}
          onPress={() => save(() => backend.library.resetThumbnail(householdId, video.id))}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.s },
  preview: {
    width: "100%",
    height: 220,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: spacing.s },
  option: {
    width: "31%",
    aspectRatio: 1,
    overflow: "hidden",
    borderRadius: radii.control,
    borderWidth: 3,
    borderColor: "transparent",
    backgroundColor: colors.surfaceSand,
  },
  selected: { borderColor: colors.brandPlum },
  fill: { width: "100%", height: "100%" },
  centred: { textAlign: "center" },
  done: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: spacing.s },
  saved: {
    alignSelf: "center",
    paddingHorizontal: spacing.l,
    borderRadius: 999,
    backgroundColor: colors.brandMint,
  },
});
