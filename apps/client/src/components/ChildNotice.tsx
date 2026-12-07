/** A calm, illustrated state on a child screen. The picture says it; the words are for adults. */
import { colors, spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { art } from "../media/artwork.ts";
import { Txt } from "./Txt.tsx";

export function ChildNotice({
  picture,
  title,
  detail,
  children,
}: {
  /** The artwork's file name. */
  picture: string;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  // A phone on its side has little height to spare.
  const short = useWindowDimensions().height < 520;
  return (
    <View style={styles.notice}>
      <Image
        source={art(picture)}
        style={short ? styles.small : styles.picture}
        contentFit="contain"
        alt=""
      />
      <Txt
        audience="child"
        weight="heading"
        size="screenHeading"
        role="heading"
        style={styles.centred}
      >
        {title}
      </Txt>
      {detail && (
        <Txt audience="child" size="childLabel" style={styles.centred}>
          {detail}
        </Txt>
      )}
      {children && <View style={styles.actions}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flex: 1,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.s,
    padding: spacing.xl,
    backgroundColor: colors.surfaceCream,
  },
  picture: { width: 240, height: 220 },
  small: { width: 130, height: 120 },
  centred: { textAlign: "center" },
  actions: { width: "100%", maxWidth: 320, gap: spacing.s, paddingTop: spacing.m },
});
