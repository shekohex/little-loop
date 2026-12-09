/**
 * Where the child device stands, for a grown-up's phone that manages it: seen or
 * out of reach, what is waiting to be replayed, and what is waiting to be sent.
 * Says nothing when everything is as it should be, and nothing at all outside
 * LAN mode.
 */
import { Plural, Trans } from "@lingui/react/macro";
import { colors, radii, spacing, touchTarget } from "@littleloop/ui-tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useLanStatus } from "../lan/useLanStatus.ts";
import { Icon } from "./Icon.tsx";
import { Txt } from "./Txt.tsx";

export function LanSyncNote() {
  const router = useRouter();
  const status = useLanStatus();
  const device = status?.devices.find((item) => item.id === status.activeId);
  if (!device) return null;
  const waiting = device.pending + device.sending;

  if (device.problem) {
    return (
      <Pressable
        role="button"
        onPress={() => router.push("/lan-devices")}
        style={[styles.note, styles.problem]}
      >
        <Icon name="warning" color={colors.alertCoral} />
        <View style={styles.text}>
          <Txt weight="label">
            {device.problem === "removed" ? (
              <Trans>This phone was removed from {device.name}</Trans>
            ) : (
              <Trans>{device.name} has a different key now</Trans>
            )}
          </Txt>
          <Txt size="supporting">
            <Trans>Pair it again to keep managing it.</Trans>
          </Txt>
        </View>
      </Pressable>
    );
  }

  if (device.reachability === "offline") {
    return (
      <View role="status" style={styles.note}>
        <Icon name="wifi" />
        <View style={styles.text}>
          <Txt weight="label">
            <Trans>{device.name} is out of reach</Trans>
          </Txt>
          <Txt size="supporting">
            <Trans>Changes will sync when you're on the same Wi-Fi.</Trans>
          </Txt>
          {device.pending > 0 && (
            <Txt size="supporting" weight="label">
              <Plural
                value={device.pending}
                one="# change is waiting"
                other="# changes are waiting"
              />
            </Txt>
          )}
          {device.sending > 0 && (
            <Txt size="supporting" weight="label">
              <Plural
                value={device.sending}
                one="# video is waiting to be sent"
                other="# videos are waiting to be sent"
              />
            </Txt>
          )}
        </View>
      </View>
    );
  }

  if (waiting > 0 || device.skipped > 0) {
    return (
      <View role="status" style={styles.note}>
        <Icon name="wifi" />
        <View style={styles.text}>
          {waiting > 0 && (
            <Txt weight="label">
              <Trans>Syncing with {device.name}…</Trans>
            </Txt>
          )}
          {device.skipped > 0 && (
            <Txt size="supporting">
              <Plural
                value={device.skipped}
                one="# change was skipped because what it changed is gone."
                other="# changes were skipped because what they changed is gone."
              />
            </Txt>
          )}
        </View>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  note: {
    minHeight: touchTarget.minimum,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.m,
    padding: spacing.m,
    borderRadius: radii.card,
    backgroundColor: colors.surfaceLavender,
  },
  problem: { backgroundColor: colors.surfaceSand },
  text: { flex: 1 },
});
