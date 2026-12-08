import { colors } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/**
 * The cream page every screen sits on, held to a readable width. An app drawn
 * edge to edge is not resized for the keyboard, so the page makes room itself:
 * what was at the bottom stays above the keys.
 */
export function Screen({ children, maxWidth = 480 }: { children: ReactNode; maxWidth?: number }) {
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView behavior="padding" style={[styles.column, { maxWidth }]}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream, alignItems: "center" },
  column: { flex: 1, width: "100%" },
});
