import { colors } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Arrival } from "../motion/Arrival.tsx";

/**
 * The cream page every screen sits on, held to a readable width. An app drawn
 * edge to edge is not resized for the keyboard, so the page makes room itself:
 * what was at the bottom stays above the keys.
 */
export function Screen({ children, maxWidth = 480 }: { children: ReactNode; maxWidth?: number }) {
  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView behavior="padding" style={[styles.column, { maxWidth }]}>
        {/* The web's stack swaps screens at once, so each page arrives by itself. */}
        {Platform.OS === "web" ? <Arrival style={styles.column}>{children}</Arrival> : children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceCream, alignItems: "center" },
  column: { flex: 1, width: "100%" },
});
