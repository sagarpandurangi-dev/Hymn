/**
 * Batch 2B9 — Editable Plan Review UI.
 *
 * Renders the durable Plan → Phase → Milestone → Task → Required Check-in
 * hierarchy for a single assistant proposal and delegates every mutation to
 * the backend hierarchy-operations endpoint. The component never mutates the
 * plan optimistically; it always replaces its local state with the response
 * the backend just committed.
 */

import React, { useCallback, useEffect, useState } from "react";
import { formatDay } from "@/src/lib/format";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import {
  api,
  createPlanningOperationId,
  type PlanningHierarchyEntityType,
  type PlanningHierarchyOperationRequest,
  type PlanningMaterializeResponse,
  type PlanningMilestoneDraft,
  type PlanningPhaseDraft,
  type PlanningPlanDraft,
  type PlanningRequiredCheckinDraft,
  type PlanningTaskDraft,
} from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import ConfirmModal from "@/src/components/ConfirmModal";
import DateTimeField from "@/src/components/DateTimeField";
import Tap from "@/src/components/ui/Tap";

/* -------------------------------------------------------------------- */
/*  Props                                                                */
/* -------------------------------------------------------------------- */

type Props = {
  conversationId: string;
  messageId: string;
  initialPlan: PlanningPlanDraft;
  initialRevision?: number | null;
  materializedAt?: string | null;
  materializedSummary?: string | null;
  materializationState?: string | null;
  onConversationUpdated: (conversation: unknown) => void;
};

type PendingOperation = {
  request: PlanningHierarchyOperationRequest;
  error: string;
};

type EditFormState = {
  entity_type: Exclude<PlanningHierarchyEntityType, "plan"> | "plan";
  entity_id: string;
  title: string;
  description: string;
  target_date: string;
  due_date: string;
  priority: "low" | "medium" | "high";
  prompt: string;
  cadence: PlanningRequiredCheckinDraft["cadence"];
  original: {
    title: string;
    description: string;
    target_date: string;
    due_date: string;
    priority: "low" | "medium" | "high";
    prompt: string;
    cadence: PlanningRequiredCheckinDraft["cadence"];
  };
};

type AddFormKind = "phase" | "milestone" | "task" | "required_checkin";
type AddFormState = {
  kind: AddFormKind;
  parent_id: string;
  parent_child_count: number;
  // Fields (all optional so a single state can carry all four forms).
  title: string;
  description: string;
  target_date: string;
  due_date: string;
  priority: "low" | "medium" | "high";
  first_milestone_title: string;
  first_task_title: string;
  first_checkin_title: string;
  prompt: string;
  cadence: PlanningRequiredCheckinDraft["cadence"];
};

type MoveTargetOption = { id: string; label: string };
type MoveState = {
  entity_type: "milestone" | "task" | "required_checkin";
  entity_id: string;
  current_parent_id: string;
  options: MoveTargetOption[];
};

type RemoveState = {
  entity_type: PlanningHierarchyEntityType;
  entity_id: string;
  title: string;
  will_cascade: boolean;
};

/* -------------------------------------------------------------------- */
/*  Constants                                                            */
/* -------------------------------------------------------------------- */

