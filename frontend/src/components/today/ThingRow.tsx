import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import Animated, {
  FadeIn, FadeInDown, FadeOut, FadeOutRight, LinearTransition, ReduceMotion,
  useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming,
} from "react-native-reanimated";

import Tap from "@/src/components/ui/Tap";
import Text from "@/src/components/ui/Text";
import { EASE_OUT, SPRING } from "@/src/components/ui/motion";
import { colors, radius, spacing } from "@/src/lib/theme";

type Props = {
  title: string;
  note?: string | null;
  done: boolean;
  last: boolean;
  onPress: () => void;
  testID: string;
};

/** Checkbox fills sage with a small spring; the tick draws; the title fades and strikes through. */
function Check({ done }: { done: boolean }) {
  const reduce = useReducedMotion();
  const s = useSharedValue(1);
  const fill = useSharedValue(done ? 1 : 0);
  const draw = useSharedValue(done ? 1 : 0);
  useEffect(() => {
    if (!done) return;
    fill.value = withTiming(1, { duration: 150, easing: EASE_OUT });
    draw.value = withTiming(1, { duration: reduce ? 0 : 200, easing: EASE_OUT });
    if (!reduce) s.value = withSequence(withTiming(1.15, { duration: 110, easing: EASE_OUT }), withSpring(1, { ...SPRING, overshootClamping: true }));
  }, [done, reduce, s, fill, draw]);
  const box = useAnimatedStyle(() => ({
    transform: [{ scale: s.value }],
    backgroundColor: fill.value > 0.5 ? colors.success : "transparent",
    borderColor: fill.value > 0.5 ? colors.success : colors.borderStrong,
  }));
  // The tick "draws" left to right by revealing it through a growing clip.
  const tick = useAnimatedStyle(() => ({ width: 16 * draw.value }));
  return (
    <Animated.View style={[styles.check, box]}>
      <Animated.View style={[styles.tickClip, tick]}>
        <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} />
      </Animated.View>
    </Animated.View>
  );
}

export default function ThingRow({ title, note, done, last, onPress, testID }: Props) {
  const reduce = useReducedMotion();
  const fade = useSharedValue(done ? 0.45 : 1);
  useEffect(() => {
    fade.value = withTiming(done ? 0.45 : 1, { duration: 200, easing: EASE_OUT });
  }, [done, fade]);
  const titleStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const entering = reduce ? FadeIn.duration(200).reduceMotion(ReduceMotion.Never) : FadeInDown.duration(240);
  const exiting = reduce ? FadeOut.duration(200).reduceMotion(ReduceMotion.Never) : FadeOutRight.duration(220);
  return (
    <Animated.View entering={entering} exiting={exiting} layout={reduce ? undefined : LinearTransition.duration(220)}>
      <Tap
        onPress={onPress}
        haptic
        style={[styles.thing, !last && styles.divider]}
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
      >
        <Check done={done} />
        <Animated.View style={[styles.title, titleStyle]}>
          <Text style={done && styles.struck} numberOfLines={2}>{title}</Text>
        </Animated.View>
        {note ? <Text color={colors.onSurfaceSecondary}>{note}</Text> : null}
      </Tap>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  thing: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  title: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  check: {
    width: 26, height: 26, borderRadius: radius.sm + 1, borderWidth: 1.5,
    alignItems: "center", justifyContent: "center",
  },
  tickClip: { height: 16, overflow: "hidden" },
});

/** "All done for today ॥" with a small bounce of the ॥. */
export function AllDone() {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (!reduce) y.value = withSequence(withTiming(-8, { duration: 140, easing: EASE_OUT }), withSpring(0, { ...SPRING, overshootClamping: true }));
  }, [reduce, y]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View entering={FadeIn.duration(250).reduceMotion(ReduceMotion.Never)} style={allStyles.row} testID="today-all-done">
      <Text variant="heading">All done for today</Text>
      <Animated.View style={a}>
        <Text variant="heading" color={colors.accent}> ॥</Text>
      </Animated.View>
    </Animated.View>
  );
}

const allStyles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", paddingVertical: spacing.lg } });
