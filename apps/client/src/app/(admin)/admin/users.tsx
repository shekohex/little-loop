import { Trans, useLingui } from "@lingui/react/macro";
import type { AdminHousehold, AdminUser, AdultStatus } from "@littleloop/shared";
import { colors, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useMember } from "../../../account/Guard.tsx";
import { useBackend } from "../../../backend/BackendProvider.tsx";
import { AdminShell } from "../../../components/admin/AdminShell.tsx";
import {
  Card,
  Confirm,
  Filters,
  More,
  Pill,
  type Tone,
  useChange,
} from "../../../components/admin/parts.tsx";
import { ltr, useAdultStatus, useHouseholdName, useWhen } from "../../../components/admin/words.ts";
import { Button } from "../../../components/Button.tsx";
import { Dialog } from "../../../components/Dialog.tsx";
import { Field } from "../../../components/Field.tsx";
import { GoogleMark } from "../../../components/GoogleMark.tsx";
import { Select } from "../../../components/Select.tsx";
import { Loading, Problem, Unreachable } from "../../../components/Status.tsx";
import { Txt } from "../../../components/Txt.tsx";
import { useLoad } from "../../../media/useLoad.ts";

const tones: Record<AdultStatus, Tone> = { active: "good", invited: "warn", suspended: "bad" };
const none = "none";

const useHouseholdOptions = (households: ReadonlyArray<AdminHousehold>) => {
  const { t } = useLingui();
  const nameOf = useHouseholdName();
  return [
    { value: none, label: t`No household yet` },
    ...households.map((household) => ({ value: household.id, label: nameOf(household) })),
  ];
};