const PRIORITY_CHOICES: { value: "low" | "medium" | "high"; label: string }[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const CADENCE_CHOICES: { value: PlanningRequiredCheckinDraft["cadence"]; label: string }[] = [
  { value: "once", label: "Once" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
];

/* -------------------------------------------------------------------- */
/*  Component                                                            */
/* -------------------------------------------------------------------- */

export default function PlanDraftEditor({
  conversationId,
  messageId,
  initialPlan,
  initialRevision,
  materializedAt,
  materializedSummary,
  materializationState,
  onConversationUpdated,
}: Props) {
  const alreadyApplied = !!materializedAt || materializationState === "applied";
  const currentlyApplying = materializationState === "applying";
  const readOnly = alreadyApplied || currentlyApplying;

  const [plan, setPlan] = useState<PlanningPlanDraft>(initialPlan);
  const [revision, setRevision] = useState<number>(
    typeof initialRevision === "number" ? initialRevision : 1,
  );
  const [loaded, setLoaded] = useState<boolean>(readOnly);
  const [loading, setLoading] = useState<boolean>(!readOnly);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [pending, setPending] = useState<PendingOperation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [collapsedPhaseIds, setCollapsedPhaseIds] = useState<Record<string, boolean>>({});
  const [editForm, setEditForm] = useState<EditFormState | null>(null);
  const [addForm, setAddForm] = useState<AddFormState | null>(null);
  const [moveState, setMoveState] = useState<MoveState | null>(null);
  const [removeState, setRemoveState] = useState<RemoveState | null>(null);
  const [applying, setApplying] = useState<boolean>(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [appliedSummary, setAppliedSummary] = useState<string | null>(
    alreadyApplied ? materializedSummary || "Plan added to Hymn." : null,
  );

  /* ---- load canonical hierarchy on mount --------------------------- */
  const reloadHierarchy = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await api.planningGetDraftHierarchy(conversationId, messageId);
      setPlan(res.plan);
      setRevision(res.proposal_revision);
      setLoaded(true);
      setPending(null);
    } catch (e: any) {
      setLoadError(e?.message || "Could not load this plan.");
    } finally {
      setLoading(false);
    }
  }, [conversationId, messageId]);

  useEffect(() => {
    if (readOnly) {
      setLoaded(true);
      setLoading(false);
      return;
    }
    void reloadHierarchy();
  }, [readOnly, reloadHierarchy]);

  // Batch 2B9.1 — synchronise appliedSummary when the parent later supplies
  // an applied message. Prevents a stale ‘Plan added to Hymn.’ from lingering
  // if the backend delivered a richer summary asynchronously.
  useEffect(() => {
    if (alreadyApplied) {
      setAppliedSummary(materializedSummary || "Plan added to Hymn.");
    }
  }, [alreadyApplied, materializedSummary]);

  /* ---- Batch 2B9.1 — helpers -------------------------------------- */
  const closeTransientEditors = useCallback(() => {
    setEditForm(null);
    setAddForm(null);
    setMoveState(null);
    setRemoveState(null);
  }, []);

  /* ---- operation dispatcher ---------------------------------------- */
  const runOperation = useCallback(
    async (
      request: PlanningHierarchyOperationRequest,
    ): Promise<{ ok: boolean }> => {
      setBusy(true);
      setNotice(null);
      try {
        const res = await api.planningApplyDraftHierarchyOperation(
          conversationId,
          messageId,
          request,
        );
        setPlan(res.plan);
        setRevision(res.proposal_revision);
        setPending(null);
        return { ok: true };
      } catch (e: any) {
        if (e?.status === 409) {
          // Revision / state conflict — close any open overlay first so
          // the user can see what happened, then refresh.
          closeTransientEditors();
          try {
            const res = await api.planningGetDraftHierarchy(conversationId, messageId);
            setPlan(res.plan);
            setRevision(res.proposal_revision);
            setPending(null);
            setNotice(
              "This plan changed elsewhere. I refreshed it—please review and try again.",
            );
          } catch (loadErr: any) {
            // Do NOT claim the refresh succeeded. Surface the failure via
            // loadError; the visible loaded-state banner + Refresh button
            // will drive recovery. Also keep the editor locked meanwhile.
            setLoadError(loadErr?.message || "Could not refresh this plan.");
          }
          return { ok: false };
        }
        // Non-409 failure: close overlays so the retry banner is visible,
        // then retain the EXACT original request (unchanged) for retry.
        closeTransientEditors();
        setPending({
          request,
          error: e?.message || "Something went wrong applying that change.",
        });
        return { ok: false };
      } finally {
        setBusy(false);
      }
    },
    [conversationId, messageId, closeTransientEditors],
  );

  const retryPending = useCallback(async () => {
    if (!pending) return;
    await runOperation(pending.request);
  }, [pending, runOperation]);

  const clearPending = useCallback(() => setPending(null), []);

  /* ---- Move: enumerate valid destinations -------------------------- */
  const openMoveModal = useCallback(
    (entity_type: "milestone" | "task" | "required_checkin", entity_id: string) => {
      let current_parent_id = "";
      const options: MoveTargetOption[] = [];
      if (entity_type === "milestone") {
        plan.phases.forEach((ph, pi) => {
          const contains = ph.milestones.some((m) => m.id === entity_id);
          if (contains) current_parent_id = ph.id;
          options.push({ id: ph.id, label: `Phase ${pi + 1} — ${ph.title}` });
        });
      } else if (entity_type === "task") {
        plan.phases.forEach((ph, pi) => {
          ph.milestones.forEach((m, mi) => {
            const contains = m.tasks.some((t) => t.id === entity_id);
            if (contains) current_parent_id = m.id;
            options.push({
              id: m.id,
              label: `Milestone ${pi + 1}.${mi + 1} — ${m.title}`,
            });
          });
        });
      } else {
        plan.phases.forEach((ph, pi) => {
          ph.milestones.forEach((m, mi) => {
            m.tasks.forEach((t, ti) => {
              const contains = t.required_checkins.some((rc) => rc.id === entity_id);
              if (contains) current_parent_id = t.id;
              options.push({
                id: t.id,
                label: `Task ${pi + 1}.${mi + 1}.${ti + 1} — ${t.title}`,
              });
            });
          });
        });
      }
      setMoveState({
        entity_type,
        entity_id,
        current_parent_id,
        options: options.filter((o) => o.id !== current_parent_id),
      });
    },
    [plan],
  );

  const performMoveWithinParent = useCallback(
    async (
      entity_type: PlanningHierarchyEntityType,
      entity_id: string,
      parent_id: string,
      new_position: number,
    ) => {
      const op: PlanningHierarchyOperationRequest = {
        operation_id: createPlanningOperationId(),
        expected_revision: revision,
        action: "move",
        entity_type,
        entity_id,
        parent_id,
        position: new_position,
        values: null,
      };
      await runOperation(op);
    },
    [revision, runOperation],
  );

  const performMoveToOtherParent = useCallback(
    async (destination_parent_id: string) => {
      if (!moveState) return;
      // Compute destination child count from local plan.
      const child_count = countChildrenOfParent(plan, moveState.entity_type, destination_parent_id);
      const op: PlanningHierarchyOperationRequest = {
        operation_id: createPlanningOperationId(),
        expected_revision: revision,
        action: "move",
        entity_type: moveState.entity_type,
        entity_id: moveState.entity_id,
        parent_id: destination_parent_id,
        position: child_count + 1,
        values: null,
      };
      setMoveState(null);
      await runOperation(op);
    },
    [moveState, plan, revision, runOperation],
  );

  /* ---- Remove ------------------------------------------------------- */
  const confirmRemove = useCallback(async () => {
    if (!removeState) return;
    const op: PlanningHierarchyOperationRequest = {
      operation_id: createPlanningOperationId(),
      expected_revision: revision,
      action: "delete",
      entity_type: removeState.entity_type,
      entity_id: removeState.entity_id,
      parent_id: null,
      position: null,
      values: null,
    };
    const res = await runOperation(op);
    if (res.ok) setRemoveState(null);
  }, [removeState, revision, runOperation]);

  /* ---- Copy (duplicate) -------------------------------------------- */
  const duplicateNode = useCallback(
    async (entity_type: "phase" | "milestone" | "task" | "required_checkin", entity_id: string) => {
      const loc = locateNode(plan, entity_type, entity_id);
      if (!loc) return;
      const op: PlanningHierarchyOperationRequest = {
        operation_id: createPlanningOperationId(),
        expected_revision: revision,
        action: "duplicate",
        entity_type,
        entity_id,
        parent_id: loc.parent_id,
        position: loc.index + 2, // one-based, right after the source
        values: null,
      };
      await runOperation(op);
    },
    [plan, revision, runOperation],
  );

  /* ---- Save edit ---------------------------------------------------- */
  const saveEdit = useCallback(async () => {
    if (!editForm) return;
    const values: Record<string, unknown> = {};
    const isChanged = (key: keyof EditFormState["original"]) =>
      editForm[key] !== editForm.original[key];
    if (editForm.entity_type === "plan") {
      if (!editForm.title.trim()) return;
      if (isChanged("title")) values.title = editForm.title.trim();
    } else if (editForm.entity_type === "phase") {
      if (!editForm.title.trim()) return;
      if (isChanged("title")) values.title = editForm.title.trim();
      if (isChanged("description")) values.description = editForm.description.trim() || null;
    } else if (editForm.entity_type === "milestone") {
      if (!editForm.title.trim()) return;
      if (isChanged("title")) values.title = editForm.title.trim();
      if (isChanged("description")) values.description = editForm.description.trim() || null;
      if (isChanged("target_date")) values.target_date = editForm.target_date || null;
    } else if (editForm.entity_type === "task") {
      if (!editForm.title.trim()) return;
      if (isChanged("title")) values.title = editForm.title.trim();
      if (isChanged("description")) values.description = editForm.description.trim() || null;
      if (isChanged("due_date")) values.due_date = editForm.due_date || null;
      if (isChanged("priority")) values.priority = editForm.priority;
    } else if (editForm.entity_type === "required_checkin") {
      if (!editForm.title.trim() || !editForm.prompt.trim()) return;
      if (isChanged("title")) values.title = editForm.title.trim();
      if (isChanged("prompt")) values.prompt = editForm.prompt.trim();
      if (isChanged("cadence")) values.cadence = editForm.cadence;
    }
    if (Object.keys(values).length === 0) {
      setEditForm(null);
      return;
    }
    const op: PlanningHierarchyOperationRequest = {
      operation_id: createPlanningOperationId(),
      expected_revision: revision,
      action: "update",
      entity_type: editForm.entity_type,
      entity_id: editForm.entity_id,
      parent_id: null,
      position: null,
      values,
    };
    const res = await runOperation(op);
    if (res.ok) setEditForm(null);
  }, [editForm, revision, runOperation]);

  /* ---- Save add ----------------------------------------------------- */
  const saveAdd = useCallback(async () => {
    if (!addForm) return;
    const trim = (s: string) => s.trim();
    if (!trim(addForm.title)) return;

    let values: Record<string, unknown>;
    if (addForm.kind === "required_checkin") {
      if (!trim(addForm.prompt)) return;
      values = { title: trim(addForm.title), prompt: trim(addForm.prompt), cadence: addForm.cadence };
    } else if (addForm.kind === "task") {
      if (!trim(addForm.first_checkin_title) || !trim(addForm.prompt)) return;
      values = {
        title: trim(addForm.title),
        description: trim(addForm.description) || null,
        due_date: addForm.due_date || null,
        priority: addForm.priority,
        required_checkins: [
          {
            title: trim(addForm.first_checkin_title),
            prompt: trim(addForm.prompt),
            cadence: addForm.cadence,
          },
        ],
      };
    } else if (addForm.kind === "milestone") {
      if (
        !trim(addForm.first_task_title) ||
        !trim(addForm.first_checkin_title) ||
        !trim(addForm.prompt)
      ) {
        return;
      }
      values = {
        title: trim(addForm.title),
        description: trim(addForm.description) || null,
        target_date: addForm.target_date || null,
        tasks: [
          {
            title: trim(addForm.first_task_title),
            required_checkins: [
              {
                title: trim(addForm.first_checkin_title),
                prompt: trim(addForm.prompt),
                cadence: addForm.cadence,
              },
            ],
          },
        ],
      };
    } else {
      // phase
      if (
        !trim(addForm.first_milestone_title) ||
        !trim(addForm.first_task_title) ||
        !trim(addForm.first_checkin_title) ||
        !trim(addForm.prompt)
      ) {
        return;
      }
      values = {
        title: trim(addForm.title),
        description: trim(addForm.description) || null,
        milestones: [
          {
            title: trim(addForm.first_milestone_title),
            tasks: [
              {
                title: trim(addForm.first_task_title),
                required_checkins: [
                  {
                    title: trim(addForm.first_checkin_title),
                    prompt: trim(addForm.prompt),
                    cadence: addForm.cadence,
                  },
                ],
              },
            ],
          },
        ],
      };
    }

    const op: PlanningHierarchyOperationRequest = {
      operation_id: createPlanningOperationId(),
      expected_revision: revision,
      action: "add",
      entity_type: addForm.kind,
      entity_id: null,
      parent_id: addForm.parent_id,
      position: addForm.parent_child_count + 1,
      values,
    };
    const res = await runOperation(op);
    if (res.ok) setAddForm(null);
  }, [addForm, revision, runOperation]);

  /* ---- Materialize (Add this plan to Hymn) -------------------------- */
  const applyPlan = useCallback(async () => {
    if (!loaded || readOnly) return;
    setApplying(true);
    setApplyError(null);
    try {
      const res: PlanningMaterializeResponse = await api.planningMaterialize(
        conversationId, messageId, revision,
      );
      // Batch 2B9.1 — the real materialized summary lives on the matching
      // message inside the returned conversation, NOT on res.result.
      const matched = res.conversation?.messages?.find((m) => m.id === messageId);
      setAppliedSummary(
        (matched && matched.materialized_summary) ||
          materializedSummary ||
          "Plan added to Hymn.",
      );
      onConversationUpdated(res.conversation);
    } catch (e: any) {
      if (e?.status === 409) {
        // Batch 2B9.2 — full conflict recovery. Close any stale overlay,
        // attempt to refresh, and truthfully surface success vs. failure.
        closeTransientEditors();
        try {
          const fresh = await api.planningGetDraftHierarchy(conversationId, messageId);
          setPlan(fresh.plan);
          setRevision(fresh.proposal_revision);
          setPending(null);
          setLoadError(null);
          setApplyError(
            "This plan changed. I refreshed it—review it once more before adding it.",
          );
        } catch (refreshErr: any) {
          // Do NOT claim refresh succeeded. Leave the currently displayed
          // hierarchy in place, expose the refresh error so the visible
          // "Refresh plan" banner appears, and keep the editor locked via
          // interactionLocked.
          setLoadError(refreshErr?.message || "Could not refresh this plan.");
          setApplyError(
            "This plan changed, but Hymn could not refresh it. Use Refresh plan before trying again.",
          );
        }
      } else {
        setApplyError(e?.message || "Could not add this plan.");
      }
    } finally {
      setApplying(false);
    }
  }, [
    closeTransientEditors,
    conversationId,
    loaded,
    materializedSummary,
    messageId,
    onConversationUpdated,
    readOnly,
    revision,
  ]);

  /* ---- Render ------------------------------------------------------- */

  // Batch 2B9.1 — single lock covering: op in flight, apply in flight,
  // failed op waiting for Retry, or stale plan after a failed refresh.
  // Batch 2B9.2 — also lock while a Refresh plan is in flight so mutation
  // controls do not briefly unlock between clearing loadError and the
  // fresh hierarchy landing.
  const interactionLocked =
    busy ||
    applying ||
    loading ||
    pending !== null ||
    (loaded && loadError !== null);

  if (currentlyApplying) {
    return (
      <View style={styles.card} testID={`planning-draft-${messageId}`}>
        <View style={styles.headerRow}>
          <Ionicons name="sparkles" size={16} color={colors.brandPrimary} />
          <Text style={styles.headerTitle}>{plan.title || "Draft plan"}</Text>
        </View>
        <View style={styles.rowGap}>
          <ActivityIndicator size="small" color={colors.brandPrimary} />
          <Text style={styles.mutedText}>Adding this plan to Hymn…</Text>
        </View>
        <RenderPlanReadOnly plan={plan} />
      </View>
    );
  }

  if (alreadyApplied) {
    return (
      <View style={styles.card} testID={`planning-draft-${messageId}`}>
        <View style={styles.headerRow}>
          <Ionicons name="checkmark-circle" size={18} color={colors.success} />
          <Text style={styles.headerTitle}>{plan.title || "Plan"}</Text>
        </View>
        <Text style={styles.appliedText}>{appliedSummary || "Plan added to Hymn."}</Text>
        <RenderPlanReadOnly plan={plan} />
      </View>
    );
  }

  if (loading && !loaded) {
    return (
      <View style={styles.card} testID={`planning-draft-${messageId}`}>
        <View style={styles.rowGap} testID={`planning-draft-loading-${messageId}`}>
          <ActivityIndicator size="small" color={colors.brandPrimary} />
          <Text style={styles.mutedText}>Loading this plan…</Text>
        </View>
      </View>
    );
  }

  if (loadError && !loaded) {
    return (
      <View style={styles.card} testID={`planning-draft-${messageId}`}>
        <Text style={styles.errorText}>{loadError}</Text>
        <Tap onPress={reloadHierarchy} style={styles.secondaryBtn}>
          <Text style={styles.secondaryBtnText}>Try again</Text>
        </Tap>
      </View>
    );
  }

  return (
    <View style={styles.card} testID={`planning-draft-${messageId}`}>
      <View style={styles.headerRow}>
        <Ionicons name="git-branch-outline" size={16} color={colors.brandPrimary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.headerLabel}>PLAN</Text>
          <Text style={styles.headerTitle}>{plan.title || "Untitled plan"}</Text>
        </View>
        <Tap
          onPress={() => openEditForm("plan", { id: plan.id, title: plan.title })}
          disabled={interactionLocked}
          hitSlop={8}
          style={[styles.editPlanBtn, interactionLocked && styles.disabled]}
          testID={`planning-node-edit-${plan.id}`}
        >
          <Ionicons
            name="pencil"
            size={13}
            color={interactionLocked ? colors.onSurfaceTertiary : colors.brandPrimary}
          />
          <Text
            style={[
              styles.editPlanBtnText,
              interactionLocked && { color: colors.onSurfaceTertiary },
            ]}
          >
            Edit plan
          </Text>
        </Tap>
      </View>

      {materializationState === "failed" ? (
        <Text style={styles.inlineWarning}>
          The last attempt did not finish. Review the plan and try again.
        </Text>
      ) : null}
      {notice ? <Text style={styles.inlineNotice}>{notice}</Text> : null}
      {loaded && loadError ? (
        <View style={styles.pendingBanner}>
          <Ionicons name="alert-circle" size={14} color={colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={styles.errorText}>{loadError}</Text>
          </View>
          <Tap
            onPress={reloadHierarchy}
            disabled={loading}
            style={styles.retryBtn}
          >
            <Text style={styles.retryBtnText}>Refresh plan</Text>
          </Tap>
        </View>
      ) : null}

      {plan.phases.map((phase, phaseIndex) => (
        <PhaseCard
          key={phase.id}
          phase={phase}
          phaseIndex={phaseIndex}
          totalPhases={plan.phases.length}
          planId={plan.id}
          collapsed={!!collapsedPhaseIds[phase.id]}
          onToggle={() =>
            setCollapsedPhaseIds((prev) => ({ ...prev, [phase.id]: !prev[phase.id] }))
          }
          disabled={interactionLocked}
          onEdit={(entity_type, ctx) => openEditForm(entity_type, ctx)}
          onCopy={duplicateNode}
          onRemove={(entity_type, entity_id, title) =>
            setRemoveState({
              entity_type,
              entity_id,
              title,
              will_cascade:
                entity_type === "phase" ||
                entity_type === "milestone" ||
                entity_type === "task",
            })
          }
          onMoveWithin={performMoveWithinParent}
          onOpenMove={openMoveModal}
          onAdd={(kind, parent_id, parent_child_count) =>
            setAddForm(makeInitialAddForm(kind, parent_id, parent_child_count))
          }
        />
      ))}

      <Tap
        onPress={() =>
          setAddForm(makeInitialAddForm("phase", plan.id, plan.phases.length))
        }
        disabled={interactionLocked}
        style={[styles.addRow, interactionLocked && styles.disabled]}
        testID={`planning-add-phase-${messageId}`}
      >
        <Ionicons name="add-circle-outline" size={16} color={colors.brandPrimary} />
        <Text style={styles.addRowText}>Add phase</Text>
      </Tap>

      {pending ? (
        <View style={styles.pendingBanner} testID={`planning-draft-error-${messageId}`}>
          <Ionicons name="alert-circle" size={14} color={colors.error} />
          <View style={{ flex: 1 }}>
            <Text style={styles.errorText}>{pending.error}</Text>
          </View>
          <Tap
            onPress={retryPending}
            disabled={busy}
            style={styles.retryBtn}
            testID={`planning-operation-retry-${messageId}`}
          >
            <Text style={styles.retryBtnText}>Retry</Text>
          </Tap>
          <Tap onPress={clearPending} disabled={busy} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.onSurfaceSecondary} />
          </Tap>
        </View>
      ) : null}

      {applyError ? <Text style={styles.inlineWarning}>{applyError}</Text> : null}

      <Tap
        onPress={applyPlan}
        disabled={interactionLocked || !loaded}
        style={[styles.applyBtn, (interactionLocked || !loaded) && styles.disabled]}
        testID={`planning-draft-apply-${messageId}`}
      >
        {applying ? (
          <ActivityIndicator color={colors.onBrandPrimary} size="small" />
        ) : (
          <>
            <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} />
            <Text style={styles.applyBtnText}>Add this plan to Hymn</Text>
          </>
        )}
      </Tap>

      {/* Edit modal */}
      <EditFormModal
        visible={!!editForm}
        state={editForm}
        setState={setEditForm}
        busy={busy}
        onCancel={() => setEditForm(null)}
        onSave={saveEdit}
      />

      {/* Add modal */}
      <AddFormModal
        state={addForm}
        setState={setAddForm}
        busy={busy}
        onCancel={() => setAddForm(null)}
        onSave={saveAdd}
      />

      {/* Move-to modal */}
      <MoveTargetModal
        state={moveState}
        busy={busy}
        onCancel={() => setMoveState(null)}
        onPick={performMoveToOtherParent}
      />

      {/* Remove confirmation */}
      <ConfirmModal
        visible={!!removeState}
        title={removeState ? `Remove “${removeState.title}” from this draft plan?` : ""}
        message={
          removeState?.will_cascade
            ? "Its contained items will be removed too."
            : "This will remove it from the draft only. The permanent plan is not affected."
        }
        confirmLabel="Remove"
        danger
        busy={busy}
        error={pending?.error && removeState ? pending.error : null}
        onCancel={() => setRemoveState(null)}
        onConfirm={confirmRemove}
      />
    </View>
  );

  /* ---- helpers scoped to component --------------------------------- */
  function openEditForm(
    entity_type: EditFormState["entity_type"],
    ctx: {
      id: string;
      title: string;
      description?: string | null;
      target_date?: string | null;
      due_date?: string | null;
      priority?: "low" | "medium" | "high";
      prompt?: string;
      cadence?: PlanningRequiredCheckinDraft["cadence"];
    },
  ) {
    const base: EditFormState = {
      entity_type,
      entity_id: ctx.id,
      title: ctx.title || "",
      description: ctx.description || "",
      target_date: ctx.target_date || "",
      due_date: ctx.due_date || "",
      priority: ctx.priority || "medium",
      prompt: ctx.prompt || "",
      cadence: ctx.cadence || "weekly",
      original: {
        title: ctx.title || "",
        description: ctx.description || "",
        target_date: ctx.target_date || "",
        due_date: ctx.due_date || "",
        priority: ctx.priority || "medium",
        prompt: ctx.prompt || "",
        cadence: ctx.cadence || "weekly",
      },
    };
    setEditForm(base);
  }
}

