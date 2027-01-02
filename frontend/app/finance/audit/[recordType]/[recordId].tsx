import { useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { api } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldCard, foldPageStyle } from "@/src/components/finance/foldUi";
import { financeColors, financeSpace } from "@/src/lib/finance/theme";
import { typography, fonts } from "@/src/lib/theme";

export default function AuditTrail() {
  const { recordType, recordId } = useLocalSearchParams<{ recordType: string; recordId: string }>();
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const t = await api.getFinancialAudit(recordType, recordId);
        setRows(t?.entries || []);
      } catch { /* ignore */ }
      setLoading(false);
    })();
  }, [recordType, recordId]);

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title="Audit trail" subtitle={`${recordType} · ${recordId?.slice(0, 8) || ""}…`} />
      {loading ? <SkeletonScreen kind="detail" header={false} /> : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {rows.length === 0 ? (
            <FoldCard><Text style={styles.empty}>No history recorded for this record.</Text></FoldCard>
          ) : (
            rows.map((e, idx) => (
              <FoldCard key={e.id} style={styles.card}>
                <View style={styles.head}>
                  <Text style={styles.action}>{e.action}</Text>
                  <Text style={styles.source}>{e.source}</Text>
                </View>
                <Text style={styles.time}>{e.timestamp?.replace("T", " ").slice(0, 19)} UTC</Text>
                {e.previous_value ? <Text style={styles.prev}>Before · {JSON.stringify(e.previous_value)}</Text> : null}
                {e.new_value ? <Text style={styles.next}>After · {JSON.stringify(e.new_value)}</Text> : null}
                {(e.related_checkin_id || e.related_task_id || e.related_event_id) ? (
                  <Text style={styles.related}>
                    {e.related_checkin_id ? `checkin ${e.related_checkin_id.slice(0, 8)}… ` : ""}
                    {e.related_task_id ? `task ${e.related_task_id.slice(0, 8)}… ` : ""}
                    {e.related_event_id ? `event ${e.related_event_id.slice(0, 8)}… ` : ""}
                  </Text>
                ) : null}
              </FoldCard>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: financeSpace.xl, gap: financeSpace.sm, paddingBottom: financeSpace.xxxl },
  empty: { ...typography.small, color: financeColors.inkMuted, padding: financeSpace.xl, textAlign: "center", fontStyle: "italic" },
  card: { padding: financeSpace.md, gap: 4 },
  head: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  action: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.ink },
  source: { ...typography.label, color: financeColors.inkMuted, letterSpacing: 0.6 },
  time: { ...typography.small, color: financeColors.inkMuted, letterSpacing: 0.3 },
  prev: { ...typography.small, color: financeColors.inkMuted, marginTop: 4, fontFamily: "monospace" },
  next: { ...typography.small, color: financeColors.ink, fontFamily: "monospace" },
  related: { ...typography.small, color: financeColors.accent, marginTop: 4, letterSpacing: 0.3 },
});
