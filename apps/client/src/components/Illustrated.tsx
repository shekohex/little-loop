/** A state with a picture: nothing here, working on it, done, or gone wrong. */
import { spacing } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { art } from "../media/artwork.ts";
import { Txt } from "./Txt.tsx";

export function Illustrated({
  picture,
  title,
  detail,
  children,
}: {
  /** The artwork's file name; a fallback shows until it exists. */
  picture: string;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      <Image source={art(picture)} style={styles.picture} contentFit="contain" alt="" />
      <Txt size="screenHeading" weight="heading" role="heading" style={styles.centred}>
        {title}
      </Txt>
      {detail && <Txt style={styles.centred}>{detail}</Txt>}
      {children && <View style={styles.actions}>{children}</View>}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { alignItems: "center", gap: spacing.m, paddingVertical: spacing.l },
  picture: { width: 180, height: 160 },
  centred: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: spacing.s, paddingTop: spacing.s },
});
