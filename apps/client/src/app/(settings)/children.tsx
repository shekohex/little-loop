/**
 * Add, edit and remove children. Behind the PIN, like all settings. Each child has
 * their own time limit, and an album can be limited to some of them.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import type { ChildProfile } from "@littleloop/shared";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import type { ChildEntry } from "../../backend/types.ts";
import { useChildren } from "../../children/ChildrenProvider.tsx";
import { Avatar } from "../../components/Avatar.tsx";
import { Button } from "../../components/Button.tsx";
import { ChildForm } from "../../components/ChildForm.tsx";
import { ChildName } from "../../components/ChildName.tsx";
import { Dialog } from "../../components/Dialog.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useBack } from "../../media/useLoad.ts";
import { useToast } from "../../motion/Toast.tsx";

type Editing =
  | { kind: "add" }
  | { kind: "edit"; child: ChildEntry }
  | { kind: "remove"; child: ChildEntry };

export default function Children() {
  const { t } = useLingui();
  const back = useBack("/settings");
  const backend = useBackend();
  const toast = useToast();
  const { account } = useAccount();
  const { children, refresh, manage } = useChildren();
  const householdId = account.status === "member" ? (account.member.householdId ?? "") : "";
  const [editing, setEditing] = useState<Editing | null>(null);
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (profile: ChildProfile) => {
    if (editing?.kind === "add") {
      const child = await backend.household.addChild(householdId, profile);
      await refresh();
      manage(child.id);
      toast(t`Child added`);
    } else if (editing?.kind === "edit") {
      await backend.household.updateChild(householdId, editing.child.id, profile);
      await refresh();
      toast(t`Saved`);
    }
    setEditing(null);
  };

  const remove = async (child: ChildEntry) => {
    setRemoving(true);
    setFailed(false);
    try {
      await backend.household.removeChild(householdId, child.id);
      await refresh();
      setEditing(null);
      toast(t`Child removed`);
    } catch {
      setFailed(true);
    }
    setRemoving(false);
  };

  return (
    <Page title={<Trans>Children</Trans>} onBack={back}>
      <Txt style={styles.centred}>
        <Trans>
          Each child has their own time limit, and you can choose which albums each child sees.
          Videos are shared by the whole household.
        </Trans>
      </Txt>

      {children.length === 0 && (
        <Txt style={styles.centred}>
          <Trans>No child profile yet.</Trans>
        </Txt>
      )}
      {children.map((child) => (
        <View key={child.id} style={styles.row}>
          <Avatar name={child.avatar} size={52} />
          <Txt size="childLabel" weight="heading" style={styles.grow}>
            <ChildName child={child} />
          </Txt>
          <Pressable
            role="button"
            aria-label={t`Edit`}
            style={styles.icon}
            onPress={() => setEditing({ kind: "edit", child })}
          >
            <Icon name="pencil" />
          </Pressable>
          <Pressable
            role="button"
            aria-label={t`Remove`}
            style={styles.icon}
            onPress={() => setEditing({ kind: "remove", child })}
          >
            <Icon name="trash" color={colors.alertCoral} />
          </Pressable>
        </View>
      ))}

      <Button
        label={<Trans>Add a child</Trans>}
        icon={(color) => <Icon name="plus" color={color} />}
        onPress={() => setEditing({ kind: "add" })}
      />

      {editing && editing.kind !== "remove" && (
        <Dialog
          title={editing.kind === "add" ? <Trans>Add a child</Trans> : <Trans>Edit child</Trans>}
          onDismiss={() => setEditing(null)}
        >
          <ChildForm
            // A new form for each child, so one child's name never carries over.
            key={editing.kind === "edit" ? editing.child.id : "new"}
            {...(editing.kind === "edit"
              ? { initial: { name: editing.child.name, avatar: editing.child.avatar } }
              : {})}
            action={editing.kind === "add" ? t`Add` : t`Save`}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
        </Dialog>
      )}

      {editing?.kind === "remove" && (
        <Dialog title={<Trans>Remove this child?</Trans>} onDismiss={() => setEditing(null)}>
          <Txt>
            <Trans>
              Their profile and their time limit are removed. Videos and albums stay. An album made
              only for this child stays hidden from your other children until you choose who can
              watch it.
            </Trans>
          </Txt>
          {failed && (
            <Problem>
              <Trans>We couldn't remove that. Try again.</Trans>
            </Problem>
          )}
          <Button
            label={<Trans>Remove</Trans>}
            busy={removing}
            onPress={() => void remove(editing.child)}
          />
          <Button look="quiet" label={<Trans>Cancel</Trans>} onPress={() => setEditing(null)} />
        </Dialog>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  grow: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  icon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
