import { useCallback, useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { Alert, ScrollView, StyleSheet, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeRadius, financeSpace, financeType } from "@/src/lib/finance/theme";
import { dateLabel, formatMoney } from "@/src/lib/finance/format";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function ReconciliationScreen() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setItems(await api.reconciliationSuggestions()); } catch { /* ignore */ }
    setLoading(false);
  }, []);
  const refresh = useRefresh(load);

  useEffect(() => { load(); }, [load]);

  const confirm = async (eventId: string, commitmentId: string) => {
    setBusy(true); try { await api.reconcileConfirm(eventId, { commitment_id: commitmentId }); await load(); } catch (e: any) { Alert.alert("Error", e?.message || ""); } finally { setBusy(false); }
  };
  const reject = async (eventId: string) => {
    setBusy(true); try { await api.reconcileReject(eventId); await load(); } catch (e: any) { Alert.alert("Error", e?.message || ""); } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Reconciliation" subtitle="Match confirmed events to commitments" />
      {loading ? <SkeletonScreen kind="list" header={false} /> : (
        <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={styles.scroll}>
          {items.length === 0 ? (
            <FoldCard><Text style={styles.empty}>Nothing to reconcile right now.</Text></FoldCard>
          ) : (
            items.map((it) => (
              <FoldCard key={it.event.id} style={styles.card}>
                <View style={styles.head}>
                  <Text style={styles.title} numberOfLines={2}>{it.event.description || "(no description)"}</Text>
                  <FoldAmount currency={it.event.currency} value={formatMoney(it.event.amount)} size="md" />
                </View>
                <Text style={styles.meta}>{dateLabel(it.event.event_date)} · {it.event.source}</Text>

                {it.single_strong_match ? (
                  <>
                    <Text style={styles.body}>Possible match with “{it.single_strong_match.commitment.title}”.</Text>
                    <Text style={styles.hint}>Confirming completes the commitment, records the actual amount, releases unused reservation and recalculates forecasts.</Text>
                    <View style={styles.actions}>
                      <Tap style={styles.primary} disabled={busy} onPress={() => confirm(it.event.id, it.single_strong_match.commitment.id)} testID={`recon-confirm-${it.event.id}`}>
                        <Text style={styles.primaryText}>Confirm match</Text>
                      </Tap>
                      <Tap style={styles.secondary} disabled={busy} onPress={() => reject(it.event.id)} testID={`recon-reject-${it.event.id}`}>
                        <Text style={styles.secondaryText}>Reject</Text>
                      </Tap>
                    </View>
                  </>
                ) : it.matches.length > 0 ? (
                  <>
                    <Text style={styles.body}>Multiple possible matches. Select one, or reject.</Text>
                    <View style={styles.matchList}>
                      {it.matches.map((m: any, idx: number) => (
                        <Tap
                          key={m.commitment.id}
                          style={[styles.matchRow, idx > 0 && styles.rowDivider]}
                          disabled={busy}
                          onPress={() => confirm(it.event.id, m.commitment.id)}
                          testID={`recon-pick-${it.event.id}-${m.commitment.id}`}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.mTitle}>{m.commitment.title}</Text>
                            <Text style={styles.mMeta}>Due {dateLabel(m.commitment.due_date)} · {m.commitment.priority} · score {m.score}</Text>
                          </View>
                          <FoldAmount currency={m.commitment.currency} value={formatMoney(m.commitment.amount)} />
                        </Tap>
                      ))}
                    </View>
                    <Tap style={styles.secondary} disabled={busy} onPress={() => reject(it.event.id)} testID={`recon-none-${it.event.id}`}>
                      <Text style={styles.secondaryText}>None of these</Text>
                    </Tap>
                  </>
                ) : (
                  <>
                    <Text style={styles.body}>No suitable match. Treat as unplanned?</Text>
                    <Tap style={styles.secondary} disabled={busy} onPress={() => reject(it.event.id)} testID={`recon-unplanned-${it.event.id}`}>
                      <Text style={styles.secondaryText}>Yes, unplanned</Text>
                    </Tap>
                  </>
                )}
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
  card: { padding: financeSpace.lg, gap: 4 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: financeSpace.md },
  title: { ...financeType.rowLabel, fontFamily: fonts.bodyBold, flex: 1 } as any,
  meta: { ...typography.small, color: financeColors.inkMuted },
  body: { ...financeType.body, marginTop: financeSpace.sm } as any,
  hint: { ...typography.small, color: financeColors.inkMuted,  marginTop: 2 },
  actions: { flexDirection: "row", gap: financeSpace.sm, marginTop: financeSpace.md },
  primary: { flex: 1, backgroundColor: financeColors.ink, paddingVertical: financeSpace.md, borderRadius: financeRadius.pill, alignItems: "center" },
  primaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary,   letterSpacing: 0.4 },
  secondary: { flex: 1, paddingVertical: financeSpace.md, borderRadius: financeRadius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: financeColors.cardBorder, alignItems: "center", marginTop: financeSpace.sm },
  secondaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink,   letterSpacing: 0.3 },
  matchList: { marginTop: financeSpace.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: financeColors.cardBorder, borderRadius: financeRadius.sm, overflow: "hidden" },
  matchRow: { flexDirection: "row", alignItems: "center", gap: financeSpace.md, padding: financeSpace.md, backgroundColor: colors.onBrandPrimary },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: financeColors.divider },
  mTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink },
  mMeta: { ...typography.small, color: financeColors.inkMuted, marginTop: 2 },
});
