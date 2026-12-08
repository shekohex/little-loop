/** A state with a picture: nothing here, working on it, done, or gone wrong. */
import { spacing } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Picture } from "./Picture.tsx";
import { Txt } from "./Txt.tsx";

export function Illustrated({
  picture = "",
  art,
  title,
  detail,
  children,
}: {
  /** The artwork's file name; a fallback shows until it exists. */
  picture?: string;
  /** Drawn instead of a picture, such as a celebration. */
  art?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={styles.state}>
      {art ?? <Picture name={picture} size={180} />}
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
  centred: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: spacing.s, paddingTop: spacing.s },
});
