import { useCallback, useState } from "react";
import { Alert, Linking, Platform, RefreshControl, ScrollView, TextInput, View } from "react-native";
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
import DateTimeField from "@/src/components/DateTimeField";
import { Chip, Chips, LinkButton, ls } from "@/src/components/learning/bits";
import { factsOf, hoursText, isActive, phasesOf, stagesOf, subjectsOf, SUBJECT_STATUSES } from "@/src/lib/learning";
import { formatDay } from "@/src/lib/format";
import { showToast } from "@/src/lib/toast";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";

const checkText = (c: any) => c.message ?? c.text ?? c.question ?? c.label ?? c.key;
const isError = (c: any) => (c.kind ?? c.type ?? c.level) === "error";
/** The stage a date check is about, if any. */
const dateStage = (c: any): string | null =>
  c.stage_key ?? (/(?:stage_date|exam_date|date)[:.](.+)$/.exec(String(c.key))?.[1] ?? null);

function NumberField({ label, value, onSave, testID }: { label: string; value: any; onSave: (n: number) => void; testID: string }) {
  const [v, setV] = useState(value == null ? "" : String(value));
  const changed = v.trim() !== "" && Number(v) !== Number(value);
  return (
    <View style={[ls.row, { justifyContent: "space-between" }]}>
      <Text style={{ flex: 1 }}>{label}</Text>
      <TextInput value={v} onChangeText={setV} keyboardType="numeric" style={[ls.input, typography.body, { width: 88, textAlign: "right" }]} testID={testID} />
      {changed ? <LinkButton label="Save" onPress={() => onSave(Number(v))} testID={`${testID}-save`} /> : null}
    </View>
  );
}

function EstimateEditor({ subject, onSave }: { subject: any; onSave: (e: { class_hours: number; self_study_hours: number }) => void }) {
  const [c, setC] = useState(String(subject.class_hours ?? ""));
  const [s, setS] = useState(String(subject.self_study_hours ?? ""));
  return (
    <View style={{ gap: spacing.sm, paddingBottom: spacing.md }}>
      <View style={ls.row}>
        <Text variant="small" style={{ flex: 1 }}>Class hours</Text>
        <TextInput value={c} onChangeText={setC} keyboardType="numeric" style={[ls.input, typography.body, { width: 88 }]} testID={`estimate-class-${subject.key}`} />
      </View>
      <View style={ls.row}>
        <Text variant="small" style={{ flex: 1 }}>Self-study hours</Text>
        <TextInput value={s} onChangeText={setS} keyboardType="numeric" style={[ls.input, typography.body, { width: 88 }]} testID={`estimate-self-${subject.key}`} />
      </View>
      <LinkButton label="Save hours" onPress={() => onSave({ class_hours: Number(c) || 0, self_study_hours: Number(s) || 0 })} testID={`estimate-save-${subject.key}`} />
    </View>
  );
}

