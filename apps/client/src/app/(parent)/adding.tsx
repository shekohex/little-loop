/** The videos being added together: where each one has got to, and what went wrong. */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { alreadyAdded } from "../../backend/errors.ts";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Illustrated } from "../../components/Illustrated.tsx";
import { LanSyncNote } from "../../components/LanSyncNote.tsx";
import { Page } from "../../components/Page.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useFailureText, useRoomText } from "../../components/words.ts";
import { isUnlocked, useEntitlement } from "../../entitlement/entitlement.ts";
import { freeLimits } from "../../entitlement/limits.ts";
import { bytes } from "../../media/format.ts";
import { useBack } from "../../media/useLoad.ts";
import { ProgressBar } from "../../motion/ProgressBar.tsx";
import { Tick } from "../../motion/Tick.tsx";
import {
  addAnyway,
  addLocked,
  type BatchItem,
  cancelRest,
  clearFinished,
  needsApp,
  removeItem,
  retryFailed,
  retryItem,
  useBatch,
} from "../../upload/batch.ts";

/** Why one video did not make it, and what to do. */
const useReasonText = () => {
  const { t } = useLingui();
  const { capabilities } = useBackend();
  const failureText = useFailureText();
  const roomText = useRoomText();
  return (reason: string | null) => {
    if (reason === "offline") {
      return t`We couldn't reach the server. Check your connection and try again.`;
    }
    if (reason === "publish") return t`It's saved as a draft, but we couldn't publish it.`;
    if (reason === "storage" && capabilities.deviceLibrary) {
      return t`We couldn't add the video. Check the free space on this device and try again.`;
    }
    return roomText(reason ?? undefined) ?? failureText(reason);
  };
};

function RowButton({
  icon,
  label,
  onPress,
}: {
  icon: "replay" | "close";
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} style={styles.act}>
      <Icon name={icon} />
    </Pressable>
  );
}

function Row({ item, holding }: { item: BatchItem; holding: boolean }) {
  const router = useRouter();
  const { t } = useLingui();
  const reasonText = useReasonText();
  const { name, state } = item;
  const percent = Math.floor((item.sent / Math.max(item.size, 1)) * 100);
  const arrived = state === "done" || state === "preparing";

  const status =
    state === "waiting" ? (
      holding ? (
        <Trans>Waiting for the server to catch up</Trans>
      ) : (
        <Trans>Waiting its turn</Trans>
      )
    ) : state === "starting" ? (
      <Trans>Checking the file…</Trans>
    ) : state === "sending" ? (
      item.awaitingDevice ? (
        <Trans>Waiting for your child's device</Trans>
      ) : (
        <Trans>Sending… {percent}%</Trans>
      )
    ) : state === "preparing" ? (
      <Trans>Getting the video ready…</Trans>
    ) : state === "done" ? (
      item.reason === alreadyAdded ? (
        <Trans>Already added to your child's device</Trans>
      ) : item.publish ? (
        <Trans>Published</Trans>
      ) : (
        <Trans>Saved as draft</Trans>
      )
    ) : state === "skipped" ? (
      <Trans>Already in your library</Trans>
    ) : state === "locked" ? (
      <Trans>Not added yet: the free version is full</Trans>
    ) : (
      reasonText(item.reason)
    );

  return (
    <View
      role="listitem"
      style={[
        styles.row,
        state === "done" && styles.done,
        state === "failed" && styles.failed,
        (state === "locked" || state === "skipped") && styles.locked,
      ]}
    >
      <View style={styles.mark}>
        {state === "done" ? (
          <Tick size={24} />
        ) : (
          <Icon
            name={state === "failed" ? "alert" : state === "locked" ? "lockKeyhole" : "film"}
            color={state === "failed" ? colors.alertCoral : colors.brandPlum}
          />
        )}
      </View>
      <Pressable
        style={styles.about}
        disabled={!arrived || !item.videoId}
        onPress={() =>
          item.videoId && router.push({ pathname: "/videos/[id]", params: { id: item.videoId } })
        }
      >
        <Txt weight="label" numberOfLines={1}>
          {name}
        </Txt>
        <Txt size="supporting" role={state === "failed" ? "alert" : undefined}>
          {status}
        </Txt>
        {state === "sending" && <ProgressBar percent={percent} label={t`Upload progress`} />}
      </Pressable>
      {state === "skipped" && (
        <Pressable
          role="button"
          aria-label={t`Add ${name} anyway`}
          onPress={() => addAnyway(item.key)}
          style={styles.anyway}
        >
          <Txt weight="label">
            <Trans>Add anyway</Trans>
          </Txt>
        </Pressable>
      )}
      {state === "failed" && item.retryable && (
        <RowButton icon="replay" label={t`Try ${name} again`} onPress={() => retryItem(item.key)} />
      )}
      {!arrived && (
        <RowButton icon="close" label={t`Remove ${name}`} onPress={() => removeItem(item.key)} />
      )}
    </View>
  );
}

