import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { colors, radius, spacing } from "@/src/lib/theme";

type Props = {
  children: React.ReactNode;
  variant?: "default" | "highlight" | "good";
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

const BG = { default: colors.surfaceSecondary, highlight: colors.accentSoft, good: colors.successSoft };

/** A card for things that stand apart. Fades in once on mount; reanimated skips it when reduce motion is on. */
export default function Card({ children, variant = "default", onPress, style, testID }: Props) {
  const cardStyle = [styles.card, { backgroundColor: BG[variant] }, variant === "default" && styles.shadow];
  if (!onPress) {
    return (
      <Animated.View entering={FadeIn.duration(250)} style={[cardStyle, style]} testID={testID}>
        {children}
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(250)} style={style}>
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        style={({ pressed }) => [cardStyle, styles.fill, pressed && { opacity: 0.85 }]}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg },
  fill: { flexGrow: 1 },
  shadow: {
    shadowColor: colors.onSurface,
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
});
