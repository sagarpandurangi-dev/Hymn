import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from "react-native-reanimated";
import { useRouter } from "expo-router";

import { api, type NeedsYouItem } from "@/src/lib/api";
import { routeFor } from "@/src/lib/screens";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";
import { showToast } from "@/src/lib/toast";
import Text from "@/src/components/ui/Text";
import Tap from "@/src/components/ui/Tap";
import { errorHaptic, successHaptic } from "@/src/components/ui/haptics";

function NeedRow({ item, last, onDone, testID }: { item: NeedsYouItem; last: boolean; onDone: () => void; testID: string }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [busy, setBusy] = useState(false);
  const opacity = useSharedValue(1);
  const x = useSharedValue(0);
  const a = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ translateX: x.value }] }));
  const route = routeFor(item.screen);
  const late = Number(item.days) < 0;

  const act = async () => {
    if (!item.action || busy) return;
    setBusy(true);
    try {
      await api.call(item.action.method, item.action.path, item.action.body);
      successHaptic();
      opacity.value = withTiming(0, { duration: reduce ? 0 : 250 }, (f) => { if (f) runOnJS(onDone)(); });
    } catch (e: any) {
      setBusy(false);
      errorHaptic();
      showToast(e?.message || "Couldn't do that.");
      if (!reduce) x.value = withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 70 }), withTiming(-3, { duration: 60 }), withTiming(0, { duration: 50 }));
    }
  };

  return (
    <Animated.View style={a}>
      <Tap
        onPress={route ? () => router.push({ pathname: route, params: item.params ?? {} } as any) : undefined}
        style={[styles.row, !last && styles.divider]}
        testID={testID}
      >
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: fonts.bodyBold }}>{item.title}</Text>
          {item.detail || item.when ? (
            <Text variant="small" color={colors.onSurfaceSecondary}>
              {item.detail}
              {item.detail && item.when ? " · " : ""}
              {item.when ? <Text variant="small" color={late ? colors.accent : colors.onSurfaceSecondary}>{item.when}</Text> : null}
            </Text>
          ) : null}
        </View>
        {item.action ? (
          <Tap onPress={act} style={[styles.pill, busy && { opacity: 0.5 }]} testID={`${testID}-action`}>
            <Text variant="small" color={colors.onBrandPrimary} style={{ fontFamily: fonts.bodyBold }}>{item.action.label}</Text>
          </Tap>
        ) : null}
      </Tap>
    </Animated.View>
  );
}

/** "What needs you": up to five moments from the server, each with an optional one-tap action. */
export default function NeedsYou({ items, more, onChanged }: { items: NeedsYouItem[]; more: number; onChanged: () => void }) {
  if (!items.length) return null;
  const shown = items.slice(0, 5);
  return (
    <View testID="today-needs-you">
      {shown.map((it, i) => (
        <NeedRow key={`${it.title}-${i}`} item={it} last={i === shown.length - 1} onDone={onChanged} testID={`today-need-${i}`} />
      ))}
      {more > 0 ? <Text variant="small" color={colors.onSurfaceSecondary} style={styles.more} testID="today-needs-more">and {more} more</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md, minHeight: 56 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  pill: { minHeight: 36, minWidth: 44, paddingHorizontal: spacing.md, borderRadius: radius.button, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  more: { paddingTop: spacing.sm },
});
