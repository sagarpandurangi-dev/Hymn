import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { statusWords } from "@/src/lib/format";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type Project = { id: string; title: string; status: string; description: string };

export default function ProjectsScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);

  const load = useCallback(async () => {
    try {
      const items = await api.listProjects();
      setProjects(items);
    } finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="projects-screen">
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="projects-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        <Text style={styles.headerTitle}>Projects</Text>
        <Tap onPress={() => router.push("/projects/add")} testID="projects-add-button" hitSlop={12}>
          <Ionicons name="add" size={24} color={colors.onSurface} />
        </Tap>
      </View>

      {loading ? (
        <View style={styles.center}><SkeletonScreen kind="list" header={false} /></View>
      ) : projects.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="briefcase-outline" size={40} color={colors.onSurfaceTertiary} />
          <Text style={styles.emptyTitle}>No projects yet.</Text>
          <Tap onPress={() => router.push("/projects/add")} style={styles.emptyCta} testID="projects-empty-add-button">
            <Text style={styles.emptyCtaText}>Add project</Text>
          </Tap>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}>
          {projects.map((p) => (
            <Tap key={p.id} onPress={() => router.push(`/projects/${p.id}`)} style={styles.card} testID={`project-row-${p.id}`}>
              <Text style={styles.status}>{statusWords(p.status)}</Text>
              <Text style={styles.title} numberOfLines={2}>{p.title}</Text>
              {p.description ? <Text style={styles.desc} numberOfLines={2}>{p.description}</Text> : null}
            </Tap>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface, marginTop: spacing.lg },
  emptyCta: { marginTop: spacing.lg, backgroundColor: colors.onSurface, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: radius.pill },
  emptyCtaText: { color: colors.onSurfaceInverse, fontWeight: "600" },
  card: { backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg },
  status: { ...typography.label, color: colors.onSurfaceTertiary, letterSpacing: 1.5, marginBottom: 4 },
  title: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  desc: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 4 },
});
