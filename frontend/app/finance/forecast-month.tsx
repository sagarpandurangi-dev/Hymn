import { useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldAmount, FoldCard, FoldHero, FoldPill, FoldRow, FoldSectionHeader, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeSpace } from "@/src/lib/finance/theme";
import { formatMoney, monthLabel } from "@/src/lib/finance/format";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function ForecastMonth() {
  const router = useRouter();
  const { currency, month } = useLocalSearchParams<{ currency: string; month: string }>();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => { setLoading(true); try { setData(await api.getFinanceForecast()); } catch { /* ignore */ } setLoading(false); })();
  }, []);

  const cur = data?.by_currency?.find((c: any) => c.currency === currency);
  const m = cur?.months?.find((x: any) => x.month === month);
  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title={monthLabel(month || "")} subtitle={`${currency} · forecast detail`} />
      {loading ? <SkeletonScreen kind="cards" header={false} /> : (
        <ScrollView contentContainerStyle={styles.scroll}>
          <FoldHero currency={currency} amount={formatMoney(m?.projected_liquid_end_of_month || "0")} size="xl" caption="Projected liquid end of month" />
          {m?.shortfall ? <FoldPill label="Shortfall" tone="err" /> : null}
          {typeof cur?.basis === "string" && cur.basis.trim() ? (
            <Text style={styles.basis} testID="forecast-month-basis">{cur.basis}</Text>
          ) : null}

          <FoldSectionHeader label="Assumptions" />
          <FoldCard>
            {[
              ["Recurring income", m?.recurring_income],
              ["Recurring outflows", m?.recurring_outflows],
              ["Everyday spending", m?.usual_spending],
              ["Reserved commitments", m?.reserved_commitments_amount],
              ["Projected net worth EoM", m?.projected_net_worth_end_of_month],
            ].map(([label, val], idx) => (
              <FoldRow
                key={String(label)}
                first={idx === 0}
                label={String(label)}
                right={<FoldAmount currency={currency} value={formatMoney(String(val || "0"))} />}
              />
            ))}
            {[
              ["Maybe income", m?.maybe_income],
              ["Maybe spending", m?.maybe_spending],
            ]
              .filter(([, val]) => Number(val || 0) !== 0)
              .map(([label, val]) => (
                <FoldRow
                  key={String(label)}
                  label={<Text style={styles.maybe}>{String(label)}</Text>}
                  meta="Maybe"
                  right={<Text style={styles.maybe}>{currency} {formatMoney(String(val))}</Text>}
                  testID={`forecast-month-${String(label).toLowerCase().replace(" ", "-")}`}
                />
              ))}
          </FoldCard>

          <FoldSectionHeader label="Contributing commitments" />
          {(m?.reserved_commitment_ids || []).length === 0 ? (
            <FoldCard><Text style={styles.empty}>No reserved commitments this month.</Text></FoldCard>
          ) : (
            <FoldCard>
              {(m?.reserved_commitment_ids || []).map((id: string, idx: number) => (
                <Tap
                  key={id}
                  style={[styles.linkRow, idx > 0 && styles.rowDivider]}
                  onPress={() => router.push(`/finance/commitments/${id}`)}
                  testID={`fm-commit-${id}`}
                >
                  <Text style={styles.linkText}>Open commitment</Text>
                </Tap>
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
  linkRow: { padding: financeSpace.lg, backgroundColor: colors.onBrandPrimary },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: financeColors.divider },
  linkText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.accent },
  empty: { ...typography.small, color: financeColors.inkMuted, padding: financeSpace.lg, fontStyle: "italic", textAlign: "center" },
  basis: { ...typography.small, color: financeColors.inkMuted },
  maybe: { ...typography.small, color: financeColors.inkMuted },
});
