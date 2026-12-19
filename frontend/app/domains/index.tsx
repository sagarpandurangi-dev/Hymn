import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import ConfirmModal from "@/src/components/ConfirmModal";
import Tap from "@/src/components/ui/Tap";

type Domain = { id: string; name: string; is_default: boolean; created_at: string };

export default function DomainsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmFor, setConfirmFor] = useState<Domain | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const items = await api.listDomains();
      setDomains(items);
    } catch (e: any) {
      setError(e?.message || "Could not load");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const doDelete = async () => {
    if (!confirmFor) return;
    setDeleteError(null); setDeleting(true);
    try {
      await api.deleteDomain(confirmFor.id);
      setConfirmFor(null);
      await load();
    } catch (e: any) {
      setDeleteError(e?.message || "Could not delete");
    } finally { setDeleting(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="domains-screen">
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="domains-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        <Text style={styles.headerTitle}>Domains</Text>
        <Tap onPress={() => router.push("/domains/add")} testID="domains-add-button" hitSlop={12}>
          <Ionicons name="add" size={24} color={colors.onSurface} />
        </Tap>
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="list" header={false} /></View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>{error}</Text>
          <Tap onPress={load} style={styles.retry}><Text>Retry</Text></Tap>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {domains.map((d) => (
            <View key={d.id} style={styles.row} testID={`domain-row-${d.name}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{d.name}</Text>
                {d.is_default && <Text style={styles.badge}>DEFAULT</Text>}
              </View>
              <Tap
                onPress={() => router.push(`/domains/edit/${d.id}`)}
                testID={`domain-edit-${d.name}`}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="pencil-outline" size={18} color={colors.onSurfaceSecondary} />
              </Tap>
              <Tap
                onPress={() => { setDeleteError(null); setConfirmFor(d); }}
                testID={`domain-delete-${d.name}`}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={18} color={colors.error} />
              </Tap>
            </View>
          ))}
        </ScrollView>
      )}

      <ConfirmModal
        visible={!!confirmFor}
        title={`Delete "${confirmFor?.name || ""}"?`}
        message="This action cannot be undone. A domain can only be deleted when no goals are linked to it."
        confirmLabel="Delete"
        danger
        busy={deleting}
        error={deleteError}
        onCancel={() => setConfirmFor(null)}
        onConfirm={doDelete}
        testID="domain-delete-modal"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.sm },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorText: { color: colors.error, marginBottom: spacing.md },
  retry: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surfaceSecondary, borderRadius: radius.pill },
  row: {
    flexDirection: "row", alignItems: "center", gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  name: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  badge: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1, marginTop: 2 },
  iconBtn: { padding: spacing.xs },
});
