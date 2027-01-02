import { useCallback, useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { Alert, ScrollView, StyleSheet, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeRadius, financeSpace, financeType } from "@/src/lib/finance/theme";
import { dateLabel, formatMoney } from "@/src/lib/finance/format";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function ReviewsScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await api.getCommitmentsDueForReview()); } catch { /* ignore */ }
    setLoading(false);
  }, []);
  const refresh = useRefresh(load);

  useEffect(() => { load(); }, [load]);

  const keep = async (id: string) => {
    try { await api.reviewFinancialCommitment(id, { decision: "keep" }); load(); } catch (e: any) { Alert.alert("Error", e?.message || ""); }
  };

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Reviews" subtitle="Every 15 days · reserved commitments" />
      {loading ? <SkeletonScreen kind="list" header={false} /> : (
        <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={styles.scroll}>
          {rows.length === 0 ? (
            <FoldCard><Text style={styles.empty}>Nothing due right now.</Text></FoldCard>
          ) : (
            rows.map((c) => (
              <FoldCard key={c.id} style={styles.card}>
                <View style={styles.head}>
                  <Text style={styles.title} numberOfLines={2}>{c.title}</Text>
                  <FoldAmount currency={c.currency} value={formatMoney(c.amount)} size="md" />
                </View>
                <Text style={styles.meta}>Due {dateLabel(c.due_date)}</Text>
                <Text style={styles.body}>Is this financial commitment still expected to happen?</Text>
                <View style={styles.actions}>
                  <Tap style={styles.primary} onPress={() => keep(c.id)} testID={`rv-keep-${c.id}`}>
                    <Text style={styles.primaryText}>Keep active</Text>
                  </Tap>
                  <Tap style={styles.secondary} onPress={() => router.push(`/finance/commitments/${c.id}`)} testID={`rv-open-${c.id}`}>
                    <Text style={styles.secondaryText}>Complete / Cancel / Postpone</Text>
                  </Tap>
                </View>
              </FoldCard>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: financeSpace.xl, gap: financeSpace.md, paddingBottom: financeSpace.xxxl },
  empty: { ...typography.small, color: financeColors.inkMuted, padding: financeSpace.xl, textAlign: "center", fontStyle: "italic" },
  card: { padding: financeSpace.lg, gap: financeSpace.xs },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: financeSpace.md },
  title: { ...financeType.rowLabel, fontFamily: fonts.bodyBold, flex: 1 } as any,
  meta: { ...typography.small, color: financeColors.inkMuted, marginTop: 2 },
  body: { ...financeType.body, marginTop: financeSpace.sm } as any,
  actions: { flexDirection: "row", flexWrap: "wrap", gap: financeSpace.sm, marginTop: financeSpace.md },
  primary: { backgroundColor: financeColors.ink, paddingVertical: financeSpace.md, paddingHorizontal: financeSpace.lg, borderRadius: financeRadius.pill },
  primaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary,   letterSpacing: 0.4 },
  secondary: { paddingVertical: financeSpace.md, paddingHorizontal: financeSpace.lg, borderRadius: financeRadius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: financeColors.cardBorder },
  secondaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink,   letterSpacing: 0.3 },
});
