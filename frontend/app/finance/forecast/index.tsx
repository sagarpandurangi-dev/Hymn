import { useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, FoldRow, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeSpace, financeType } from "@/src/lib/finance/theme";
import { formatMoney, monthLabel } from "@/src/lib/finance/format";
import { typography } from "@/src/lib/theme";

export default function ForecastFull() {
  const router = useRouter();
  const { currency } = useLocalSearchParams<{ currency: string }>();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => { setLoading(true); try { setData(await api.getFinanceForecast()); } catch { /* ignore */ } setLoading(false); })();
  }, []);

  const cur = data?.by_currency?.find((c: any) => c.currency === currency);
  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Twelve-month forecast" subtitle={`${currency} · confidence ${cur?.confidence || "–"}`} />
      {loading ? <SkeletonScreen kind="cards" header={false} /> : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.formula}>Projected liquid = opening liquid + income − outflows − reservations (per month, running).</Text>
          {typeof cur?.basis === "string" && cur.basis.trim() ? (
            <Text style={styles.basis} testID="forecast-basis">{cur.basis}</Text>
          ) : null}
          {(cur?.months || []).length === 0 ? (
            <FoldCard><View style={{ padding: financeSpace.lg }}><Text style={styles.empty}>No forecast data yet.</Text></View></FoldCard>
          ) : (
            <FoldCard>
              {(cur?.months || []).map((m: any, idx: number) => (
                <FoldRow
                  key={m.month}
                  first={idx === 0}
                  label={monthLabel(m.month)}
                  // Not clamped: the maybe note sits at the end and was cut off at 2 lines.
                  meta={<Text style={financeType.rowMeta} testID={`forecast-row-meta-${m.month}`}>{`Income ${formatMoney(m.recurring_income)} · outflow ${formatMoney(m.recurring_outflows)}${m.usual_spending != null ? ` · everyday spending ${formatMoney(String(m.usual_spending))}` : ""} · reserved ${formatMoney(m.reserved_commitments_amount)}${Number(m.maybe_income || 0) !== 0 || Number(m.maybe_spending || 0) !== 0 ? ` · maybe +${formatMoney(String(m.maybe_income || 0))} / −${formatMoney(String(m.maybe_spending || 0))}` : ""}`}</Text>}
                  right={<FoldAmount currency={currency} value={formatMoney(m.projected_liquid_end_of_month)} tone={m.shortfall ? "negative" : "ink"} />}
                  onPress={() => router.push(`/finance/forecast-month?currency=${currency}&month=${m.month}`)}
                  chevron
                  testID={`forecast-row-${m.month}`}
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
  formula: { ...typography.small, color: financeColors.inkMuted, fontStyle: "italic", letterSpacing: 0.3, marginBottom: 4 },
  basis: { ...typography.small, color: financeColors.inkMuted,  marginBottom: 4 },
  empty: { ...typography.small, color: financeColors.inkMuted, textAlign: "center", fontStyle: "italic" },
});
