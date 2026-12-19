import { useCallback, useState } from "react";
import { Alert, Platform, RefreshControl, ScrollView, Share, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import Switch from "@/src/components/ui/Switch";
import { successHaptic } from "@/src/components/ui/haptics";
import DateTimeField from "@/src/components/DateTimeField";
import { Chip, Chips, LinkButton, ls } from "@/src/components/learning/bits";
import { todayIso } from "@/src/lib/learning";
import { days, hasLeave, hrs, loadSaved, roleName, roleTypeLabel, saveSaved } from "@/src/lib/work";
import { formatDay } from "@/src/lib/format";
import { showToast } from "@/src/lib/toast";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";

const confirmThen = (title: string, msg: string, ok: string, run: () => void) => {
  if (Platform.OS === "web") { if (window.confirm(`${title}\n${msg}`)) run(); return; }
  Alert.alert(title, msg, [{ text: "Keep", style: "cancel" }, { text: ok, style: "destructive", onPress: run }]);
};

/** Leave balances, booking and cancelling. */
function LeaveSection({ role, onChanged }: { role: any; onChanged: () => void }) {
  const balances: any[] = role.leave ?? [];
  const [type, setType] = useState<string>(balances[0]?.type ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [half, setHalf] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);
  const [booked, setBooked] = useState<any[]>([]);

  useFocusEffect(useCallback(() => { loadSaved("leave", role.id).then(setBooked); }, [role.id]));

  const book = async () => {
    if (!type || !from) { setError("Pick the leave type and the first day."); return; }
    setBusy(true); setError(""); setResult(null);
    try {
      const res = await api.bookLeave({ role_id: role.id, type, from, to: to || from, half_day: half, reason: reason.trim() });
      setResult(res);
      const next = [res, ...booked];
      setBooked(next);
      saveSaved("leave", role.id, next);
      successHaptic();
      setFrom(""); setTo(""); setHalf(false); setReason("");
      onChanged();
    } catch (e) { setError((e as ApiError).message || "Couldn't book that."); }
    finally { setBusy(false); }
  };

  const cancel = (b: any) => confirmThen("Cancel this leave?", `${formatDay(b.from)}${b.to && b.to !== b.from ? ` – ${formatDay(b.to)}` : ""}`, "Cancel leave", async () => {
    try {
      await api.cancelLeave(b.id);
      const next = booked.filter((x) => x.id !== b.id);
      setBooked(next);
      saveSaved("leave", role.id, next);
      showToast("Leave cancelled.");
      onChanged();
    } catch (e) { showToast((e as ApiError).message || "Couldn't cancel it."); }
  });

  return (
    <View testID="work-leave">
      <SectionLabel>Leave</SectionLabel>
      {balances.length === 0 ? <Text color={colors.onSurfaceSecondary}>Add your leave types in Edit to see what&apos;s left.</Text> : null}
      {balances.map((b, i) => {
        const limit = Number(b.carry_forward_limit);
        const expiring = Number(b.expiring ?? b.expiring_days ?? (Number.isFinite(limit) && b.carry_forward_limit != null ? Math.max(0, Number(b.left) - limit) : 0));
        return (
          <ListRow
            key={b.type}
            index={i}
            title={b.label ?? b.type}
            subtitle={[`Taken ${days(b.taken)}`, Number(b.planned) ? `planned ${days(b.planned)}` : "", expiring > 0 && b.year_ends ? `${days(expiring)} expire on ${formatDay(b.year_ends)}` : ""].filter(Boolean).join(" · ")}
            value={`${days(b.left)} left`}
            last={i === balances.length - 1}
            testID={`work-leave-balance-${b.type}`}
          />
        );
      })}
      {balances.length > 0 ? (
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <Chips>{balances.map((b) => <Chip key={b.type} label={b.label ?? b.type} on={type === b.type} onPress={() => setType(b.type)} testID={`work-leave-type-${b.type}`} />)}</Chips>
          <DateTimeField mode="date" value={from} onChange={setFrom} placeholder="From" testID="work-leave-from" />
          <DateTimeField mode="date" value={to} onChange={setTo} placeholder="To (same day if empty)" clearable testID="work-leave-to" />
          <View style={[ls.row, { justifyContent: "space-between" }]}>
            <Text>Half day</Text>
            <Switch value={half} onValueChange={setHalf} testID="work-leave-half" />
          </View>
          <TextInput value={reason} onChangeText={setReason} placeholder="Reason (optional)" placeholderTextColor={colors.onSurfaceTertiary} style={[ls.input, typography.body]} testID="work-leave-reason" />
          <Shake error={error} testID="work-leave-error" />
          <Button title="Book leave" loadingTitle="Booking…" loading={busy} onPress={book} testID="work-leave-book" />
          {result ? (
            <Card variant={result.warning ? "highlight" : "good"} testID="work-leave-result">
              <Text>Booked {days(result.days)}. {result.balance ? `${days(result.balance.left)} of ${result.balance.label ?? result.balance.type} left.` : ""}</Text>
              {result.warning ? <Text variant="small" color={colors.onBrandTertiary}>{result.warning}</Text> : null}
            </Card>
          ) : null}
        </View>
      ) : null}
      {booked.filter((b) => b.status !== "cancelled").length > 0 ? (
        <View style={{ marginTop: spacing.md }}>
          <Text variant="small" color={colors.onSurfaceSecondary}>Booked from this phone</Text>
          {booked.filter((b) => b.status !== "cancelled").map((b, i, arr) => (
            <ListRow
              key={b.id}
              title={`${formatDay(b.from)}${b.to && b.to !== b.from ? ` – ${formatDay(b.to)}` : ""}`}
              subtitle={[b.balance?.label ?? b.type, days(b.days), b.reason].filter(Boolean).join(" · ")}
              value={<LinkButton label="Cancel" color={colors.error} onPress={() => cancel(b)} testID={`work-leave-cancel-${b.id}`} />}
              last={i === arr.length - 1}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** "Something went well" and the appraisal pack. */
function WinsSection({ role, showPack }: { role: any; showPack: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wins, setWins] = useState<any[]>([]);
  const [pack, setPack] = useState<any>(null);

  const loadPack = useCallback(async () => {
    setWins(await loadSaved("wins", role.id));
    if (showPack) setPack(await api.appraisalPack(role.id).catch(() => null));
  }, [role.id, showPack]);
  useFocusEffect(useCallback(() => { loadPack(); }, [loadPack]));

  const add = async () => {
    if (!text.trim()) { setError("Write a line about what went well."); return; }
    setBusy(true); setError("");
    try {
      const w = await api.addWin({ role_id: role.id, date: todayIso(), text: text.trim() });
      const next = [w, ...wins];
      setWins(next); saveSaved("wins", role.id, next);
      setText(""); successHaptic(); showToast("Saved. Nice work.");
      if (showPack) setPack(await api.appraisalPack(role.id).catch(() => pack));
    } catch (e) { setError((e as ApiError).message || "Couldn't save that."); }
    finally { setBusy(false); }
  };

  const remove = async (w: any) => {
    try {
      await api.deleteWin(w.id);
      const next = wins.filter((x) => x.id !== w.id);
      setWins(next); saveSaved("wins", role.id, next);
      showToast("Deleted.");
      if (showPack) setPack(await api.appraisalPack(role.id).catch(() => pack));
    } catch (e) { showToast((e as ApiError).message || "Couldn't delete it."); }
  };

  const share = () => {
    if (!pack) return;
    const lines = [
      `${pack.role}${pack.since ? ` — since ${formatDay(pack.since)}` : ""}`,
      pack.next_appraisal ? `Next appraisal: ${formatDay(pack.next_appraisal)}` : "",
      "",
      ...(pack.wins_by_month ?? []).flatMap((m: any) => [m.month, ...(m.wins ?? []).map((w: string) => `• ${w}`), ""]),
      ...((pack.learning ?? []).length ? ["Learning", ...(pack.learning as any[]).map((l) => `• ${typeof l === "string" ? l : l.title ?? l.goal ?? ""}`)] : []),
    ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
    Share.share({ message: lines.join("\n") }).catch(() => undefined);
  };

  return (
    <View testID="work-wins">
      <SectionLabel>Something went well</SectionLabel>
      <Shake error={error} testID="work-win-error">
        <TextInput value={text} onChangeText={setText} placeholder="What went well today?" placeholderTextColor={colors.onSurfaceTertiary} multiline style={[ls.input, typography.body, { minHeight: 80 }]} testID="work-win-input" />
      </Shake>
      <Button title="Save" loadingTitle="Saving…" loading={busy} onPress={add} style={{ marginTop: spacing.sm }} testID="work-win-save" />
      {wins.map((w, i) => (
        <ListRow key={w.id} index={i} title={w.text} subtitle={formatDay(w.date)} value={<LinkButton label="Delete" color={colors.error} onPress={() => remove(w)} testID={`work-win-delete-${w.id}`} />} last={i === wins.length - 1} testID={`work-win-${w.id}`} />
      ))}
      {showPack && pack ? (
        <Card style={{ marginTop: spacing.lg }} testID="work-appraisal-pack">
          <Text variant="heading" style={{ fontFamily: fonts.displayBold }}>Appraisal pack</Text>
          <Text variant="small" color={colors.onSurfaceSecondary}>
            {pack.wins} win{pack.wins === 1 ? "" : "s"} since {formatDay(pack.since)}{pack.next_appraisal ? ` · appraisal ${formatDay(pack.next_appraisal)}` : ""}
          </Text>
          {(pack.wins_by_month ?? []).map((m: any) => (
            <View key={m.month} style={{ marginTop: spacing.sm }}>
              <Text variant="label" color={colors.onSurfaceSecondary}>{formatDay(`${m.month}-01`).replace(/^1 /, "")}</Text>
              {(m.wins ?? []).map((w: string, i: number) => <Text key={i} variant="small">• {w}</Text>)}
            </View>
          ))}
          <Button title="Share" variant="secondary" onPress={share} style={{ marginTop: spacing.md }} testID="work-appraisal-share" />
        </Card>
      ) : null}
    </View>
  );
}

/** One role: details, leave, wins, payslips. */
export default function RoleDetail() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [role, setRole] = useState<any>(null);
  const [error, setError] = useState("");
  const [leftOn, setLeftOn] = useState("");
  const [leaving, setLeaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try { setRole(await api.getWorkRole(String(id))); setError(""); } catch (e) { setError((e as ApiError).message || "Couldn't load this."); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const leave = async () => {
    if (!leftOn) { setError("Pick the day you left."); return; }
    try { setRole(await api.updateWorkRole(String(id), { ended_on: leftOn })); setLeaving(false); showToast("Marked as ended."); }
    catch (e) { setError((e as ApiError).message || "Couldn't save that."); }
  };

  if (!role) {
    return <SafeAreaView style={hs.safe} edges={["top"]}><HealthHeader title="Work" testID="work-role" hidePerson />{error ? <View style={{ padding: spacing.gutter }}><Shake error={error} /></View> : <SkeletonScreen kind="detail" header={false} />}</SafeAreaView>;
  }
  const f = role.features ?? {};
  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title={roleName(role)} testID="work-role" hidePerson right={<LinkButton label="Edit" onPress={() => router.push({ pathname: "/life/work/role", params: { id: role.id } } as any)} testID="work-role-edit" />} />
      <ScrollView
        contentContainerStyle={ls.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="work-role-error" /> : null}
        <Text color={colors.onSurfaceSecondary}>
          {[roleTypeLabel(role.type), role.started_on ? `since ${formatDay(role.started_on)}` : "", role.ended_on ? `ended ${formatDay(role.ended_on)}` : ""].filter(Boolean).join(" · ")}
        </Text>
        {f.time !== false ? (
          <View>
            {Number(role.planned_hours_per_week) ? <ListRow title="Planned" value={`${hrs(role.planned_hours_per_week)} a week`} /> : null}
            {Number(role.commute_hours_per_week) ? <ListRow title="Commute" value={`${hrs(role.commute_hours_per_week)} a week`} /> : null}
            {role.start_time && role.end_time ? <ListRow title="Hours" value={`${role.start_time} – ${role.end_time}`} /> : null}
            {f.appraisal && role.next_appraisal ? <ListRow title="Next appraisal" value={formatDay(role.next_appraisal)} last /> : null}
          </View>
        ) : null}
        {f.leave && hasLeave(role.type) ? <LeaveSection role={role} onChanged={load} /> : null}
        {f.wins ? <WinsSection role={role} showPack={!!f.appraisal} /> : null}
        {f.payslips ? (
          <View>
            <SectionLabel>Payslips</SectionLabel>
            <ListRow title="Read a payslip" subtitle="Upload a PDF or a photo" onPress={() => router.push({ pathname: "/life/work/payslip", params: { role_id: role.id } } as any)} last testID="work-payslips-open" />
          </View>
        ) : null}
        {!role.ended_on ? (
          leaving ? (
            <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
              <DateTimeField mode="date" value={leftOn} onChange={setLeftOn} placeholder="Last day" testID="work-left-date" />
              <Button title="Save" variant="danger" onPress={leave} testID="work-left-save" />
            </View>
          ) : (
            <LinkButton label="I left this job" color={colors.error} onPress={() => { setLeftOn(todayIso()); setLeaving(true); }} testID="work-left" />
          )
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
