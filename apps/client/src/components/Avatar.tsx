import { useLingui } from "@lingui/react/macro";
import type { Avatar as AvatarName } from "@littleloop/shared/household";
import { colors } from "@littleloop/ui-tokens";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

const looks: Record<AvatarName, { image: number; surface: string }> = {
  elephant: {
    image: require("../../assets/images/awake-elephant.png"),
    surface: colors.brandPlum,
  },
  rabbit: { image: require("../../assets/images/avatar-rabbit.png"), surface: colors.brandButter },
  fox: { image: require("../../assets/images/avatar-fox.png"), surface: colors.brandMint },
  lion: { image: require("../../assets/images/avatar-lion.png"), surface: colors.surfaceLavender },
};

export const useAvatarName = () => {
  const { t } = useLingui();
  return (avatar: AvatarName) =>
    ({ elephant: t`Elephant`, rabbit: t`Rabbit`, fox: t`Fox`, lion: t`Lion` })[avatar];
};

export function Avatar({ name, size = 64 }: { name: AvatarName; size?: number }) {
  const look = looks[name];
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: look.surface },
      ]}
    >
      <Image
        source={look.image}
        contentFit="contain"
        style={{ width: size * 0.8, height: size * 0.8 }}
        alt=""
      />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
