import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";

import { subscribeToast, type ToastMessage } from "@/src/lib/toast";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";
import Text from "@/src/components/ui/Text";
import { EASE_OUT } from "@/src/components/ui/motion";

/** One message at a time: slides down from the top, ink background, hides after 2.5 s. */
export default function ToastHost() {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const p = useSharedValue(0);

  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    p.value = withTiming(0, { duration: 180, easing: EASE_OUT }, (fin) => { if (fin) runOnJS(setToast)(null); });
  };

  useEffect(() => {
    const unsub = subscribeToast((t) => {
      setToast(t);
      p.value = 0;
      p.value = withTiming(1, { duration: 220, easing: EASE_OUT });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(hide, t.action ? 4000 : 2500);
    });
    return () => {
      unsub();
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const a = useAnimatedStyle(() => ({
    opacity: p.value,
    transform: reduce ? [] : [{ translateY: (1 - p.value) * -40 }],
  }));

  if (!toast) return null;
  return (
    <Animated.View style={[styles.toast, { top: insets.top + spacing.sm }, a]} accessibilityRole="alert" testID="app-toast">
      <Pressable onPress={hide} style={styles.msg}>
        <Text variant="small" color={colors.onBrandPrimary}>{toast.message}</Text>
      </Pressable>
      {toast.action ? (
        <View>
          <Pressable
            onPress={() => { toast.action?.onPress(); hide(); }}
            hitSlop={10}
            style={styles.action}
            testID="app-toast-action"
          >
            <Text variant="small" color={colors.accentSoft} style={{ fontFamily: fonts.bodyBold }}>{toast.action.label}</Text>
          </Pressable>
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: spacing.gutter,
    right: spacing.gutter,
    backgroundColor: colors.onSurface,
    borderRadius: radius.button,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    zIndex: 1000,
    elevation: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  msg: { flex: 1 },
  action: { minHeight: 32, justifyContent: "center", paddingHorizontal: spacing.sm },
});
