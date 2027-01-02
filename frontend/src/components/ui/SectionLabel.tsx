import { StyleSheet } from "react-native";

import Text from "./Text";
import { colors, spacing } from "@/src/lib/theme";

/** Small uppercase label above a group of rows. */
export default function SectionLabel({ children, testID }: { children: string; testID?: string }) {
  return (
    <Text variant="label" color={colors.onSurfaceSecondary} style={styles.label} testID={testID}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({ label: { marginTop: spacing.xl, marginBottom: spacing.xs } });
