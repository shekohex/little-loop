import { colors } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** The cream page every screen sits on, held to a readable width. */
export function Screen({ children, maxWidth = 480 }: { children: ReactNode; maxWidth?: number }) {
  return (
    <SafeAreaView style={styles.page}>
      <View style={[styles.column, { maxWidth }]}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream, alignItems: "center" },
  column: { flex: 1, width: "100%" },
});
