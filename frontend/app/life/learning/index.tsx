import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import { LinkButton, ls } from "@/src/components/learning/bits";
import { isActive, isBehind, paceText } from "@/src/lib/learning";
import { formatDuration, statusWords } from "@/src/lib/format";
import { colors, spacing } from "@/src/lib/theme";

/** Learning journeys. */
export default function LearningList() {
  const router = useRouter();
  const [list, setList] = useState<any[] | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.listLearning();
      setList(Array.isArray(res) ? res : (res as any)?.journeys ?? []);
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Learning couldn't load.");
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const open = (j: any) => router.push({ pathname: isActive(j) ? "/life/learning/today" : "/life/learning/[id]", params: { id: j.id } } as any);

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title="Learning" testID="learning" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Text variant="small" color={colors.error} testID="learning-error">{error}</Text> : null}
        {list === null && !error ? <SkeletonScreen kind="list" rows={3} header={false} /> : null}
        {list && list.length === 0 ? (
          <Text color={colors.onSurfaceSecondary} testID="learning-empty">Nothing you&apos;re learning yet.</Text>
        ) : null}
        {list && list.length > 0 ? (
          <View testID="learning-list">
            <SectionLabel>Your journeys</SectionLabel>
            {list.map((j, i) => {
              const pace = paceText(j.pace);
              const mins = Number(j.today_minutes ?? 0);
              const sub = [statusWords(j.status), pace, mins > 0 ? `${formatDuration(mins)} today` : ""].filter(Boolean).join(" · ");
              return (
                <ListRow
                  key={j.id}
                  index={i}
                  title={j.title ?? j.goal ?? "Learning"}
                  subtitle={sub}
                  value={isBehind(j.pace) ? <Text variant="small" color={colors.warning}>●</Text> : undefined}
                  onPress={() => open(j)}
                  last={i === list.length - 1}
                  testID={`learning-row-${j.id}`}
                />
              );
            })}
          </View>
        ) : null}
        <Button title="Start learning something" onPress={() => router.push("/life/learning/start" as any)} style={{ marginTop: spacing.lg }} testID="learning-start" />
        <LinkButton label="Older learning goals" color={colors.onSurfaceSecondary} onPress={() => router.push("/(tabs)/knowledge" as any)} testID="learning-older" />
      </ScrollView>
    </SafeAreaView>
  );
}
