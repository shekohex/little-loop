import { Trans, useLingui } from "@lingui/react/macro";
import type { AuditEntry, AuditPage } from "@littleloop/shared";
import { spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import { Card, SmallButton, useChange } from "../../../components/admin/parts.tsx";
import { ltr, useActionName, useWhen } from "../../../components/admin/words.ts";
import { Field } from "../../../components/Field.tsx";
import { Select } from "../../../components/Select.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useLoad } from "../../../media/useLoad.ts";

const any = "";

interface Filter {
  actor: string;
  action: string;
  q: string;
}

function Entry({ entry }: { entry: AuditEntry }) {
  const when = useWhen();
  const action = useActionName();
  const { actor, target, detail } = entry;
  return (
    <View style={styles.row}>
      <View style={styles.line}>
        <Txt weight="label" style={styles.grow}>
          {action(entry)}
        </Txt>
        <Txt size="supporting">{when(entry.at)}</Txt>
      </View>
      <Txt size="supporting">
        <Trans>By {ltr(actor)}</Trans>
      </Txt>
      <Txt size="supporting">
        <Trans>On {ltr(target)}</Trans>
      </Txt>
      {detail && <Txt size="supporting">{ltr(detail)}</Txt>}
    </View>
  );
}

/** Every administrator action, newest first. Nothing here can be edited. */
function Entries({ filter, page }: { filter: Filter; page: AuditPage }) {
  const backend = useBackend();
  const { t } = useLingui();
  const [older, setOlder] = useState<{ entries: AuditEntry[]; next: number | null } | null>(null);
  const { busy, problem, run } = useChange();
  const entries = [...page.entries, ...(older?.entries ?? [])];
  const next = older ? older.next : page.next;
  return (
    <Card>
      {entries.length === 0 && (
        <Txt>
          <Trans>Nothing matches.</Trans>
        </Txt>
      )}
      {entries.map((entry) => (
        <Entry key={entry.id} entry={entry} />
      ))}
      {problem && <Problem>{problem}</Problem>}
      {next !== null && (
        <SmallButton
          label={t`Load older`}
          disabled={busy}
          onPress={() =>
            void run(async () => {
              const more = await backend.admin.audit({ ...filter, before: String(next) });
              setOlder({
                entries: [...(older?.entries ?? []), ...more.entries],
                next: more.next,
              });
            })
          }
        />
      )}
    </Card>
  );
}

export default function Audit() {
  const backend = useBackend();
  const { t } = useLingui();
  const action = useActionName();
  const [filter, setFilter] = useState<Filter>({ actor: any, action: any, q: "" });
  const [search, setSearch] = useState("");
  const { data, error, reload } = useLoad(async () => ({
    filter,
    page: await backend.admin.audit(filter),
  }));
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const { page } = data;

  const choose = (change: Partial<Filter>) => {
    setFilter((current) => ({ ...current, ...change }));
    setTimeout(reload);
  };

  return (
    <AdminShell
      section="audit"
      title={<Trans>Audit log</Trans>}
      subtitle={
        <Trans>Who did what, to what, and when. Entries can't be changed or removed.</Trans>
      }
    >
      <View style={styles.filters}>
        <Select
          compact
          label={t`Administrator`}
          value={filter.actor}
          onChange={(actor) => choose({ actor })}
          options={[
            { value: any, label: t`Anyone` },
            ...page.actors.map((actor) => ({ value: actor, label: ltr(actor) })),
          ]}
        />
        <Select
          compact
          label={t`Action`}
          value={filter.action}
          onChange={(value) => choose({ action: value })}
          options={[
            { value: any, label: t`Any action` },
            ...page.actions.map((value) => ({ value, label: action(value) })),
          ]}
        />
      </View>
      <View style={styles.search}>
        <View style={styles.grow}>
          <Field
            label={t`Search targets`}
            value={search}
            onChange={setSearch}
            maxLength={254}
            address
          />
        </View>
        <SmallButton
          look="primary"
          label={t`Search`}
          onPress={() => choose({ q: search.trim() })}
        />
      </View>
      {error && (
        <Problem>
          <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
        </Problem>
      )}
      <Entries key={JSON.stringify(data.filter)} filter={data.filter} page={page} />
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: "row", flexWrap: "wrap", gap: spacing.s },
  search: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-end", gap: spacing.s },
  line: { flexDirection: "row", alignSelf: "stretch", alignItems: "center", gap: spacing.s },
  grow: { flex: 1, minWidth: 220 },
  row: {
    alignItems: "flex-start",
    gap: spacing.xs,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
});
