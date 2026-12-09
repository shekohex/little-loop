/**
 * Send feedback, behind the PIN. On Android the grown-up can add screenshots, which
 * go to the mail app they pick as attachments; on the web the `mailto:` draft cannot
 * carry files, so the screen says to add them in the mail app. No child data and
 * no identifier is in the draft (feedback/draft.ts), and nothing leaves the phone
 * except through the mail app, when the grown-up presses send there.
 */
import { Trans, useLingui } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useBackend } from "../../backend/BackendProvider.tsx";
import { Button } from "../../components/Button.tsx";
import { Icon } from "../../components/Icon.tsx";
import { Page } from "../../components/Page.tsx";
import { Txt } from "../../components/Txt.tsx";
import {
  type Attachment,
  attachmentsSupported,
  discardAttachments,
  maxAttachments,
  pickScreenshots,
  sendWithAttachments,
  sweepAttachments,
} from "../../feedback/attachments";
import { feedbackFacts, openFeedback } from "../../feedback/draft.ts";
import { takeLastScreen } from "../../feedback/lastScreen.ts";
import { useLocale } from "../../locale/LocaleProvider.tsx";
import { useBack } from "../../media/useLoad.ts";
import { useToast } from "../../motion/Toast.tsx";

function Preview({ attachment, onRemove }: { attachment: Attachment; onRemove: () => void }) {
  const { t } = useLingui();
  return (
    <View style={styles.preview}>
      <Image
        source={{ uri: attachment.uri }}
        style={styles.image}
        contentFit="contain"
        alt={t`A screenshot that will be attached`}
      />
      <View style={styles.previewFoot}>
        <Txt size="supporting" style={styles.grow}>
          {attachment.origin === "screen" ? (
            <Trans>The screen you were just on</Trans>
          ) : (
            <Trans>A screenshot you picked</Trans>
          )}
        </Txt>
        <Pressable
          role="button"
          aria-label={t`Remove this screenshot`}
          onPress={onRemove}
          style={({ pressed }) => [styles.remove, { opacity: pressed ? 0.7 : 1 }]}
        >
          <Icon name="trash" size={22} color={colors.alertCoral} />
          <Txt weight="label" color={colors.alertCoral}>
            <Trans>Remove</Trans>
          </Txt>
        </Pressable>
      </View>
    </View>
  );
}

export default function FeedbackScreen() {
  const { t } = useLingui();
  const back = useBack("/settings");
  const toast = useToast();
  const { mode } = useBackend();
  const { locale } = useLocale();
  const [attached, setAttached] = useState<Attachment[]>([]);
  // The capture of the screen that opened this one, until it is attached or dropped.
  const [offered, setOffered] = useState<Attachment | null>(() => takeLastScreen());
  const [busy, setBusy] = useState(false);
  // What is still ours to delete when the screen is left: not what the mail app was given.
  const mine = useRef<Attachment[]>([]);
  mine.current = [...attached, ...(offered ? [offered] : [])];

  useEffect(() => {
    sweepAttachments();
    return () => discardAttachments(mine.current);
  }, []);

  const room = maxAttachments - attached.length;
  const facts = feedbackFacts(mode, locale);

  const attachScreen = () => {
    if (!offered || room <= 0) return;
    setAttached((list) => [...list, offered]);
    setOffered(null);
  };

  const pick = async () => {
    try {
      const picked = await pickScreenshots(room);
      if (picked.length > 0) setAttached((list) => [...list, ...picked]);
    } catch {
      toast(t`The photo picker could not be opened`);
    }
  };

  const remove = (attachment: Attachment) => {
    discardAttachments([attachment]);
    setAttached((list) => list.filter((item) => item.id !== attachment.id));
  };

  const send = useCallback(async () => {
    setBusy(true);
    try {
      const sent =
        attached.length > 0
          ? await sendWithAttachments(facts, attached)
          : await openFeedback(facts);
      if (!sent) {
        toast(t`No email app found on this device`);
        return;
      }
      // The mail app has the files now. They stay until the cache sweep (an hour),
      // since some mail apps read them only when send is pressed.
      mine.current = offered ? [offered] : [];
      setAttached([]);
    } catch {
      toast(t`The email could not be opened`);
    } finally {
      setBusy(false);
    }
  }, [attached, facts, offered, toast, t]);

  return (
    <Page title={<Trans>Send feedback</Trans>} onBack={back}>
      <Txt>
        <Trans>
          Your email app opens with a message to the LittleLoop team. It holds only the app version,
          the mode, the Android version and the language. Nothing about your child.
        </Trans>
      </Txt>

      {attachmentsSupported ? (
        <View style={styles.group}>
          <Txt size="childLabel" weight="heading" role="heading">
            <Trans>Screenshots</Trans>
          </Txt>
          <Txt size="supporting">
            <Trans>
              To show another screen, take a screenshot with your phone first, then pick it here.
            </Trans>
          </Txt>

          {attached.map((attachment) => (
            <Preview
              key={attachment.id}
              attachment={attachment}
              onRemove={() => remove(attachment)}
            />
          ))}

          {attached.length > 0 && (
            <View style={styles.warning}>
              <Icon name="warning" size={24} />
              <Txt style={styles.grow}>
                <Trans>
                  A screenshot may show your family's videos or names. Look at it before you send
                  it.
                </Trans>
              </Txt>
            </View>
          )}

          {offered && room > 0 && (
            <Button
              look="outline"
              label={<Trans>Attach the screen I was just on</Trans>}
              icon={(color) => <Icon name="image" size={24} color={color} />}
              onPress={attachScreen}
            />
          )}
          {room > 0 ? (
            <Button
              look="outline"
              label={<Trans>Pick a screenshot</Trans>}
              icon={(color) => <Icon name="image" size={24} color={color} />}
              onPress={() => void pick()}
            />
          ) : (
            <Txt size="supporting">
              <Trans>That is as many screenshots as one email takes here.</Trans>
            </Txt>
          )}
        </View>
      ) : (
        <View style={styles.warning}>
          <Icon name="mail" size={24} />
          <Txt style={styles.grow}>
            <Trans>
              To add a screenshot, attach it in your email app. Look at it first: it may show your
              family's videos.
            </Trans>
          </Txt>
        </View>
      )}

      <Button
        label={<Trans>Write the email</Trans>}
        icon={(color) => <Icon name="mail" size={24} color={color} />}
        busy={busy}
        onPress={() => void send()}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.m },
  grow: { flex: 1 },
  preview: {
    gap: spacing.s,
    padding: spacing.s,
    borderRadius: radii.card,
    borderWidth: 1,
    borderColor: "#22182718",
  },
  image: {
    width: "100%",
    height: 220,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
  previewFoot: { flexDirection: "row", alignItems: "center", gap: spacing.m },
  remove: { flexDirection: "row", alignItems: "center", gap: spacing.s, minHeight: 48 },
  warning: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceSand,
  },
});