export default function Adding() {
  const backend = useBackend();
  const { household } = useMember();
  const router = useRouter();
  const back = useBack("/library");
  const { t } = useLingui();
  const unlocked = isUnlocked(useEntitlement());
  const batch = useBatch();
  const items = batch.items.filter((item) => item.householdId === household?.id);

  const count = (...states: BatchItem["state"][]) =>
    items.filter((item) => states.includes(item.state)).length;
  const skipped = count("skipped");
  // What the library has already is not something left to add.
  const total = items.length - skipped;
  const added = count("done");
  const failed = count("failed");
  const locked = count("locked");
  const preparing = count("preparing");
  const pending = count("waiting", "starting", "sending");
  const retryable = items.filter((item) => item.state === "failed" && item.retryable).length;
  const sending = items.some(needsApp);
  const size = bytes(
    items.reduce((sum, item) => sum + (item.state === "skipped" ? 0 : item.size), 0),
  );
  const videos = freeLimits.videos;

  // Bought while some were waiting: they go in without being asked again.
  useEffect(() => {
    if (unlocked && locked > 0) addLocked();
  }, [unlocked, locked]);

  const leave = () => {
    clearFinished();
    router.replace("/library");
  };

  if (items.length === 0) {
    return (
      <Page title={<Trans>Adding videos</Trans>} onBack={back}>
        <Illustrated picture="empty-library" title={<Trans>Nothing is being added</Trans>}>
          <Button label={<Trans>Add videos</Trans>} onPress={() => router.replace("/add-video")} />
        </Illustrated>
      </Page>
    );
  }

  return (
    <Page
      title={<Trans>Adding videos</Trans>}
      onBack={back}
      footer={
        <>
          {retryable > 1 && (
            <Button
              label={<Trans>Try all again</Trans>}
              icon={(color) => <Icon name="replay" color={color} />}
              onPress={retryFailed}
            />
          )}
          <Button
            look={retryable > 1 || locked > 0 ? "outline" : "primary"}
            label={<Trans>Done</Trans>}
            onPress={leave}
          />
          <Button
            look="outline"
            label={<Trans>Add more videos</Trans>}
            icon={(color) => <Icon name="plus" color={color} />}
            onPress={() => router.push("/add-video")}
          />
          {pending > 1 && (
            <Button look="quiet" label={<Trans>Cancel the rest</Trans>} onPress={cancelRest} />
          )}
        </>
      }
    >
      <LanSyncNote />
      <View style={styles.summary} role="status">
        <Txt size="screenHeading" weight="heading" role="heading">
          {total === 0 ? (
            <Plural
              value={skipped}
              one="# video is already in your library"
              other="# videos are already in your library"
            />
          ) : (
            <Trans>
              {added} of {total} added
            </Trans>
          )}
        </Txt>
        {total > 0 && (
          <ProgressBar percent={Math.round((added / total) * 100)} label={t`Videos added`} />
        )}
        {total > 0 && (
          <Txt size="supporting">
            {size}
            {failed > 0 && " · "}
            {failed > 0 && (
              <Plural value={failed} one="# video wasn't added" other="# videos weren't added" />
            )}
            {skipped > 0 && " · "}
            {skipped > 0 && (
              <Plural
                value={skipped}
                one="# already in your library"
                other="# already in your library"
              />
            )}
          </Txt>
        )}
        {sending ? (
          <Txt size="supporting" weight="label">
            <Trans>Keep LittleLoop open until they're all sent.</Trans>
          </Txt>
        ) : (
          preparing > 0 &&
          !backend.capabilities.deviceLibrary &&
          !backend.capabilities.queuedUploads && (
            <Txt size="supporting" weight="label">
              <Trans>They're sent. The server finishes getting them ready.</Trans>
            </Txt>
          )
        )}
      </View>

      {locked > 0 && (
        <View style={styles.card}>
          <Txt weight="heading">
            <Plural
              value={locked}
              one="# video is waiting for room"
              other="# videos are waiting for room"
            />
          </Txt>
          <Txt size="supporting">
            <Trans>
              The free version holds {videos} videos at a time. Unlock everything to add the rest,
              or delete some videos and try again.
            </Trans>
          </Txt>
          <Button
            label={<Trans>Unlock everything</Trans>}
            icon={(color) => <Icon name="lockKeyhole" color={color} />}
            onPress={() =>
              router.push({ pathname: "/unlock-everything", params: { why: "videos" } })
            }
          />
          <Button look="quiet" label={<Trans>Try again</Trans>} onPress={addLocked} />
        </View>
      )}

      <View role="list" style={styles.list}>
        {items.map((item) => (
          <Row key={item.key} item={item} holding={batch.holding} />
        ))}
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.s },
  card: {
    gap: spacing.s,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  list: { gap: spacing.s },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    padding: spacing.s,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
  },
  done: { backgroundColor: "#8EDCC240" },
  failed: { backgroundColor: "#C44C5526" },
  locked: { backgroundColor: colors.surfaceSand },
  mark: { width: 32, alignItems: "center" },
  about: { flex: 1, minHeight: touchTarget.minimum, justifyContent: "center", gap: spacing.xs },
  anyway: {
    minHeight: touchTarget.minimum,
    justifyContent: "center",
    paddingHorizontal: spacing.s,
  },
  act: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
});
