import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import Tap from "./Tap";
import Text from "./Text";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";

type Props = {
  title: string;
  onPress: () => void;
  /** Shown with a small spinner while loading, e.g. "Saving…". */
  loadingTitle?: string;
  loading?: boolean;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "danger";
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

/** Ink primary button with a loading state; disabled until the work is done. */
export default function Button({ title, onPress, loadingTitle, loading, disabled, variant = "primary", style, testID }: Props) {
  const off = disabled || loading;
  const primary = variant === "primary";
  const fg = primary ? colors.onBrandPrimary : variant === "danger" ? colors.error : colors.onSurface;
  return (
    <Tap
      onPress={onPress}
      disabled={off}
      haptic={primary}
      style={[styles.base, primary ? styles.primary : styles.secondary, off && styles.off, style]}
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
    >
      <View style={styles.inner}>
        {loading ? <ActivityIndicator size="small" color={fg} /> : null}
        <Text color={fg} style={styles.label}>{loading ? loadingTitle ?? `${title}…` : title}</Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 52, borderRadius: radius.button, paddingHorizontal: spacing.xl, alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: colors.brandPrimary },
  secondary: { backgroundColor: colors.surfaceSecondary, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  off: { opacity: 0.6 },
  inner: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  label: { fontFamily: fonts.bodyBold },
});
