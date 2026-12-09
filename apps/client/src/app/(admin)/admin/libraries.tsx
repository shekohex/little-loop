import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { AdminHousehold, AdminLibrary, AdminVideo, AlbumSummary } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { ApiError, type Refusal } from "../../../backend/errors.ts";
import { Avatar } from "../../../components/Avatar.tsx";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import { Card, Confirm, More, SmallButton, useChange } from "../../../components/admin/parts.tsx";
import { ltr, useHouseholdName } from "../../../components/admin/words.ts";
import { Button } from "../../../components/Button.tsx";
import { Dialog } from "../../../components/Dialog.tsx";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Illustrated } from "../../../components/Illustrated.tsx";
import { Player } from "../../../components/Player.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { StatusChip } from "../../../components/StatusChip.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { hasMedia } from "../../../components/VideoThumb.tsx";
import { useLanguageName } from "../../../components/words.ts";
import { useSourceName } from "../../../importing/words.ts";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { albumArt } from "../../../media/artwork.ts";
import { albumLabel, bytes, duration, videoTitle } from "../../../media/format.ts";
import { useLoad } from "../../../media/useLoad.ts";

const maxName = 60;

function NameDialog({
  title,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  initial: string;
  onSave: (name: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useLingui();
  const [name, setName] = useState(initial);
  const { busy, problem, run } = useChange();
  return (
    <Dialog title={title} onDismiss={onClose}>
      <Field label={t`Library name`} value={name} onChange={setName} maxLength={maxName} />
      <Txt size="supporting">
        <Trans>Only server admins see this name.</Trans>
      </Txt>
      {problem && <Problem>{problem}</Problem>}
      <Button
        label={<Trans>Save</Trans>}
        busy={busy}
        disabled={!name.trim()}
        onPress={async () => {
          if (await run(() => onSave(name.trim()))) onClose();
        }}
      />
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onClose} />
    </Dialog>
  );
}

const gigabyte = 1024 ** 3;

/** Whole or fractional gigabytes, typed with either kind of digits. */
const gigabytes = (typed: string) => {
  const western = typed
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace("٫", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(western) ? Number(western) : null;
};

function QuotaDialog({
  household,
  onChanged,
  onClose,
}: {
  household: AdminHousehold;
  onChanged: () => void;
  onClose: () => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const [typed, setTyped] = useState(String(Math.round(household.quotaBytes / gigabyte)));
  const { busy, problem, run } = useChange();
  const value = gigabytes(typed);
  const save = async (bytes: number | null) => {
    const saved = await run(async () => {
      await backend.admin.setQuota(household.id, bytes);
      onChanged();
    });
    if (saved) onClose();
  };
  return (
    <Dialog title={t`Storage quota`} onDismiss={onClose}>
      <Field label={t`Quota in GB`} value={typed} onChange={setTyped} maxLength={9} />
      <Txt size="supporting">
        <Trans>
          New uploads and imports stop when the library reaches this. Nothing already saved is
          removed.
        </Trans>
      </Txt>
      {problem && <Problem>{problem}</Problem>}
      <Button
        label={<Trans>Save</Trans>}
        busy={busy}
        disabled={value === null}
        onPress={() => {
          if (value !== null) void save(Math.round(value * gigabyte));
        }}
      />
      {household.customQuota && (
        <Button
          look="outline"
          label={<Trans>Use the usual quota</Trans>}
          onPress={() => void save(null)}
        />
      )}
      <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={onClose} />
    </Dialog>
  );
}

function Households({
  households,
  chosen,
  onChoose,
}: {
  households: ReadonlyArray<AdminHousehold>;
  chosen: string | undefined;
  onChoose: (id: string) => void;
}) {
  const nameOf = useHouseholdName();
  return (
    <View role="radiogroup" style={styles.households}>
      {households.map((household) => {
        const selected = household.id === chosen;
        return (
          <Pressable
            key={household.id}
            role="radio"
            aria-checked={selected}
            onPress={() => onChoose(household.id)}
            style={[styles.household, selected && styles.householdChosen]}
          >
            {household.children[0] ? (
              <Avatar name={household.children[0].avatar} size={44} />
            ) : (
              <Icon name="users" size={32} />
            )}
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                {nameOf(household)}
              </Txt>
              <Txt size="supporting">
                <Plural value={household.videos} one="# video" other="# videos" /> ·{" "}
                {bytes(household.storageBytes)}
              </Txt>
            </View>
            {selected && <Icon name="check" />}
          </Pressable>
        );
      })}
    </View>
  );
}

function Details({ library, onChanged }: { library: AdminLibrary; onChanged: () => void }) {
  const backend = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const nameOf = useHouseholdName();
  const [renaming, setRenaming] = useState(false);
  const [limiting, setLimiting] = useState(false);
  const { household } = library;
  const used = bytes(household.storageBytes);
  const quota = bytes(household.quotaBytes);
  const reserved = bytes(household.reservedBytes);
  const children = household.children;
  return (
    <Card
      title={nameOf(household)}
      icon="users"
      actions={<SmallButton label={t`Rename`} onPress={() => setRenaming(true)} />}
    >
      <View style={styles.facts}>
        <View style={styles.fact}>
          <Txt size="supporting" weight="heading">
            <Trans>Parents</Trans>
          </Txt>
          {household.parents.length === 0 && (
            <Txt>
              <Trans>Nobody yet.</Trans>
            </Txt>
          )}
          {household.parents.map((parent) => (
            <Txt key={parent.email}>{ltr(parent.email)}</Txt>
          ))}
          <SmallButton label={t`Manage parents`} onPress={() => router.replace("/admin/users")} />
        </View>
        <View style={styles.fact}>
          <Txt size="supporting" weight="heading">
            <Plural value={children.length} one="Child profile" other="Child profiles" />
          </Txt>
          {children.map((child) => (
            <View key={child.id} style={styles.child}>
              <Avatar name={child.avatar} size={44} />
              <Txt>{child.name ?? t`No name given`}</Txt>
            </View>
          ))}
          {children.length === 0 && (
            <Txt>
              <Trans>Not set up.</Trans>
            </Txt>
          )}
        </View>
        <View style={styles.fact}>
          <Txt size="supporting" weight="heading">
            <Trans>In use</Trans>
          </Txt>
          <Txt>
            <Plural value={household.videos} one="# video" other="# videos" />
          </Txt>
          <Txt>
            <Plural value={household.published} one="# published" other="# published" />
          </Txt>
          <Txt>
            <Plural value={household.devices} one="# paired device" other="# paired devices" />
          </Txt>
        </View>
        <View style={styles.fact}>
          <Txt size="supporting" weight="heading">
            <Trans>Storage</Trans>
          </Txt>
          <Txt>
            <Trans>
              {used} of {quota}
            </Trans>
          </Txt>
          {household.reservedBytes > 0 && (
            <Txt>
              <Trans>{reserved} more on the way</Trans>
            </Txt>
          )}
          <Txt size="supporting">
            {household.customQuota ? t`Set for this library` : t`The usual quota`}
          </Txt>
          <SmallButton label={t`Change quota`} onPress={() => setLimiting(true)} />
        </View>
      </View>
      {limiting && (
        <QuotaDialog
          household={household}
          onChanged={onChanged}
          onClose={() => setLimiting(false)}
        />
      )}
      {renaming && (
        <NameDialog
          title={t`Rename library`}
          initial={household.name ?? ""}
          onSave={async (name) => {
            await backend.admin.renameHousehold(household.id, name);
            onChanged();
          }}
          onClose={() => setRenaming(false)}
        />
      )}
    </Card>
  );
}

function Albums({ library, onChanged }: { library: AdminLibrary; onChanged: () => Promise<void> }) {
  const backend = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const [deleting, setDeleting] = useState<AlbumSummary | null>(null);
  const label = deleting ? albumLabel(deleting, locale) : "";
  return (
    <Card title={<Trans>Albums</Trans>} icon="folders">
      {library.albums.length === 0 && (
        <Txt>
          <Trans>No albums yet.</Trans>
        </Txt>
      )}
      <View style={styles.albums}>
        {library.albums.map((album) => (
          <View key={album.key} style={styles.album}>
            <Image
              source={albumArt(album.artwork)}
              style={styles.albumArt}
              contentFit="contain"
              alt=""
            />
            <View style={styles.grow}>
              <Txt weight="label">{albumLabel(album, locale)}</Txt>
              <Txt size="supporting">
                <Plural value={album.videoCount} one="# video" other="# videos" />
              </Txt>
            </View>
            <Pressable
              role="button"
              aria-label={t`Delete album ${albumLabel(album, locale)}`}
              onPress={() => setDeleting(album)}
              style={styles.iconButton}
            >
              <Icon name="trash" />
            </Pressable>
          </View>
        ))}
      </View>
      {deleting && (
        <Confirm
          title={t`Delete the album “${label}”?`}
          confirm={t`Delete album`}
          onConfirm={async () => {
            await backend.admin.deleteAlbum(library.household.id, deleting.key);
            await onChanged();
          }}
          onCancel={() => setDeleting(null)}
        >
          <Txt>
            <Trans>Only the album goes. Its videos are not deleted from storage.</Trans>
          </Txt>
        </Confirm>
      )}
    </Card>
  );
}

/** Review, unpublish and removal: what an admin may do with one video. */
function Moderate({
  householdId,
  video,
  albums,
  onChanged,
  onClose,
}: {
  householdId: string;
  video: AdminVideo;
  albums: ReadonlyArray<AlbumSummary>;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const [affected, setAffected] = useState<NonNullable<Refusal["albums"]> | null>(null);
  const { busy, problem, run } = useChange();

  /** Asks what would be lost. The server deletes nothing without confirmation. */
  const ask = () =>
    run(async () => {
      try {
        await backend.admin.deleteVideo(householdId, video.id, false);
        await onChanged();
        onClose();
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        setAffected(error.refusal.albums ?? []);
      }
    });

  if (affected) {
    return (
      <Confirm
        title={t`Delete this video for good?`}
        confirm={t`Delete permanently`}
        onConfirm={async () => {
          await backend.admin.deleteVideo(householdId, video.id, true);
          await onChanged();
          onClose();
        }}
        onCancel={() => setAffected(null)}
      >
        <Txt>
          <Trans>The file is erased from the server. This can't be undone.</Trans>
        </Txt>
        {affected.length === 0 ? (
          <Txt>
            <Trans>It is not in any album.</Trans>
          </Txt>
        ) : (
          <View style={styles.list}>
            <Txt weight="label">
              <Trans>It will disappear from:</Trans>
            </Txt>
            {affected.map((album) => (
              <Txt key={album.key}>• {albumLabel(album, locale)}</Txt>
            ))}
          </View>
        )}
      </Confirm>
    );
  }

  const held = albums.filter((album) => video.albumKeys.includes(album.key));
  return (
    <Dialog title={videoTitle(video, locale)} onDismiss={onClose}>
      {hasMedia(video) && (
        <Player video={video} media={backend.admin.reviewPaths(householdId, video)} />
      )}
      <StatusChip status={video.status} />
      {problem && <Problem>{problem}</Problem>}
      {video.status === "published" && (
        <Button
          label={<Trans>Unpublish</Trans>}
          busy={busy}
          onPress={() =>
            void run(async () => {
              await backend.admin.unpublish(householdId, video.id);
              await onChanged();
            })
          }
        />
      )}
      {held.map((album) => {
        const label = albumLabel(album, locale);
        return (
          <Button
            key={album.key}
            look="outline"
            label={<Trans>Remove from “{label}”</Trans>}
            onPress={() =>
              void run(async () => {
                await backend.admin.removeFromAlbum(householdId, album.key, video.id);
                await onChanged();
              })
            }
          />
        );
      })}
      <Button
        look="outline"
        label={<Trans>Delete from server…</Trans>}
        icon={(color) => <Icon name="trash" color={color} />}
        onPress={() => void ask()}
      />
      <Button look="quiet" label={<Trans>Close</Trans>} onPress={onClose} />
    </Dialog>
  );
}

function Videos({ library, onChanged }: { library: AdminLibrary; onChanged: () => Promise<void> }) {
  const backend = useBackend();
  const { t } = useLingui();
  const { locale } = useLocale();
  const language = useLanguageName();
  const sourceName = useSourceName();
  const [chosen, setChosen] = useState<string | null>(null);
  const video = library.videos.find((entry) => entry.id === chosen);
  return (
    <Card title={<Trans>Videos</Trans>} icon="film">
      {library.videos.length === 0 && (
        <Illustrated picture="empty-library" title={<Trans>No videos yet.</Trans>} />
      )}
      {library.videos.map((entry) => {
        const title = videoTitle(entry, locale);
        const labels = library.albums
          .filter((album) => entry.albumKeys.includes(album.key))
          .map((album) => albumLabel(album, locale));
        return (
          <View key={entry.id} style={styles.video}>
            <View style={styles.thumb}>
              {hasMedia(entry) ? (
                <Image
                  source={backend.media.source(
                    backend.admin.reviewPaths(library.household.id, entry).thumbnail,
                  )}
                  style={styles.fill}
                  contentFit="cover"
                  cachePolicy="memory"
                  alt=""
                />
              ) : (
                <Icon name={entry.status === "failed" ? "alert" : "film"} size={28} />
              )}
            </View>
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={2}>
                {title}
              </Txt>
              <Txt size="supporting">
                {entry.source ? sourceName(entry.source) : t`Uploaded file`} ·{" "}
                {language(entry.contentLanguage)}
                {entry.durationMs === null ? "" : ` · ${duration(entry.durationMs)}`}
                {` · ${bytes(entry.storedBytes)}`}
              </Txt>
              {labels.length > 0 && <Txt size="supporting">{labels.join(" · ")}</Txt>}
              <StatusChip status={entry.status} />
            </View>
            <More label={t`Manage ${title}`} onPress={() => setChosen(entry.id)} />
          </View>
        );
      })}
      {video && (
        <Moderate
          key={video.id}
          householdId={library.household.id}
          video={video}
          albums={library.albums}
          onChanged={onChanged}
          onClose={() => setChosen(null)}
        />
      )}
    </Card>
  );
}

function Library({ id, onListChanged }: { id: string; onListChanged: () => void }) {
  const backend = useBackend();
  const { data, error, reload } = useLoad(() => backend.admin.library(id));
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const changed = async () => {
    await reload();
    onListChanged();
  };
  return (
    <>
      <Details library={data} onChanged={() => void changed()} />
      <Albums library={data} onChanged={changed} />
      <Videos library={data} onChanged={changed} />
    </>
  );
}

/** Screen 16. */
export default function Libraries() {
  const backend = useBackend();
  const { t } = useLingui();
  const router = useRouter();
  const { household } = useLocalSearchParams<{ household?: string }>();
  const [adding, setAdding] = useState(false);
  const { data, error, reload } = useLoad(backend.admin.households);
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const chosen = data.find((entry) => entry.id === household)?.id ?? data[0]?.id;

  return (
    <AdminShell
      section="libraries"
      title={<Trans>Libraries</Trans>}
      subtitle={<Trans>Each household's albums and videos, for review and moderation.</Trans>}
    >
      <Card
        title={<Trans>Households</Trans>}
        icon="users"
        actions={
          <SmallButton
            look="primary"
            icon="plus"
            label={t`Add library`}
            onPress={() => setAdding(true)}
          />
        }
      >
        <Households
          households={data}
          chosen={chosen}
          onChoose={(id) => router.setParams({ household: id })}
        />
        {data.length === 0 && (
          <Txt>
            <Trans>No households yet. One is made when a parent first signs in.</Trans>
          </Txt>
        )}
      </Card>
      {chosen && <Library key={chosen} id={chosen} onListChanged={reload} />}
      {adding && (
        <NameDialog
          title={t`Add library`}
          initial=""
          onSave={async (name) => {
            const added = await backend.admin.addHousehold(name);
            await reload();
            router.setParams({ household: added.id });
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  // Names in either script keep to the page's reading side.
  grow: { flex: 1, gap: spacing.xs, alignItems: "flex-start" },
  households: { flexDirection: "row", flexWrap: "wrap", gap: spacing.m },
  household: {
    flexGrow: 1,
    flexBasis: 260,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.control,
    borderWidth: 1.5,
    borderColor: "#22182726",
  },
  householdChosen: { borderColor: colors.brandPlum, backgroundColor: colors.surfaceLavender },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: spacing.l },
  fact: { flexGrow: 1, flexBasis: 200, gap: spacing.xs, alignItems: "flex-start" },
  child: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  albums: { flexDirection: "row", flexWrap: "wrap", gap: spacing.m },
  album: {
    flexGrow: 1,
    flexBasis: 240,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    padding: spacing.s,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  albumArt: { width: 56, height: 56 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  video: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
  thumb: {
    width: 96,
    height: 72,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  fill: { width: "100%", height: "100%" },
  list: { gap: spacing.xs, alignItems: "flex-start" },
});
