import { colors, radii, spacing } from "@littleloop/ui-tokens";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Modal, ScrollView, StyleSheet, View } from "react-native";
import { Txt } from "./Txt.tsx";

/** A question that has to be answered before anything else. */
export function Dialog({
  title,
  onDismiss,
  children,
}: {
  title: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onDismiss}>
      {/* A field in a dialog must not leave its buttons under the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={styles.shade}>
        <View style={styles.card}>
          <ScrollView contentContainerStyle={styles.content}>
            <Txt size="childLabel" weight="heading" role="heading">
              {title}
            </Txt>
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  shade: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: "#22182780",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "100%",
    borderRadius: radii.card,
    backgroundColor: colors.surfaceCream,
  },
  content: { padding: spacing.xl, gap: spacing.m },
});
