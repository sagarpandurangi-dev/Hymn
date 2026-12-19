import { useEffect } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";

import Text from "./Text";
import { errorHaptic } from "./haptics";
import { colors, spacing } from "@/src/lib/theme";

/**
 * Wraps a field. When `error` appears or changes, the field shakes gently
 * sideways, the phone gives an error buzz and the server's message shows under it.
 */
export default function Shake({ error, children, style, testID }: { error?: string | null; children?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  useEffect(() => {
    if (!error) return;
    errorHaptic();
    if (reduce) return;
    x.value = withSequence(
      withTiming(-6, { duration: 50 }),
      withTiming(6, { duration: 70 }),
      withTiming(-3, { duration: 60 }),
      withTiming(0, { duration: 50 }),
    );
  }, [error, reduce, x]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <Animated.View style={[a, style]}>
      {children}
      {error ? (
        <Text variant="small" color={colors.error} style={{ marginTop: spacing.xs }} testID={testID}>
          {error}
        </Text>
      ) : null}
    </Animated.View>
  );
}
