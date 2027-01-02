import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { successHaptic } from "@/src/components/ui/haptics";
import { LinkButton, ls } from "@/src/components/learning/bits";
import { pickImage, pickPdf, type PickedFile } from "@/src/utils/upload";
import { formatDay, formatMoney } from "@/src/lib/format";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";

type Line = { name: string; kind: string; amount: string };
const toLines = (xs: any[] | undefined): Line[] =>
  (xs ?? []).map((x) => ({ name: x.name ?? x.label ?? "", kind: x.kind ?? x.type ?? "", amount: String(x.amount ?? "") }));
const fromLines = (xs: Line[]) => xs.filter((x) => x.name.trim() || x.amount.trim()).map((x) => ({ name: x.name.trim(), kind: x.kind.trim(), amount: Number(x.amount) || 0 }));

function Lines({ title, lines, setLines, testID }: { title: string; lines: Line[]; setLines: (l: Line[]) => void; testID: string }) {
  const set = (i: number, p: Partial<Line>) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  return (
    <View testID={testID}>
      <SectionLabel>{title}</SectionLabel>
      {lines.map((l, i) => (
        <View key={i} style={[ls.row, { paddingVertical: spacing.xs }]}>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <TextInput value={l.name} onChangeText={(v) => set(i, { name: v })} style={[ls.input, typography.small, { minHeight: 40 }]} placeholder="Name" placeholderTextColor={colors.onSurfaceTertiary} testID={`${testID}-name-${i}`} />
            <TextInput value={l.kind} onChangeText={(v) => set(i, { kind: v })} style={[ls.input, typography.small, { minHeight: 40 }]} placeholder="Kind" placeholderTextColor={colors.onSurfaceTertiary} testID={`${testID}-kind-${i}`} />
          </View>
          <TextInput value={l.amount} onChangeText={(v) => set(i, { amount: v })} keyboardType="numeric" style={[ls.input, typography.body, { width: 110, textAlign: "right" }]} testID={`${testID}-amount-${i}`} />
        </View>
      ))}
      <LinkButton label="Add a line" onPress={() => setLines([...lines, { name: "", kind: "", amount: "" }])} testID={`${testID}-add`} />
    </View>
  );
}

