import { Plural, Trans, useLingui } from "@lingui/react/macro";
import type {
  AdminImport,
  AdminImportPage,
  AdminStorage,
  ImportAttempt,
  ImporterSettings,
  OrphanReport,
  SecretStatus,
} from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import {
  Bar,
  Card,
  Confirm,
  Filters,
  More,
  Pill,
  SmallButton,
  Toggle,
  type Tone,
  useChange,
} from "../../../components/admin/parts.tsx";
import { ltr, useHouseholdName, useWhen } from "../../../components/admin/words.ts";
import { Button } from "../../../components/Button.tsx";
import { Dialog } from "../../../components/Dialog.tsx";
import { Field } from "../../../components/Field.tsx";
import { Icon } from "../../../components/Icon.tsx";
import { Select } from "../../../components/Select.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import {
  isMoving,
  useImportFailure,
  useSourceName,
  useStageName,
} from "../../../importing/words.ts";
import { art } from "../../../media/artwork.ts";
import { bytes } from "../../../media/format.ts";
import { useLoad } from "../../../media/useLoad.ts";

const states = ["all", "active", "failed", "draft"] as const;
type State = (typeof states)[number];
const everyone = "all";

const toneOf = (entry: AdminImport): Tone =>
  entry.state === "draft" ? "good" : entry.state === "failed" ? "bad" : "warn";

const address = (url: string) => ltr(url.replace(/^https?:\/\/(www\.)?/, ""));

function Attempt({ attempt }: { attempt: ImportAttempt }) {
  const { t } = useLingui();
  const when = useWhen();
  const kinds: Record<ImportAttempt["kind"], string> = {
    probe: t`Checking the link`,
    download: t`Downloading`,
    ingest: t`Preparing the video`,
  };
  const outcomes: Record<ImportAttempt["outcome"], { label: string; tone: Tone }> = {
    running: { label: t`Running`, tone: "warn" },
    ok: { label: t`Worked`, tone: "good" },
    failed: { label: t`Failed`, tone: "bad" },
    stopped: { label: t`Stopped`, tone: "neutral" },
  };
  const outcome = outcomes[attempt.outcome];
  const { provider, detail, failure } = attempt;
  return (
    <View style={styles.attempt}>
      <View style={styles.line}>
        <Txt weight="label" style={styles.grow}>
          {kinds[attempt.kind]}
        </Txt>
        <Pill tone={outcome.tone} label={outcome.label} />
      </View>
      <Txt size="supporting">{when(attempt.startedAt)}</Txt>
      {provider && (
        <Txt size="supporting">
          <Trans>Provider step: {ltr(provider)}</Trans>
        </Txt>
      )}
      {(failure || detail) && (
        <Txt size="supporting" color="#8C2F37">
          {ltr([failure, detail].filter(Boolean).join(" · "))}
        </Txt>
      )}
    </View>
  );
}

