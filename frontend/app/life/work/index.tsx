import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { tapHaptic } from "@/src/components/ui/haptics";
import { Chip, Chips, ls } from "@/src/components/learning/bits";
import { todayIso } from "@/src/lib/learning";
import { hrs, QUICK, roleName, roleTypeLabel } from "@/src/lib/work";
import { showToast } from "@/src/lib/toast";
import { colors, fonts, spacing } from "@/src/lib/theme";

/** Work: this week, quick buttons for today, and your roles. */
export default function WorkHome() {
  const router = useRouter();
  const [roles, setRoles] = useState<any[] | null>(null);
  const [week, setWeek] = useState<any>(null);
  const [error, setError] = useState("");
  const [roleId, setRoleId] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, w] = await Promise.all([api.listWorkRoles(), api.getWorkWeek().catch(() => null)]);
      setRoles(Array.isArray(r) ? r : []);
      setWeek(w);
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Work couldn't load.");
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const active = (roles ?? []).filter((r) => r.status !== "ended" && !r.ended_on);
  const timeRoles = active.filter((r) => r.features?.time !== false);
  const chosen = roleId ?? timeRoles[0]?.id ?? null;

  const quick = async (minutes: number) => {
    if (!chosen) return;
    setBusy(minutes);
    try {
      await api.logWorkDay({ role_id: chosen, date: todayIso(), extra_minutes: minutes });
      tapHaptic();
      showToast("Noted for today.");
      setWeek(await api.getWorkWeek().catch(() => week));
    } catch (e) {
      showToast((e as ApiError).message || "Couldn't note that.");
    } finally { setBusy(null); }
  };

  const familyChange = Number(week?.family_change_hours ?? 0);

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title="Work" testID="work" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="work-error" /> : null}
        {roles === null && !error ? <SkeletonScreen kind="cards" rows={3} header={false} /> : null}

        {week ? (
          <View testID="work-week">
            <Text variant="title" style={{ fontFamily: fonts.displayBold }} testID="work-week-summary">{week.summary}</Text>
            <View style={{ marginTop: spacing.md }}>
              <ListRow index={0} title="Work" subtitle={`Planned ${hrs(week.work_planned)}`} value={hrs(week.work_actual)} valueColor={Number(week.over_plan_hours) > 0 ? colors.warning : colors.onSurface} />
              {Number(week.commute) > 0 ? <ListRow index={1} title="Commute" value={hrs(week.commute)} /> : null}
              <ListRow
                index={2}
                title="Family"
                subtitle={familyChange ? `${familyChange > 0 ? "+" : "−"}${hrs(Math.abs(familyChange))} vs last week` : "Same as last week"}
                value={hrs(week.family)}
                valueColor={familyChange < 0 ? colors.warning : colors.onSurface}
              />
              {week.sleep_avg != null ? <ListRow index={3} title="Sleep" subtitle={week.sleep_avg_last_week != null ? `Last week ${hrs(week.sleep_avg_last_week)}` : null} value={`${hrs(week.sleep_avg)} a night`} /> : null}
              {week.stress_avg != null ? <ListRow index={4} title="Stress" value={`${Math.round(Number(week.stress_avg) * 10) / 10} of 5`} last /> : null}
            </View>
          </View>
        ) : null}

        {timeRoles.length > 0 ? (
          <View testID="work-quick">
            <SectionLabel>Today</SectionLabel>
            {timeRoles.length > 1 ? (
              <Chips>
                {timeRoles.map((r) => <Chip key={r.id} label={r.title || r.organisation || roleTypeLabel(r.type)} on={chosen === r.id} onPress={() => setRoleId(r.id)} testID={`work-quick-role-${r.id}`} />)}
              </Chips>
            ) : null}
            <View style={{ height: spacing.sm }} />
            <Chips>
              {QUICK.map((q) => (
                <Chip key={q.label} label={busy === q.minutes ? "Saving…" : q.label} onPress={() => busy === null && quick(q.minutes)} testID={`work-quick-${q.minutes}`} />
              ))}
            </Chips>
          </View>
        ) : null}

        {roles ? (
          <View testID="work-roles">
            <SectionLabel>Your work</SectionLabel>
            {roles.length === 0 ? <Text color={colors.onSurfaceSecondary}>Add the work you do, and Hymn keeps it in its box.</Text> : null}
            {roles.map((r, i) => (
              <ListRow
                key={r.id}
                index={i}
                title={roleName(r)}
                subtitle={[
                  roleTypeLabel(r.type),
                  r.planned_hours_per_week ? `${hrs(r.planned_hours_per_week)} a week` : "",
                  r.commute_hours_per_week ? `${hrs(r.commute_hours_per_week)} commute` : "",
                  r.ended_on ? "Ended" : "",
                ].filter(Boolean).join(" · ")}
                onPress={() => router.push({ pathname: "/life/work/[id]", params: { id: r.id } } as any)}
                last={i === roles.length - 1}
                testID={`work-role-${r.id}`}
              />
            ))}
            <Button title="Add work" variant="secondary" onPress={() => router.push("/life/work/role" as any)} style={{ marginTop: spacing.lg }} testID="work-add-role" />
          </View>
        ) : null}
        {week?.in_its_box === false ? (
          <Card variant="highlight" style={{ marginTop: spacing.lg }}>
            <Text variant="small">Work ran {hrs(week.over_plan_hours)} over plan this week.</Text>
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
