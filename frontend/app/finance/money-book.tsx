import { useCallback, useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { formatMoney as fmtMoney } from "@/src/lib/format";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { api, ApiError, LedgerConversionPreview } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, FoldRow, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeRadius, financeSpace } from "@/src/lib/finance/theme";
import { formatMoney } from "@/src/lib/finance/format";
import { confirmAction } from "@/src/lib/confirm";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function MoneyBookScreen() {
  const [preview, setPreview] = useState<LedgerConversionPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    try {
      setPreview(await api.getLedgerConversionPreview());
      setError("");
    } catch (e) {
      setError((e as ApiError).message);
    }
  }, []);

  useEffect(() => {
    (async () => { setLoading(true); await load(); setLoading(false); })();
  }, [load]);

  const canApprove = !!preview?.verification?.balances_match && !!preview?.verification?.spending_matches && !!preview?.fingerprint;

  const approve = async () => {
    if (!preview?.fingerprint || !canApprove || applying) return;
    const ok = await confirmAction(
      "Set up money book?",
      "Hymn will create your money book from the figures shown here.",
      "Approve",
    );
    if (!ok) return;
    setApplying(true);
    setError("");
    try {
      const res = await api.applyLedgerConversion(preview.fingerprint);
      const n = res?.entries_created ?? res?.created ?? (Array.isArray(res?.entries) ? res.entries.length : 0);
      setDone(`Done: ${n} entries created`);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setApplying(false);
    }
  };

  const summary = preview?.summary ?? [];
  const accounts = preview?.accounts ?? [];

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Money book" subtitle="Check, then approve" />
      {loading ? <SkeletonScreen kind="list" header={false} /> : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        >
          {error ? <Text style={styles.error} testID="money-book-error">{error}</Text> : null}

          {preview?.already_converted ? (
            <FoldCard><Text style={styles.setUp} testID="money-book-set-up">Your money book is set up.</Text></FoldCard>
          ) : preview ? (
            <>
              {summary.length > 0 ? (
                <FoldCard style={styles.summary} testID="money-book-summary">
                  {summary.map((line, i) => {
                    const t = line.trim();
                    const tone = t.startsWith("✓") ? styles.ok : t.startsWith("✗") ? styles.bad : null;
                    return <Text key={i} style={[styles.summaryLine, tone]}>{line}</Text>;
                  })}
                </FoldCard>
              ) : null}

              {accounts.length > 0 ? (
                <FoldCard testID="money-book-accounts">
                  {accounts.map((a, i) => (
                    <View key={a.id ?? `${a.name}-${i}`}>
                      <FoldRow
                        first={i === 0}
                        label={a.name}
                        meta={`Opening ${fmtMoney(String(a.opening_balance), a.currency)}`}
                        right={<FoldAmount currency={a.currency} value={formatMoney(String(a.ledger_balance_today))} />}
                      />
                    </View>
                  ))}
                </FoldCard>
              ) : null}

              {done ? (
                <Text style={[styles.summaryLine, styles.ok]} testID="money-book-done">{done}</Text>
              ) : (
                <Tap
                  style={[styles.primary, (!canApprove || applying) && styles.disabled]}
                  onPress={approve}
                  disabled={!canApprove || applying}
                  testID="money-book-approve-button"
                >
                  {applying ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.primaryText}>Approving…</Text></View> : <Text style={styles.primaryText}>Approve and set up money book</Text>}
                </Tap>
              )}
            </>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: financeSpace.xl, gap: financeSpace.md, paddingBottom: financeSpace.xxxl },
  error: { ...typography.small, color: financeColors.negative },
  setUp: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink, padding: financeSpace.xl, textAlign: "center" },
  summary: { padding: financeSpace.lg, gap: financeSpace.xs },
  summaryLine: { ...typography.small, color: financeColors.ink },
  ok: { color: financeColors.positive, fontWeight: "600" },
  bad: { color: financeColors.negative, fontWeight: "600" },
  primary: { backgroundColor: financeColors.ink, minHeight: 48, borderRadius: financeRadius.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: financeSpace.lg, marginTop: financeSpace.md },
  primaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },
  disabled: { opacity: 0.5 },
});
