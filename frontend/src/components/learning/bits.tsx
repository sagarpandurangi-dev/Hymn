import { StyleSheet, View } from "react-native";

import Tap from "@/src/components/ui/Tap";
import Text from "@/src/components/ui/Text";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";

/** A selectable chip. */
export function Chip({ label, on, onPress, testID }: { label: string; on?: boolean; onPress: () => void; testID?: string }) {
  return (
    <Tap onPress={onPress} haptic style={[styles.chip, on && styles.chipOn]} testID={testID} accessibilityState={{ selected: !!on }}>
      <Text variant="small" color={on ? colors.onBrandPrimary : colors.onSurface} style={on ? { fontFamily: fonts.bodyBold } : undefined}>
        {label}
      </Text>
    </Tap>
  );
}

export function Chips({ children }: { children: React.ReactNode }) {
  return <View style={styles.chips}>{children}</View>;
}

/** Small plain link-style button. */
export function LinkButton({ label, onPress, testID, color = colors.accent }: { label: string; onPress: () => void; testID?: string; color?: string }) {
  return (
    <Tap onPress={onPress} style={styles.link} testID={testID} hitSlop={8}>
      <Text variant="small" color={color} style={{ fontFamily: fonts.bodyBold }}>{label}</Text>
    </Tap>
  );
}

export const ls = StyleSheet.create({
  scroll: { paddingHorizontal: spacing.gutter, paddingBottom: spacing.xxxl * 2, gap: spacing.md },
  input: {
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.button, borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, color: colors.onSurface,
    minHeight: 52,
  },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  soft: { color: colors.onSurfaceSecondary },
});

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    minHeight: 40, paddingHorizontal: spacing.lg, borderRadius: radius.pill, justifyContent: "center",
    backgroundColor: colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong,
  },
  chipOn: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  link: { minHeight: 36, justifyContent: "center" },
});
