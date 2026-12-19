import { forwardRef, useState } from "react";
import { Pressable, type PressableProps, type PressableStateCallbackType, type StyleProp, type View, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { EASE_OUT, SPRING } from "./motion";
import { tapHaptic } from "./haptics";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type StyleFn = (state: PressableStateCallbackType) => StyleProp<ViewStyle>;
export type TapProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle> | StyleFn;
  children?: React.ReactNode | ((state: PressableStateCallbackType) => React.ReactNode);
  /** Light haptic on press (primary buttons, ticks). */
  haptic?: boolean;
  /** Kept so old TouchableOpacity call sites still type-check. */
  activeOpacity?: number;
};

/** Every touchable: presses down to 0.97 in 120 ms and springs back. */
const Tap = forwardRef<View, TapProps>(function Tap(
  { style, children, onPressIn, onPressOut, onPress, haptic, disabled, activeOpacity: _a, ...rest },
  ref,
) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const aStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const state = { pressed, hovered: false } as PressableStateCallbackType;
  const resolved = typeof style === "function" ? (style as StyleFn)(state) : style;
  return (
    <AnimatedPressable
      ref={ref as any}
      {...rest}
      disabled={disabled}
      onPress={(e) => {
        if (haptic) tapHaptic();
        onPress?.(e);
      }}
      onPressIn={(e) => {
        setPressed(true);
        if (!reduce) scale.value = withTiming(0.97, { duration: 120, easing: EASE_OUT });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        if (!reduce) scale.value = withSpring(1, SPRING);
        onPressOut?.(e);
      }}
      style={[resolved, aStyle]}
    >
      {typeof children === "function" ? children(state) : children}
    </AnimatedPressable>
  );
});

export default Tap;