/* -------------------------------------------------------------------- */
/*  Helpers                                                              */
/* -------------------------------------------------------------------- */

function makeInitialAddForm(
  kind: AddFormKind, parent_id: string, parent_child_count: number,
): AddFormState {
  return {
    kind,
    parent_id,
    parent_child_count,
    title: "",
    description: "",
    target_date: "",
    due_date: "",
    priority: "medium",
    first_milestone_title: "",
    first_task_title: "",
    first_checkin_title: "",
    prompt: "",
    cadence: "weekly",
  };
}

function countChildrenOfParent(
  plan: PlanningPlanDraft,
  entity_type: "milestone" | "task" | "required_checkin",
  parent_id: string,
): number {
  if (entity_type === "milestone") {
    const ph = plan.phases.find((p) => p.id === parent_id);
    return ph ? ph.milestones.length : 0;
  }
  if (entity_type === "task") {
    for (const ph of plan.phases) {
      const m = ph.milestones.find((mm) => mm.id === parent_id);
      if (m) return m.tasks.length;
    }
    return 0;
  }
  for (const ph of plan.phases) {
    for (const m of ph.milestones) {
      const t = m.tasks.find((tt) => tt.id === parent_id);
      if (t) return t.required_checkins.length;
    }
  }
  return 0;
}

