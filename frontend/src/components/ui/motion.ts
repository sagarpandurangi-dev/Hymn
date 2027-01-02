import { Easing } from "react-native-reanimated";

/** Shared motion values: quick, ease-out, springs without repeated wobble. */
export const EASE_OUT = Easing.out(Easing.cubic);
export const SPRING = { damping: 15, stiffness: 220, mass: 0.6, overshootClamping: false } as const;
export const QUICK = 200;
