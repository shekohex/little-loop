/**
 * Screen 23: what is on this device. Removing here deletes only the copy; the
 * video stays in the library and can be streamed or downloaded again.
 */
import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { ChildVideo } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { useBackend } from "../backend/BackendProvider.tsx";
import type { DownloadState } from "../backend/types.ts";
import { useChildFeed } from "../child/useChildFeed.ts";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumArt, art } from "../media/artwork.ts";
import { albumLabel, bytes, videoTitle } from "../media/format.ts";
import { Toggle } from "./admin/parts.tsx";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { Page } from "./Page.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

const sizeOf = (state: DownloadState, videos: ReadonlyArray<ChildVideo>) =>
  videos.reduce((sum, video) => sum + (state.files.get(video.id) ?? 0), 0);

function Action({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} style={styles.action}>
      <Icon name={icon} color={colors.brandPlum} />
    </Pressable>
  );
}

/** An album, or everything, with its videos behind it. */
function Group({
  title,
  picture,
  videos,
  state,
}: {
  title: string;
  picture: number;
  videos: ReadonlyArray<ChildVideo>;
  state: DownloadState;
}) {
  const { downloads } = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const here = videos.filter((video) => state.files.has(video.id));
  const busy = videos.some((video) => state.waiting.has(video.id));
  const done = here.length;
  const total = videos.length;

  return (
    <View style={styles.group}>
      <View style={styles.row}>
        <Pressable
          role="button"
          aria-expanded={open}
          onPress={() => setOpen(!open)}
          style={styles.name}
        >
          <Image source={picture} style={styles.art} contentFit="contain" alt="" />
          <View style={styles.grow}>
            <Txt weight="heading">{title}</Txt>
            <Txt size="supporting">
              <Trans>
                {done} of {total} downloaded
              </Trans>
              {done > 0 && ` · ${bytes(sizeOf(state, videos))}`}
            </Txt>
          </View>
        </Pressable>
        {busy ? (
          <ActivityIndicator color={colors.brandPlum} aria-label={t`Downloading`} />
        ) : (
          done < total && (
            <Action
              icon="download"
              label={t`Download ${title}`}
              onPress={() => downloads.add(videos)}
            />
          )
        )}
        {done > 0 && (
          <Action
            icon="trash"
            label={t`Remove the downloads of ${title}`}
            onPress={() => downloads.remove(videos.map((video) => video.id))}
          />
        )}
      </View>
      {open &&
        videos.map((video) => {
          const name = videoTitle(video, locale);
          return (
            <View key={video.id} style={styles.video}>
              <View style={styles.grow}>
                <Txt weight="label" numberOfLines={1}>
                  {name}
                </Txt>
                {state.failed.has(video.id) && (
                  <Txt size="supporting" color={colors.alertCoral}>
                    <Trans>Didn't download. Check the connection and space.</Trans>
                  </Txt>
                )}
              </View>
              {state.waiting.has(video.id) ? (
                <ActivityIndicator color={colors.brandPlum} aria-label={t`Downloading`} />
              ) : state.files.has(video.id) ? (
                <Action
                  icon="trash"
                  label={t`Remove the downloads of ${name}`}
                  onPress={() => downloads.remove([video.id])}
                />
              ) : (
                <Action
                  icon="download"
                  label={t`Download ${name}`}
                  onPress={() => downloads.add([video])}
                />
              )}
            </View>
          );
        })}
    </View>
  );
}

