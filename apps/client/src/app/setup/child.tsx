import { Trans, useLingui } from "@lingui/react/macro";
import type { ChildProfile } from "@littleloop/shared";
import {
  type Avatar as AvatarName,
  avatars,
  childNameMaxLength,
} from "@littleloop/shared/household";
import { colors, fontFamily, fontSize, radii, spacing } from "@littleloop/ui-tokens";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { useAccount } from "../../account/AccountProvider.tsx";
import { Guard, useMember } from "../../account/Guard.tsx";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Avatar, useAvatarName } from "../../components/Avatar.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Problem } from "../../components/Status.tsx";
import { Txt } from "../../components/Txt.tsx";
import { useLocale } from "../../locale/LocaleProvider.tsx";

/** Screen 02. The name starts empty and may stay empty. */
function AddChild() {
  const backend = useBackend();
  const { t } = useLingui();
  const { script, isRtl } = useLocale();
  const { household } = useMember();
  const { setHousehold } = useAccount();
  const avatarName = useAvatarName();
  const [name, setName] = useState("");
  const [avatar, setAvatar] = useState<AvatarName>(avatars[0]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const save = async (profile: ChildProfile | null) => {
    if (!household) return;
    setBusy(true);
    setFailed(false);
    try {
      setHousehold(await backend.household.saveChild(household.id, profile));
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Page
      title={<Trans>Set up your household</Trans>}
      step={2}
      footer={
        <>
          {failed && (
            <Problem>
              {backend.capabilities.accounts ? (
                <Trans>We couldn't reach the server. Check your connection and try again.</Trans>
              ) : (
                <Trans>We couldn't save that. Try again.</Trans>
              )}
            </Problem>
          )}
          <Button
            label={<Trans>Continue</Trans>}
            busy={busy}
            onPress={() => save({ name: name.trim() || null, avatar })}
          />
          <Button
            look="quiet"
            label={<Trans>Skip for now</Trans>}
            disabled={busy}
            onPress={() => save(null)}
          />
        </>
      }
    >
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        <Trans>Add your child</Trans>
      </Txt>
      <Txt style={styles.centred}>
        <Trans>Make a profile for your child. No email or birth date needed.</Trans>
      </Txt>
      <View style={styles.field}>
        <Txt weight="label">
          <Trans>Child name (optional)</Trans>
        </Txt>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={childNameMaxLength}
          aria-label={t`Child name (optional)`}
          autoComplete="off"
          autoCorrect={false}
          style={[
            styles.input,
            {
              fontFamily: fontFamily(script, "adult", "body"),
              textAlign: isRtl ? "right" : "left",
            },
          ]}
        />
      </View>
      <View style={styles.field}>
        <Txt weight="label">
          <Trans>Choose an avatar</Trans>
        </Txt>
        <View style={styles.choices} role="radiogroup">
          {avatars.map((option) => (
            <Pressable
              key={option}
              role="radio"
              aria-checked={option === avatar}
              aria-label={avatarName(option)}
              onPress={() => setAvatar(option)}
              style={[styles.choice, option === avatar && styles.chosen]}
            >
              <Avatar name={option} size={64} />
              {option === avatar && (
                <View style={styles.tick}>
                  <Icon name="check" size={14} color={colors.onPlum} />
                </View>
              )}
            </Pressable>
          ))}
        </View>
      </View>
    </Page>
  );
}

export default function ChildStep() {
  return (
    <Guard area="child">
      <AddChild />
    </Guard>
  );
}

const styles = StyleSheet.create({
  centred: { textAlign: "center" },
  field: { gap: spacing.s },
  input: {
    minHeight: 52,
    paddingHorizontal: spacing.l,
    borderWidth: 1.5,
    borderColor: "#22182740",
    borderRadius: radii.control,
    fontSize: fontSize.childLabel,
    color: colors.textInk,
    backgroundColor: "#FFFFFF",
  },
  choices: { flexDirection: "row", justifyContent: "space-between" },
  choice: { padding: 4, borderRadius: 999, borderWidth: 3, borderColor: "transparent" },
  chosen: { borderColor: colors.brandPlum },
  tick: {
    position: "absolute",
    bottom: -2,
    end: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPlum,
  },
});
