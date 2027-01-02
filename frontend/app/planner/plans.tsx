import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import { niceDate, VerdictBadge } from "@/src/components/planner/PlanCard";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export const plansOf = (res: any): any[] => (Array.isArray(res) ? res : res?.items ?? res?.plans ?? []);

export default function MyPlansScreen() {
  const router = useRouter();
  const [plans, setPlans] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlans(plansOf(await api.listLifePlans()));
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Couldn't load your plans.");
      setPlans([]);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="my-plans-screen">
      <View style={styles.header}>
        <Tap onPress={() => (router.canGoBack() ? router.back() : router.replace("/planner" as any))} hitSlop={12} style={styles.iconBtn} testID="my-plans-back">
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Tap>
        <Text style={styles.title}>My plans</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {plans === null ? <SkeletonScreen kind="list" header={false} /> : plans.length === 0 ? (
          <View style={styles.empty} testID="my-plans-empty">
            <Text style={styles.emptyText}>No active plans yet. Talk it through in the planner and pick one with “Go with this”.</Text>
            <Tap style={styles.btn} onPress={() => router.replace("/planner" as any)} testID="my-plans-open-planner">
              <Text style={styles.btnText}>Open the planner</Text>
            </Tap>
          </View>
        ) : plans.map((p) => (
          <Tap key={p.id} style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]} onPress={() => router.push(`/planner/${p.id}` as any)} testID={`my-plan-${p.id}`}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={styles.name}>{p.title}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" }}>
                <VerdictBadge verdict={p.verdict} />
                {p.target_date ? <Text style={styles.sub}>By {niceDate(p.target_date)}</Text> : null}
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { ...typography.title, fontFamily: fonts.displayBold, flex: 1, color: colors.onSurface },
  scroll: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 72, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg },
  name: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurface },
  sub: { ...typography.small, color: colors.onSurfaceSecondary },
  empty: { gap: spacing.md, paddingVertical: spacing.xl },
  emptyText: { ...typography.small, color: colors.onSurfaceSecondary },
  btn: { minHeight: 48, borderRadius: radius.pill, backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center" },
  btnText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },
  error: { ...typography.small, color: colors.error },
});