export function DownloadsManager({ onBack }: { onBack: () => void }) {
  const { downloads } = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const { feed, online, refresh, householdId } = useChildFeed();
  const state = useSyncExternalStore(downloads.subscribe, downloads.state);
  const [confirming, setConfirming] = useState(false);
  const [cleared, setCleared] = useState(false);
  const used = [...state.files.values()].reduce((sum, size) => sum + size, 0);
  const free = downloads.freeBytes();
  const usedText = bytes(used);
  const freeText = bytes(free);
  const count = state.files.size;
  // One list of everything here: a copy can be of a video this child's own feed has not got.
  const listed = new Set(feed?.allVideos.map((video) => video.id));
  const others = downloads.offlineFeed(householdId)?.allVideos ?? [];
  const everything = [
    ...(feed?.allVideos ?? []),
    ...others.filter((video) => !listed.has(video.id)),
  ];

  return (
    <Page title={<Trans>Offline downloads</Trans>} onBack={onBack}>
      <View style={styles.storage}>
        <View style={styles.row}>
          <Icon name="hardDrive" size={28} />
          <View style={styles.grow}>
            <Txt weight="heading">
              <Plural value={count} one="# video on this device" other="# videos on this device" />
            </Txt>
            <Txt size="supporting">
              <Trans>
                {usedText} used, {freeText} free
              </Trans>
            </Txt>
          </View>
        </View>
        <View style={styles.bar}>
          <View style={[styles.filled, { width: `${(100 * used) / Math.max(1, used + free)}%` }]} />
        </View>
      </View>

      <View style={styles.row}>
        <View style={styles.grow}>
          <Txt weight="label">
            <Trans>Keep videos after watching</Trans>
          </Txt>
          <Txt size="supporting">
            <Trans>
              What your child watches stays on this device, to play without internet. When space
              runs low, what was watched longest ago is removed first.
            </Trans>
          </Txt>
        </View>
        <Toggle
          label={t`Keep videos after watching`}
          value={state.keeping}
          onChange={downloads.setKeeping}
        />
      </View>

      {!online && (
        <Problem>
          <Trans>No connection. Downloading needs the internet.</Trans>
        </Problem>
      )}
      {!feed ? (
        <Button look="outline" label={<Trans>Try again</Trans>} onPress={refresh} />
      ) : everything.length === 0 ? (
        <Txt style={styles.centred}>
          <Trans>There are no published videos to download yet.</Trans>
        </Txt>
      ) : (
        <>
          <Group
            title={t`All Videos`}
            picture={art("awake-elephant")}
            videos={everything}
            state={state}
          />
          {feed.albums.map((album) => (
            <Group
              key={album.key}
              title={albumLabel(album, locale)}
              picture={albumArt(album.artwork)}
              videos={album.videos}
              state={state}
            />
          ))}
        </>
      )}

      <Button
        look="outline"
        label={<Trans>Clear temporary cache</Trans>}
        onPress={() => void downloads.clearCache().then(() => setCleared(true))}
      />
      <Txt size="supporting" style={styles.centred} role="status">
        {cleared ? (
          <Trans>Cleared. What you downloaded is still here.</Trans>
        ) : (
          <Trans>Also removes videos kept after watching. What you downloaded stays.</Trans>
        )}
      </Txt>
      {count > 0 && (
        <Button
          look="quiet"
          label={<Trans>Remove all downloads</Trans>}
          onPress={() => setConfirming(true)}
        />
      )}
      {confirming && (
        <Dialog title={t`Remove all downloads?`} onDismiss={() => setConfirming(false)}>
          <Txt>
            <Trans>
              Only the copies on this device are removed. The videos stay in your library.
            </Trans>
          </Txt>
          <Button
            label={<Trans>Remove all downloads</Trans>}
            onPress={() => {
              downloads.removeAll();
              setConfirming(false);
              void refresh();
            }}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setConfirming(false)} />
        </Dialog>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  storage: {
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  bar: { height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: "#22182714" },
  filled: { height: 12, backgroundColor: colors.brandMint },
  group: {
    padding: spacing.s,
    gap: spacing.xs,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  name: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.m },
  art: { width: 64, height: 56 },
  grow: { flex: 1 },
  video: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingStart: spacing.m,
  },
  action: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    alignItems: "center",
    justifyContent: "center",
  },
  centred: { textAlign: "center" },
});