function locateNode(
  plan: PlanningPlanDraft,
  entity_type: "phase" | "milestone" | "task" | "required_checkin",
  entity_id: string,
): { parent_id: string; index: number } | null {
  if (entity_type === "phase") {
    const idx = plan.phases.findIndex((p) => p.id === entity_id);
    return idx >= 0 ? { parent_id: plan.id, index: idx } : null;
  }
  for (const ph of plan.phases) {
    if (entity_type === "milestone") {
      const idx = ph.milestones.findIndex((m) => m.id === entity_id);
      if (idx >= 0) return { parent_id: ph.id, index: idx };
      continue;
    }
    for (const m of ph.milestones) {
      if (entity_type === "task") {
        const idx = m.tasks.findIndex((t) => t.id === entity_id);
        if (idx >= 0) return { parent_id: m.id, index: idx };
        continue;
      }
      for (const t of m.tasks) {
        const idx = t.required_checkins.findIndex((rc) => rc.id === entity_id);
        if (idx >= 0) return { parent_id: t.id, index: idx };
      }
    }
  }
  return null;
}

/* -------------------------------------------------------------------- */
/*  Sub-components                                                       */
/* -------------------------------------------------------------------- */

type PhaseCardProps = {
  phase: PlanningPhaseDraft;
  phaseIndex: number;
  totalPhases: number;
  planId: string;
  collapsed: boolean;
  onToggle: () => void;
  disabled: boolean;
  onEdit: (
    entity_type: "plan" | "phase" | "milestone" | "task" | "required_checkin",
    ctx: {
      id: string; title: string; description?: string | null; target_date?: string | null;
      due_date?: string | null; priority?: "low" | "medium" | "high";
      prompt?: string; cadence?: PlanningRequiredCheckinDraft["cadence"];
    },
  ) => void;
  onCopy: (entity_type: "phase" | "milestone" | "task" | "required_checkin", id: string) => void;
  onRemove: (entity_type: PlanningHierarchyEntityType, id: string, title: string) => void;
  onMoveWithin: (
    entity_type: PlanningHierarchyEntityType, id: string, parent_id: string, new_position: number,
  ) => void;
  onOpenMove: (
    entity_type: "milestone" | "task" | "required_checkin", id: string,
  ) => void;
  onAdd: (kind: AddFormKind, parent_id: string, parent_child_count: number) => void;
};

