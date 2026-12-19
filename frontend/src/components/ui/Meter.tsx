import { useEffect } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { EASE_OUT } from "./motion";

/** A progress fill that grows from zero over 800 ms. `pct` is 0–100. Sits inside a track. */
export default function Meter({ pct, style }: { pct: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const target = Math.max(0, Math.min(100, Number(pct) || 0));
  const w = useSharedValue(reduce ? target : 0);
  useEffect(() => {
    w.value = reduce ? target : withTiming(target, { duration: 800, easing: EASE_OUT });
  }, [target, reduce, w]);
  const a = useAnimatedStyle(() => ({ width: `${w.value}%` }));
  return <Animated.View style={[style, a]} />;
}
