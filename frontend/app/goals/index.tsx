import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { statusWords } from "@/src/lib/format";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type Goal = {
  id: string; title: string; domain_id: string; domain_name: string;
  target_outcome: string; deadline: string; status: string; notes: string;
};

const STATUS_COLORS: Record<string, string> = {
  active: colors.brandPrimary,
  paused: colors.warning,
  completed: colors.success,
  abandoned: colors.onSurfaceTertiary,
};

export default function GoalsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const items = await api.listGoals();
      setGoals(items);
    } catch (e: any) {
      setError(e?.message || "Could not load");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="goals-screen">
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="goals-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        <Text style={styles.headerTitle}>Goals</Text>
        <Tap onPress={() => router.push("/goals/add")} testID="goals-add-button" hitSlop={12}>
          <Ionicons name="add" size={24} color={colors.onSurface} />
        </Tap>
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="list" header={false} /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <Tap onPress={load} style={styles.retry}><Text>Retry</Text></Tap>
        </View>
      ) : goals.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="flag-outline" size={40} color={colors.onSurfaceTertiary} />
          <Text style={styles.emptyTitle}>No goals yet.</Text>
          <Text style={styles.emptyText}>What are you working towards?</Text>
          <Tap onPress={() => router.push("/goals/add")} style={styles.emptyCta} testID="goals-empty-add-button">
            <Text style={styles.emptyCtaText}>Add goal</Text>
          </Tap>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {goals.map((g) => (
            <Tap
              key={g.id}
              onPress={() => router.push(`/goals/${g.id}`)}
              style={styles.card}
              testID={`goal-row-${g.id}`}
            >
              <View style={styles.cardTop}>
                <Text style={styles.domain}>{(g.domain_name || "—").toUpperCase()}</Text>
                <View style={styles.statusPill}>
                  <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[g.status] || colors.brandPrimary }]} />
                  <Text style={styles.statusText}>{statusWords(g.status)}</Text>
                </View>
              </View>
              <Text style={styles.title} numberOfLines={2}>{g.title}</Text>
              {g.deadline ? <Text style={styles.meta}>by {g.deadline}</Text> : null}
            </Tap>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorText: { color: colors.error, marginBottom: spacing.md },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surfaceSecondary, borderRadius: radius.pill },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface, marginTop: spacing.lg,  textAlign: "center" },
  emptyText: { ...typography.small, color: colors.onSurfaceSecondary, textAlign: "center" },
  emptyCta: { marginTop: spacing.lg, backgroundColor: colors.onSurface, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
  emptyCtaText: { color: colors.onSurfaceInverse, fontWeight: "600" },
  card: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  domain: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 6 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { ...typography.small, color: colors.onSurfaceSecondary, textTransform: "capitalize" },
  title: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  meta: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.xs },
});