/** Payslips: read a PDF or photo, check it, save it to the money book. */
export default function Payslips() {
  const { role_id } = useLocalSearchParams<{ role_id?: string }>();
  const [list, setList] = useState<any[] | null>(null);
  const [premium, setPremium] = useState(false);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<PickedFile | null>(null);
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<any>(null);
  const [month, setMonth] = useState("");
  const [earnings, setEarnings] = useState<Line[]>([]);
  const [deductions, setDeductions] = useState<Line[]>([]);
  const [gross, setGross] = useState("");
  const [net, setNet] = useState("");
  const [pf, setPf] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api.listPayslips(); setList(Array.isArray(r) ? r : []); setError(""); }
    catch (e) {
      if ((e as ApiError).status === 403) setPremium(true);
      else setError((e as ApiError).message || "Couldn't load payslips.");
      setList([]);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doRead = async (f: PickedFile | null) => {
    if (!f) return;
    setFile(f); setReading(true); setError(""); setSaved(null); setSaveError("");
    try {
      const r = await api.readPayslip({ file_base64: f.base64, media_type: f.mediaType, ...(password ? { password } : {}) });
      setRead(r);
      setMonth(r.month ?? "");
      setEarnings(toLines(r.earnings));
      setDeductions(toLines(r.deductions));
      setGross(String(r.gross ?? ""));
      setNet(String(r.net ?? ""));
      setPf(String(r.employer_pf ?? ""));
    } catch (e) {
      if ((e as ApiError).status === 403) setPremium(true);
      else setError((e as ApiError).message || "Couldn't read that payslip.");
    } finally { setReading(false); }
  };

  const save = async () => {
    setSaving(true); setSaveError("");
    try {
      const res = await api.savePayslip({
        role_id, month, earnings: fromLines(earnings), deductions: fromLines(deductions),
        gross: Number(gross) || 0, net: Number(net) || 0, employer_pf: Number(pf) || 0,
        pf_account_id: read?.pf_account_id ?? null,
      });
      setSaved(res); setRead(null); setFile(null); successHaptic(); load();
    } catch (e) {
      const err = e as ApiError;
      setSaveError(err.status === 409 ? "That month is already saved" : err.message || "Couldn't save it.");
    } finally { setSaving(false); }
  };

  const problems: string[] = (read?.problems ?? []).map((p: any) => (typeof p === "string" ? p : p.message ?? p.text ?? JSON.stringify(p)));

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title="Payslips" testID="payslips" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {premium ? (
          <Card variant="highlight" testID="payslips-premium">
            <Text variant="heading">Premium feature</Text>
            <Text variant="small" color={colors.onSurfaceSecondary}>Reading payslips is part of Premium.</Text>
          </Card>
        ) : (
          <>
            {list === null ? <SkeletonScreen kind="list" rows={2} header={false} /> : null}
            {!read ? (
              <View style={{ gap: spacing.sm }}>
                <TextInput value={password} onChangeText={setPassword} placeholder="PDF password (if it has one)" placeholderTextColor={colors.onSurfaceTertiary} secureTextEntry style={[ls.input, typography.body]} testID="payslip-password" />
                <View style={ls.row}>
                  <Button title="Upload PDF" loadingTitle="Reading…" loading={reading && file?.mediaType === "application/pdf"} disabled={reading} onPress={async () => doRead(await pickPdf())} style={{ flex: 1 }} testID="payslip-pdf" />
                  <Button title="Photo" variant="secondary" loadingTitle="Reading…" loading={reading && file?.mediaType !== "application/pdf"} disabled={reading} onPress={async () => doRead(await pickImage())} style={{ flex: 1 }} testID="payslip-photo" />
                </View>
                <Shake error={error} testID="payslip-error" />
              </View>
            ) : (
              <View testID="payslip-review">
                {problems.length ? (
                  <Card variant="highlight" testID="payslip-problems">
                    {problems.map((p, i) => <Text key={i} variant="small" color={colors.onBrandTertiary}>{p}</Text>)}
                  </Card>
                ) : null}
                <SectionLabel>Month</SectionLabel>
                <TextInput value={month} onChangeText={setMonth} placeholder="YYYY-MM" placeholderTextColor={colors.onSurfaceTertiary} style={[ls.input, typography.body]} testID="payslip-month" />
                <Lines title="Earnings" lines={earnings} setLines={setEarnings} testID="payslip-earnings" />
                <Lines title="Deductions" lines={deductions} setLines={setDeductions} testID="payslip-deductions" />
                <SectionLabel>Totals</SectionLabel>
                {[["Gross", gross, setGross, "gross"], ["Net", net, setNet, "net"], ["Employer PF", pf, setPf, "pf"]].map(([label, v, set, k]: any) => (
                  <View key={k} style={[ls.row, { paddingVertical: spacing.xs }]}>
                    <Text style={{ flex: 1 }}>{label}</Text>
                    <TextInput value={v} onChangeText={set} keyboardType="numeric" style={[ls.input, typography.body, { width: 130, textAlign: "right" }]} testID={`payslip-${k}`} />
                  </View>
                ))}
                {read?.pf_account_id ? <Text variant="small" color={colors.onSurfaceSecondary}>PF goes to your EPF account.</Text> : null}
                <Shake error={saveError} testID="payslip-save-error" />
                <Button title="Save" loadingTitle="Saving…" loading={saving} onPress={save} style={{ marginTop: spacing.md }} testID="payslip-save" />
                <LinkButton label="Start over" color={colors.onSurfaceSecondary} onPress={() => { setRead(null); setFile(null); }} testID="payslip-reset" />
              </View>
            )}
            {saved ? (
              <Card variant="good" testID="payslip-saved">
                <Text style={{ fontFamily: fonts.bodyBold }}>Saved.</Text>
                <Text variant="small" color={colors.onSurfaceSecondary}>
                  {saved.recorded_in_money_book ? "Recorded in your money book." : "Not added to your money book."}
                </Text>
              </Card>
            ) : null}
            {list && list.length > 0 ? (
              <View testID="payslip-list">
                <SectionLabel>Saved payslips</SectionLabel>
                {list.map((p, i) => (
                  <ListRow key={p.id ?? i} index={i} title={p.month ? formatDay(`${p.month}-01`).replace(/^1 /, "") : "Payslip"} subtitle={`Gross ${formatMoney(p.gross)}`} value={formatMoney(p.net)} last={i === list.length - 1} />
                ))}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
