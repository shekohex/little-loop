/**
 * Child side, when the household has several children: who is using the device?
 * Big faces to tap, no reading needed. Nothing about the child is asked or kept
 * beyond the profile a grown-up made, and choosing one carries no special rights.
 */
import { Trans } from "@lingui/react/macro";
import { colors, radii, spacing } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { Avatar } from "./Avatar.tsx";
import { ChildName } from "./ChildName.tsx";
import { Loading } from "./Status.tsx";
import { Txt } from "./Txt.tsx";

export function WhoIsWatching({ children }: { children: ReactNode }) {
  const { children: list, loaded, several, watching, watch } = useChildren();
  if (!loaded) return <Loading />;
  if (!several || watching) return children;
  return (
    <SafeAreaView style={styles.page}>
      <ScrollView contentContainerStyle={styles.content}>
        <Txt
          audience="child"
          weight="heading"
          size="screenHeading"
          role="heading"
          style={styles.centred}
        >
          <Trans>Who is watching?</Trans>
        </Txt>
        {list.map((child) => (
          <Pressable
            key={child.id}
            role="button"
            onPress={() => watch(child.id)}
            style={({ pressed }) => [styles.card, { opacity: pressed ? 0.85 : 1 }]}
          >
            <Avatar name={child.avatar} size={96} />
            <Txt audience="child" weight="heading" size="screenHeading">
              <ChildName child={child} />
            </Txt>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream },
  content: { flexGrow: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.l },
  centred: { textAlign: "center" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.l,
    padding: spacing.l,
    borderRadius: radii.illustratedTile,
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#22182720",
  },
});