/** Review a journey before starting it; also the plan view once started. */
export default function LearningJourney() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [j, setJ] = useState<any>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try { setJ(await api.getLearning(String(id))); setError(""); } catch (e) { setError((e as ApiError).message || "Couldn't load this."); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  /** Send only what changed; the response is the whole journey. */
  const patch = async (body: Record<string, any>) => {
    if (!id) return;
    setSaving(true); setError("");
    try { setJ(await api.patchLearning(String(id), body)); } catch (e) { setError((e as ApiError).message || "Couldn't save that."); }
    finally { setSaving(false); }
  };

  const start = async () => {
    if (!id) return;
    setStarting(true); setStartError("");
    try {
      await api.acceptLearning(String(id));
      showToast("Started. Good luck ॥");
      router.replace({ pathname: "/life/learning/today", params: { id } } as any);
    } catch (e) {
      const err = e as ApiError;
      setStartError(err.message || "There are still checks to sort out.");
      if (err.status === 400) load();
    } finally { setStarting(false); }
  };

  const stop = () => {
    const run = async () => {
      try { await api.deleteLearning(String(id)); showToast("Journey stopped."); router.replace("/life/learning" as any); }
      catch (e) { setError((e as ApiError).message || "Couldn't stop it."); }
    };
    if (Platform.OS === "web") { if (window.confirm("Stop this journey? Its plan and progress will be removed.")) run(); return; }
    Alert.alert("Stop this journey?", "Its plan and progress will be removed.", [{ text: "Keep going", style: "cancel" }, { text: "Stop", style: "destructive", onPress: run }]);
  };

  if (!j) {
    return (
      <SafeAreaView style={hs.safe} edges={["top"]}>
        <HealthHeader title="Learning" testID="journey" hidePerson />
        {error ? <View style={{ padding: spacing.gutter }}><Shake error={error} testID="journey-error" /></View> : <SkeletonScreen kind="detail" header={false} />}
      </SafeAreaView>
    );
  }

  const checks: any[] = j.checks ?? [];
  const confirmed: string[] = j.confirmed ?? [];
  const openChecks = checks.filter((c) => !confirmed.includes(c.key) && !c.resolved);
  const stages = stagesOf(j);
  const phases = phasesOf(j);
  const facts = factsOf(j);
  const plan = j.plan ?? j;
  const active = isActive(j);

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title={j.title ?? j.goal ?? "Learning"} testID="journey" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="journey-error" /> : null}
        {active ? <Button title="Open today" onPress={() => router.push({ pathname: "/life/learning/today", params: { id } } as any)} testID="journey-open-today" /> : null}

        {/* a. Checks first */}
        {openChecks.length > 0 ? (
          <View testID="journey-checks">
            <SectionLabel>Check these first</SectionLabel>
            {openChecks.map((c, i) => {
              const stageKey = dateStage(c);
              const factKey = String(c.fact_key ?? c.key).replace(/^fact:/, "");
              return (
                <Card key={c.key} index={i} variant={isError(c) ? "highlight" : "default"} style={{ marginBottom: spacing.md }} testID={`journey-check-${c.key}`}>
                  <Text style={{ fontFamily: fonts.bodyMedium }}>{checkText(c)}</Text>
                  {isError(c) ? <Text variant="small" color={colors.onBrandTertiary}>This needs fixing before you start.</Text> : null}
                  <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                    {!isError(c) ? <Chip label="Looks right" onPress={() => patch({ confirmed: [...confirmed, c.key] })} testID={`journey-check-ok-${c.key}`} /> : null}
                    {(c.options ?? []).length > 0 ? (
                      <Chips>
                        {(c.options as any[]).map((o) => {
                          const val = typeof o === "object" ? o.value ?? o.label : o;
                          return <Chip key={String(val)} label={String(typeof o === "object" ? o.label ?? val : o)} onPress={() => patch({ fact_choices: { [factKey]: val } })} testID={`journey-check-opt-${c.key}-${val}`} />;
                        })}
                      </Chips>
                    ) : null}
                    {isError(c) && stageKey ? (
                      <DateTimeField mode="date" value={c.value ?? ""} placeholder="Pick the exam date" onChange={(d) => d && patch({ stage_dates: { [stageKey]: d } })} testID={`journey-check-date-${c.key}`} />
                    ) : null}
                  </View>
                </Card>
              );
            })}
          </View>
        ) : null}

        {/* b. Where you are */}
        {stages.some((s) => subjectsOf(s).length) ? (
          <View testID="journey-status">
            <SectionLabel>Where are you in each subject?</SectionLabel>
            {stages.map((s) => subjectsOf(s).map((sub: any) => {
              const k = `${s.key}.${sub.key}`;
              const current = sub.status ?? j.subject_status?.[k] ?? "not_started";
              return (
                <View key={k} style={{ gap: spacing.sm, paddingVertical: spacing.md }}>
                  <Text>{sub.title ?? sub.name ?? sub.key}{stages.length > 1 ? <Text variant="small" color={colors.onSurfaceSecondary}>{`  ${s.title ?? s.key}`}</Text> : null}</Text>
                  <Chips>
                    {SUBJECT_STATUSES.map((st) => (
                      <Chip key={st.code} label={st.label} on={current === st.code} onPress={() => current !== st.code && patch({ subject_status: { [k]: st.code } })} testID={`journey-status-${k}-${st.code}`} />
                    ))}
                  </Chips>
                </View>
              );
            }))}
          </View>
        ) : null}

        {/* c. The plan */}
        <SectionLabel>The plan</SectionLabel>
        <Card variant={plan.verdict === "short" ? "highlight" : "good"} testID="journey-verdict">
          <Text variant="title" style={{ fontFamily: fonts.displayBold }}>{hoursText(plan.total_hours)}</Text>
          <Text color={colors.onSurfaceSecondary}>{plan.verdict === "short" ? "More than your time allows right now" : "Fits in the time you have"}</Text>
        </Card>
        {stages.map((s, si) => (
          <View key={s.key} testID={`journey-stage-${s.key}`}>
            <ListRow
              index={si}
              title={s.title ?? s.key}
              subtitle={s.exam_date ? `Exam ${formatDay(s.exam_date)}` : "No exam date yet"}
              value={`${hoursText(s.hours_needed)} of ${hoursText(s.capacity_hours)}`}
              valueColor={s.verdict === "short" || Number(s.short_by_hours) > 0 ? colors.warning : colors.onSurface}
            />
            {Number(s.short_by_hours) > 0 ? (
              <View style={{ gap: spacing.sm, paddingVertical: spacing.sm }}>
                <Text variant="small" color={colors.onSurfaceSecondary}>
                  Short by {hoursText(s.short_by_hours)}. You&apos;d need {hoursText(s.needs_weekly_hours)} a week{s.would_fit_by ? `, or it would fit by ${formatDay(s.would_fit_by)}` : ""}.
                </Text>
                <Chips>
                  {(s.options ?? []).map((o: any, oi: number) => {
                    const label = typeof o === "string" ? o : o.label ?? o.title ?? `Option ${oi + 1}`;
                    const body = typeof o === "object" ? o.patch ?? Object.fromEntries(Object.entries(o).filter(([k]) => !["label", "title", "key", "kind"].includes(k))) : null;
                    return <Chip key={label} label={label} onPress={() => body && Object.keys(body).length && patch(body)} testID={`journey-stage-option-${s.key}-${oi}`} />;
                  })}
                </Chips>
              </View>
            ) : null}
            {subjectsOf(s).map((sub: any) => {
              const k = `${s.key}.${sub.key}`;
              const estimate = String(sub.source ?? "").includes("estimate");
              return (
                <View key={k}>
                  <ListRow
                    title={sub.title ?? sub.name ?? sub.key}
                    subtitle={estimate ? "Hymn's estimate" : sub.source ? String(sub.source) : null}
                    value={
                      <View style={{ alignItems: "flex-end" }}>
                        <Text>{hoursText(sub.hours ?? Number(sub.class_hours ?? 0) + Number(sub.self_study_hours ?? 0))}</Text>
                        <LinkButton label={editing === k ? "Close" : "Edit"} onPress={() => setEditing(editing === k ? null : k)} testID={`journey-subject-edit-${k}`} />
                      </View>
                    }
                  />
                  {editing === k ? <EstimateEditor subject={sub} onSave={(e) => { setEditing(null); patch({ estimates: { [k]: e } }); }} /> : null}
                </View>
              );
            })}
          </View>
        ))}

        {phases.length > 0 ? (
          <View testID="journey-phases">
            <SectionLabel>Phases</SectionLabel>
            {phases.map((p: any, i: number) => (
              <View key={i} style={[ls.row, { alignItems: "flex-start", paddingVertical: spacing.sm }]}>
                <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, backgroundColor: i === 0 ? colors.accent : colors.borderStrong }} />
                <View style={{ flex: 1 }}>
                  <Text>{p.title ?? p.name ?? p.kind}</Text>
                  <Text variant="small" color={colors.onSurfaceSecondary}>
                    {[p.start ?? p.start_date, p.end ?? p.end_date].filter(Boolean).map((d) => formatDay(d)).join(" – ")}
                    {p.hours ? ` · ${hoursText(p.hours)}` : ""}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        {facts.length > 0 ? (
          <View testID="journey-facts">
            <SectionLabel>Facts</SectionLabel>
            {facts.map((f: any, i: number) => (
              <ListRow
                key={f.key ?? i}
                title={`${f.label ?? f.title ?? f.key}${f.value != null ? `: ${f.value}` : ""}`}
                subtitle={f.source_url ? (f.source_name ?? f.source ?? "Source") : f.source ?? null}
                onPress={f.source_url ? () => Linking.openURL(f.source_url) : undefined}
                last={i === facts.length - 1}
                testID={`journey-fact-${i}`}
              />
            ))}
          </View>
        ) : null}

        <SectionLabel>Your time</SectionLabel>
        <NumberField key={`w-${j.weekly_hours}`} label="Hours a week" value={j.weekly_hours ?? plan.weekly_hours} onSave={(n) => patch({ weekly_hours: n })} testID="journey-weekly-hours" />
        <NumberField key={`l-${j.leave_weeks}`} label="Weeks of study leave" value={j.leave_weeks ?? plan.leave_weeks ?? 0} onSave={(n) => patch({ leave_weeks: n })} testID="journey-leave-weeks" />

        {!active ? (
          <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
            <Shake error={startError} testID="journey-start-error" />
            <Button title="Start" loadingTitle="Starting…" loading={starting} disabled={saving || !j.can_start} onPress={start} testID="journey-start" />
            {!j.can_start ? <Text variant="small" color={colors.onSurfaceSecondary}>Sort out the checks above to start.</Text> : null}
          </View>
        ) : null}
        <LinkButton label="Stop this journey" color={colors.error} onPress={stop} testID="journey-stop" />
      </ScrollView>
    </SafeAreaView>
  );
}