function PhaseCard(props: PhaseCardProps) {
  const {
    phase, phaseIndex, totalPhases, planId, collapsed, onToggle, disabled,
    onEdit, onCopy, onRemove, onMoveWithin, onOpenMove, onAdd,
  } = props;
  return (
    <View style={styles.phaseCard} testID={`planning-node-${phase.id}`}>
      <View style={styles.phaseHeader}>
        <Tap onPress={onToggle} hitSlop={8} style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
          <Ionicons name={collapsed ? "chevron-forward" : "chevron-down"} size={16} color={colors.onSurfaceSecondary} />
          <Text style={styles.phaseLabel}>Phase {phaseIndex + 1}</Text>
          <Text style={styles.phaseTitle} numberOfLines={2}>{phase.title}</Text>
        </Tap>
        <NodeActions
          disabled={disabled}
          nodeId={phase.id}
          isFirst={phaseIndex === 0}
          isLast={phaseIndex === totalPhases - 1}
          onEdit={() => onEdit("phase", { id: phase.id, title: phase.title, description: phase.description })}
          onCopy={() => onCopy("phase", phase.id)}
          onRemove={() => onRemove("phase", phase.id, phase.title)}
          onUp={() => onMoveWithin("phase", phase.id, planId, phaseIndex /* zero-based → position i */)}
          onDown={() => onMoveWithin("phase", phase.id, planId, phaseIndex + 2)}
          canMove={false}
        />
      </View>
      {phase.description ? (
        <Text style={styles.phaseDescription}>{phase.description}</Text>
      ) : null}
      {!collapsed ? (
        <View style={styles.phaseBody}>
          {phase.milestones.map((m, mi) => (
            <MilestoneCard
              key={m.id}
              milestone={m}
              phaseIndex={phaseIndex}
              milestoneIndex={mi}
              parentPhaseId={phase.id}
              totalMilestones={phase.milestones.length}
              disabled={disabled}
              onEdit={onEdit}
              onCopy={onCopy}
              onRemove={onRemove}
              onMoveWithin={onMoveWithin}
              onOpenMove={onOpenMove}
              onAdd={onAdd}
            />
          ))}
          <Tap
            onPress={() => onAdd("milestone", phase.id, phase.milestones.length)}
            disabled={disabled}
            style={[styles.addRow, disabled && styles.disabled]}
          >
            <Ionicons name="add-circle-outline" size={14} color={colors.brandPrimary} />
            <Text style={styles.addRowText}>Add milestone</Text>
          </Tap>
        </View>
      ) : null}
    </View>
  );
}

type MilestoneCardProps = {
  milestone: PlanningMilestoneDraft;
  phaseIndex: number;
  milestoneIndex: number;
  parentPhaseId: string;
  totalMilestones: number;
  disabled: boolean;
  onEdit: PhaseCardProps["onEdit"];
  onCopy: PhaseCardProps["onCopy"];
  onRemove: PhaseCardProps["onRemove"];
  onMoveWithin: PhaseCardProps["onMoveWithin"];
  onOpenMove: PhaseCardProps["onOpenMove"];
  onAdd: PhaseCardProps["onAdd"];
};

function MilestoneCard(props: MilestoneCardProps) {
  const {
    milestone, phaseIndex, milestoneIndex, parentPhaseId, totalMilestones, disabled,
    onEdit, onCopy, onRemove, onMoveWithin, onOpenMove, onAdd,
  } = props;
  return (
    <View style={styles.milestoneCard} testID={`planning-node-${milestone.id}`}>
      <View style={styles.milestoneHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.milestoneLabel}>
            Milestone {phaseIndex + 1}.{milestoneIndex + 1}
          </Text>
          <Text style={styles.milestoneTitle} numberOfLines={2}>{milestone.title}</Text>
          {milestone.target_date ? (
            <Text style={styles.metaText}>Target date: {milestone.target_date}</Text>
          ) : null}
          {milestone.description ? (
            <Text style={styles.milestoneDescription}>{milestone.description}</Text>
          ) : null}
        </View>
        <NodeActions
          disabled={disabled}
          nodeId={milestone.id}
          isFirst={milestoneIndex === 0}
          isLast={milestoneIndex === totalMilestones - 1}
          canMove
          onEdit={() =>
            onEdit("milestone", {
              id: milestone.id,
              title: milestone.title,
              description: milestone.description,
              target_date: milestone.target_date,
            })
          }
          onCopy={() => onCopy("milestone", milestone.id)}
          onRemove={() => onRemove("milestone", milestone.id, milestone.title)}
          onUp={() => onMoveWithin("milestone", milestone.id, parentPhaseId, milestoneIndex)}
          onDown={() => onMoveWithin("milestone", milestone.id, parentPhaseId, milestoneIndex + 2)}
          onMove={() => onOpenMove("milestone", milestone.id)}
        />
      </View>
      <View style={styles.taskBody}>
        {milestone.tasks.map((t, ti) => (
          <TaskCard
            key={t.id}
            task={t}
            phaseIndex={phaseIndex}
            milestoneIndex={milestoneIndex}
            taskIndex={ti}
            parentMilestoneId={milestone.id}
            totalTasks={milestone.tasks.length}
            disabled={disabled}
            onEdit={onEdit}
            onCopy={onCopy}
            onRemove={onRemove}
            onMoveWithin={onMoveWithin}
            onOpenMove={onOpenMove}
            onAdd={onAdd}
          />
        ))}
        <Tap
          onPress={() => onAdd("task", milestone.id, milestone.tasks.length)}
          disabled={disabled}
          style={[styles.addRow, disabled && styles.disabled]}
        >
          <Ionicons name="add-circle-outline" size={14} color={colors.brandPrimary} />
          <Text style={styles.addRowText}>Add task</Text>
        </Tap>
      </View>
    </View>
  );
}

type TaskCardProps = {
  task: PlanningTaskDraft;
  phaseIndex: number;
  milestoneIndex: number;
  taskIndex: number;
  parentMilestoneId: string;
  totalTasks: number;
  disabled: boolean;
  onEdit: PhaseCardProps["onEdit"];
  onCopy: PhaseCardProps["onCopy"];
  onRemove: PhaseCardProps["onRemove"];
  onMoveWithin: PhaseCardProps["onMoveWithin"];
  onOpenMove: PhaseCardProps["onOpenMove"];
  onAdd: PhaseCardProps["onAdd"];
};

