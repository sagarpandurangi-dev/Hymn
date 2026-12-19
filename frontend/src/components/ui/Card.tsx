import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { View } from "react-native";
import Appear from "./Appear";
import Tap from "./Tap";

import { colors, radius, spacing } from "@/src/lib/theme";

type Props = {
  children: React.ReactNode;
  variant?: "default" | "highlight" | "good";
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** Position for the staggered arrival (50 ms apart). */
  index?: number;
};

const BG = { default: colors.surfaceSecondary, highlight: colors.accentSoft, good: colors.successSoft };

/** A card for things that stand apart. Fades in and rises once on mount. */
export default function Card({ children, variant = "default", onPress, style, testID, index = 0 }: Props) {
  const cardStyle = [styles.card, { backgroundColor: BG[variant] }, variant === "default" && styles.shadow];
  if (!onPress) {
    return (
      <Appear index={index} style={style}>
        <View style={[cardStyle, styles.fill]} testID={testID}>{children}</View>
      </Appear>
    );
  }
  return (
    <Appear index={index} style={style}>
      <Tap
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        style={[cardStyle, styles.fill]}
      >
        {children}
      </Tap>
    </Appear>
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
