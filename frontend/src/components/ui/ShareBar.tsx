import { StyleSheet, View } from "react-native";

import Meter from "./Meter";
import { colors, spacing } from "@/src/lib/theme";

/** Thin saffron bar; `share` is 0–1. */
export default function ShareBar({ share, testID }: { share: number; testID?: string }) {
  return (
    <View style={styles.track} testID={testID}>
      <Meter pct={(Number(share) || 0) * 100} style={styles.fill} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceTertiary, overflow: "hidden", marginTop: spacing.sm },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.accent },
});
