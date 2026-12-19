import { useEffect } from "react";
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, Easing } from "react-native-reanimated";

import { colors, radius, spacing } from "@/src/lib/theme";

/** A soft shimmering block. */
export function Skeleton({ width = "100%", height = 16, round = radius.sm, style }: { width?: DimensionValue; height?: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) }), -1, true);
  }, [t]);
  const a = useAnimatedStyle(() => ({
    backgroundColor: reduce ? colors.border : interpolateColor(t.value, [0, 1], [colors.border, colors.paperSoft]),
  }));
  return <Animated.View style={[{ width, height, borderRadius: round }, a, style]} />;
}

/** Skeletons shaped like common screens. */
export function SkeletonScreen({ kind = "list", rows = 5, header = true, testID = "skeleton" }: { kind?: "list" | "cards" | "grid" | "detail"; rows?: number; header?: boolean; testID?: string }) {
  return (
    <View style={styles.wrap} testID={testID} accessibilityLabel="Loading">
      {header ? (
        <View style={{ gap: spacing.sm, marginBottom: spacing.xl }}>
          <Skeleton width="40%" height={14} />
          <Skeleton width="70%" height={30} />
        </View>
      ) : null}
      {kind === "grid" ? (
        <View style={styles.grid}>
          {Array.from({ length: rows }).map((_, i) => (
            <Skeleton key={i} width={i === rows - 1 ? "100%" : "47%"} height={150} round={radius.card} />
          ))}
        </View>
      ) : kind === "cards" ? (
        <View style={{ gap: spacing.lg }}>
          {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} height={i === 0 ? 120 : 84} round={radius.card} />)}
        </View>
      ) : kind === "detail" ? (
        <View style={{ gap: spacing.md }}>
          <Skeleton height={90} round={radius.card} />
          {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} width={i % 2 ? "60%" : "85%"} height={16} />)}
        </View>
      ) : (
        <View>
          {Array.from({ length: rows }).map((_, i) => (
            <View key={i} style={styles.row}>
              <View style={{ flex: 1, gap: spacing.sm }}>
                <Skeleton width={i % 2 ? "55%" : "70%"} height={16} />
                <Skeleton width="35%" height={12} />
              </View>
              <Skeleton width={56} height={16} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: "stretch", width: "100%", paddingHorizontal: spacing.gutter, paddingTop: spacing.lg },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  row: {
    flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider,
  },
});
