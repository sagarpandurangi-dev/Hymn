import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { successHaptic } from "@/src/components/ui/haptics";
import DateTimeField from "@/src/components/DateTimeField";
import { Chip, Chips, LinkButton, ls } from "@/src/components/learning/bits";
import { DAYS, dayShort, hasLeave, LEAVE_KEYS, ROLE_TYPES } from "@/src/lib/work";
import { colors, spacing, typography } from "@/src/lib/theme";

type Leave = { key: string; label: string; per_year: string; carried_forward: string; carry_forward_limit: string; year_starts: string };

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ gap: spacing.xs }}>
    <Text variant="small" color={colors.onSurfaceSecondary}>{label}</Text>
    {children}
  </View>
);

/** Add or edit a role. */
export default function RoleForm() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [orig, setOrig] = useState<any>(null);
  const [loading, setLoading] = useState(!!id);
  const [type, setType] = useState("salaried");
  const [org, setOrg] = useState("");
  const [title, setTitle] = useState("");
  const [startedOn, setStartedOn] = useState("");
  const [workDays, setWorkDays] = useState<string[]>(DAYS.slice(0, 5));
  const [start, setStart] = useState("09:30");
  const [end, setEnd] = useState("18:00");
  const [officeDays, setOfficeDays] = useState<string[]>([]);
  const [commute, setCommute] = useState("");
  const [appraisal, setAppraisal] = useState("");
  const [leave, setLeave] = useState<Leave[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!id) return;
    api.getWorkRole(String(id)).then((r) => {
      setOrig(r);
      setType(r.type ?? "salaried");
      setOrg(r.organisation ?? "");
      setTitle(r.title ?? "");
      setStartedOn(r.started_on ?? "");
      setWorkDays(r.work_days ?? []);
      setStart(r.start_time ?? "");
      setEnd(r.end_time ?? "");
      setOfficeDays(r.office_days ?? []);
      setCommute(r.commute_minutes != null ? String(r.commute_minutes) : "");
      setAppraisal(r.next_appraisal ?? "");
      setLeave((r.leave_types ?? []).map((l: any) => ({
        key: l.key, label: l.label ?? "", per_year: String(l.per_year ?? ""), carried_forward: String(l.carried_forward ?? ""),
        carry_forward_limit: l.carry_forward_limit != null ? String(l.carry_forward_limit) : "", year_starts: l.year_starts ?? "01-01",
      })));
    }).catch((e) => setError((e as ApiError).message || "Couldn't load this.")).finally(() => setLoading(false));
  }, [id]);

  const toggle = (list: string[], set: (v: string[]) => void, d: string) => set(list.includes(d) ? list.filter((x) => x !== d) : [...list, d]);

  const save = async () => {
    setError("");
    const body: Record<string, any> = {
      type,
      organisation: org.trim(),
      title: title.trim(),
      started_on: startedOn || null,
      work_days: DAYS.filter((d) => workDays.includes(d)),
      start_time: start || null,
      end_time: end || null,
      office_days: officeDays.length ? DAYS.filter((d) => officeDays.includes(d)) : null,
      commute_minutes: commute.trim() ? Number(commute) : null,
      next_appraisal: appraisal || null,
    };
    if (hasLeave(type)) {
      body.leave_types = leave.map((l) => ({
        key: l.key, label: l.label.trim() || LEAVE_KEYS.find((k) => k.code === l.key)?.label, per_year: Number(l.per_year) || 0,
        carried_forward: Number(l.carried_forward) || 0,
        ...(l.carry_forward_limit.trim() ? { carry_forward_limit: Number(l.carry_forward_limit) } : {}),
        year_starts: l.year_starts || "01-01",
      }));
    }
    // When editing, send only what changed.
    let send = body;
    if (orig) {
      send = Object.fromEntries(Object.entries(body).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(orig[k] ?? null)));
      if (Object.keys(send).length === 0) { router.back(); return; }
    }
    setSaving(true);
    try {
      const r = orig ? await api.updateWorkRole(orig.id, send) : await api.createWorkRole(send);
      successHaptic();
      router.replace({ pathname: "/life/work/[id]", params: { id: r.id ?? orig?.id } } as any);
    } catch (e) {
      setError((e as ApiError).message || "Couldn't save this.");
    } finally { setSaving(false); }
  };

  const setL = (i: number, patch: Partial<Leave>) => setLeave((ls2) => ls2.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const input = [ls.input, typography.body];

  if (loading) return <SafeAreaView style={hs.safe}><HealthHeader title="Work" testID="role" hidePerson /><SkeletonScreen kind="detail" header={false} /></SafeAreaView>;

  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]}>
      <HealthHeader title={orig ? "Edit work" : "Add work"} testID="role" hidePerson />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={ls.scroll} keyboardShouldPersistTaps="handled">
          <Field label="What kind of work">
            <Chips>{ROLE_TYPES.map((t) => <Chip key={t.code} label={t.label} on={type === t.code} onPress={() => setType(t.code)} testID={`role-type-${t.code}`} />)}</Chips>
          </Field>
          <Field label="Organisation"><TextInput value={org} onChangeText={setOrg} style={input} placeholder="Where" placeholderTextColor={colors.onSurfaceTertiary} testID="role-org" /></Field>
          <Field label="Title"><TextInput value={title} onChangeText={setTitle} style={input} placeholder="What you do" placeholderTextColor={colors.onSurfaceTertiary} testID="role-title" /></Field>
          <Field label="Started on"><DateTimeField mode="date" value={startedOn} onChange={setStartedOn} clearable testID="role-started" /></Field>

          <SectionLabel>Time</SectionLabel>
          <Field label="Work days">
            <Chips>{DAYS.map((d) => <Chip key={d} label={dayShort(d)} on={workDays.includes(d)} onPress={() => toggle(workDays, setWorkDays, d)} testID={`role-day-${d}`} />)}</Chips>
          </Field>
          <Field label="Start"><DateTimeField mode="time" value={start} onChange={setStart} testID="role-start" /></Field>
          <Field label="End"><DateTimeField mode="time" value={end} onChange={setEnd} testID="role-end" /></Field>
          <Field label="Office days (the rest are from home)">
            <Chips>{DAYS.filter((d) => workDays.includes(d)).map((d) => <Chip key={d} label={dayShort(d)} on={officeDays.includes(d)} onPress={() => toggle(officeDays, setOfficeDays, d)} testID={`role-office-${d}`} />)}</Chips>
          </Field>
          <Field label="Commute, minutes each way"><TextInput value={commute} onChangeText={setCommute} keyboardType="numeric" style={input} placeholder="0" placeholderTextColor={colors.onSurfaceTertiary} testID="role-commute" /></Field>
          <Field label="Next appraisal"><DateTimeField mode="date" value={appraisal} onChange={setAppraisal} clearable testID="role-appraisal" /></Field>

          {hasLeave(type) ? (
            <View style={{ gap: spacing.md }} testID="role-leave">
              <SectionLabel>Leave</SectionLabel>
              {leave.map((l, i) => (
                <View key={i} style={{ gap: spacing.sm, paddingBottom: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider }}>
                  <Chips>{LEAVE_KEYS.map((k) => <Chip key={k.code} label={k.label} on={l.key === k.code} onPress={() => setL(i, { key: k.code })} testID={`role-leave-${i}-${k.code}`} />)}</Chips>
                  <TextInput value={l.label} onChangeText={(v) => setL(i, { label: v })} style={input} placeholder="Name (optional)" placeholderTextColor={colors.onSurfaceTertiary} testID={`role-leave-${i}-label`} />
                  <View style={ls.row}>
                    <View style={{ flex: 1 }}><Field label="Per year"><TextInput value={l.per_year} onChangeText={(v) => setL(i, { per_year: v })} keyboardType="numeric" style={input} testID={`role-leave-${i}-per-year`} /></Field></View>
                    <View style={{ flex: 1 }}><Field label="Carried forward"><TextInput value={l.carried_forward} onChangeText={(v) => setL(i, { carried_forward: v })} keyboardType="numeric" style={input} testID={`role-leave-${i}-carried`} /></Field></View>
                  </View>
                  <View style={ls.row}>
                    <View style={{ flex: 1 }}><Field label="Carry-forward limit"><TextInput value={l.carry_forward_limit} onChangeText={(v) => setL(i, { carry_forward_limit: v })} keyboardType="numeric" style={input} placeholder="None" placeholderTextColor={colors.onSurfaceTertiary} testID={`role-leave-${i}-limit`} /></Field></View>
                    <View style={{ flex: 1 }}><Field label="Leave year starts (MM-DD)"><TextInput value={l.year_starts} onChangeText={(v) => setL(i, { year_starts: v })} style={input} placeholder="01-01" placeholderTextColor={colors.onSurfaceTertiary} testID={`role-leave-${i}-year`} /></Field></View>
                  </View>
                  <LinkButton label="Remove" color={colors.error} onPress={() => setLeave((x) => x.filter((_, j) => j !== i))} testID={`role-leave-${i}-remove`} />
                </View>
              ))}
              <LinkButton
                label="Add a leave type"
                onPress={() => setLeave((x) => [...x, { key: LEAVE_KEYS[Math.min(x.length, 3)].code, label: "", per_year: "", carried_forward: "0", carry_forward_limit: "", year_starts: "01-01" }])}
                testID="role-leave-add"
              />
            </View>
          ) : null}

          <Shake error={error} testID="role-error" />
          <Button title={orig ? "Save" : "Add"} loadingTitle={orig ? "Saving…" : "Adding…"} loading={saving} onPress={save} testID="role-save" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
