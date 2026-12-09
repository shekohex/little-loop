/** A child's profile: an optional name and an avatar. No email, no birth date. */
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
import { limitOf, limitReason } from "../entitlement/limits.ts";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { Avatar, useAvatarName } from "./Avatar.tsx";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";
import { useRoomText } from "./words.ts";

export function ChildForm({
  initial,
  action,
  onSave,
  onCancel,
}: {
  initial?: ChildProfile;
  action: string;
  onSave: (profile: ChildProfile) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLingui();
  const { script, isRtl } = useLocale();
  const avatarName = useAvatarName();
  const [name, setName] = useState(initial?.name ?? "");
  const [avatar, setAvatar] = useState<AvatarName>(initial?.avatar ?? avatars[0]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);
  const roomText = useRoomText();

  const save = async () => {
    setBusy(true);
    setFailed(false);
    setLimit(null);
    try {
      await onSave({ name: name.trim() || null, avatar });
    } catch (error) {
      const kind = limitOf(error);
      if (kind) setLimit(roomText(limitReason(kind)));
      else setFailed(true);
      setBusy(false);
    }
  };

  return (
    <>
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
              <Avatar name={option} size={52} />
              {option === avatar && (
                <View style={styles.tick}>
                  <Icon name="check" size={12} color={colors.onPlum} />
                </View>
              )}
            </Pressable>
          ))}
        </View>
      </View>
      {limit && <Problem>{limit}</Problem>}
      {failed && (
        <Problem>
          <Trans>We couldn't save that. Try again.</Trans>
        </Problem>
      )}
      <Button label={action} busy={busy} onPress={save} />
      <Button look="quiet" label={<Trans>Cancel</Trans>} disabled={busy} onPress={onCancel} />
    </>
  );
}

const styles = StyleSheet.create({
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
  choice: { padding: 3, borderRadius: 999, borderWidth: 3, borderColor: "transparent" },
  chosen: { borderColor: colors.brandPlum },
  tick: {
    position: "absolute",
    bottom: -2,
    end: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPlum,
  },
});
