import { Trans, useLingui } from "@lingui/react/macro";
import type { Import } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useMember } from "../../../account/Guard.tsx";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { Requires } from "../../../backend/Requires.tsx";
import { Button } from "../../../components/Button.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Illustrated } from "../../../components/Illustrated.tsx";
import { Page } from "../../../components/Page.tsx";
import { ParentTabs } from "../../../components/ParentTabs.tsx";
import { Loading, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import {
  isMoving,
  useImportFailure,
  useSourceName,
  useStageName,
} from "../../../importing/words.ts";
import { useLocale } from "../../../locale/LocaleProvider.tsx";
import { useBack, useLoad } from "../../../media/useLoad.ts";

const surface = (entry: Import) => {
  if (entry.state === "draft") return "#8EDCC240";
  if (entry.state === "failed") return "#C44C5526";
  return entry.state === "ready" ? colors.brandButter : colors.surfaceLavender;
};

function Entry({ entry, published }: { entry: Import; published: boolean }) {
  const router = useRouter();
  const { t } = useLingui();
  const { isRtl } = useLocale();
  const sourceName = useSourceName();
  const stage = useStageName();
  const failure = useImportFailure()(entry.failure, entry.source);
  const source = sourceName(entry.source);
  const failed = entry.state === "failed";

  return (
    <Pressable
      role="button"
      style={[styles.entry, { backgroundColor: surface(entry) }]}
      onPress={() =>
        router.push(
          // A saved one opens as what it now is: a video in the library.
          entry.state === "draft"
            ? { pathname: "/videos/[id]", params: { id: entry.id } }
            : { pathname: "/imports/[id]", params: { id: entry.id } },
        )
      }
    >
      <Icon
        name={failed ? "alert" : entry.state === "draft" ? "check" : "download"}
        color={failed ? colors.alertCoral : colors.brandPlum}
      />
      <View style={styles.grow}>
        <Txt size="childLabel" weight="heading">
          {failed ? failure.title : published ? t`Published` : stage(entry)}
        </Txt>
        <Txt weight="label" numberOfLines={1}>
          {entry.title ?? `⁦${entry.url.replace(/^https?:\/\/(www\.)?/, "")}⁩`}
        </Txt>
        <Txt size="supporting">
          {failed ? (
            failure.detail
          ) : published ? (
            <Trans>Imported from {source}.</Trans>
          ) : entry.state === "draft" ? (
            <Trans>Imported from {source}. Review it before your child sees it.</Trans>
          ) : (
            source
          )}
        </Txt>
      </View>
      <Icon name={isRtl ? "chevronLeft" : "chevronRight"} />
    </Pressable>
  );
}

/** Screen 12. */
function ImportHistory() {
  const backend = useBackend();
  const { household } = useMember();
  const router = useRouter();
  const back = useBack("/parent");
  const { data, error, reload } = useLoad(
    // The videos too: an import does not know what became of its draft.
    () =>
      Promise.all([
        backend.importing.list(household?.id ?? ""),
        backend.library.videos(household?.id ?? ""),
      ]),
    ([entries]) => (entries.some(isMoving) ? 2000 : null),
  );

  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const [entries, videos] = data;
  const published = new Set(videos.filter((v) => v.status === "published").map((v) => v.id));

  return (
    <Page
      title={<Trans>Import status</Trans>}
      onBack={back}
      tabs={<ParentTabs current="library" />}
      footer={
        <Button
          label={<Trans>Import a link</Trans>}
          icon={(color) => <Icon name="link" color={color} />}
          onPress={() => router.push("/import-link")}
        />
      }
    >
      {entries.length === 0 ? (
        <Illustrated
          picture="import-link"
          title={<Trans>No links yet</Trans>}
          detail={<Trans>Videos you import from a link appear here.</Trans>}
        />
      ) : (
        <>
          <View>
            <Txt size="screenHeading" weight="heading" role="heading">
              <Trans>Your import history</Trans>
            </Txt>
            <Txt>
              <Trans>Follow your recent link imports and act where needed.</Trans>
            </Txt>
          </View>
          {entries.map((entry) => (
            <Entry key={entry.id} entry={entry} published={published.has(entry.id)} />
          ))}
        </>
      )}
    </Page>
  );
}

export default function ImportHistoryScreen() {
  return (
    <Requires capability="importer">
      <ImportHistory />
    </Requires>
  );
}

const styles = StyleSheet.create({
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.l,
    borderRadius: radii.card,
  },
  grow: { flex: 1, gap: spacing.xs },
});
