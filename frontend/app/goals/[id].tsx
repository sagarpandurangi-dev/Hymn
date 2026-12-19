import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { statusWords } from "@/src/lib/format";
import { ScrollView, StyleSheet, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { durationSuffix } from "@/src/components/DurationPicker";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import ConfirmModal from "@/src/components/ConfirmModal";
import { TaskListWithGrouping } from "@/src/components/TaskListWithGrouping";
import Tap from "@/src/components/ui/Tap";

type Goal = {
  id: string; title: string; domain_id: string; domain_name: string;
  target_outcome: string; deadline: string; status: string; notes: string;
  checkin_cadence: string;
  expected_outcomes_total: number; expected_outcomes_completed: number; completion_pct: number;
};

type EO = {
  id: string; title: string; target_value: string; current_value: string; unit: string;
  deadline: string; status: string; notes: string;
};

type Task = {
  id: string; title: string; due_date: string; priority: string; status: string;
  expected_outcome_id: string | null;
};

type Checkin = {
  id: string; type: string; title: string; date: string; time: string; notes: string;
};

const STATUS_COLORS: Record<string, string> = {
  active: colors.brandPrimary, paused: colors.warning, completed: colors.success, abandoned: colors.onSurfaceTertiary,
};

function cadenceLabel(c: string): string {
  if (!c) return "";
  const map: Record<string, string> = {
    daily: "Daily",
    alternate_day: "Alternate day",
    weekly: "Weekly",
    fortnightly: "Fortnightly",
    monthly: "Monthly",
    quarterly: "Quarterly",
    half_yearly: "Half-yearly",
    yearly: "Yearly",
    manual: "Manual",
  };
  return map[c] || (c.charAt(0).toUpperCase() + c.slice(1).replace(/_/g, " "));
}

function formatDateShort(iso: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso + "T00:00:00");
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch { return iso; }
}

