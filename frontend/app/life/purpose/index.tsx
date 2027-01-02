import { useCallback, useState } from "react";
import { Alert, Platform, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import Sheet from "@/src/components/ui/Sheet";
import Tap from "@/src/components/ui/Tap";
import { successHaptic } from "@/src/components/ui/haptics";
import { Chip, Chips, LinkButton, ls } from "@/src/components/learning/bits";
import { showToast } from "@/src/lib/toast";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";

const badgeOf = (g: any) => g.badge_label ?? g.badge ?? (g.verified ? "Verified by Hymn" : "Community listed");

/** First visit (and "Your causes"): pick up to 3 causes and a city. */
function CausesForm({ profile, onSaved }: { profile: any; onSaved: (p: any) => void }) {
  const [picked, setPicked] = useState<string[]>(profile.causes ?? []);
  const [city, setCity] = useState(profile.city || "Bengaluru");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const max = profile.max ?? 3;
  const toggle = (c: string) =>
    setPicked((p) => (p.includes(c) ? p.filter((x) => x !== c) : p.length < max ? [...p, c] : p));
  const save = async () => {
    if (!picked.length) { setError("Pick at least one."); return; }
    setBusy(true); setError("");
    try { const res = await api.setPurposeProfile({ causes: picked, city: city.trim() || "Bengaluru" }); successHaptic(); onSaved(res); }
    catch (e) { setError((e as ApiError).message || "Couldn't save that."); }
    finally { setBusy(false); }
  };
  return (
    <View style={{ gap: spacing.md }} testID="purpose-setup">
      <Text variant="heading">{profile.question ?? "What do you care about outside work and family?"}</Text>
      <Text variant="small" color={colors.onSurfaceSecondary}>Pick up to {max}.</Text>
      <Chips>
        {(profile.choices ?? []).map((c: string) => <Chip key={c} label={c} on={picked.includes(c)} onPress={() => toggle(c)} testID={`purpose-cause-${c}`} />)}
      </Chips>
      <Text variant="small" color={colors.onSurfaceSecondary}>City</Text>
      <TextInput value={city} onChangeText={setCity} style={[ls.input, typography.body]} testID="purpose-city" />
      <Shake error={error} testID="purpose-setup-error" />
      <Button title="Save" loadingTitle="Saving…" loading={busy} onPress={save} testID="purpose-setup-save" />
    </View>
  );
}

function GroupCard({ g, index, onReport }: { g: any; index: number; onReport: (g: any) => void }) {
  const [adding, setAdding] = useState(false);
  const addTask = async () => {
    setAdding(true);
    try { await api.purposeGroupTask(g.id); successHaptic(); showToast("Added to your tasks"); }
    catch (e) { showToast((e as ApiError).message || "Couldn't add that."); }
    finally { setAdding(false); }
  };
  const verified = /verified/i.test(String(badgeOf(g)));
  return (
    <Card index={index} style={{ marginBottom: spacing.md }} testID={`purpose-group-${g.id}`}>
      <View style={[ls.row, { alignItems: "flex-start" }]}>
        <View style={{ flex: 1 }}>
          <Text variant="heading" style={{ fontFamily: fonts.displayBold }}>{g.name}</Text>
          <Text variant="small" color={colors.onSurfaceSecondary}>
            {[g.cause_tag ?? g.cause, g.area, g.commitment_label].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Tap onPress={() => onReport(g)} hitSlop={10} style={{ padding: spacing.xs }} testID={`purpose-group-more-${g.id}`} accessibilityLabel="More">
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.onSurfaceSecondary} />
        </Tap>
      </View>
      {g.description ? <Text style={{ marginTop: spacing.sm }}>{g.description}</Text> : null}
      <Text variant="small" color={verified ? colors.success : colors.onSurfaceTertiary} style={{ marginTop: spacing.sm, fontFamily: fonts.bodyBold }}>
        {badgeOf(g)}
      </Text>
      <View style={[ls.row, { marginTop: spacing.md }]}>
        {g.join_link ? (
          <Button title="Join" onPress={() => WebBrowser.openBrowserAsync(g.join_link).catch(() => undefined)} style={{ flex: 1 }} testID={`purpose-join-${g.id}`} />
        ) : null}
        <Button title="Add as Hymn task" variant="secondary" loadingTitle="Adding…" loading={adding} onPress={addTask} style={{ flex: 1 }} testID={`purpose-task-${g.id}`} />
      </View>
    </Card>
  );
}

/** Purpose: local groups doing work you care about. Joining happens outside Hymn. */
export default function PurposeScreen() {
  const router = useRouter();
  const [profile, setProfile] = useState<any>(null);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState<string[] | null>(null);
  const [near, setNear] = useState<any>(null);
  const [mine, setMine] = useState<any[]>([]);
  const [reasons, setReasons] = useState<any[]>([]);
  const [reporting, setReporting] = useState<any>(null);
  const [reportMsg, setReportMsg] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadGroups = useCallback(async (causes: string[]) => {
    try { setNear(await api.purposeGroups(causes)); } catch (e) { setError((e as ApiError).message || "Couldn't load groups."); }
  }, []);

  const load = useCallback(async () => {
    try {
      const [p, m, c] = await Promise.all([api.getPurposeProfile(), api.myPurposeGroups().catch(() => null), api.purposeCauses().catch(() => null)]);
      setProfile(p);
      setMine(m?.groups ?? []);
      setReasons(c?.report_reasons ?? []);
      setError("");
      if (p?.set_up) {
        const f = filter ?? p.causes ?? [];
        if (filter === null) setFilter(f);
        await loadGroups(f);
      }
    } catch (e) { setError((e as ApiError).message || "Purpose couldn't load."); }
  }, [filter, loadGroups]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleFilter = (c: string) => {
    const next = (filter ?? []).includes(c) ? (filter ?? []).filter((x) => x !== c) : [...(filter ?? []), c];
    setFilter(next);
    loadGroups(next);
  };

  const report = async (reason: string) => {
    try { const res = await api.reportPurposeGroup(reporting.id, reason); setReportMsg(res?.message ?? res?.detail ?? "Thanks for telling us."); }
    catch (e) { setReportMsg((e as ApiError).message || "Couldn't send that."); }
  };

  const remove = (g: any) => {
    const run = async () => {
      try { await api.deletePurposeGroup(g.id); showToast("Group deleted."); load(); }
      catch (e) { showToast((e as ApiError).message || "Couldn't delete it."); }
    };
    if (Platform.OS === "web") { if (window.confirm(`Delete ${g.name}?`)) run(); return; }
    Alert.alert(`Delete ${g.name}?`, "It will no longer show for others.", [{ text: "Keep", style: "cancel" }, { text: "Delete", style: "destructive", onPress: run }]);
  };

  const groups: any[] = near?.groups ?? [];
  const showSetup = profile && (!profile.set_up || editing);

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title="Purpose" testID="purpose" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="purpose-error" /> : null}
        {!profile && !error ? <SkeletonScreen kind="cards" rows={3} header={false} /> : null}

        {showSetup ? (
          <CausesForm profile={profile} onSaved={(p) => { setProfile({ ...profile, ...p, set_up: true }); setEditing(false); setFilter(p?.causes ?? []); loadGroups(p?.causes ?? []); }} />
        ) : profile ? (
          <>
            <LinkButton label={`Your causes · ${(profile.causes ?? []).join(", ")}${profile.city ? ` · ${profile.city}` : ""}`} color={colors.onSurfaceSecondary} onPress={() => setEditing(true)} testID="purpose-edit-causes" />
            <Chips>
              {(profile.choices ?? []).map((c: string) => (
                <Chip key={c} label={c} on={(filter ?? []).includes(c)} onPress={() => toggleFilter(c)} testID={`purpose-filter-${c}`} />
              ))}
            </Chips>

            <SectionLabel>Near you</SectionLabel>
            {near === null ? <SkeletonScreen kind="cards" rows={2} header={false} /> : null}
            {near && groups.length === 0 && near.empty ? (
              <View style={{ gap: spacing.md, alignItems: "flex-start" }} testID="purpose-empty">
                <Text color={colors.onSurfaceSecondary}>{near.empty.text}</Text>
                <Button title="Add a group" onPress={() => router.push("/life/purpose/group" as any)} testID="purpose-empty-add" />
              </View>
            ) : null}
            {groups.map((g, i) => <GroupCard key={g.id} g={g} index={i} onReport={(x) => { setReportMsg(""); setReporting(x); }} />)}
            {groups.length > 0 ? <LinkButton label="+ Add a group" onPress={() => router.push("/life/purpose/group" as any)} testID="purpose-add-link" /> : null}

            {mine.length > 0 ? (
              <View testID="purpose-mine">
                <SectionLabel>My groups</SectionLabel>
                {mine.map((g, i) => (
                  <ListRow
                    key={g.id}
                    index={i}
                    title={g.name}
                    subtitle={g.status_note ?? [g.cause_tag ?? g.cause, g.area].filter(Boolean).join(" · ")}
                    value={
                      <View style={ls.row}>
                        <LinkButton label="Edit" onPress={() => router.push({ pathname: "/life/purpose/group", params: { id: g.id } } as any)} testID={`purpose-mine-edit-${g.id}`} />
                        <LinkButton label="Delete" color={colors.error} onPress={() => remove(g)} testID={`purpose-mine-delete-${g.id}`} />
                      </View>
                    }
                    last={i === mine.length - 1}
                    testID={`purpose-mine-${g.id}`}
                  />
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <Sheet visible={!!reporting} onClose={() => setReporting(null)} testID="purpose-report-sheet" backdropTestID="purpose-report-backdrop">
        <Text variant="heading">Report {reporting?.name}</Text>
        {reportMsg ? (
          <>
            <Text color={colors.onSurfaceSecondary} testID="purpose-report-message">{reportMsg}</Text>
            <Button title="Done" onPress={() => setReporting(null)} testID="purpose-report-done" />
          </>
        ) : (
          reasons.map((r) => (
            <ListRow key={r.key} title={r.label} onPress={() => report(r.key)} testID={`purpose-report-${r.key}`} />
          ))
        )}
      </Sheet>
    </SafeAreaView>
  );
}
