import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import PlanCard from "@/src/components/planner/PlanCard";
import WhatAndWhere from "@/src/components/planner/WhatAndWhere";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

const confirmDrop = (ok: () => void) => {
  if (Platform.OS === "web") { if (window.confirm("Drop this plan?")) ok(); return; }
  Alert.alert("Drop this plan?", "It will be removed from your plans.", [{ text: "Cancel", style: "cancel" }, { text: "Drop", style: "destructive", onPress: ok }]);
};

export default function PlanDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [plan, setPlan] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    api.getLifePlan(String(id)).then(setPlan).catch((e: ApiError) => setError(e.message || "Couldn't load this plan."));
  }, [id]));

  const drop = () => confirmDrop(async () => {
    setBusy(true);
    setError("");
    try {
      await api.deleteLifePlan(String(id));
      if (router.canGoBack()) router.back();
      else router.replace("/planner/plans" as any);
    } catch (e) {
      setError((e as ApiError).message || "Couldn't drop this plan.");
      setBusy(false);
    }
  });

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="plan-detail-screen">
      <View style={styles.header}>
        <Tap onPress={() => (router.canGoBack() ? router.back() : router.replace("/planner/plans" as any))} hitSlop={12} style={styles.iconBtn} testID="plan-detail-back">
          <Ionicons name="chevron-back" size={24} color={colors.onSurface} />
        </Tap>
        <Text style={styles.title}>Plan</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        {!plan ? (error ? <Text style={styles.error}>{error}</Text> : <SkeletonScreen kind="detail" header={false} />) : (
          <>
            <PlanCard plan={plan} onChanged={setPlan} />
            <WhatAndWhere plan={plan} onChanged={setPlan} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Tap style={[styles.drop, busy && { opacity: 0.5 }]} onPress={drop} disabled={busy} testID="plan-drop">
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.error} /><Text style={styles.dropText}>Dropping…</Text></View> : <Text style={styles.dropText}>Drop this plan</Text>}
            </Tap>
          </>
        )}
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
  drop: { minHeight: 48, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.error, alignItems: "center", justifyContent: "center" },
  dropText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.error },
  error: { ...typography.small, color: colors.error },
});
