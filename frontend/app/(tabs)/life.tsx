import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { colors, fonts, radius, spacing } from "@/src/lib/theme";
import HeaderAvatar from "@/src/components/HeaderAvatar";
import { api, type LifeScreenCard } from "@/src/lib/api";
import { setHealthPerson } from "@/src/lib/healthPerson";
import { routeFor } from "@/src/lib/screens";
import { isActive, todayMinutes } from "@/src/lib/learning";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";

type Look = { icon: React.ComponentProps<typeof Ionicons>["name"]; tint: string; path: string; name: string };

const LOOKS: Record<string, Look> = {
  health: { icon: "heart-outline", tint: colors.successSoft, path: "/life/health", name: "Health" },
  family: { icon: "people-outline", tint: colors.accentSoft, path: "/life/family", name: "Family" },
  people: { icon: "people-outline", tint: colors.accentSoft, path: "/life/family", name: "Family" },
  learning: { icon: "school-outline", tint: colors.tintLearning, path: "/life/learning", name: "Learning" },
  work: { icon: "briefcase-outline", tint: colors.tintWork, path: "/life/work", name: "Work" },
  purpose: { icon: "hand-left-outline", tint: colors.successSoft, path: "/life/purpose", name: "Purpose" },
  plans: { icon: "map-outline", tint: colors.accentSoft, path: "/planner", name: "Plans" },
};

const FALLBACK: LifeScreenCard[] = ["health", "family", "learning", "work", "plans"].map((key) => ({ key, title: LOOKS[key].name }));

function AreaCard({ card, wide, index = 0 }: { card: LifeScreenCard; wide?: boolean; index?: number }) {
  const router = useRouter();
  const key = card.key === "people" ? "family" : card.key;
  const look = LOOKS[key] ?? LOOKS.plans;
  const path = LOOKS[key]?.path ?? routeFor(card.screen) ?? "/planner";
  return (
    <Card index={index} style={wide ? styles.wide : styles.half} onPress={() => router.push(path as any)} testID={`life-card-${key}`}>
      <View style={styles.top}>
        <View style={[styles.tile, { backgroundColor: look.tint }]}>
          <Ionicons name={look.icon} size={18} color={colors.onSurfaceSecondary} />
        </View>
        {card.status === "attention" ? <View style={styles.dot} testID={`life-card-${key}-attention`} /> : null}
      </View>
      <Text variant="heading" style={styles.cardTitle} numberOfLines={1}>{card.title || look.name}</Text>
      {card.line ? (
        <Text
          style={styles.line}
          color={card.status === "setup" ? colors.accent : colors.onSurfaceSecondary}
          numberOfLines={2}
          testID={`life-card-${key}-line`}
        >
          {card.line}
        </Text>
      ) : null}
    </Card>
  );
}

export default function LifeScreen() {
  const [cards, setCards] = useState<LifeScreenCard[] | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const load = useCallback(async () => {
    const [screen, learning, workWeek, purpose] = await Promise.all([
      api.getLifeScreen().catch(() => null),
      api.listLearning().catch(() => null),
      api.getWorkWeek().catch(() => null),
      api.purposeGroups().catch(() => null),
    ]);
    const list = screen ? (Array.isArray(screen) ? screen : (screen as any)?.areas ?? screen?.cards ?? []) : [];
    let next: LifeScreenCard[] = list.length ? list : FALLBACK;
    // Learning: "N min today" across active journeys.
    const journeys = Array.isArray(learning) ? learning : [];
    if (journeys.some(isActive)) {
      const mins = todayMinutes(journeys);
      next = next.map((c) => (c.key === "learning" ? { ...c, line: `${mins} min today`, status: "ok" } : c));
    }
    // Work: the week's summary.
    if (workWeek?.summary) next = next.map((c) => (c.key === "work" ? { ...c, line: workWeek.summary } : c));
    // Purpose: groups near you, or an invitation.
    const nearby = Array.isArray(purpose?.groups) ? purpose.groups.length : 0;
    const purposeLine = nearby ? `${nearby} group${nearby === 1 ? "" : "s"} near you` : "Find people doing good near you";
    next = next.some((c) => c.key === "purpose")
      ? next.map((c) => (c.key === "purpose" ? { ...c, line: purposeLine } : c))
      : [...next.filter((c) => c.key !== "plans"), { key: "purpose", title: "Purpose", line: purposeLine, status: "ok" }, ...next.filter((c) => c.key === "plans")];
    setCards(next);
  }, []);

  useFocusEffect(
    useCallback(() => {
      // The Life tab always opens Health on my own records.
      setHealthPerson(null);
      load();
    }, [load]),
  );

  const grid = (cards ?? []).filter((c) => c.key !== "plans");
  const plans = (cards ?? []).find((c) => c.key === "plans");

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        <View style={styles.header}>
          <Text variant="title" testID="life-title">
            Your life<Text variant="title" color={colors.accent}> ॥</Text>
          </Text>
          <HeaderAvatar />
        </View>
        {!cards ? <SkeletonScreen kind="grid" header={false} /> : (
          <View style={styles.grid}>
            {grid.map((c, i) => <AreaCard key={c.key} card={c} index={i} />)}
            {plans ? <AreaCard card={plans} wide index={grid.length} /> : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { paddingHorizontal: spacing.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.xl },
  cardTitle: { fontFamily: fonts.displayBold },
  line: { marginTop: spacing.sm },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
  half: { width: "46%", flexGrow: 1, minHeight: 170 },
  wide: { width: "100%" },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: spacing.md },
  tile: { width: 36, height: 36, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
