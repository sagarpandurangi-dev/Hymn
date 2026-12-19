import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { formatDay } from "@/src/lib/format";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import ConfirmModal from "@/src/components/ConfirmModal";
import { durationSuffix } from "@/src/components/DurationPicker";
import Tap from "@/src/components/ui/Tap";

export default function CheckinDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [c, setC] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const doc = await api.getCheckin(id);
      setC(doc);
    } finally { setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const doDelete = async () => {
    if (!id) return;
    setDeleteError(null); setDeleting(true);
    try {
      await api.deleteCheckin(id);
      setConfirmOpen(false);
      router.replace("/(tabs)/timeline");
    } catch (e: any) {
      setDeleteError(e?.message || "Could not delete");
    } finally { setDeleting(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="checkin-detail-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        {c && (
          <View style={styles.headerActions}>
            <Tap onPress={() => router.push(`/checkin/edit/${c.id}`)} testID="checkin-detail-edit-button" hitSlop={12}>
              <Text style={styles.edit}>Edit</Text>
            </Tap>
            <Tap onPress={() => setConfirmOpen(true)} testID="checkin-detail-delete-button" hitSlop={12}>
              <Ionicons name="trash-outline" size={20} color={colors.error} />
            </Tap>
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="detail" header={false} /></View>
      ) : c ? (
        <ScrollView contentContainerStyle={styles.scroll}>
          <Text style={styles.type}>{(c.type || "").toUpperCase()} CHECK-IN</Text>
          <Text style={styles.title} testID="checkin-detail-title">{c.title}</Text>
          <Text style={styles.meta} testID="checkin-detail-meta">{formatDay(c.date)} · {c.time}{durationSuffix(c.duration_minutes)}</Text>
          {c.notes ? <Text style={styles.notes} testID="checkin-detail-notes">{c.notes}</Text> : null}
          {c.attachment ? (
            <View style={styles.block}>
              <Text style={styles.blockLabel}>ATTACHMENT</Text>
              <Text style={styles.blockBody}>{c.attachment}</Text>
            </View>
          ) : null}
          {c.follow_up_task_id ? (
            <Text style={{ color: colors.brandPrimary, marginTop: spacing.lg }} testID="checkin-follow-up-marker">Follow-up task created ↗</Text>
          ) : null}
        </ScrollView>
      ) : null}

      <ConfirmModal
        visible={confirmOpen}
        title="Delete this check-in?"
        message="This will permanently remove the check-in."
        confirmLabel="Delete"
        danger
        busy={deleting}
        error={deleteError}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={doDelete}
        testID="checkin-delete-modal"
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
  type: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5, marginTop: spacing.md },
  title: { ...typography.title, fontFamily: fonts.displayBold, color: colors.onSurface,  marginTop: spacing.sm },
  meta: { ...typography.small, color: colors.onSurfaceSecondary,  marginTop: spacing.sm },
  notes: { ...typography.body, color: colors.onSurface,  marginTop: spacing.lg },
  block: { marginTop: spacing.lg },
  blockLabel: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5 },
  blockBody: { ...typography.small, color: colors.onSurface, marginTop: 4 },
  _unused: { borderRadius: radius.pill },
});
