import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import Animated, { ZoomIn } from "react-native-reanimated";

import { api, type TodayScreen, type TodayThing } from "@/src/lib/api";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";
import { routeFor } from "@/src/lib/screens";
import HeaderAvatar from "@/src/components/HeaderAvatar";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";

const isDone = (t: TodayThing) => Boolean(t.done) || t.status === "done";

function Check({ done }: { done: boolean }) {
  return (
    <View style={[styles.check, done && styles.checkDone]}>
      {done ? (
        <Animated.View entering={ZoomIn.duration(150)}>
          <Ionicons name="checkmark" size={16} color={colors.onBrandPrimary} />
        </Animated.View>
      ) : null}
    </View>
  );
}

export default function TodayScreenView() {
  const router = useRouter();
  const [data, setData] = useState<TodayScreen | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api.getTodayScreen();
      setData(res);
      setDoneIds([]);
      setError("");
    } catch (e: any) {
      setError(e?.message || "Today couldn't load.");
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const tick = async (t: TodayThing) => {
    if (isDone(t) || doneIds.includes(t.task_id)) return;
    setDoneIds((d) => [...d, t.task_id]);
    try {
      await api.updateTask(t.task_id, { status: "done" });
    } catch {
      setDoneIds((d) => d.filter((x) => x !== t.task_id));
    }
  };

  const things = data?.things ?? [];
  const more = Number(data?.more_things ?? 0);
  const highlight = data?.highlight ?? null;
  const highlightRoute = routeFor(highlight?.screen ?? highlight?.kind);
  const setupRoute = routeFor(data?.setup?.next?.screen);
  // "Good morning, Sagar" → name on its own bold line, like the mock-up.
  const greeting = data?.greeting ?? "Today";
  const comma = greeting.indexOf(", ");
  const greetHead = comma > 0 ? greeting.slice(0, comma + 1) : greeting;
  const greetName = comma > 0 ? greeting.slice(comma + 2) : "";

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brandPrimary} />}
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text color={colors.onSurfaceSecondary} testID="today-date-header">
              {data?.date_label ?? ""}
            </Text>
            <Text variant="display" style={styles.greeting} testID="today-greeting">
              {greetHead}
              {greetName ? <Text variant="display" style={styles.bold}>{`\n${greetName}`}</Text> : null}
              <Text variant="display" color={colors.accent}> ॥</Text>
            </Text>
          </View>
          <HeaderAvatar />
        </View>

        {!data && !error ? <ActivityIndicator style={{ marginTop: spacing.xxl }} color={colors.brandPrimary} /> : null}
        {!data && error ? (
          <View style={styles.empty} testID="today-error">
            <Text color={colors.onSurfaceSecondary}>Today couldn&apos;t load right now.</Text>
            <Pressable style={styles.button} onPress={load} testID="today-retry">
              <Text color={colors.onBrandPrimary} style={styles.buttonText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        {data ? (
          <>
            <SectionLabel>Your 3 things</SectionLabel>
            <View testID="card-upcoming-tasks">
              {things.length === 0 ? (
                <View style={styles.empty} testID="today-things-empty">
                  <Text color={colors.onSurfaceSecondary}>Nothing due today.</Text>
                  <Pressable style={styles.button} onPress={() => router.push("/tasks/add")} testID="today-add-task">
                    <Text color={colors.onBrandPrimary} style={styles.buttonText}>Add</Text>
                  </Pressable>
                </View>
              ) : (
                things.map((t, i) => {
                  const done = isDone(t) || doneIds.includes(t.task_id);
                  return (
                    <Pressable
                      key={t.task_id}
                      onPress={() => tick(t)}
                      style={[styles.thing, i < things.length - 1 && styles.divider]}
                      testID={`upcoming-task-row-${t.task_id}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: done }}
                    >
                      <Check done={done} />
                      <Text
                        style={[styles.thingTitle, done && styles.struck]}
                        color={done ? colors.onSurfaceTertiary : colors.onSurface}
                        numberOfLines={2}
                      >
                        {t.title}
                      </Text>
                      {t.note ? <Text color={colors.onSurfaceSecondary}>{t.note}</Text> : null}
                    </Pressable>
                  );
                })
              )}
              {more > 0 ? (
                <Pressable onPress={() => router.push("/tasks")} style={styles.moreLink} testID="upcoming-task-more">
                  <Text variant="small" color={colors.accent}>+{more} more</Text>
                </Pressable>
              ) : null}
            </View>

            {highlight ? (
              <Card
                variant="highlight"
                style={styles.block}
                onPress={highlightRoute ? () => router.push(highlightRoute as any) : undefined}
                testID="today-highlight"
              >
                {highlight.when ? <Text color={colors.onSurfaceSecondary}>{highlight.when}</Text> : null}
                <Text variant="title" style={styles.bold}>{highlight.title}</Text>
                {highlight.detail ? <Text color={colors.onSurfaceSecondary}>{highlight.detail}</Text> : null}
              </Card>
            ) : null}

            {data.free_time || data.money ? (
              <View style={[styles.pair, styles.block]}>
                {data.free_time ? (
                  <Card style={styles.half} testID="today-free-time">
                    <Text color={colors.onSurfaceSecondary}>Free {data.free_time.when ?? ""}</Text>
                    <Text variant="title" style={styles.bold}>{data.free_time.label ?? ""}</Text>
                  </Card>
                ) : null}
                {data.money ? (
                  <Card style={styles.half} onPress={() => router.push("/(tabs)/finance")} testID="card-todays-spending">
                    <Text color={colors.onSurfaceSecondary}>Left to spend</Text>
                    <Text variant="title" style={styles.bold} numberOfLines={1} adjustsFontSizeToFit>{(data.money.label ?? "").replace("− ", "−")}</Text>
                  </Card>
                ) : null}
              </View>
            ) : null}

            {data.review || data.setup ? (
              <View style={styles.block}>
                {data.review ? (
                  <ListRow
                    title={`Daily review · ${data.review.open ?? 0} waiting`}
                    onPress={() => router.push("/inbox/review")}
                    value={<Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />}
                    last={!data.setup}
                    testID="card-daily-review"
                  />
                ) : null}
                {data.setup ? (
                  <ListRow
                    title={`Finish setting up · ${data.setup.done} of ${data.setup.of}`}
                    subtitle={data.setup.next?.title}
                    onPress={setupRoute ? () => router.push(setupRoute as any) : undefined}
                    value={<Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />}
                    last
                    testID="setup-progress-card"
                  />
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  scroll: { paddingHorizontal: spacing.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xxxl * 2 },
  headerRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  greeting: { marginTop: spacing.xl, marginBottom: spacing.sm },
  bold: { fontFamily: fonts.displayBold },
  thing: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  thingTitle: { flex: 1 },
  struck: { textDecorationLine: "line-through" },
  check: {
    width: 26, height: 26, borderRadius: 7, borderWidth: 1.5, borderColor: colors.borderStrong,
    alignItems: "center", justifyContent: "center",
  },
  checkDone: { backgroundColor: colors.success, borderColor: colors.success },
  moreLink: { paddingVertical: spacing.sm, minHeight: 44, justifyContent: "center" },
  block: { marginTop: spacing.xl },
  pair: { flexDirection: "row", gap: spacing.lg },
  half: { flex: 1 },
  empty: { alignItems: "flex-start", gap: spacing.md, paddingVertical: spacing.md },
  button: {
    minHeight: 48, paddingHorizontal: spacing.xl, borderRadius: radius.button,
    backgroundColor: colors.brandPrimary, alignItems: "center", justifyContent: "center",
  },
  buttonText: { fontFamily: fonts.bodyBold },
});
