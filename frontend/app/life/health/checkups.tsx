import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ActivityIndicator, Modal, ScrollView, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import DraftNote from "@/src/components/DraftNote";
import DateTimeField from "@/src/components/DateTimeField";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { todayIso } from "@/src/lib/habits";
import { colors, radius, spacing, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

const ORDER = ["overdue", "never", "due_soon", "ok"];
const STATUS: Record<string, { label: string; color: string }> = {
  overdue: { label: "Overdue", color: colors.warning },
  never: { label: "Not done yet", color: colors.onSurfaceSecondary },
  due_soon: { label: "Due soon", color: colors.brandPrimary },
  ok: { label: "Up to date", color: colors.success },
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const niceDay = (iso?: string | null) => {
  if (!iso) return "";
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : String(iso);
};

export default function CheckupsScreen() {
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [doneFor, setDoneFor] = useState<any>(null);
  const [date, setDate] = useState(todayIso());
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.getCheckups());
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Couldn't load your check-ups.");
    }
  }, []);
  const refresh = useRefresh(load);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const markDone = async () => {
    setBusy(true);
    try {
      await api.markCheckupDone(doneFor.key, date);
      setDoneFor(null);
      await load();
    } catch (e) {
      setError((e as ApiError).message || "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const checks: any[] = [...(data?.checks ?? [])].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const missing: string[] = data?.missing_profile ?? [];

  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]} testID="checkups-screen">
      <HealthHeader title="Check-ups" testID="checkups" />
      <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={hs.scroll}>
        {!data ? (error ? <Text style={hs.error}>{error}</Text> : <SkeletonScreen kind="list" header={false} />) : (
          <>
            {data.rules_reviewed === false ? <DraftNote /> : null}
            {error ? <Text style={hs.error}>{error}</Text> : null}
            {missing.length > 0 ? (
              <Tap style={[hs.card, { flexDirection: "row", alignItems: "center", gap: spacing.sm }]} onPress={() => router.push("/life/health/settings" as any)} testID="checkups-missing-profile">
                <Text style={[hs.body, { flex: 1, color: colors.onSurface }]}>Add your date of birth and sex for a better list.</Text>
                <Text style={[hs.body, { color: colors.brandPrimary, fontWeight: "700" }]}>Add</Text>
              </Tap>
            ) : null}
            {checks.map((c) => {
              const st = STATUS[c.status] ?? STATUS.never;
              return (
                <View key={c.key} style={hs.card} testID={`checkup-${c.key}`}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap" }}>
                    <Text style={[hs.h, { ...typography.body, flex: 1 }]}>{c.label}</Text>
                    <Text style={{ ...typography.small, fontFamily: fonts.bodyBold, color: st.color }} testID={`checkup-status-${c.key}`}>{st.label}</Text>
                  </View>
                  {c.ask_doctor ? (
                    <View style={{ alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.surfaceTertiary }}>
                      <Text style={{ ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface }}>Ask your doctor</Text>
                    </View>
                  ) : null}
                  {c.why ? <Text style={hs.body}>{c.why}</Text> : null}
                  <Text style={hs.muted}>
                    {[c.last_done ? `Last done ${niceDay(c.last_done)}` : "Not recorded yet", c.next_due ? `Next due ${niceDay(c.next_due)}` : ""].filter(Boolean).join(" · ")}
                  </Text>
                  <Tap style={[hs.chip, { alignSelf: "flex-start", minHeight: 36 }]} onPress={() => { setDate(todayIso()); setDoneFor(c); }} testID={`checkup-done-${c.key}`}>
                    <Text style={hs.chipText}>Done</Text>
                  </Tap>
                </View>
              );
            })}
            {data.note ? <Text style={hs.muted}>{data.note}</Text> : null}
          </>
        )}
      </ScrollView>

      <Modal visible={!!doneFor} transparent animationType="slide" onRequestClose={() => setDoneFor(null)}>
        <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.35)" }}>
          <Tap style={{ flex: 1 }} onPress={() => setDoneFor(null)} />
          <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.xl, gap: spacing.md }} testID="checkup-done-sheet">
            <Text style={hs.h}>When was your {String(doneFor?.label ?? "").toLowerCase()}?</Text>
            <DateTimeField mode="date" value={date} onChange={setDate} testID="checkup-done-date" />
            <Tap style={[hs.primary, busy && { opacity: 0.5 }]} onPress={markDone} disabled={busy || !date} testID="checkup-done-save">
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={hs.primaryText}>Saving…</Text></View> : <Text style={hs.primaryText}>Save</Text>}
            </Tap>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
