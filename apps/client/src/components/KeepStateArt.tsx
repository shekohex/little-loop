/**
 * On web even bundled pictures come over the network, so the ones that have to
 * show when it is gone are loaded while it is there, and held.
 */
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { art } from "../media/artwork.ts";

const needed = ["offline", "sleeping-elephant", "feed-end", "video-unavailable", "generic-error"];

export function KeepStateArt() {
  return (
    <View style={styles.hidden} aria-hidden>
      {needed.map((name) => (
        <Image key={name} source={art(name)} style={styles.picture} alt="" />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" },
  picture: { width: 1, height: 1 },
});