function AddUser({
  households,
  onAdded,
}: {
  households: ReadonlyArray<AdminHousehold>;
  onAdded: () => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const [email, setEmail] = useState("");
  const [household, setHousehold] = useState<string>(none);
  const [added, setAdded] = useState<string | null>(null);
  const options = useHouseholdOptions(households);
  const { busy, problem, run } = useChange();

  const submit = async () => {
    setAdded(null);
    const done = await run(() =>
      backend.admin.addUser(email, household === none ? null : household),
    );
    if (!done) return;
    setAdded(email.trim().toLowerCase());
    setEmail("");
    setHousehold(none);
    onAdded();
  };

  return (
    <Card title={<Trans>Add a parent (email allowlist)</Trans>} icon="mail">
      <View style={styles.form}>
        <View style={styles.email}>
          <Field
            label={t`Google account email`}
            value={email}
            onChange={setEmail}
            maxLength={254}
            address
          />
        </View>
        <View style={styles.household}>
          <Txt weight="label">
            <Trans>Household</Trans>
          </Txt>
          <Select
            label={t`Household`}
            value={household}
            options={options}
            onChange={setHousehold}
          />
        </View>
      </View>
      {problem && <Problem>{problem}</Problem>}
      {added && (
        <Txt role="status" weight="label">
          <Trans>{ltr(added)} can now sign in.</Trans>
        </Txt>
      )}
      <Button
        label={<Trans>Approve email</Trans>}
        busy={busy}
        disabled={!email.trim()}
        onPress={submit}
      />
      <View style={styles.google}>
        <GoogleMark />
        <Txt size="supporting" style={styles.grow}>
          <Trans>Sign in with Google only. No passwords, and no email is sent.</Trans>
        </Txt>
      </View>
    </Card>
  );
}

type Asking = "suspend" | "remove" | "signOut" | "grant" | "revoke" | null;

/** Everything that can be done to one adult. */
function Manage({
  user,
  households,
  onChanged,
  onClose,
}: {
  user: AdminUser;
  households: ReadonlyArray<AdminHousehold>;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const backend = useBackend();
  const { t } = useLingui();
  const { member } = useMember();
  const options = useHouseholdOptions(households);
  const [asking, setAsking] = useState<Asking>(null);
  const { busy, problem, run } = useChange();
  const email = ltr(user.email);
  const own = user.email === member.email;
  const fromEnv = user.adminSources.includes("env");

  const apply = async (change: () => Promise<unknown>) => {
    await change();
    await onChanged();
  };

  const questions = {
    suspend: {
      title: t`Suspend this account?`,
      detail: t`${email} is signed out everywhere right now and can't sign in until reactivated.`,
      confirm: t`Suspend`,
      change: () => backend.admin.suspend(user.email),
    },
    remove: {
      title: t`Remove from the list?`,
      detail: t`${email} is signed out and can no longer sign in. Their household and its videos stay.`,
      confirm: t`Remove email`,
      change: () => backend.admin.removeUser(user.email),
    },
    signOut: {
      title: t`Sign out everywhere?`,
      detail: t`Every device where ${email} is signed in has to sign in again.`,
      confirm: t`Sign out everywhere`,
      change: () => backend.admin.signOutUser(user.email),
    },
    grant: {
      title: t`Make a server admin?`,
      detail: t`${email} will be able to manage every account, library and setting on this server.`,
      confirm: t`Make admin`,
      change: () => backend.admin.setAdmin(user.email, true),
    },
    revoke: {
      title: t`Remove server admin?`,
      detail: t`${email} stays an approved parent but loses the dashboard.`,
      confirm: t`Remove admin`,
      change: () => backend.admin.setAdmin(user.email, false),
    },
  };

  if (asking) {
    const question = questions[asking];
    return (
      <Confirm
        title={question.title}
        confirm={question.confirm}
        onConfirm={async () => {
          await apply(question.change);
          onClose();
        }}
        onCancel={() => setAsking(null)}
      >
        <Txt>{question.detail}</Txt>
      </Confirm>
    );
  }

  return (
    <Dialog title={email} onDismiss={onClose}>
      <Txt weight="label">
        <Trans>Household</Trans>
      </Txt>
      <Select
        label={t`Household`}
        value={user.householdId ?? none}
        options={options}
        onChange={(value) =>
          void run(() =>
            apply(() => backend.admin.assignHousehold(user.email, value === none ? null : value)),
          )
        }
      />
      {problem && <Problem>{problem}</Problem>}
      {fromEnv && (
        <Txt size="supporting">
          <Trans>
            Server admin from ADMIN_EMAILS (managed by env). Change it in the server's .env file.
          </Trans>
        </Txt>
      )}
      {own && !fromEnv && (
        <Txt size="supporting">
          <Trans>This is your own account.</Trans>
        </Txt>
      )}
      {user.status === "suspended" ? (
        <Button
          label={<Trans>Reactivate</Trans>}
          busy={busy}
          onPress={() => void run(() => apply(() => backend.admin.reactivate(user.email)))}
        />
      ) : (
        !own &&
        !fromEnv && (
          <Button
            look="outline"
            label={<Trans>Suspend</Trans>}
            onPress={() => setAsking("suspend")}
          />
        )
      )}
      {!own && user.sessions > 0 && (
        <Button
          look="outline"
          label={<Trans>Sign out everywhere</Trans>}
          onPress={() => setAsking("signOut")}
        />
      )}
      {!own && !fromEnv && (
        <>
          <Button
            look="outline"
            label={
              user.isServerAdmin ? (
                <Trans>Remove server admin</Trans>
              ) : (
                <Trans>Make server admin</Trans>
              )
            }
            onPress={() => setAsking(user.isServerAdmin ? "revoke" : "grant")}
          />
          <Button
            look="outline"
            label={<Trans>Remove from the list</Trans>}
            onPress={() => setAsking("remove")}
          />
        </>
      )}
      <Button look="quiet" label={<Trans>Close</Trans>} onPress={onClose} />
    </Dialog>
  );
}

type Filter = "all" | AdultStatus;

/** Screen 15. */
export default function Users() {
  const backend = useBackend();
  const { t } = useLingui();
  const when = useWhen();
  const statusName = useAdultStatus();
  const nameOf = useHouseholdName();
  const table = useWindowDimensions().width >= 1100;
  const [filter, setFilter] = useState<Filter>("all");
  const [managing, setManaging] = useState<string | null>(null);
  const { data, error, reload } = useLoad(() =>
    Promise.all([backend.admin.users(), backend.admin.households()]),
  );
  if (!data) return error ? <Unreachable onRetry={reload} /> : <Loading />;
  const [users, households] = data;

  const count = (status: AdultStatus) => users.filter((user) => user.status === status).length;
  const shown = users.filter((user) => filter === "all" || user.status === filter);
  const chosen = users.find((user) => user.email === managing);
  const all = users.length;
  const invited = count("invited");
  const active = count("active");
  const suspended = count("suspended");

  return (
    <AdminShell
      section="users"
      title={<Trans>Users</Trans>}
      subtitle={
        <Trans>Who may sign in, which household they belong to, and who is an admin.</Trans>
      }
    >
      <AddUser households={households} onAdded={reload} />
      <Filters<Filter>
        label={t`Filter by status`}
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: t`All (${all})` },
          { value: "invited", label: t`Invited (${invited})` },
          { value: "active", label: t`Active (${active})` },
          { value: "suspended", label: t`Suspended (${suspended})` },
        ]}
      />
      <Card>
        {table && (
          <View style={styles.headings}>
            <Txt size="supporting" weight="heading" style={styles.who}>
              <Trans>Email</Trans>
            </Txt>
            <Txt size="supporting" weight="heading" style={styles.cell}>
              <Trans>Status</Trans>
            </Txt>
            <Txt size="supporting" weight="heading" style={styles.who}>
              <Trans>Household</Trans>
            </Txt>
            <Txt size="supporting" weight="heading" style={styles.cell}>
              <Trans>Added</Trans>
            </Txt>
            <Txt size="supporting" weight="heading" style={styles.cell}>
              <Trans>Last active</Trans>
            </Txt>
            <View style={styles.end} />
          </View>
        )}
        {shown.map((user) => {
          const household = households.find((entry) => entry.id === user.householdId);
          const added = when(user.addedAt);
          const seen = user.lastActiveAt ? when(user.lastActiveAt) : "—";
          return (
            <View key={user.email} style={styles.row}>
              <View style={table ? styles.who : styles.grow}>
                <Txt weight="label" numberOfLines={1}>
                  {ltr(user.email)}
                </Txt>
                {user.isServerAdmin && (
                  <Pill
                    tone="neutral"
                    icon="lockKeyhole"
                    label={user.adminSources.includes("env") ? t`Admin · managed by env` : t`Admin`}
                  />
                )}
                {!table && (
                  <View style={styles.stack}>
                    <Pill tone={tones[user.status]} label={statusName(user.status)} />
                    <Txt size="supporting">
                      {household ? nameOf(household) : t`No household yet`}
                    </Txt>
                    <Txt size="supporting">
                      <Trans>
                        Added {added} · last active {seen}
                      </Trans>
                    </Txt>
                  </View>
                )}
              </View>
              {table && (
                <>
                  <View style={styles.cell}>
                    <Pill tone={tones[user.status]} label={statusName(user.status)} />
                  </View>
                  <View style={styles.who}>
                    <Txt size="supporting" numberOfLines={2}>
                      {household ? nameOf(household) : "—"}
                    </Txt>
                  </View>
                  <Txt size="supporting" style={styles.cell}>
                    {added}
                  </Txt>
                  <Txt size="supporting" style={styles.cell}>
                    {seen}
                  </Txt>
                </>
              )}
              <View style={styles.end}>
                <More label={t`Manage ${user.email}`} onPress={() => setManaging(user.email)} />
              </View>
            </View>
          );
        })}
        {shown.length === 0 && (
          <Txt>
            <Trans>Nobody here.</Trans>
          </Txt>
        )}
      </Card>
      {chosen && (
        <Manage
          user={chosen}
          households={households}
          onChanged={reload}
          onClose={() => setManaging(null)}
        />
      )}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  form: { flexDirection: "row", flexWrap: "wrap", gap: spacing.m },
  email: { flex: 3, minWidth: 240 },
  household: { flex: 2, minWidth: 220, gap: spacing.s },
  google: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  headings: {
    flexDirection: "row",
    gap: spacing.m,
    padding: spacing.s,
    backgroundColor: colors.surfaceSand,
    borderRadius: spacing.s,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    paddingHorizontal: spacing.s,
    paddingTop: spacing.s,
    borderTopWidth: 1,
    borderTopColor: "#2218271A",
  },
  // Addresses keep to the page's reading side.
  who: { flex: 2, gap: spacing.xs, alignItems: "flex-start" },
  cell: { flex: 1 },
  grow: { flex: 1, gap: spacing.xs, alignItems: "flex-start" },
  stack: { gap: spacing.xs, alignItems: "flex-start" },
  end: { width: 44 },
});
