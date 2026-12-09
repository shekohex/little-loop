import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type { AdminOverview } from "@littleloop/shared";
import { colors, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import { Bar, Card, Pill, SmallButton, Stat } from "../../../components/admin/parts.tsx";
import { ltr, useActionName, useWhen } from "../../../components/admin/words.ts";
import { Icon } from "../../../components/Icon.tsx";
import { Loading, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useImportFailure, useSourceName } from "../../../importing/words.ts";
import { art } from "../../../media/artwork.ts";
import { bytes } from "../../../media/format.ts";
import { useLoad } from "../../../media/useLoad.ts";

function Check({ ok, label }: { ok: boolean; label: ReactNode }) {
  const { t } = useLingui();
  return (
    <View style={styles.line}>
      <Txt weight="label" style={styles.grow}>
        {label}
      </Txt>
      <Pill tone={ok ? "good" : "bad"} label={ok ? t`Working` : t`Not answering`} />
    </View>
  );
}

function Health({ health, imports }: Pick<AdminOverview, "health" | "imports">) {
  const when = useWhen();
  const seen = health.processorSeenAt ? when(health.processorSeenAt) : null;
  return (
    <Card title={<Trans>Server health</Trans>} icon="monitor">
      <Check ok label={<Trans>Server and accounts</Trans>} />
      <Check ok={health.storage} label={<Trans>Media storage</Trans>} />
      <Check ok={health.processor} label={<Trans>Importer and video processor</Trans>} />
      <Check ok={health.decoder} label={<Trans>Isolated decoder</Trans>} />
      {seen && (
        <Txt size="supporting">
          <Trans>Processor last reported {seen}.</Trans>
        </Txt>
      )}
      <View style={styles.queue}>
        <Icon name="clock" />
        <View style={styles.grow}>
          <Txt weight="label">
            <Trans>Work queue</Trans>
          </Txt>
          <Txt size="supporting">
            <Trans>
              {imports.running} running, {imports.queued} waiting
            </Trans>
          </Txt>
        </View>
      </View>
    </Card>
  );
}

function Disk({ disk, mediaBytes }: Pick<AdminOverview, "disk" | "mediaBytes">) {
  const { t } = useLingui();
  const media = bytes(mediaBytes);
  if (!disk) {
    return (
      <Card title={<Trans>Server disk</Trans>} icon="hardDrive">
        <Txt>
          <Trans>The processor has not reported the disk yet.</Trans>
        </Txt>
      </Card>
    );
  }
  const used = bytes(disk.totalBytes - disk.freeBytes);
  const total = bytes(disk.totalBytes);
  const free = bytes(disk.freeBytes);
  return (
    <Card title={<Trans>Server disk</Trans>} icon="hardDrive">
      <Txt weight="label">
        <Trans>
          {used} used of {total}
        </Trans>
      </Txt>
      <Bar fraction={1 - disk.freeBytes / disk.totalBytes} label={t`Disk used`} />
      <Txt size="supporting">
        <Trans>
          {free} free. Videos take {media}.
        </Trans>
      </Txt>
    </Card>
  );
}

function Failures({ entries }: { entries: AdminOverview["recentFailures"] }) {
  const router = useRouter();
  const when = useWhen();
  const sourceName = useSourceName();
  const failure = useImportFailure();
  const { t } = useLingui();
  return (
    <Card
      title={<Trans>Recent failures</Trans>}
      icon="warning"
      actions={
        <SmallButton
          label={t`View imports`}
          onPress={() => router.replace("/admin/imports?state=failed")}
        />
      }
    >
      {entries.length === 0 ? (
        <View style={styles.calm}>
          <Image
            source={art("mascot-chick-happy")}
            style={styles.calmArt}
            contentFit="contain"
            alt=""
          />
          <Txt>
            <Trans>No imports have failed.</Trans>
          </Txt>
        </View>
      ) : (
        entries.map((entry) => (
          <View key={entry.id} style={styles.row}>
            <Icon name="alert" color={colors.alertCoral} />
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                {entry.title ?? ltr(entry.url.replace(/^https?:\/\/(www\.)?/, ""))}
              </Txt>
              <Txt size="supporting">
                {failure(entry.failure, entry.source).title} · {sourceName(entry.source)}
              </Txt>
            </View>
            <Txt size="supporting">{when(entry.updatedAt)}</Txt>
          </View>
        ))
      )}
    </Card>
  );
}

function Activity({ entries }: { entries: AdminOverview["activity"] }) {
  const router = useRouter();
  const when = useWhen();
  const action = useActionName();
  const { t } = useLingui();
  return (
    <Card
      title={<Trans>Recent activity</Trans>}
      icon="history"
      actions={<SmallButton label={t`View all`} onPress={() => router.replace("/admin/audit")} />}
    >
      {entries.map((entry) => (
        <View key={entry.id} style={styles.row}>
          <View style={styles.grow}>
            <Txt weight="label">{action(entry)}</Txt>
            <Txt size="supporting" numberOfLines={1}>
              {ltr(entry.actor)} · {ltr(entry.target)}
            </Txt>
          </View>
          <Txt size="supporting">{when(entry.at)}</Txt>
        </View>
      ))}
    </Card>
  );
}

/** Screen 14. */
export default function Overview() {
  const backend = useBackend();
  const router = useRouter();
  const { t } = useLingui();
  const { data, error, reload } = useLoad(backend.admin.overview, () => 10_000);
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;

  const { videos, users, imports } = data;
  const total = videos.published + videos.draft + videos.hidden + videos.processing + videos.failed;
  return (
    <AdminShell
      section="overview"
      title={<Trans>Overview</Trans>}
      subtitle={<Trans>At a glance: households, content and imports.</Trans>}
    >
      {error && (
        <Txt role="alert" color={colors.alertCoral}>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Txt>
      )}
      <View style={styles.tiles}>
        <Stat
          icon="users"
          value={data.households}
          label={<Trans>Households</Trans>}
          detail={
            <Trans>
              Adults: {users.active} active, {users.invited} invited, {users.suspended} suspended
            </Trans>
          }
        />
        <Stat
          icon="play"
          value={total}
          label={<Trans>Videos</Trans>}
          detail={
            <Trans>
              Published: {videos.published} · Drafts: {videos.draft} · Hidden: {videos.hidden}
            </Trans>
          }
        />
        <Stat icon="database" value={bytes(data.mediaBytes)} label={<Trans>Stored size</Trans>} />
      </View>
      <View style={styles.tiles}>
        <Stat
          tone="good"
          icon="check"
          value={imports.succeeded}
          label={<Trans>Imports succeeded</Trans>}
          detail={<Plural value={imports.periodDays} one="Last # day" other="Last # days" />}
        />
        <Stat
          tone={imports.failed > 0 ? "bad" : "neutral"}
          icon="alert"
          value={imports.failed}
          label={<Trans>Imports failed</Trans>}
          detail={<Plural value={imports.periodDays} one="Last # day" other="Last # days" />}
        >
          <SmallButton
            label={t`View`}
            onPress={() => router.replace("/admin/imports?state=failed")}
          />
        </Stat>
      </View>
      <View style={styles.tiles}>
        <View style={styles.column}>
          <Health health={data.health} imports={imports} />
          <Disk disk={data.disk} mediaBytes={data.mediaBytes} />
        </View>
        <View style={styles.column}>
          <Failures entries={data.recentFailures} />
          <Activity entries={data.activity} />
        </View>
      </View>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: spacing.l, alignItems: "stretch" },
  column: { flex: 1, minWidth: 300, gap: spacing.l },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  queue: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
  // Titles and addresses keep to the page's reading side.
  grow: { flex: 1, alignItems: "flex-start" },
  calm: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  calmArt: { width: 64, height: 64 },
});
