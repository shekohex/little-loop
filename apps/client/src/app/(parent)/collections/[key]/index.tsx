import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { AlbumDetail, Video } from "@littleloop/shared";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../../../account/Guard.tsx";
import { useBackend } from "../../../../backend/BackendProvider.tsx";
import { Arrange } from "../../../../components/Arrange.tsx";
import { Button } from "../../../../components/Button.tsx";
import { DeleteAlbum } from "../../../../components/DeleteAlbum.tsx";
import { Dialog } from "../../../../components/Dialog.tsx";
import { Icon } from "../../../../components/Icon.tsx";
import { Illustrated } from "../../../../components/Illustrated.tsx";
import { Page } from "../../../../components/Page.tsx";
import { Loading, Problem, Unreachable } from "../../../../components/Status.tsx";
import { Txt } from "../../../../components/Txt.tsx";
import { useLocale } from "../../../../locale/LocaleProvider.tsx";
import { albumArt } from "../../../../media/artwork.ts";
import { albumLabel, videoTitle } from "../../../../media/format.ts";
import { useBack, useLoad } from "../../../../media/useLoad.ts";
import { useToast } from "../../../../motion/Toast.tsx";

/** Screen 27: the order a child will see, and what belongs in the album. */
export default function ArrangeAlbum() {
  const backend = useBackend();
  const { key } = useLocalSearchParams<{ key: string }>();
  const { household } = useMember();
  const householdId = household?.id ?? "";
  const router = useRouter();
  const back = useBack("/collections");
  const { t } = useLingui();
  const toast = useToast();
  const { locale, isRtl } = useLocale();
  const { data, error, reload, setData } = useLoad(() => backend.library.album(householdId, key));
  /** The order being arranged, until it is saved. */
  const [order, setOrder] = useState<Video[] | null>(null);
  const [removing, setRemoving] = useState<Video | null>(null);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const { album } = data;
  const videos = order ?? data.videos;
  const name = albumLabel(album, locale);
  const count = videos.length;

  const settled = (next: AlbumDetail) => {
    setData(next);
    setOrder(null);
  };

  const save = async () => {
    setState("saving");
    try {
      settled(
        await backend.library.reorderAlbum(
          householdId,
          key,
          videos.map((video) => video.id),
        ),
      );
      setState("saved");
      toast(t`Order saved`);
    } catch {
      // The album changed elsewhere: show what is there now.
      setOrder(null);
      await reload();
      setState("failed");
    }
  };

  const remove = async (video: Video) => {
    setRemoving(null);
    try {
      settled(await backend.library.removeFromAlbum(householdId, key, video.id));
      setState("idle");
    } catch {
      setState("failed");
    }
  };

  return (
    <Page
      title={<Trans>Arrange album</Trans>}
      onBack={back}
      footer={
        count > 1 && (
          <>
            {state === "failed" && (
              <Problem>
                <Trans>We couldn't save the changes. Try again.</Trans>
              </Problem>
            )}
            <Button
              label={state === "saved" ? <Trans>Order saved</Trans> : <Trans>Save order</Trans>}
              icon={(color) => <Icon name="check" color={color} />}
              busy={state === "saving"}
              disabled={order === null}
              onPress={save}
            />
          </>
        )
      }
    >
      <Pressable
        role="button"
        onPress={() => router.push({ pathname: "/collections/[key]/edit", params: { key } })}
        style={styles.header}
      >
        <Image source={albumArt(album.artwork)} style={styles.art} contentFit="contain" alt="" />
        <View style={styles.about}>
          <Txt size="screenHeading" weight="heading">
            {name}
          </Txt>
          <Txt size="supporting">
            <Plural value={count} one="# video" other="# videos" /> ·{" "}
            <Trans>Edit name and artwork</Trans>
          </Txt>
        </View>
        <Icon name={isRtl ? "chevronLeft" : "chevronRight"} />
      </Pressable>

      {count === 0 ? (
        <Illustrated
          picture="empty-library"
          title={<Trans>This album is empty</Trans>}
          detail={<Trans>Add videos to it from their page or when you publish them.</Trans>}
        >
          <Button label={<Trans>Open the library</Trans>} onPress={() => router.push("/library")} />
        </Illustrated>
      ) : (
        <>
          {count > 1 && (
            <Txt size="supporting">
              <Trans>Drag, or use the arrows, to change the order.</Trans>
            </Txt>
          )}
          <Arrange
            videos={videos}
            onRemove={setRemoving}
            onChange={(next) => {
              setOrder(next);
              setState("idle");
            }}
          />
        </>
      )}

      <DeleteAlbum
        householdId={householdId}
        albumKey={key}
        name={name}
        // `replace`, so Back cannot return to an album that is gone.
        onDeleted={() => router.replace("/collections")}
      />

      {removing && (
        <Dialog title={<Trans>Remove from this album?</Trans>} onDismiss={() => setRemoving(null)}>
          <Txt weight="label">{videoTitle(removing, locale)}</Txt>
          <Txt>
            <Trans>
              The video stays in your library and in its other albums. Nothing is deleted.
            </Trans>
          </Txt>
          <Button label={<Trans>Remove from album</Trans>} onPress={() => remove(removing)} />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setRemoving(null)} />
        </Dialog>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: touchTarget.child,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182714",
    backgroundColor: colors.surfaceCream,
  },
  art: { width: 80, height: 70 },
  about: { flex: 1 },
});