export default function GoalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [eos, setEos] = useState<EO[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmEOFor, setConfirmEOFor] = useState<EO | null>(null);
  const [deletingEO, setDeletingEO] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null); setLoading(true);
    try {
      const g = await api.getGoal(id);
      setGoal(g);
      const [list, taskList, checkinList] = await Promise.all([
        api.listExpectedOutcomes(id),
        api.listTasks({ goalId: id }),
        api.listCheckins({ goalId: id }),
      ]);
      setEos(list);
      setTasks(taskList as Task[]);
      setCheckins(checkinList as Checkin[]);
    } catch (e: any) {
      setError(e?.message || "Could not load");
    } finally { setLoading(false); }
  }, [id]);
  const refresh = useRefresh(load);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doDelete = async () => {
    if (!id) return;
    setDeleteError(null); setDeleting(true);
    try {
      await api.deleteGoal(id);
      setConfirmOpen(false);
      router.replace("/goals");
    } catch (e: any) {
      setDeleteError(e?.message || "Could not delete");
    } finally { setDeleting(false); }
  };

  const doDeleteEO = async () => {
    if (!confirmEOFor) return;
    setDeletingEO(true);
    try {
      await api.deleteExpectedOutcome(confirmEOFor.id);
      setConfirmEOFor(null);
      await load();
    } finally { setDeletingEO(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="goal-detail-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        {goal && (
          <View style={styles.headerActions}>
            <Tap onPress={() => router.push(`/goals/edit/${goal.id}`)} testID="goal-detail-edit-button" hitSlop={12}>
              <Text style={styles.edit}>Edit</Text>
            </Tap>
            <Tap onPress={() => setConfirmOpen(true)} testID="goal-detail-delete-button" hitSlop={12}>
              <Ionicons name="trash-outline" size={20} color={colors.error} />
            </Tap>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="detail" header={false} /></View>
      ) : error ? (
        <View style={styles.center}><Text style={styles.errorText}>{error}</Text></View>
      ) : goal ? (
        <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={styles.scroll}>
          {/* ── LEARNING JOURNEY (Goal header) ── */}
          <View style={styles.topRow}>
            <Text style={styles.domain}>
              {goal.domain_name === "Knowledge" ? "LEARNING JOURNEY" : (goal.domain_name || "—").toUpperCase()}
            </Text>
            <View style={styles.statusPill}>
              <View style={[styles.statusDot, { backgroundColor: STATUS_COLORS[goal.status] || colors.brandPrimary }]} />
              <Text style={styles.statusText}>{statusWords(goal.status)}</Text>
            </View>
          </View>

          <Text style={styles.title} testID="goal-detail-title">{goal.title}</Text>

          {/* Journey meta chips: deadline + cadence */}
          {(goal.deadline || goal.checkin_cadence) ? (
            <View style={styles.chipRow}>
              {goal.deadline ? (
                <View style={styles.chip} testID="goal-detail-deadline-chip">
                  <Ionicons name="calendar-outline" size={13} color={colors.onSurfaceSecondary} />
                  <Text style={styles.chipText}>by {formatDateShort(goal.deadline)}</Text>
                </View>
              ) : null}
              {goal.checkin_cadence ? (
                <View style={styles.chip} testID="goal-detail-cadence-chip">
                  <Ionicons name="repeat-outline" size={13} color={colors.onSurfaceSecondary} />
                  <Text style={styles.chipText}>{cadenceLabel(goal.checkin_cadence)} check-ins</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Progress summary */}
          <View style={styles.progressBlock} testID="goal-detail-progress">
            <Text style={styles.blockLabel}>PROGRESS</Text>
            <Text style={styles.progressText}>
              <Text style={styles.progressBig}>{goal.expected_outcomes_completed}</Text>
              <Text style={styles.progressBig}> / {goal.expected_outcomes_total}</Text>
              <Text style={styles.progressSmall}>  ·  {goal.completion_pct}%</Text>
            </Text>
            <View style={styles.progressBarTrack}>
              <View style={[styles.progressBarFill, { width: `${Math.min(goal.completion_pct, 100)}%` }]} />
            </View>
          </View>

          {/* Why / Notes */}
          {goal.notes ? (
            <View style={styles.block}>
              <Text style={styles.blockLabel}>
                {goal.domain_name === "Knowledge" ? "WHY THIS MATTERS" : "NOTES"}
              </Text>
              <Text style={styles.notes} testID="goal-detail-notes">{goal.notes}</Text>
            </View>
          ) : null}

          {goal.target_outcome ? (
            <View style={styles.block}>
              <Text style={styles.blockLabel}>NARRATIVE TARGET</Text>
              <Text style={styles.blockBody} testID="goal-detail-target">{goal.target_outcome}</Text>
            </View>
          ) : null}

          <Tap
            onPress={() => router.push(`/planning/goal/${goal.id}`)}
            testID="goal-detail-plan-btn"
            style={styles.planBtn}
          >
            <Ionicons name="git-network-outline" size={18} color={colors.onBrandPrimary} />
            <Text style={styles.planBtnText}>Plan with Hymn</Text>
          </Tap>

          {/* ── EXPECTED OUTCOMES ── */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.blockLabel}>EXPECTED OUTCOMES</Text>
              <Tap
                onPress={() => router.push(`/expected-outcomes/add?goalId=${goal.id}`)}
                testID="goal-detail-add-eo"
                hitSlop={8}
                disabled={eos.length >= 7}
                style={eos.length >= 7 ? { opacity: 0.4 } : undefined}
              >
                <Ionicons name="add-circle-outline" size={22} color={colors.brandPrimary} />
              </Tap>
            </View>
            {eos.length >= 7 && <Text style={styles.limitText}>Max 7 expected outcomes per goal.</Text>}
            {eos.length === 0 ? (
              <Text style={styles.emptyLine}>No expected outcomes yet.</Text>
            ) : (
              eos.map((eo) => (
                <View key={eo.id} style={styles.eoRow} testID={`eo-row-${eo.id}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eoTitle}>{eo.title}</Text>
                    <Text style={styles.eoMeta}>
                      {(eo.current_value || "0")}/{eo.target_value || "—"} {eo.unit ? eo.unit : ""} · {statusWords(eo.status)}
                    </Text>
                  </View>
                  <Tap onPress={() => router.push(`/expected-outcomes/edit/${eo.id}`)} hitSlop={8} testID={`eo-edit-${eo.id}`} style={styles.iconBtn}>
                    <Ionicons name="pencil-outline" size={18} color={colors.onSurfaceSecondary} />
                  </Tap>
                  <Tap onPress={() => setConfirmEOFor(eo)} hitSlop={8} testID={`eo-delete-${eo.id}`} style={styles.iconBtn}>
                    <Ionicons name="trash-outline" size={18} color={colors.error} />
                  </Tap>
                </View>
              ))
            )}
          </View>

          {/* ── TASKS ── */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.blockLabel}>TASKS</Text>
              <Tap
                onPress={() => router.push(`/tasks/add?goalId=${goal.id}`)}
                testID="goal-detail-add-task"
                hitSlop={8}
              >
                <Ionicons name="add-circle-outline" size={22} color={colors.brandPrimary} />
              </Tap>
            </View>
            <TaskListWithGrouping
              tasks={tasks}
              onOpenTask={(tid) => router.push(`/tasks/${tid}`)}
              onChanged={load}
              testIDPrefix="task"
              emptyText="No tasks yet."
            />
          </View>

          {/* ── CHECK-INS ── */}
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.blockLabel}>CHECK-INS</Text>
              <Tap
                onPress={() => router.push("/checkin/goal")}
                testID="goal-detail-add-checkin"
                hitSlop={8}
              >
                <Ionicons name="add-circle-outline" size={22} color={colors.brandPrimary} />
              </Tap>
            </View>
            {checkins.length === 0 ? (
              <Text style={styles.emptyLine}>No check-ins yet.</Text>
            ) : (
              checkins.slice(0, 20).map((c) => (
                <Tap
                  key={c.id}
                  onPress={() => router.push(`/checkin/${c.id}`)}
                  style={styles.eoRow}
                  testID={`checkin-row-${c.id}`}
                >
                  <View style={styles.checkinDot} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.eoTitle} numberOfLines={1}>{c.title || "(untitled)"}</Text>
                    <Text style={styles.eoMeta}>{formatDateShort(c.date)}{c.time ? ` · ${c.time}` : ""}{durationSuffix((c as any).duration_minutes)}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.onSurfaceTertiary} />
                </Tap>
              ))
            )}
          </View>
        </ScrollView>
      ) : null}

      <ConfirmModal
        visible={confirmOpen}
        title={`Delete "${goal?.title || "this goal"}"?`}
        message="This will remove the goal and all its expected outcomes."
        confirmLabel="Delete" danger busy={deleting} error={deleteError}
        onCancel={() => setConfirmOpen(false)} onConfirm={doDelete}
        testID="goal-delete-modal"
      />
      <ConfirmModal
        visible={!!confirmEOFor}
        title={`Delete "${confirmEOFor?.title || "outcome"}"?`}
        message="This will remove this expected outcome."
        confirmLabel="Delete" danger busy={deletingEO}
        onCancel={() => setConfirmEOFor(null)} onConfirm={doDeleteEO}
        testID="eo-delete-modal"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  edit: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.brandPrimary },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorText: { color: colors.error },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: spacing.md },
  domain: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.surfaceSecondary, paddingHorizontal: spacing.md, paddingVertical: 4, borderRadius: radius.pill },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { ...typography.small, color: colors.onSurfaceSecondary, textTransform: "capitalize" },
  title: { ...typography.title, fontFamily: fonts.displayBold, color: colors.onSurface,  marginTop: spacing.sm },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md },
  chip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: colors.surfaceSecondary, paddingHorizontal: spacing.md, paddingVertical: 6,
    borderRadius: radius.pill,
  },
  chipText: { ...typography.small, color: colors.onSurfaceSecondary, textTransform: "capitalize" },
  checkinDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandPrimary },
  progressBlock: { marginTop: spacing.xl, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg },
  progressText: { marginTop: 6 },
  progressBig: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  progressSmall: { ...typography.small, color: colors.onSurfaceSecondary },
  progressBarTrack: { height: 6, backgroundColor: colors.surfaceTertiary, borderRadius: 3, marginTop: spacing.md, overflow: "hidden" },
  progressBarFill: { height: 6, backgroundColor: colors.brandPrimary },
  section: { marginTop: spacing.xl },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: spacing.sm },
  block: { marginTop: spacing.xl },
  blockLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5 },
  blockBody: { ...typography.body, color: colors.onSurface,  marginTop: spacing.xs },
  notes: { ...typography.small, color: colors.onSurface,  marginTop: spacing.xs },
  emptyLine: { ...typography.small, color: colors.onSurfaceTertiary,  marginTop: spacing.xs },
  limitText: { ...typography.small, color: colors.warning,  marginBottom: spacing.xs },
  eoRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  eoTitle: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  eoMeta: { ...typography.small, color: colors.onSurfaceTertiary, marginTop: 2 },
  iconBtn: { padding: 4 },
  planBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: spacing.sm, backgroundColor: colors.brandPrimary,
    paddingVertical: spacing.md, paddingHorizontal: spacing.lg,
    borderRadius: radius.md, marginTop: spacing.lg,
  },
  planBtnText: { ...typography.small, color: colors.onBrandPrimary },
});
