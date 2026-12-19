import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";

import { EASE_OUT, SPRING } from "./motion";
import { colors, radius, spacing } from "@/src/lib/theme";

type Props = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  backdropTestID?: string;
};

/** Bottom sheet that springs up over a dim backdrop; tapping the backdrop closes it. */
export default function Sheet({ visible, onClose, children, style, testID, backdropTestID }: Props) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const p = useSharedValue(0);
  // Mount as soon as it should show; unmount only after the close animation.
  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (visible) {
      p.value = reduce ? withTiming(1, { duration: 150 }) : withSpring(1, { ...SPRING, overshootClamping: true });
    } else if (mounted) {
      p.value = withTiming(0, { duration: 180, easing: EASE_OUT }, (fin) => { if (fin) runOnJS(setMounted)(false); });
    }
  }, [visible, reduce, p, mounted]);

  const backdrop = useAnimatedStyle(() => ({ opacity: p.value * 0.45 }));
  const sheet = useAnimatedStyle(() => ({
    opacity: reduce ? p.value : 1,
    transform: reduce ? [] : [{ translateY: (1 - p.value) * 500 }],
  }));

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.fill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.dim, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} testID={backdropTestID} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View style={[styles.sheet, { paddingBottom: insets.bottom + spacing.xl }, sheet, style]} testID={testID}>
          <View style={styles.grabber} />
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: "flex-end" },
  dim: { backgroundColor: colors.onSurface },
  sheet: {
    backgroundColor: colors.surface, borderTopLeftRadius: radius.card, borderTopRightRadius: radius.card,
    paddingHorizontal: spacing.gutter, paddingTop: spacing.sm, gap: spacing.md, maxHeight: "90%",
  },
  grabber: { alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginBottom: spacing.sm },
});