function TaskCard(props: TaskCardProps) {
  const {
    task, phaseIndex, milestoneIndex, taskIndex, parentMilestoneId, totalTasks,
    disabled, onEdit, onCopy, onRemove, onMoveWithin, onOpenMove, onAdd,
  } = props;
  return (
    <View style={styles.taskCard} testID={`planning-node-${task.id}`}>
      <View style={styles.taskHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.taskLabel}>
            Task {phaseIndex + 1}.{milestoneIndex + 1}.{taskIndex + 1}
          </Text>
          <Text style={styles.taskTitle} numberOfLines={2}>{task.title}</Text>
          <View style={styles.taskMetaRow}>
            {task.priority ? (
              <Text style={styles.priorityChip}>{titleCase(task.priority)}</Text>
            ) : null}
            {task.due_date ? (
              <Text style={styles.metaText}>Due {formatDay(task.due_date)}</Text>
            ) : null}
          </View>
          {task.description ? (
            <Text style={styles.taskDescription}>{task.description}</Text>
          ) : null}
        </View>
        <NodeActions
          disabled={disabled}
          nodeId={task.id}
          isFirst={taskIndex === 0}
          isLast={taskIndex === totalTasks - 1}
          canMove
          onEdit={() =>
            onEdit("task", {
              id: task.id, title: task.title, description: task.description,
              due_date: task.due_date, priority: task.priority,
            })
          }
          onCopy={() => onCopy("task", task.id)}
          onRemove={() => onRemove("task", task.id, task.title)}
          onUp={() => onMoveWithin("task", task.id, parentMilestoneId, taskIndex)}
          onDown={() => onMoveWithin("task", task.id, parentMilestoneId, taskIndex + 2)}
          onMove={() => onOpenMove("task", task.id)}
        />
      </View>
      <View style={styles.checkinBody}>
        {task.required_checkins.map((rc, ri) => (
          <View key={rc.id} style={styles.checkinRow} testID={`planning-node-${rc.id}`}>
            <View style={{ flex: 1 }}>
              <Text style={styles.checkinLabel}>Check-in</Text>
              <Text style={styles.checkinTitle}>{rc.title}</Text>
              <Text style={styles.checkinPrompt}>“{rc.prompt}”</Text>
              <Text style={styles.metaText}>{titleCase(rc.cadence)}</Text>
            </View>
            <NodeActions
              disabled={disabled}
              nodeId={rc.id}
              isFirst={ri === 0}
              isLast={ri === task.required_checkins.length - 1}
              canMove
              onEdit={() =>
                onEdit("required_checkin", {
                  id: rc.id, title: rc.title, prompt: rc.prompt, cadence: rc.cadence,
                })
              }
              onCopy={() => onCopy("required_checkin", rc.id)}
              onRemove={() => onRemove("required_checkin", rc.id, rc.title)}
              onUp={() => onMoveWithin("required_checkin", rc.id, task.id, ri)}
              onDown={() => onMoveWithin("required_checkin", rc.id, task.id, ri + 2)}
              onMove={() => onOpenMove("required_checkin", rc.id)}
            />
          </View>
        ))}
        <Tap
          onPress={() => onAdd("required_checkin", task.id, task.required_checkins.length)}
          disabled={disabled}
          style={[styles.addRow, disabled && styles.disabled]}
        >
          <Ionicons name="add-circle-outline" size={14} color={colors.brandPrimary} />
          <Text style={styles.addRowText}>Add check-in</Text>
        </Tap>
      </View>
    </View>
  );
}

type NodeActionsProps = {
  disabled: boolean;
  nodeId: string;
  isFirst: boolean;
  isLast: boolean;
  canMove: boolean;
  onEdit: () => void;
  onCopy: () => void;
  onRemove: () => void;
  onUp: () => void;
  onDown: () => void;
  onMove?: () => void;
};

