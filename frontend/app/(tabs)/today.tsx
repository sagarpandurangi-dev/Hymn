import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, type TodayScreen, type TodayThing } from "@/src/lib/api";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";
import { routeFor } from "@/src/lib/screens";
import HeaderAvatar from "@/src/components/HeaderAvatar";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Tap from "@/src/components/ui/Tap";
import CountUp from "@/src/components/ui/CountUp";
import NeedsYou from "@/src/components/today/NeedsYou";
import ShareBar from "@/src/components/ui/ShareBar";
import ThingRow, { AllDone } from "@/src/components/today/ThingRow";
import { errorHaptic, successHaptic } from "@/src/components/ui/haptics";
import { showToast } from "@/src/lib/toast";

const isDone = (t: TodayThing) => Boolean(t.done) || t.status === "done";

export default function TodayScreenView() {
  const router = useRouter();
  const [data, setData] = useState<TodayScreen | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>([]);
  // Finished rows leave the list 650 ms after the tick.
  const [goneIds, setGoneIds] = useState<string[]>([]);
  const [allDone, setAllDone] = useState(false);
  const [trialLeft, setTrialLeft] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [res, billing] = await Promise.all([api.getTodayScreen(), api.getBilling().catch(() => null)]);
      setData(res);
      setTrialLeft(billing?.in_trial ? Number(billing.trial_days_left ?? 0) : null);
      setDoneIds([]);
      setGoneIds([]);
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
    } catch (e: any) {
      setDoneIds((d) => d.filter((x) => x !== t.task_id));
      errorHaptic();
      showToast(e?.message || "Couldn't mark that done.");
      return;
    }
    const open = (data?.things ?? []).filter((x) => !isDone(x) && x.task_id !== t.task_id && !doneIds.includes(x.task_id));
    const left = open.length + Number(data?.more_things ?? 0);
    setTimeout(async () => {
      setGoneIds((g) => [...g, t.task_id]);
      if (left === 0) {
        setAllDone(true);
        successHaptic();
      } else {
        showToast(`Nice. ${left} left today.`);
        // Bring in the next task, if there is one.
        if (Number(data?.more_things ?? 0) > 0) {
          try {
            const res = await api.getTodayScreen();
            setData(res);
          } catch { /* keep what we have */ }
        }
      }
    }, 650);
  };

  const things = (data?.things ?? []).filter((t) => !goneIds.includes(t.task_id));
  const more = Number(data?.more_things ?? 0);
  const needs = data?.needs_you ?? [];
  const highlight = needs.length ? null : data?.highlight ?? null;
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
        refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={onRefresh} />}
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

        {!data && !error ? <SkeletonScreen kind="cards" header={false} /> : null}
        {!data && error ? (
          <View style={styles.empty} testID="today-error">
            <Text color={colors.onSurfaceSecondary}>Today couldn&apos;t load right now.</Text>
            <Tap style={styles.button} onPress={load} testID="today-retry">
              <Text color={colors.onBrandPrimary} style={styles.buttonText}>Try again</Text>
            </Tap>
          </View>
        ) : null}

        {data ? (
          <>
            {trialLeft !== null ? (
              <Tap onPress={() => router.push("/premium" as any)} style={styles.moreLink} testID="today-trial-line">
                <Text variant="small" color={colors.accent}>Premium trial: {trialLeft} day{trialLeft === 1 ? "" : "s"} left</Text>
              </Tap>
            ) : null}
            <NeedsYou items={needs} more={Number(data.needs_you_more ?? 0)} onChanged={load} />
            <SectionLabel>Your 3 things</SectionLabel>
            <View testID="card-upcoming-tasks">
              {allDone && things.length === 0 ? <AllDone /> : things.length === 0 ? (
                <View style={styles.empty} testID="today-things-empty">
                  <Text color={colors.onSurfaceSecondary}>Nothing due today.</Text>
                  <Tap style={styles.button} onPress={() => router.push("/tasks/add")} testID="today-add-task">
                    <Text color={colors.onBrandPrimary} style={styles.buttonText}>Add</Text>
                  </Tap>
                </View>
              ) : (
                things.map((t, i) => {
                  const done = isDone(t) || doneIds.includes(t.task_id);
                  return (
                    <ThingRow
                      key={t.task_id}
                      title={t.title}
                      note={t.note}
                      done={done}
                      last={i === things.length - 1}
                      onPress={() => tick(t)}
                      testID={`upcoming-task-row-${t.task_id}`}
                    />
                  );
                })
              )}
              {more > 0 ? (
                <Tap onPress={() => router.push("/tasks")} style={styles.moreLink} testID="upcoming-task-more">
                  <Text variant="small" color={colors.accent}>+{more} more</Text>
                </Tap>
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
                  <Card style={styles.half} index={1} testID="today-free-time">
                    <Text color={colors.onSurfaceSecondary}>Free {data.free_time.when ?? ""}</Text>
                    <CountUp variant="title" style={styles.bold} value={data.free_time.label ?? ""} />
                  </Card>
                ) : null}
                {data.money ? (
                  <Card style={styles.half} index={2} onPress={() => router.push("/(tabs)/finance")} testID="card-todays-spending">
                    <Text color={colors.onSurfaceSecondary}>{data.money.basis === "month" ? "Left to spend this month" : "Left to spend"}</Text>
                    <CountUp variant="title" style={styles.bold} numberOfLines={1} adjustsFontSizeToFit value={(data.money.label ?? "").replace("− ", "−")} />
                    {data.money.basis === "month" ? (
                      <>
                        <ShareBar share={Number(data.money.share_left ?? 0)} testID="today-money-bar" />
                        {data.money.of_label ? <Text variant="small" color={colors.onSurfaceSecondary} style={{ marginTop: spacing.xs }}>of {data.money.of_label}</Text> : null}
                      </>
                    ) : null}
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
