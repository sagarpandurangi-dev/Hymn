import { useCallback, useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { statusWords } from "@/src/lib/format";
import { ScrollView, StyleSheet, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useLocalSearchParams } from "expo-router";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, FoldRow, FoldSectionHeader, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeRadius, financeSpace, financeType } from "@/src/lib/finance/theme";
import { dateLabel, formatMoney } from "@/src/lib/finance/format";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function EventsList() {
  const router = useRouter();
  const { lifecycle_status } = useLocalSearchParams<{ lifecycle_status?: string }>();
  const [rows, setRows] = useState<any[]>([]);
  const [dedupe, setDedupe] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ev, dc] = await Promise.all([
        api.listFinancialEvents({ limit: 100, lifecycle_status: lifecycle_status || undefined }),
        api.listDedupeCandidates().catch(() => []),
      ]);
      setRows(ev);
      setDedupe(dc || []);
    } catch { /* ignore */ }
    setLoading(false);
  }, [lifecycle_status]);
  const refresh = useRefresh(load);

  useEffect(() => { load(); }, [load]);

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Actual events" subtitle={`${rows.length} recorded`} />
      {loading ? <SkeletonScreen kind="list" header={false} /> : (
        <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={styles.scroll}>
          {dedupe.length > 0 && (
            <View>
              <FoldSectionHeader label={`${dedupe.length} possible duplicate${dedupe.length === 1 ? "" : "s"}`} hint="Review before they count twice" />
              <FoldCard>
                {dedupe.map((d, idx) => (
                  <View key={d.id} style={[styles.dedupeCard, idx > 0 && styles.rowDivider]}>
                    {d.event_a && d.event_b ? (
                      <>
                        <Text style={styles.dedupeRow}>A · {d.event_a.description || "(no description)"} · {d.event_a.currency} {formatMoney(d.event_a.amount)}</Text>
                        <Text style={styles.dedupeRow}>B · {d.event_b.description || "(no description)"} · {d.event_b.currency} {formatMoney(d.event_b.amount)}</Text>
                      </>
                    ) : null}
                    <View style={styles.dedupeActions}>
                      <Tap style={styles.smallBtn} onPress={async () => { await api.resolveDedupe(d.id, "same", d.event_a_id); load(); }} testID={`dedupe-same-${d.id}`}>
                        <Text style={styles.smallBtnText}>Same</Text>
                      </Tap>
                      <Tap style={styles.smallBtnGhost} onPress={async () => { await api.resolveDedupe(d.id, "different"); load(); }} testID={`dedupe-diff-${d.id}`}>
                        <Text style={styles.smallBtnGhostText}>Different</Text>
                      </Tap>
                    </View>
                  </View>
                ))}
              </FoldCard>
            </View>
          )}

          {rows.length === 0 ? (
            <FoldCard><Text style={styles.empty}>No events yet. Check-ins with money spent, imports and manual entries appear here.</Text></FoldCard>
          ) : (
            <FoldCard>
              {rows.map((e, idx) => (
                <FoldRow
                  key={e.id}
                  first={idx === 0}
                  onPress={() => router.push(`/finance/events/${e.id}`)}
                  testID={`ev-row-${e.id}`}
                  chevron
                  label={e.description || "(no description)"}
                  meta={`${dateLabel(e.event_date)} · ${statusWords(e.source)} · ${statusWords(e.confirmation_status)}`}
                  right={
                    <FoldAmount
                      currency={e.currency}
                      value={formatMoney(e.amount)}
                      sign={e.direction === "outflow" ? "-" : "+"}
                      tone={e.direction === "inflow" ? "positive" : "ink"}
                    />
                  }
                />
              ))}
            </FoldCard>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: financeSpace.xl, gap: financeSpace.md, paddingBottom: financeSpace.xxxl },
  empty: { ...typography.small, color: financeColors.inkMuted, padding: financeSpace.lg, textAlign: "center", fontStyle: "italic" },
  dedupeCard: { padding: financeSpace.lg, gap: 4 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: financeColors.divider },
  dedupeRow: { ...financeType.body, ...typography.small,  } as any,
  dedupeActions: { flexDirection: "row", gap: financeSpace.sm, marginTop: financeSpace.sm },
  smallBtn: { paddingHorizontal: financeSpace.md, paddingVertical: 6, borderRadius: financeRadius.pill, backgroundColor: financeColors.ink },
  smallBtnText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary,   letterSpacing: 0.4 },
  smallBtnGhost: { paddingHorizontal: financeSpace.md, paddingVertical: 6, borderRadius: financeRadius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: financeColors.cardBorder },
  smallBtnGhostText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink,   letterSpacing: 0.4 },
});
