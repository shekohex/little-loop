/** Screen 26: an album's artwork and its names, one per language. */
import { Trans, useLingui } from "@lingui/react/macro";
import type { AlbumInput } from "@littleloop/shared";
import { albumTitleMaxLength } from "@littleloop/shared/library";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { type ReactNode, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { limitOf, limitReason } from "../entitlement/limits.ts";
import { useLocale } from "../locale/LocaleProvider.tsx";
import { albumArt, albumArtworks } from "../media/artwork.ts";
import { Avatar } from "./Avatar.tsx";
import { Button } from "./Button.tsx";
import { ChildName } from "./ChildName.tsx";
import { Field } from "./Field.tsx";
import { Icon } from "./Icon.tsx";
import { Page } from "./Page.tsx";
import { Problem } from "./Status.tsx";
import { Txt } from "./Txt.tsx";
import { useRoomText } from "./words.ts";

export function AlbumForm({
  title,
  action,
  initial,
  initialAudience = [],
  onBack,
  onSave,
}: {
  title: ReactNode;
  action: ReactNode;
  initial?: AlbumInput;
  /** The children this album is limited to; none means every child. */
  initialAudience?: ReadonlyArray<string>;
  onBack: () => void;
  onSave: (input: AlbumInput, audience: ReadonlyArray<string>) => Promise<void>;
}) {
  const { t } = useLingui();
  const { isRtl } = useLocale();
  const [artwork, setArtwork] = useState(initial?.artwork ?? albumArtworks[0] ?? "animals");
  const [english, setEnglish] = useState(initial?.labels.en ?? "");
  const [arabic, setArabic] = useState(initial?.labels["ar-EG"] ?? "");
  const { children, several } = useChildren();
  const [audience, setAudience] = useState<ReadonlyArray<string>>(initialAudience);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [limit, setLimit] = useState<string | null>(null);
  const roomText = useRoomText();

  const toggle = (id: string) =>
    setAudience((now) => (now.includes(id) ? now.filter((one) => one !== id) : [...now, id]));

  const step = (by: number) => {
    const at = albumArtworks.indexOf(artwork);
    const next = albumArtworks[(at + by + albumArtworks.length) % albumArtworks.length];
    if (next) setArtwork(next);
  };

  const save = async () => {
    setBusy(true);
    setFailed(false);
    setLimit(null);
    try {
      await onSave(
        { artwork, labels: { en: english.trim(), "ar-EG": arabic.trim() } },
        // Choosing every child is the same as not limiting it.
        audience.length === children.length ? [] : audience,
      );
    } catch (error) {
      // At a free-tier limit the unlock screen opens; this says why, calmly, when the grown-up comes back.
      const kind = limitOf(error);
      if (kind) setLimit(roomText(limitReason(kind)));
      else setFailed(true);
      setBusy(false);
    }
  };

  return (
    <Page
      title={title}
      onBack={onBack}
      footer={
        <>
          {limit && <Problem>{limit}</Problem>}
          {failed && (
            <Problem>
              <Trans>We couldn't save the changes. Try again.</Trans>
            </Problem>
          )}
          <Button
            label={action}
            busy={busy}
            disabled={!english.trim() && !arabic.trim()}
            onPress={save}
          />
        </>
      }
    >
      <View style={styles.preview}>
        <Pressable
          role="button"
          aria-label={t`Previous artwork`}
          onPress={() => step(-1)}
          style={styles.arrow}
        >
          <Icon name={isRtl ? "chevronRight" : "chevronLeft"} />
        </Pressable>
        <View style={styles.frame}>
          <Image source={albumArt(artwork)} style={styles.big} contentFit="contain" alt="" />
        </View>
        <Pressable
          role="button"
          aria-label={t`Next artwork`}
          onPress={() => step(1)}
          style={styles.arrow}
        >
          <Icon name={isRtl ? "chevronLeft" : "chevronRight"} />
        </Pressable>
      </View>

      <View style={styles.group}>
        <Txt weight="label">
          <Trans>Choose an artwork</Trans>
        </Txt>
        <ScrollView horizontal contentContainerStyle={styles.strip}>
          <View style={styles.strip} role="radiogroup" aria-label={t`Choose an artwork`}>
            {albumArtworks.map((option, index) => (
              <Pressable
                key={option}
                role="radio"
                aria-checked={option === artwork}
                aria-label={t`Artwork ${{ number: index + 1 }}`}
                onPress={() => setArtwork(option)}
                style={[styles.option, option === artwork && styles.chosen]}
              >
                <Image source={albumArt(option)} style={styles.small} contentFit="contain" alt="" />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>

      <Field
        label={t`Album title (English)`}
        language="en"
        value={english}
        onChange={setEnglish}
        maxLength={albumTitleMaxLength}
      />
      <Field
        label={t`Album title (Egyptian Arabic)`}
        language="ar-EG"
        value={arabic}
        onChange={setArabic}
        maxLength={albumTitleMaxLength}
      />
      <Txt size="supporting">
        <Trans>One title is enough. Add both to match whichever language the app is in.</Trans>
      </Txt>

      {several && (
        <View style={styles.group}>
          <Txt weight="label">
            <Trans>Who can watch this album?</Trans>
          </Txt>
          <View style={styles.who} role="group">
            <Pressable
              role="checkbox"
              aria-checked={audience.length === 0}
              onPress={() => setAudience([])}
              style={[styles.pick, audience.length === 0 && styles.picked]}
            >
              <Txt weight="label">
                <Trans>Every child</Trans>
              </Txt>
            </Pressable>
            {children.map((child) => (
              <Pressable
                key={child.id}
                role="checkbox"
                aria-checked={audience.includes(child.id)}
                onPress={() => toggle(child.id)}
                style={[styles.pick, audience.includes(child.id) && styles.picked]}
              >
                <Avatar name={child.avatar} size={28} />
                <Txt weight="label">
                  <ChildName child={child} />
                </Txt>
              </Pressable>
            ))}
          </View>
          <Txt size="supporting">
            <Trans>Pick one or more children, or leave it for every child.</Trans>
          </Txt>
        </View>
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: "row", alignItems: "center", gap: spacing.s },
  frame: {
    flex: 1,
    alignItems: "center",
    padding: spacing.l,
    borderRadius: radii.illustratedTile,
    backgroundColor: colors.brandMint,
  },
  big: { width: "100%", height: 160 },
  arrow: {
    width: touchTarget.minimum,
    height: touchTarget.minimum,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#22182733",
    alignItems: "center",
    justifyContent: "center",
  },
  group: { gap: spacing.s },
  strip: { flexDirection: "row", gap: spacing.s },
  option: {
    padding: spacing.xs,
    borderRadius: radii.control,
    borderWidth: 3,
    borderColor: "transparent",
    backgroundColor: colors.surfaceSand,
  },
  chosen: { borderColor: colors.brandPlum },
  small: { width: 64, height: 56 },
  who: { flexDirection: "row", flexWrap: "wrap", gap: spacing.s },
  pick: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.card,
    borderWidth: 2,
    borderColor: "#22182720",
  },
  picked: { borderColor: colors.brandPlum, backgroundColor: "#A5F3D366" },
});
