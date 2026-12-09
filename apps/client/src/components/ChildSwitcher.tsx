/**
 * A row of the household's children, for choosing whose albums or time limit a
 * parent screen is about. It shows nothing for a household with one child.
 */
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useChildren } from "../children/ChildrenProvider.tsx";
import { Avatar } from "./Avatar.tsx";
import { ChildName } from "./ChildName.tsx";
import { Txt } from "./Txt.tsx";

export function ChildSwitcher() {
  const { children, several, managed, manage } = useChildren();
  if (!several) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
      <View role="radiogroup" style={styles.row}>
        {children.map((child) => {
          const chosen = child.id === managed?.id;
          return (
            <Pressable
              key={child.id}
              role="radio"
              aria-checked={chosen}
              onPress={() => manage(child.id)}
              style={[styles.chip, chosen && styles.chosen]}
            >
              <Avatar name={child.avatar} size={32} />
              <Txt weight="label">
                <ChildName child={child} />
              </Txt>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Without this the row grows to fill a tall parent and the chips stretch.
  scroll: { flexGrow: 0 },
  row: { flexDirection: "row", gap: spacing.s, paddingVertical: spacing.xs },
  chip: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s,
    paddingHorizontal: spacing.m,
    borderRadius: radii.card,
    borderWidth: 2,
    borderColor: "#22182720",
  },
  chosen: { borderColor: colors.brandPlum, backgroundColor: "#A5F3D366" },
});
