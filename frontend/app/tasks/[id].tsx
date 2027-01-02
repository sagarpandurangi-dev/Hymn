import { useCallback, useState } from "react";
import { showToast } from "@/src/lib/toast";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { formatMoney as fmtMoney } from "@/src/lib/format";
import { formatDay } from "@/src/lib/format";
import { Alert, Modal, ScrollView, StyleSheet, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";
import ConfirmModal from "@/src/components/ConfirmModal";
import { formatMoney, stateLabel } from "@/src/lib/finance/format";
import RecurrenceSheet, { recurrenceLabel } from "@/src/components/RecurrenceSheet";
import Tap from "@/src/components/ui/Tap";

export default function TaskDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [t, setT] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // §12 — linked Financial Commitment prompt
  const [linkedCommitment, setLinkedCommitment] = useState<any | null>(null);
  const [promptOpen, setPromptOpen] = useState(false);
  // Recurrence sheet — shared component; hitting Save calls the dedicated
  // /recurrence endpoint so we keep concerns separate from PUT /tasks/{id}.
  const [recOpen, setRecOpen] = useState(false);
  const [genBusy, setGenBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try { setT(await api.getTask(id)); } finally { setLoading(false); }
  }, [id]);
  const refresh = useRefresh(load);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doDelete = async () => {
    if (!id) return;
    setDeleteError(null); setDeleting(true);
    try {
      const old = t;
      await api.deleteTask(id);
      setConfirmOpen(false);
      router.replace("/tasks");
      // Undo re-creates the task with the same details.
      showToast("Task deleted.", old ? {
        label: "Undo",
        onPress: () => {
          api.createTask({
            title: old.title, due_date: old.due_date || undefined, priority: old.priority, status: old.status,
            notes: old.notes || undefined, origin: old.origin || "manual", expected_outcome_id: old.expected_outcome_id,
            project_id: old.project_id, recurrence: old.recurrence,
          }).then(() => showToast("Task is back.")).catch((e) => showToast(e?.message || "Couldn't bring it back."));
        },
      } : undefined);
    } catch (e: any) { setDeleteError(e?.message || "Could not delete"); }
    finally { setDeleting(false); }
  };

  const mark = async (patch: any) => {
    if (!id) return;
    await api.updateTask(id, patch);
    await load();
  };

  /**
   * §12 — When a task with a linked Financial Commitment is marked done we
   * MUST NOT auto-complete the commitment. Instead prompt the user with
   * the three options: Complete FC / Keep FC Active / Remind Later.
   */
  const onMarkDone = async () => {
    if (!id) return;
    try {
      const fc = await api.getTaskLinkedCommitment(id);
      if (fc && (fc.state === "reserved" || fc.state === "expired" || fc.state === "draft")) {
        setLinkedCommitment(fc);
        setPromptOpen(true);
        // Mark task done in the background — the commitment path is decided independently.
        await mark({ status: "done" });
        return;
      }
    } catch { /* ignore — task marks done regardless */ }
    await mark({ status: "done" });
  };


  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="task-detail-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        {t && (
          <View style={styles.headerActions}>
            <Tap onPress={() => router.push(`/tasks/edit/${t.id}`)} testID="task-detail-edit-button" hitSlop={12}>
              <Text style={styles.edit}>Edit</Text>
            </Tap>
            <Tap onPress={() => setConfirmOpen(true)} testID="task-detail-delete-button" hitSlop={12}>
              <Ionicons name="trash-outline" size={20} color={colors.error} />
            </Tap>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="detail" header={false} /></View>
      ) : t ? (
        <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={styles.scroll}>
          <Text style={styles.meta}>{(t.status || "").toUpperCase()} · {(t.priority || "").toUpperCase()} · from {t.origin}</Text>
          <Text style={styles.title} testID="task-detail-title">{t.title}</Text>
          {t.due_date ? <Text style={styles.due}>due {formatDay(t.due_date)}</Text> : null}
          {t.assigned_to_type === "external" ? (
            <Text style={styles.due} testID="task-detail-assignee">
              Assigned to {t.assigned_to_name || t.assigned_to_phone}
              {t.assigned_to_phone && t.assigned_to_name ? ` · ${t.assigned_to_phone}` : ""}
            </Text>
          ) : (
            <Text style={styles.due} testID="task-detail-assignee">Assigned to you</Text>
          )}
          {t.notes ? <Text style={styles.notes} testID="task-detail-notes">{t.notes}</Text> : null}

          {/* Recurrence panel — visible when the task belongs to a series
              OR to give the user an affordance to make it recurring. */}
          <View style={recStyles.card} testID="task-recurrence-card">
            <View style={recStyles.headRow}>
              <View style={{ flex: 1 }}>
                <Text style={recStyles.eyebrow}>RECURRENCE</Text>
                {t.recurrence?.cadence ? (
                  <>
                    <Text style={recStyles.title}>{recurrenceLabel(t.recurrence.cadence)}</Text>
                    <Text style={recStyles.meta}>
                      From {t.recurrence.anchor_date}
                      {t.recurrence.end_type === "until" && t.recurrence.end_date ? ` · ends ${formatDay(t.recurrence.end_date)}` : ""}
                      {t.recurrence.end_type === "count" && t.recurrence.occurrences_remaining != null ? ` · ${t.recurrence.occurrences_remaining} left` : ""}
                      {t.occurrence_index && t.occurrence_index > 1 ? ` · occurrence #${t.occurrence_index}` : ""}
                    </Text>
                  </>
                ) : (
                  <Text style={recStyles.meta}>Not recurring. Tap “Make recurring” to schedule follow-up occurrences.</Text>
                )}
              </View>
              <Tap onPress={() => setRecOpen(true)} style={recStyles.editBtn} testID="task-recurrence-edit">
                <Ionicons name={t.recurrence?.cadence ? "settings-outline" : "repeat"} size={16} color={colors.brandPrimary} />
                <Text style={recStyles.editText}>{t.recurrence?.cadence ? "Edit" : "Make recurring"}</Text>
              </Tap>
            </View>
            {t.recurrence?.cadence ? (
              <Tap
                onPress={async () => {
                  if (!id) return;
                  setGenBusy(true);
                  try {
                    const created = await api.generateTaskOccurrences(id, 4);
                    Alert.alert(
                      "Occurrences generated",
                      created.length === 0
                        ? "No new occurrences were created — the series has reached its end."
                        : `${created.length} upcoming task${created.length === 1 ? "" : "s"} created.`,
                    );
                    await load();
                  } catch (e: any) { Alert.alert("Could not generate", e?.message || ""); }
                  finally { setGenBusy(false); }
                }}
                disabled={genBusy}
                style={[recStyles.genBtn, genBusy && { opacity: 0.5 }]}
                testID="task-recurrence-generate"
              >
                <Ionicons name="add-circle-outline" size={15} color={colors.onSurface} />
                <Text style={recStyles.genBtnText}>{genBusy ? "Generating…" : "Generate next 4 upcoming"}</Text>
              </Tap>
            ) : null}
          </View>

          <View style={styles.actionsRow}>
            {t.status !== "done" && (
              <Tap onPress={onMarkDone} style={[styles.actionBtn, { backgroundColor: colors.success }]} testID="task-detail-done-button">
                <Ionicons name="checkmark" size={18} color="#fff" />
                <Text style={styles.actionText}>Done</Text>
              </Tap>
            )}
            {t.status !== "deferred" && t.status !== "done" && (
              <Tap onPress={() => mark({ status: "deferred" })} style={[styles.actionBtn, { backgroundColor: colors.warning }]} testID="task-detail-defer-button">
                <Ionicons name="time-outline" size={18} color="#fff" />
                <Text style={styles.actionText}>Defer</Text>
              </Tap>
            )}
            {t.status !== "todo" && (
              <Tap onPress={() => mark({ status: "todo" })} style={[styles.actionBtn, { backgroundColor: colors.brandPrimary }]} testID="task-detail-reopen-button">
                <Ionicons name="refresh" size={18} color="#fff" />
                <Text style={styles.actionText}>Reopen</Text>
              </Tap>
            )}
          </View>
        </ScrollView>
      ) : null}

      <ConfirmModal
        visible={confirmOpen}
        title={`Delete "${t?.title || "this task"}"?`}
        message="This will permanently remove the task."
        confirmLabel="Delete" danger busy={deleting} error={deleteError}
        onCancel={() => setConfirmOpen(false)} onConfirm={doDelete}
        testID="task-delete-modal"
      />

      {/* §12 — linked Financial Commitment prompt */}
      <Modal visible={promptOpen} animationType="slide" transparent onRequestClose={() => setPromptOpen(false)}>
        <View style={sheetStyles.wrap}>
          <View style={sheetStyles.card}>
            <Text style={sheetStyles.title}>You completed the linked Task.</Text>
            <Text style={sheetStyles.body}>Did this also complete the Financial Commitment?</Text>
            {linkedCommitment && (
              <View style={sheetStyles.fcCard}>
                <Text style={sheetStyles.fcTitle}>{linkedCommitment.title} · {stateLabel(linkedCommitment.state)}</Text>
                <Text style={sheetStyles.fcMeta}>{fmtMoney(linkedCommitment.amount, linkedCommitment.currency)} · due {formatDay(linkedCommitment.due_date)}</Text>
              </View>
            )}
            <Text style={sheetStyles.warning}>
              Completing this Financial Commitment will record the actual spend, consume the amount spent, release only
              unused reserved money, return the unused amount to the available pool, recalculate your forecasts and
              preserve the full history.
            </Text>
            <Tap
              style={sheetStyles.primary}
              onPress={() => { setPromptOpen(false); router.push(`/finance/commitments/${linkedCommitment.id}`); }}
              testID="task-fc-complete"
            >
              <Text style={sheetStyles.primaryText}>Complete Financial Commitment</Text>
            </Tap>
            <Tap style={sheetStyles.secondary} onPress={() => setPromptOpen(false)} testID="task-fc-keep">
              <Text style={sheetStyles.secondaryText}>Keep Financial Commitment Active</Text>
            </Tap>
            <Tap style={sheetStyles.secondary} onPress={() => setPromptOpen(false)} testID="task-fc-remind">
              <Text style={sheetStyles.secondaryText}>Remind Me Later</Text>
            </Tap>
          </View>
        </View>
      </Modal>

      {/* Recurrence configuration bottom sheet */}
      <RecurrenceSheet
        visible={recOpen}
        initial={t?.recurrence || undefined}
        fallbackAnchor={t?.due_date || undefined}
        onClose={() => setRecOpen(false)}
        onSave={async (spec) => {
          if (!id) return;
          await api.setTaskRecurrence(id, spec);
          await load();
        }}
        onClear={t?.recurrence?.cadence ? async () => {
          if (!id) return;
          await api.clearTaskRecurrence(id);
          await load();
        } : undefined}
        testID="task-recurrence-sheet"
      />
    </SafeAreaView>
  );
}

