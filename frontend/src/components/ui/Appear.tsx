import { useEffect, useRef } from "react";
import { type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";

import { EASE_OUT } from "./motion";

/**
 * Fades in and rises 8 px, staggered 50 ms by `index`, once per mount
 * (a screen's first load). With reduce motion on it only fades.
 */
export default function Appear({ index = 0, children, style, testID }: { index?: number; children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const reduce = useReducedMotion();
  const p = useSharedValue(0);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    p.value = withDelay(Math.min(index, 10) * 50, withTiming(1, { duration: 260, easing: EASE_OUT }));
  }, [index, p]);
  const a = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: reduce ? [] : [{ translateY: (1 - p.value) * 8 }],
  }));
  return <Animated.View style={[a, style]} testID={testID}>{children}</Animated.View>;
}