/** One import: what happened each time, and what can still be done. */
function ImportDialog({
  householdId,
  id,
  household,
  onChanged,
  onClose,
}: {
  householdId: string;
  id: string;
  household: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const backend = useBackend();
  const sourceName = useSourceName();
  const stage = useStageName();
  const failure = useImportFailure();
  const { busy, problem, run } = useChange();
  const { data, error, setData } = useLoad(
    () => backend.admin.import(householdId, id),
    (detail) => (isMoving(detail.entry) ? 3000 : null),
  );
  if (!data) {
    return (
      <Dialog title={<Trans>Import</Trans>} onDismiss={onClose}>
        {error ? (
          <Problem>
            <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
          </Problem>
        ) : (
          <Loading />
        )}
        <Button look="quiet" label={<Trans>Close</Trans>} onPress={onClose} />
      </Dialog>
    );
  }
  const { entry, attempts } = data;
  const act = (change: () => ReturnType<typeof backend.admin.import>) =>
    void run(async () => {
      setData(await change());
      onChanged();
    });
  return (
    <Dialog title={entry.title ?? address(entry.url)} onDismiss={onClose}>
      <Pill
        tone={toneOf(entry)}
        label={entry.state === "failed" ? failure(entry.failure, entry.source).title : stage(entry)}
      />
      <Txt size="supporting">{address(entry.url)}</Txt>
      <Txt size="supporting">
        {sourceName(entry.source)} · {household}
      </Txt>
      {entry.dismissed && (
        <Txt size="supporting">
          <Trans>The parents removed this from their list.</Trans>
        </Txt>
      )}
      <Txt weight="heading">
        <Trans>History</Trans>
      </Txt>
      {attempts.length === 0 && (
        <Txt size="supporting">
          <Trans>Nothing has been tried yet.</Trans>
        </Txt>
      )}
      {attempts.map((attempt) => (
        <Attempt key={attempt.number} attempt={attempt} />
      ))}
      {problem && <Problem>{problem}</Problem>}
      {entry.canRetry && (
        <Button
          label={<Trans>Try again</Trans>}
          icon={(color) => <Icon name="replay" color={color} />}
          busy={busy}
          onPress={() => act(() => backend.admin.retryImport(householdId, id))}
        />
      )}
      {entry.canCancel && (
        <Button
          look="outline"
          label={<Trans>Stop this import</Trans>}
          busy={busy}
          onPress={() => act(() => backend.admin.cancelImport(householdId, id))}
        />
      )}
      <Button look="quiet" label={<Trans>Close</Trans>} onPress={onClose} />
    </Dialog>
  );
}

function History({ households }: { households: AdminStorage["households"] }) {
  const backend = useBackend();
  const { t } = useLingui();
  const params = useLocalSearchParams<{ state?: string }>();
  const nameOf = useHouseholdName();
  const when = useWhen();
  const sourceName = useSourceName();
  const stage = useStageName();
  const failure = useImportFailure();
  // A narrow screen has room for the "⋯" only.
  const roomy = useWindowDimensions().width >= 600;
  const [state, setState] = useState<State>(
    states.find((value) => value === params.state) ?? "all",
  );
  const [household, setHousehold] = useState<string>(everyone);
  const [chosen, setChosen] = useState<AdminImport | null>(null);
  const filter = {
    ...(state === "all" ? {} : { state }),
    ...(household === everyone ? {} : { householdId: household }),
  };
  const filterKey = `${state}/${household}`;
  const { data, error, reload } = useLoad(
    async () => ({ filterKey, page: await backend.admin.imports(filter) }),
    ({ page }) => (page.entries.some(isMoving) ? 3000 : 15_000),
  );
  // Older pages stay as loaded; the newest one keeps refreshing.
  const [older, setOlder] = useState<(AdminImportPage & { filterKey: string }) | null>(null);
  const more = useChange();
  const kept = older && older.filterKey === data?.filterKey ? older : null;
  const next = kept ? kept.next : (data?.page.next ?? null);
  const idOf = (entry: AdminImport) => `${entry.householdId}/${entry.id}`;
  // One that changed since has moved up to the first page.
  const newest = new Set(data?.page.entries.map(idOf));
  const entries = data && [
    ...data.page.entries,
    ...(kept?.entries.filter((entry) => !newest.has(idOf(entry))) ?? []),
  ];
  const nameFor = (id: string) => {
    const found = households.find((entry) => entry.id === id);
    return found ? nameOf(found) : ltr(id);
  };

  return (
    <Card title={<Trans>Imports</Trans>} icon="download">
      <View style={styles.filterRow}>
        <Filters<State>
          label={t`Filter by state`}
          value={state}
          onChange={(value) => {
            setState(value);
            setTimeout(reload);
          }}
          options={[
            { value: "all", label: t`All` },
            { value: "active", label: t`In progress` },
            { value: "failed", label: t`Failed` },
            { value: "draft", label: t`Saved` },
          ]}
        />
        <Select
          compact
          label={t`Household`}
          value={household}
          onChange={(value) => {
            setHousehold(value);
            setTimeout(reload);
          }}
          options={[
            { value: everyone, label: t`All households` },
            ...households.map((entry) => ({ value: entry.id, label: nameOf(entry) })),
          ]}
        />
      </View>
      {error && (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      )}
      {!data && !error && <Loading />}
      {entries?.length === 0 && (
        <Txt>
          <Trans>No imports to show.</Trans>
        </Txt>
      )}
      {entries?.map((entry) => {
        const title = entry.title ?? address(entry.url);
        return (
          <View key={`${entry.householdId}/${entry.id}`} style={styles.row}>
            <View style={styles.grow}>
              <Txt weight="label" numberOfLines={1}>
                {title}
              </Txt>
              <Txt size="supporting" numberOfLines={1}>
                {sourceName(entry.source)} · {nameFor(entry.householdId)}
              </Txt>
              <Txt size="supporting">
                {when(entry.updatedAt)}
                {entry.provider ? ` · ${ltr(entry.provider)}` : ""}
              </Txt>
              <Pill
                tone={toneOf(entry)}
                label={
                  entry.state === "failed"
                    ? failure(entry.failure, entry.source).title
                    : stage(entry)
                }
              />
            </View>
            {entry.canRetry && roomy && (
              <SmallButton label={t`Details and retry`} onPress={() => setChosen(entry)} />
            )}
            <More label={t`Details of ${title}`} onPress={() => setChosen(entry)} />
          </View>
        );
      })}
      {more.problem && <Problem>{more.problem}</Problem>}
      {data && next !== null && (
        <SmallButton
          label={t`Load older`}
          disabled={more.busy}
          onPress={() =>
            void more.run(async () => {
              const page = await backend.admin.imports({ ...filter, before: next });
              setOlder({
                filterKey: data.filterKey,
                entries: [...(kept?.entries ?? []), ...page.entries],
                next: page.next,
              });
            })
          }
        />
      )}
      {chosen && (
        <ImportDialog
          householdId={chosen.householdId}
          id={chosen.id}
          household={nameFor(chosen.householdId)}
          onChanged={() => void reload()}
          onClose={() => setChosen(null)}
        />
      )}
    </Card>
  );
}

/** Files nothing accounts for, shown before any of them is removed. */
function Orphans({ onRemoved, onClose }: { onRemoved: () => void; onClose: () => void }) {
  const backend = useBackend();
  const { t } = useLingui();
  const when = useWhen();
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [removed, setRemoved] = useState<{ removed: number; bytes: number } | null>(null);
  const { busy, problem, run } = useChange();
  const { data, error, reload } = useLoad<OrphanReport>(backend.admin.orphans);
  const chosen = data?.objects.filter((object) => !left.has(object.key)) ?? [];
  const size = bytes(chosen.reduce((sum, object) => sum + object.bytes, 0));
  const minutes = Math.ceil((data?.graceSeconds ?? 0) / 60);
  const areas = { video: t`Library video`, import: t`Import leftovers`, other: t`Other file` };
  const freed = removed ? bytes(removed.bytes) : "";

  return (
    <Dialog title={<Trans>Unused media</Trans>} onDismiss={onClose}>
      <Txt size="supporting">
        <Trans>
          Files no video or import accounts for. Removing them frees space and never deletes a
          library record. Files changed in the last {minutes} minutes are left alone.
        </Trans>
      </Txt>
      {!data &&
        (error ? (
          <Problem>
            <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
          </Problem>
        ) : (
          <Loading />
        ))}
      {removed && (
        <Txt role="status" weight="label">
          <Plural value={removed.removed} one="Removed # file." other="Removed # files." />{" "}
          <Trans>Freed {freed}.</Trans>
        </Txt>
      )}
      {data?.objects.length === 0 && (
        <Txt>
          <Trans>Nothing unused. Storage is tidy.</Trans>
        </Txt>
      )}
      {data?.objects.map((object) => {
        const ticked = !left.has(object.key);
        return (
          <Pressable
            key={object.key}
            role="checkbox"
            aria-checked={ticked}
            onPress={() => {
              const next = new Set(left);
              if (ticked) next.add(object.key);
              else next.delete(object.key);
              setLeft(next);
            }}
            style={styles.orphan}
          >
            <View style={[styles.box, ticked && styles.boxOn]}>
              {ticked && <Icon name="check" size={16} color={colors.onPlum} />}
            </View>
            <View style={styles.grow}>
              <Txt size="supporting" weight="label" numberOfLines={2}>
                {ltr(object.key)}
              </Txt>
              <Txt size="supporting">
                {areas[object.area]} · {bytes(object.bytes)} · {when(object.storedAt)}
              </Txt>
            </View>
          </Pressable>
        );
      })}
      {problem && <Problem>{problem}</Problem>}
      {chosen.length > 0 && (
        <Button
          label={<Trans>Remove selected ({size})</Trans>}
          icon={(color) => <Icon name="trash" color={color} />}
          busy={busy}
          onPress={() =>
            void run(async () => {
              setRemoved(await backend.admin.removeOrphans(chosen.map((object) => object.key)));
              await reload();
              onRemoved();
            })
          }
        />
      )}
      <Button look="quiet" label={<Trans>Close</Trans>} onPress={onClose} />
    </Dialog>
  );
}

function Storage({ storage, onChanged }: { storage: AdminStorage; onChanged: () => void }) {
  const { t } = useLingui();
  const nameOf = useHouseholdName();
  const [reviewing, setReviewing] = useState(false);
  const total = bytes(storage.totalBytes);
  const largest = Math.max(1, ...storage.households.map((h) => h.videoBytes + h.stagingBytes));
  const disk = storage.disk;
  const used = disk ? bytes(disk.totalBytes - disk.freeBytes) : "";
  const capacity = disk ? bytes(disk.totalBytes) : "";
  return (
    <Card
      title={<Trans>Storage</Trans>}
      icon="hardDrive"
      actions={<SmallButton label={t`Review unused media`} onPress={() => setReviewing(true)} />}
    >
      <Txt weight="label">
        <Trans>Media stored: {total}</Trans>
      </Txt>
      {disk && (
        <>
          <Bar fraction={1 - disk.freeBytes / disk.totalBytes} label={t`Disk used`} />
          <Txt size="supporting">
            <Trans>
              Server disk: {used} used of {capacity}
            </Trans>
          </Txt>
        </>
      )}
      {storage.households.map((household) => {
        const staging = bytes(household.stagingBytes);
        const name = nameOf(household);
        return (
          <View key={household.id} style={styles.usage}>
            <View style={styles.line}>
              <Txt weight="label" style={styles.grow} numberOfLines={1}>
                {name}
              </Txt>
              <Txt weight="label">{bytes(household.videoBytes + household.stagingBytes)}</Txt>
            </View>
            <Bar
              fraction={(household.videoBytes + household.stagingBytes) / largest}
              label={name}
            />
            {household.stagingBytes > 0 && (
              <Txt size="supporting">
                <Trans>{staging} belongs to imports still in progress.</Trans>
              </Txt>
            )}
          </View>
        );
      })}
      {reviewing && <Orphans onRemoved={onChanged} onClose={() => setReviewing(false)} />}
    </Card>
  );
}

type Target = "youtube" | "instagram" | "facebook" | "proxy";

function SecretRow({
  target,
  label,
  status,
  onChanged,
}: {
  target: Target;
  label: string;
  status: SecretStatus;
  onChanged: (settings: ImporterSettings) => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const when = useWhen();
  const [asking, setAsking] = useState<"set" | "clear" | null>(null);
  const [value, setValue] = useState("");
  const { busy, problem, run, clear } = useChange();
  const close = () => {
    // The value is not kept once the dialog is gone.
    setValue("");
    clear();
    setAsking(null);
  };
  const at = status.updatedAt ? when(status.updatedAt) : "";
  const by = status.updatedBy ? ltr(status.updatedBy) : "";
  return (
    <View style={styles.secret}>
      <View style={styles.grow}>
        <Txt weight="label">{label}</Txt>
        <Pill tone={status.set ? "good" : "neutral"} label={status.set ? t`Set` : t`Not set`} />
        {status.from === "deploy" && (
          <Txt size="supporting">
            <Trans>From a Docker secret. A value saved here replaces it.</Trans>
          </Txt>
        )}
        {status.from === "dashboard" && (
          <Txt size="supporting">
            <Trans>
              Saved {at} by {by}
            </Trans>
          </Txt>
        )}
      </View>
      <SmallButton label={status.set ? t`Replace` : t`Add`} onPress={() => setAsking("set")} />
      {status.from === "dashboard" && (
        <SmallButton label={t`Clear`} onPress={() => setAsking("clear")} />
      )}
      {asking === "set" && (
        <Dialog title={label} onDismiss={close}>
          <Txt size="supporting">
            {target === "proxy" ? (
              <Trans>
                The address the importer sends its traffic through, such as
                http://user:password@host:port.
              </Trans>
            ) : (
              <Trans>
                The cookie header from a signed-in browser, such as name=value; other=value.
              </Trans>
            )}
          </Txt>
          <Field
            label={target === "proxy" ? t`Proxy address` : t`Cookie header`}
            value={value}
            onChange={setValue}
            maxLength={16_000}
            address
            secret
          />
          <Txt size="supporting">
            <Trans>Stored encrypted. It is never shown again.</Trans>
          </Txt>
          {problem && <Problem>{problem}</Problem>}
          <Button
            label={<Trans>Save</Trans>}
            busy={busy}
            disabled={!value.trim()}
            onPress={() =>
              void run(async () => {
                onChanged(await backend.admin.setSecret(target, value.trim()));
                close();
              })
            }
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={close} />
        </Dialog>
      )}
      {asking === "clear" && (
        <Confirm
          title={t`Clear this value?`}
          confirm={t`Clear`}
          onConfirm={async () => onChanged(await backend.admin.clearSecret(target))}
          onCancel={close}
        >
          <Txt>{label}</Txt>
        </Confirm>
      )}
    </View>
  );
}

function Importer() {
  const backend = useBackend();
  const { t } = useLingui();
  const { data, error, reload, setData } = useLoad(backend.admin.importer);
  const { problem, run } = useChange();
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const deployed = data.tokenServer.deployed === true;
  return (
    <Card title={<Trans>Importer settings</Trans>} icon="settings">
      <Txt size="supporting">
        <Trans>
          Optional. Cookies let the importer ask a site as a signed-in browser would. Use an account
          made for this, never your own.
        </Trans>
      </Txt>
      <SecretRow
        target="youtube"
        label={t`YouTube cookies`}
        status={data.cookies.youtube}
        onChanged={setData}
      />
      <SecretRow
        target="instagram"
        label={t`Instagram cookies`}
        status={data.cookies.instagram}
        onChanged={setData}
      />
      <SecretRow
        target="facebook"
        label={t`Facebook cookies`}
        status={data.cookies.facebook}
        onChanged={setData}
      />
      <SecretRow target="proxy" label={t`Outbound proxy`} status={data.proxy} onChanged={setData} />
      <View style={styles.secret}>
        <View style={styles.grow}>
          <Txt weight="label">
            <Trans>YouTube token server</Trans>
          </Txt>
          <Txt size="supporting">
            {deployed ? (
              <Trans>Used for YouTube imports when turned on.</Trans>
            ) : (
              <Trans>
                Not part of this deployment. Set YT_SESSION_ENABLED=1 and redeploy to add it.
              </Trans>
            )}
          </Txt>
        </View>
        <Toggle
          label={t`Use the YouTube token server`}
          value={deployed && data.tokenServer.enabled}
          disabled={!deployed}
          onChange={(enabled) =>
            void run(async () => setData(await backend.admin.setTokenServer(enabled)))
          }
        />
      </View>
      {problem && <Problem>{problem}</Problem>}
    </Card>
  );
}

/** Screen 17. */
export default function Imports() {
  const backend = useBackend();
  const { data, error, reload } = useLoad(backend.admin.storage, () => 30_000);
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  return (
    <AdminShell
      section="imports"
      title={<Trans>Imports and storage</Trans>}
      subtitle={<Trans>Every household's imports, the disk, and the importer's settings.</Trans>}
    >
      <View style={styles.intro}>
        <Image source={art("import-link")} style={styles.art} contentFit="contain" alt="" />
        <Txt style={styles.grow}>
          <Trans>
            Failed imports show which step stopped them. Files are kept only for saved videos.
          </Trans>
        </Txt>
      </View>
      <View style={styles.columns}>
        <View style={styles.wide}>
          <History households={data.households} />
        </View>
        <View style={styles.narrow}>
          <Storage storage={data} onChanged={() => void reload()} />
          <Importer />
        </View>
      </View>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  intro: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  art: { width: 72, height: 72 },
  columns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.l, alignItems: "flex-start" },
  // They shrink, so neither is ever wider than a phone.
  wide: { flexGrow: 3, flexShrink: 1, flexBasis: 440, gap: spacing.l },
  narrow: { flexGrow: 2, flexShrink: 1, flexBasis: 320, gap: spacing.l },
  filterRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.s },
  line: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  // Titles and addresses keep to the page's reading side.
  grow: { flex: 1, gap: spacing.xs, alignItems: "flex-start" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
  attempt: {
    alignItems: "stretch",
    gap: spacing.xs,
    padding: spacing.m,
    borderRadius: radii.control,
    backgroundColor: colors.surfaceSand,
  },
  usage: { gap: spacing.xs },
  orphan: { flexDirection: "row", alignItems: "center", gap: spacing.s, minHeight: 48 },
  box: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.brandPlum,
  },
  boxOn: { backgroundColor: colors.brandPlum },
  secret: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: spacing.s,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
});