const recStyles = StyleSheet.create({
  card: {
    marginTop: spacing.xl,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  headRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  eyebrow: { ...typography.label, letterSpacing: 1.6, color: colors.onSurfaceSecondary },
  title: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurface, marginTop: 4 },
  meta: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 4 },
  editBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 6 },
  editText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.brandPrimary },
  genBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginTop: spacing.xs },
  genBtnText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
});

const sheetStyles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  card: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  title: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  body: { ...typography.small, color: colors.onSurfaceSecondary },
  fcCard: { padding: spacing.md, backgroundColor: colors.surfaceSecondary, borderRadius: 12 },
  fcTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
  fcMeta: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 2 },
  warning: { ...typography.small, color: colors.onSurfaceSecondary,  fontStyle: "italic" },
  primary: { backgroundColor: colors.onSurface, paddingVertical: spacing.md, borderRadius: 999, alignItems: "center" },
  primaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  secondary: { paddingVertical: spacing.md, borderRadius: 999, borderWidth: 1, borderColor: colors.border, alignItems: "center" },
  secondaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerActions: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  edit: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.brandPrimary },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  meta: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5, marginTop: spacing.md },
  title: { ...typography.title, fontFamily: fonts.displayBold, color: colors.onSurface,  marginTop: spacing.sm },
  due: { ...typography.small, color: colors.onSurfaceSecondary,  marginTop: spacing.sm },
  notes: { ...typography.small, color: colors.onSurface, marginTop: spacing.lg },
  actionsRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl, flexWrap: "wrap" },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: 999 },
  actionText: { ...typography.small, fontFamily: fonts.bodyBold, color: "#fff" },
});
