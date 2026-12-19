import { useCallback, useEffect, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api, ApiError, StatementDetail, StatementLine, StatementProblem } from "@/src/lib/api";
import FinanceHeader from "@/src/components/finance/FinanceHeader";
import { FoldCard, foldPageStyle } from "@/src/components/finance/foldUi";
import StatementStatusBadge, { periodLabel } from "@/src/components/finance/StatementStatusBadge";
import { financeColors, financeRadius, financeSpace } from "@/src/lib/finance/theme";
import { formatMoney } from "@/src/lib/finance/format";
import { confirmAction } from "@/src/lib/confirm";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

const lineNo = (l: StatementLine, i: number) => l.line ?? l.line_number ?? i + 1;
const problemLine = (p: StatementProblem) => p.line ?? p.line_number ?? null;
const problemText = (p: StatementProblem) => p.message ?? p.problem ?? p.reason ?? p.detail ?? "";
const amount = (v: StatementLine["debit"]) =>
  v === null || v === undefined || v === "" ? "" : formatMoney(String(v));

export default function StatementDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [doc, setDoc] = useState<StatementDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    try {
      setDoc(await api.getStatement(String(id)));
      setError("");
    } catch (e) {
      setError((e as ApiError).message);
    }
  }, [id]);

  useEffect(() => {
    (async () => { setLoading(true); await load(); setLoading(false); })();
  }, [load]);

  const download = async () => {
    if (!doc || downloading) return;
    setDownloading(true);
    setError("");
    try {
      await api.downloadStatementFile(doc.id, doc.filename);
    } catch (e) {
      setError((e as ApiError).message || "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const remove = async () => {
    if (!doc) return;
    const ok = await confirmAction("Delete statement?", `"${doc.filename}" and everything read from it will be permanently deleted.`, "Delete");
    if (!ok) return;
    setDeleting(true);
    setError("");
    try {
      await api.deleteStatement(doc.id);
      router.back();
    } catch (e) {
      setError((e as ApiError).message);
      setDeleting(false);
    }
  };

  const rawReasons = (doc?.verification as { reasons?: unknown } | null | undefined)?.reasons;
  const reasons = Array.isArray(rawReasons) ? rawReasons.filter((r): r is string => typeof r === "string" && r.trim() !== "") : [];
  const problems = doc?.verification?.problems ?? [];
  const flagged = new Set(problems.map(problemLine).filter((n): n is number => n !== null));
  const lines = doc?.lines ?? [];
  const q = query.trim().toLowerCase();
  const qDigits = q.replace(/[^\d.]/g, "");
  const matches = (l: StatementLine) => {
    if (!q) return true;
    if ((l.description || "").toLowerCase().includes(q)) return true;
    if (!qDigits) return false;
    return [l.debit, l.credit, l.balance].some((v) => {
      if (v === null || v === undefined || v === "") return false;
      const raw = String(v);
      return raw.includes(qDigits) || amount(v).replace(/[^\d.]/g, "").includes(qDigits);
    });
  };
  const visible = lines.map((l, i) => ({ l, i })).filter(({ l }) => matches(l));

  return (
    <SafeAreaView style={foldPageStyle} edges={["bottom"]}>
      <FinanceHeader title={doc?.filename || "Statement"} subtitle={doc ? [doc.metadata?.institution, periodLabel(doc.metadata)].filter(Boolean).join(" · ") : undefined} />
      {loading ? <SkeletonScreen kind="detail" header={false} /> : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {reasons.length > 0 ? (
            <FoldCard style={styles.reasons} testID="statement-reasons">
              {reasons.map((r, i) => (
                <Text key={i} style={styles.reasonText}>{r}</Text>
              ))}
            </FoldCard>
          ) : null}
          {doc ? (
            <View style={styles.statusRow}><StatementStatusBadge status={doc.status} /></View>
          ) : null}
          {error ? <Text style={styles.error} testID="statement-error">{error}</Text> : null}

          {problems.length > 0 ? (
            <FoldCard style={styles.problems} testID="statement-problems">
              <Text style={styles.problemsTitle}>Problems found</Text>
              {problems.map((p, i) => (
                <View key={i} style={styles.problemRow}>
                  <Text style={styles.problemLine}>{problemLine(p) !== null ? `Line ${problemLine(p)}` : "—"}</Text>
                  <Text style={styles.problemText}>{problemText(p)}</Text>
                </View>
              ))}
            </FoldCard>
          ) : null}

          {lines.length > 0 ? (
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search description or amount"
              placeholderTextColor={financeColors.inkFaint}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              testID="statement-search-input"
            />
          ) : null}

          {lines.length > 0 ? (
            <FoldCard style={styles.tableCard}>
              <ScrollView horizontal showsHorizontalScrollIndicator>
                <View>
                  <View style={[styles.tr, styles.th]}>
                    <Text style={[styles.cell, styles.cNo, styles.thText]}>#</Text>
                    <Text style={[styles.cell, styles.cDate, styles.thText]}>Date</Text>
                    <Text style={[styles.cell, styles.cDesc, styles.thText]}>Description</Text>
                    <Text style={[styles.cell, styles.cAmt, styles.thText]}>Debit</Text>
                    <Text style={[styles.cell, styles.cAmt, styles.thText]}>Credit</Text>
                    <Text style={[styles.cell, styles.cAmt, styles.thText]}>Balance</Text>
                  </View>
                  {visible.length === 0 ? (
                    <Text style={[styles.empty, { textAlign: "left" }]} testID="statement-search-empty">No lines match “{query.trim()}”.</Text>
                  ) : null}
                  {visible.map(({ l, i }) => {
                    const n = lineNo(l, i);
                    const bad = flagged.has(n);
                    return (
                      <View key={`${n}-${i}`} style={[styles.tr, bad && styles.trBad]} testID={`statement-line-${n}`}>
                        <Text style={[styles.cell, styles.cNo]}>{n}</Text>
                        <Text style={[styles.cell, styles.cDate]}>{l.date || ""}</Text>
                        <Text style={[styles.cell, styles.cDesc]} numberOfLines={2}>{l.description || ""}</Text>
                        <Text style={[styles.cell, styles.cAmt]}>{amount(l.debit)}</Text>
                        <Text style={[styles.cell, styles.cAmt]}>{amount(l.credit)}</Text>
                        <Text style={[styles.cell, styles.cAmt]}>{amount(l.balance)}</Text>
                      </View>
                    );
                  })}
                </View>
              </ScrollView>
            </FoldCard>
          ) : doc ? (
            <FoldCard><Text style={styles.empty}>No lines read yet.</Text></FoldCard>
          ) : null}

          {doc ? (
            <Tap style={styles.reviewBtn} onPress={() => router.push(`/finance/statements/${doc.id}/review`)} testID="statement-review-button">
              <Text style={styles.primaryText}>Review & confirm</Text>
            </Tap>
          ) : null}
          {doc ? (
            <View style={styles.actions}>
              <Tap style={[styles.primary, downloading && styles.disabled]} onPress={download} disabled={downloading} testID="statement-download-button">
                {downloading ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.primaryText}>Downloading…</Text></View> : <Text style={styles.primaryText}>Download PDF</Text>}
              </Tap>
              <Tap style={[styles.danger, deleting && styles.disabled]} onPress={remove} disabled={deleting} testID="statement-delete-button">
                {deleting ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={financeColors.negative} /><Text style={styles.dangerText}>Deleting…</Text></View> : <Text style={styles.dangerText}>Delete</Text>}
              </Tap>
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: financeSpace.xl, gap: financeSpace.md, paddingBottom: financeSpace.xxxl },
  statusRow: { flexDirection: "row" },
  error: { ...typography.small, color: financeColors.negative },
  empty: { ...typography.small, color: financeColors.inkMuted, padding: financeSpace.xl, textAlign: "center", fontStyle: "italic" },
  reasons: { padding: financeSpace.lg, gap: financeSpace.xs, backgroundColor: financeColors.pillWarnBg },
  reasonText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.pillWarnInk },
  problems: { padding: financeSpace.lg, gap: financeSpace.sm, backgroundColor: financeColors.pillWarnBg },
  problemsTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.pillWarnInk },
  problemRow: { flexDirection: "row", gap: financeSpace.md },
  problemLine: { ...typography.small, fontFamily: fonts.bodyBold, width: 64,   color: financeColors.pillWarnInk },
  problemText: { ...typography.small, flex: 1,  color: financeColors.ink },
  tableCard: { paddingVertical: financeSpace.sm },
  search: { ...typography.small, borderWidth: 1, borderColor: financeColors.cardBorder, borderRadius: financeRadius.pill, paddingHorizontal: financeSpace.lg, minHeight: 44,  color: financeColors.ink, backgroundColor: financeColors.card },
  tr: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: financeColors.divider, paddingVertical: financeSpace.sm },
  trBad: { backgroundColor: financeColors.pillWarnBg },
  th: { borderBottomColor: financeColors.cardBorder },
  thText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.inkMuted },
  cell: { ...typography.small, color: financeColors.ink, paddingHorizontal: financeSpace.sm },
  cNo: { width: 36, color: financeColors.inkMuted },
  cDate: { width: 92 },
  cDesc: { width: 200 },
  cAmt: { width: 96, textAlign: "right", fontVariant: ["tabular-nums"] },
  actions: { flexDirection: "row", gap: financeSpace.md, marginTop: financeSpace.md },
  reviewBtn: { backgroundColor: financeColors.ink, minHeight: 48, borderRadius: financeRadius.pill, alignItems: "center", justifyContent: "center", marginTop: financeSpace.md },
  primary: { flex: 1, backgroundColor: financeColors.ink, minHeight: 48, borderRadius: financeRadius.pill, alignItems: "center", justifyContent: "center" },
  primaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },
  danger: { flex: 1, minHeight: 48, borderRadius: financeRadius.pill, borderWidth: 1, borderColor: financeColors.negative, alignItems: "center", justifyContent: "center" },
  dangerText: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.negative },
  disabled: { opacity: 0.5 },
});