function NodeActions(props: NodeActionsProps) {
  const { disabled, nodeId, isFirst, isLast, canMove, onEdit, onCopy, onRemove, onUp, onDown, onMove } = props;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  // Every option must close the action menu BEFORE invoking its callback so
  // that a subsequently-opened modal (Edit / Remove / Move to…) is never
  // stacked behind the action menu overlay.
  const run = useCallback((fn: () => void) => {
    setOpen(false);
    fn();
  }, []);
  return (
    <>
      <Tap
        onPress={() => setOpen(true)}
        disabled={disabled}
        hitSlop={6}
        style={[styles.actionsTrigger, disabled && styles.disabled]}
        testID={`planning-node-actions-${nodeId}`}
      >
        <Ionicons
          name="ellipsis-horizontal"
          size={14}
          color={disabled ? colors.onSurfaceTertiary : colors.onSurfaceSecondary}
        />
        <Text
          style={[
            styles.actionsTriggerText,
            disabled && { color: colors.onSurfaceTertiary },
          ]}
        >
          Actions
        </Text>
      </Tap>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={styles.backdrop} onPress={close}>
          <Pressable style={styles.menuCard} onPress={(e) => e.stopPropagation && e.stopPropagation()}>
            <MenuOption
              testID={`planning-node-up-${nodeId}`}
              disabled={isFirst}
              onPress={() => run(onUp)}
              label="Move up"
              iconName="chevron-up"
            />
            <MenuOption
              testID={`planning-node-down-${nodeId}`}
              disabled={isLast}
              onPress={() => run(onDown)}
              label="Move down"
              iconName="chevron-down"
            />
            {canMove && onMove ? (
              <MenuOption
                testID={`planning-node-move-${nodeId}`}
                onPress={() => run(onMove)}
                label="Move to…"
                iconName="git-branch-outline"
              />
            ) : null}
            <MenuOption
              testID={`planning-node-edit-${nodeId}`}
              onPress={() => run(onEdit)}
              label="Edit"
              iconName="pencil"
            />
            <MenuOption
              testID={`planning-node-copy-${nodeId}`}
              onPress={() => run(onCopy)}
              label="Copy"
              iconName="copy-outline"
            />
            <MenuOption
              testID={`planning-node-remove-${nodeId}`}
              onPress={() => run(onRemove)}
              label="Remove"
              iconName="trash-outline"
              danger
            />
            <Tap
              onPress={close}
              style={styles.menuCancelRow}
            >
              <Text style={styles.menuCancelText}>Cancel</Text>
            </Tap>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function MenuOption({
  testID, disabled, onPress, label, iconName, danger,
}: {
  testID: string;
  disabled?: boolean;
  onPress: () => void;
  label: string;
  iconName: React.ComponentProps<typeof Ionicons>["name"];
  danger?: boolean;
}) {
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      style={[styles.menuOptionRow, disabled && styles.disabled]}
      testID={testID}
    >
      <Ionicons
        name={iconName}
        size={16}
        color={
          disabled
            ? colors.onSurfaceTertiary
            : danger
            ? colors.error
            : colors.onSurfaceSecondary
        }
      />
      <Text
        style={[
          styles.menuOptionText,
          disabled && { color: colors.onSurfaceTertiary },
          danger && !disabled && { color: colors.error, fontWeight: "600" },
        ]}
      >
        {label}
      </Text>
    </Tap>
  );
}

/* -------------------------------------------------------------------- */
/*  Read-only render                                                     */
/* -------------------------------------------------------------------- */

function RenderPlanReadOnly({ plan }: { plan: PlanningPlanDraft }) {
  return (
    <View>
      {plan.phases.map((phase, pi) => (
        <View key={phase.id} style={styles.phaseCard}>
          <Text style={styles.phaseLabel}>Phase {pi + 1}</Text>
          <Text style={styles.phaseTitle}>{phase.title}</Text>
          {phase.milestones.map((m, mi) => (
            <View key={m.id} style={styles.milestoneCard}>
              <Text style={styles.milestoneLabel}>Milestone {pi + 1}.{mi + 1}</Text>
              <Text style={styles.milestoneTitle}>{m.title}</Text>
              {m.tasks.map((t, ti) => (
                <View key={t.id} style={styles.taskCard}>
                  <Text style={styles.taskLabel}>Task {pi + 1}.{mi + 1}.{ti + 1}</Text>
                  <Text style={styles.taskTitle}>{t.title}</Text>
                  {t.required_checkins.map((rc) => (
                    <View key={rc.id} style={styles.checkinRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.checkinLabel}>Check-in</Text>
                        <Text style={styles.checkinTitle}>{rc.title}</Text>
                        <Text style={styles.checkinPrompt}>“{rc.prompt}”</Text>
                        <Text style={styles.metaText}>{titleCase(rc.cadence)}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/* -------------------------------------------------------------------- */
/*  Modals                                                                */
/* -------------------------------------------------------------------- */

function EditFormModal({
  visible, state, setState, busy, onCancel, onSave,
}: {
  visible: boolean;
  state: EditFormState | null;
  setState: React.Dispatch<React.SetStateAction<EditFormState | null>>;
  busy: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!state) return null;
  const t = state.entity_type;
  const canSave =
    !!state.title.trim() && (t !== "required_checkin" || !!state.prompt.trim());
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          <ScrollView>
            <Text style={styles.modalTitle}>Edit {titleCase(t.replace("_", " "))}</Text>
            <LabelledInput
              label={t === "required_checkin" ? "Check-in name" : "Title"}
              value={state.title}
              onChangeText={(v) => setState((s) => (s ? { ...s, title: v } : s))}
            />
            {t === "phase" || t === "milestone" || t === "task" ? (
              <LabelledInput
                label="Description"
                value={state.description}
                onChangeText={(v) => setState((s) => (s ? { ...s, description: v } : s))}
                multiline
              />
            ) : null}
            {t === "milestone" ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Target date</Text>
                <DateTimeField
                  mode="date"
                  value={state.target_date}
                  onChange={(v) => setState((s) => (s ? { ...s, target_date: v } : s))}
                  clearable
                />
              </View>
            ) : null}
            {t === "task" ? (
              <>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Due date</Text>
                  <DateTimeField
                    mode="date"
                    value={state.due_date}
                    onChange={(v) => setState((s) => (s ? { ...s, due_date: v } : s))}
                    clearable
                  />
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Priority</Text>
                  <ChoiceChips
                    choices={PRIORITY_CHOICES}
                    value={state.priority}
                    onChange={(v) => setState((s) => (s ? { ...s, priority: v } : s))}
                  />
                </View>
              </>
            ) : null}
            {t === "required_checkin" ? (
              <>
                <LabelledInput
                  label="What should Hymn ask?"
                  value={state.prompt}
                  onChangeText={(v) => setState((s) => (s ? { ...s, prompt: v } : s))}
                  multiline
                />
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Cadence</Text>
                  <ChoiceChips
                    choices={CADENCE_CHOICES}
                    value={state.cadence}
                    onChange={(v) => setState((s) => (s ? { ...s, cadence: v } : s))}
                  />
                </View>
              </>
            ) : null}
          </ScrollView>
          <View style={styles.modalRow}>
            <Tap onPress={onCancel} disabled={busy} style={[styles.btn, styles.btnSecondary]}>
              <Text style={styles.btnSecondaryText}>Cancel</Text>
            </Tap>
            <Tap
              onPress={onSave}
              disabled={busy || !canSave}
              style={[styles.btn, styles.btnPrimary, (busy || !canSave) && styles.disabled]}
            >
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.btnPrimaryText}>Saving…</Text></View> : <Text style={styles.btnPrimaryText}>Save</Text>}
            </Tap>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function AddFormModal({
  state, setState, busy, onCancel, onSave,
}: {
  state: AddFormState | null;
  setState: React.Dispatch<React.SetStateAction<AddFormState | null>>;
  busy: boolean;
  onCancel: () => void;
  onSave: () => void;
}) {
  if (!state) return null;
  const kind = state.kind;
  const trim = (v: string) => v.trim();
  const canSave = (() => {
    if (!trim(state.title)) return false;
    if (kind === "required_checkin") return !!trim(state.prompt);
    if (kind === "task")
      return !!trim(state.first_checkin_title) && !!trim(state.prompt);
    if (kind === "milestone")
      return (
        !!trim(state.first_task_title) &&
        !!trim(state.first_checkin_title) &&
        !!trim(state.prompt)
      );
    if (kind === "phase")
      return (
        !!trim(state.first_milestone_title) &&
        !!trim(state.first_task_title) &&
        !!trim(state.first_checkin_title) &&
        !!trim(state.prompt)
      );
    return false;
  })();
  const heading =
    kind === "phase" ? "Add phase" :
    kind === "milestone" ? "Add milestone" :
    kind === "task" ? "Add task" : "Add check-in";
  const nameLabel =
    kind === "phase" ? "Phase name" :
    kind === "milestone" ? "Milestone name" :
    kind === "task" ? "Task name" : "Check-in name";
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          <ScrollView>
            <Text style={styles.modalTitle}>{heading}</Text>
            <LabelledInput
              label={nameLabel}
              value={state.title}
              onChangeText={(v) => setState((s) => (s ? { ...s, title: v } : s))}
            />
            {kind === "phase" || kind === "milestone" || kind === "task" ? (
              <LabelledInput
                label={kind === "phase" ? "Phase description (optional)" : "Description (optional)"}
                value={state.description}
                onChangeText={(v) => setState((s) => (s ? { ...s, description: v } : s))}
                multiline
              />
            ) : null}
            {kind === "milestone" ? (
              <View style={styles.field}>
                <Text style={styles.fieldLabel}>Target date (optional)</Text>
                <DateTimeField
                  mode="date"
                  value={state.target_date}
                  onChange={(v) => setState((s) => (s ? { ...s, target_date: v } : s))}
                  clearable
                />
              </View>
            ) : null}
            {kind === "task" ? (
              <>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Due date (optional)</Text>
                  <DateTimeField
                    mode="date"
                    value={state.due_date}
                    onChange={(v) => setState((s) => (s ? { ...s, due_date: v } : s))}
                    clearable
                  />
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Priority</Text>
                  <ChoiceChips
                    choices={PRIORITY_CHOICES}
                    value={state.priority}
                    onChange={(v) => setState((s) => (s ? { ...s, priority: v } : s))}
                  />
                </View>
              </>
            ) : null}
            {kind === "phase" ? (
              <LabelledInput
                label="First milestone name"
                value={state.first_milestone_title}
                onChangeText={(v) => setState((s) => (s ? { ...s, first_milestone_title: v } : s))}
              />
            ) : null}
            {kind === "phase" || kind === "milestone" ? (
              <LabelledInput
                label="First task name"
                value={state.first_task_title}
                onChangeText={(v) => setState((s) => (s ? { ...s, first_task_title: v } : s))}
              />
            ) : null}
            {kind === "phase" || kind === "milestone" || kind === "task" ? (
              <LabelledInput
                label="First check-in name"
                value={state.first_checkin_title}
                onChangeText={(v) => setState((s) => (s ? { ...s, first_checkin_title: v } : s))}
              />
            ) : null}
            <LabelledInput
              label="What should Hymn ask?"
              value={state.prompt}
              onChangeText={(v) => setState((s) => (s ? { ...s, prompt: v } : s))}
              multiline
            />
            <View style={styles.field}>
              <Text style={styles.fieldLabel}>Check-in cadence</Text>
              <ChoiceChips
                choices={CADENCE_CHOICES}
                value={state.cadence}
                onChange={(v) => setState((s) => (s ? { ...s, cadence: v } : s))}
              />
            </View>
          </ScrollView>
          <View style={styles.modalRow}>
            <Tap onPress={onCancel} disabled={busy} style={[styles.btn, styles.btnSecondary]}>
              <Text style={styles.btnSecondaryText}>Cancel</Text>
            </Tap>
            <Tap
              onPress={onSave}
              disabled={busy || !canSave}
              style={[styles.btn, styles.btnPrimary, (busy || !canSave) && styles.disabled]}
            >
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.btnPrimaryText}>Adding…</Text></View> : <Text style={styles.btnPrimaryText}>Add</Text>}
            </Tap>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function MoveTargetModal({
  state, busy, onCancel, onPick,
}: {
  state: MoveState | null;
  busy: boolean;
  onCancel: () => void;
  onPick: (parent_id: string) => void;
}) {
  if (!state) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          <Text style={styles.modalTitle}>Move to…</Text>
          <ScrollView style={{ maxHeight: 320 }}>
            {state.options.length === 0 ? (
              <Text style={styles.mutedText}>Nowhere else to move this yet.</Text>
            ) : (
              state.options.map((opt) => (
                <Tap
                  key={opt.id}
                  onPress={() => onPick(opt.id)}
                  disabled={busy}
                  style={styles.destRow}
                >
                  <Ionicons name="chevron-forward" size={14} color={colors.onSurfaceSecondary} />
                  <Text style={styles.destText}>{opt.label}</Text>
                </Tap>
              ))
            )}
          </ScrollView>
          <View style={styles.modalRow}>
            <Tap onPress={onCancel} disabled={busy} style={[styles.btn, styles.btnSecondary]}>
              <Text style={styles.btnSecondaryText}>Close</Text>
            </Tap>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/* -------------------------------------------------------------------- */
/*  Small inputs                                                          */
/* -------------------------------------------------------------------- */

function LabelledInput({
  label, value, onChangeText, multiline,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        style={[styles.input, multiline && { minHeight: 60, textAlignVertical: "top" }]}
        multiline={multiline}
        placeholderTextColor={colors.onSurfaceTertiary}
      />
    </View>
  );
}

function ChoiceChips<T extends string>({
  choices, value, onChange,
}: {
  choices: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.chipsRow}>
      {choices.map((c) => (
        <Tap
          key={c.value}
          onPress={() => onChange(c.value)}
          style={[styles.chip, value === c.value && styles.chipActive]}
        >
          <Text style={[styles.chipText, value === c.value && styles.chipTextActive]}>{c.label}</Text>
        </Tap>
      ))}
    </View>
  );
}

function titleCase(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* -------------------------------------------------------------------- */
/*  Styles                                                                */
/* -------------------------------------------------------------------- */

const styles = StyleSheet.create({
  card: {
    marginTop: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.brandPrimary,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    maxWidth: "96%",
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerLabel: {
    ...typography.label,
    color: colors.onSurfaceTertiary, letterSpacing: 1.5,
  },
  headerTitle: {
    ...typography.small,
    fontFamily: fonts.bodyBold,
    color: colors.onSurface,
  },
  rowGap: { flexDirection: "row", alignItems: "center", gap: 8 },
  mutedText: { ...typography.small, color: colors.onSurfaceSecondary },
  inlineNotice: {
    ...typography.small,
    color: colors.onSurfaceSecondary,  fontStyle: "italic",
    backgroundColor: colors.brandTertiary,
    padding: spacing.sm, borderRadius: radius.sm,
  },
  inlineWarning: {
    ...typography.small,
    color: colors.warning,  backgroundColor: colors.warning + "18",
    padding: spacing.sm, borderRadius: radius.sm,
  },
  errorText: { ...typography.small, color: colors.error,  flex: 1 },
  appliedText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.success },

  phaseCard: {
    marginTop: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    padding: spacing.md,
    borderLeftWidth: 3, borderLeftColor: colors.brandPrimary,
    gap: spacing.xs,
  },
  phaseHeader: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  phaseLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5 },
  phaseTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface,  flex: 1 },
  phaseDescription: { ...typography.small, color: colors.onSurfaceSecondary, marginLeft: 22 },
  phaseBody: { marginTop: spacing.sm, gap: spacing.xs, marginLeft: spacing.sm },

  milestoneCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.sm,
    borderLeftWidth: 2, borderLeftColor: colors.brandSecondary,
    gap: 2,
  },
  milestoneHeader: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  milestoneLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.2 },
  milestoneTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
  milestoneDescription: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 2 },
  taskBody: { marginTop: spacing.xs, gap: 4, marginLeft: spacing.sm },

  taskCard: {
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.sm,
    padding: spacing.sm,
    borderLeftWidth: 2, borderLeftColor: colors.brandTertiary,
    gap: 2,
  },
  taskHeader: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  taskLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.2 },
  taskTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
  taskDescription: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 2 },
  taskMetaRow: { flexDirection: "row", gap: 6, marginTop: 2, alignItems: "center", flexWrap: "wrap" },
  priorityChip: {
    ...typography.small,
    color: colors.onBrandTertiary, backgroundColor: colors.brandTertiary,
    paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, overflow: "hidden",
  },
  metaText: { ...typography.small, color: colors.onSurfaceSecondary },
  checkinBody: { marginTop: spacing.xs, gap: 4, marginLeft: spacing.sm },

  checkinRow: {
    flexDirection: "row", alignItems: "flex-start", gap: 6,
    backgroundColor: colors.surface, borderRadius: radius.sm,
    padding: spacing.sm, borderLeftWidth: 2, borderLeftColor: colors.borderStrong,
  },
  checkinLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.2 },
  checkinTitle: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  checkinPrompt: { ...typography.small, color: colors.onSurfaceSecondary, fontStyle: "italic", marginTop: 2 },

  addRow: {
    flexDirection: "row", alignItems: "center", gap: 6,
    marginTop: spacing.xs,
  },
  addRowText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.brandPrimary },
  disabled: { opacity: 0.5 },

  actionsRow: { flexDirection: "row", gap: 2, alignItems: "center" },
  iconBtn: {
    padding: 4, borderRadius: radius.sm,
  },
  iconBtnDisabled: { opacity: 0.4 },
  // Batch 2B9.1 — visible-label Actions trigger and menu.
  actionsTrigger: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.borderStrong,
  },
  actionsTriggerText: {
    ...typography.small,
    fontFamily: fonts.bodyBold,
    color: colors.onSurfaceSecondary,
  },
  editPlanBtn: {
    flexDirection: "row", alignItems: "center", gap: 4,
    paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary,
  },
  editPlanBtnText: {
    ...typography.small,
    fontFamily: fonts.bodyBold,
    color: colors.brandPrimary,
  },
  menuCard: {
    width: "100%", maxWidth: 360, backgroundColor: colors.surface,
    borderRadius: radius.lg, padding: spacing.sm, gap: 2,
  },
  menuOptionRow: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: 12,
    borderRadius: radius.sm,
  },
  menuOptionText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  menuCancelRow: {
    marginTop: spacing.xs, paddingVertical: 12,
    alignItems: "center", borderTopWidth: 1, borderTopColor: colors.border,
  },
  menuCancelText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurfaceSecondary },

  applyBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    backgroundColor: colors.brandPrimary, paddingVertical: 12, borderRadius: radius.pill,
    marginTop: spacing.sm,
  },
  applyBtnText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },

  pendingBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: colors.error + "12", borderRadius: radius.sm, padding: spacing.sm,
  },
  retryBtn: {
    backgroundColor: colors.error, paddingHorizontal: 12, paddingVertical: 6,
    borderRadius: radius.pill,
  },
  retryBtnText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onError },

  backdrop: {
    flex: 1, backgroundColor: "rgba(30,30,28,0.55)",
    alignItems: "center", justifyContent: "center", padding: spacing.lg,
  },
  modalCard: {
    width: "100%", maxWidth: 420, backgroundColor: colors.surface,
    borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, maxHeight: "90%",
  },
  modalTitle: {
    ...typography.heading,
    fontFamily: fonts.displayBold,
    color: colors.onSurface,
    marginBottom: spacing.xs,
  },
  modalRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  field: { marginTop: spacing.sm, gap: 4 },
  fieldLabel: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurfaceSecondary },
  input: {
    ...typography.small,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md, paddingVertical: 10,
    color: colors.onSurface,
  },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 },
  chip: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary,
  },
  chipActive: { backgroundColor: colors.brandPrimary },
  chipText: { ...typography.small, color: colors.onSurface },
  chipTextActive: { color: colors.onBrandPrimary, fontWeight: "600" },
  destRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10 },
  destText: { ...typography.small, color: colors.onSurface, flex: 1 },
  btn: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  btnSecondary: { backgroundColor: colors.surfaceSecondary },
  btnSecondaryText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  btnPrimary: { backgroundColor: colors.brandPrimary },
  btnPrimaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },
  secondaryBtn: {
    marginTop: spacing.sm, paddingVertical: 10, borderRadius: radius.pill,
    backgroundColor: colors.surfaceSecondary, alignItems: "center",
  },
  secondaryBtnText: { ...typography.small, color: colors.onSurface },
});
