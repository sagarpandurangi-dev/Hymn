import { useCallback, useRef, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import UIText from "@/src/components/ui/Text";
import HeaderAvatar from "@/src/components/HeaderAvatar";
import Appear from "@/src/components/ui/Appear";
import CountUp from "@/src/components/ui/CountUp";
import Meter from "@/src/components/ui/Meter";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Card from "@/src/components/ui/Card";
import Tap from "@/src/components/ui/Tap";

const p2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "16 – 22 November" (or "28 December – 3 January"). */
const weekRange = (a?: string, b?: string) => {
  if (!a || !b) return "";
  const [, am, ad] = a.split("-").map(Number);
  const [, bm, bd] = b.split("-").map(Number);
  return am === bm ? `${ad} – ${bd} ${FULL_MONTHS[bm - 1]}` : `${ad} ${FULL_MONTHS[am - 1].slice(0, 3)} – ${bd} ${FULL_MONTHS[bm - 1].slice(0, 3)}`;
};
const addDays = (s: string, n: number) => {
  const [y, m, d] = s.split("-").map(Number);
  return iso(new Date(y, m - 1, d + n));
};
const h = (v: unknown) => {
  const n = Number(v ?? 0);
  return `${Number.isFinite(n) ? n.toFixed(1).replace(/\.0$/, "") : "0"}h`;
};
const signed = (v: unknown) => (Number(v) > 0 ? `+${h(v)}` : h(v));

// Falling short is bad for these; going over is bad for work and commute.
const SHORT_IS_BAD = ["learning", "health", "family"];
const OVER_IS_BAD = ["work", "commute"];
const gapBad = (area: string, gap: unknown) => {
  const g = Number(gap);
  return (SHORT_IS_BAD.includes(area) && g < 0) || (OVER_IS_BAD.includes(area) && g > 0);
};

const hoursWord = (v: number) => {
  const n = Math.round(Math.abs(v) * 10) / 10;
  return `${String(n).replace(/\.0$/, "")} hour${n === 1 ? "" : "s"}`;
};

const AREA_TINT: Record<string, string> = {
  work: colors.onSurface, learning: colors.onSurface, family: colors.accent, health: colors.success,
};

function B({ children }: { children: string }) {
  return <UIText variant="title" style={{ fontFamily: fonts.displayBold }}>{children}</UIText>;
}

/** "You lived 41 hours on purpose this week. Work ran 3 hours over." with the numbers in bold. */
function Summary({ spent, areas }: { spent: any; areas: any[] }) {
  const lived = Number(spent?.actual_hours ?? 0);
  const bad = areas
    .filter((a) => gapBad(a.area, a.gap_hours) && Math.abs(Number(a.gap_hours)) >= 0.5)
    .sort((a, b) => Math.abs(Number(b.gap_hours)) - Math.abs(Number(a.gap_hours)));
  const top = bad[0];
  return (
    <UIText variant="title" style={styles.summary} testID="week-summary">
      {lived > 0 ? <>You lived <B>{hoursWord(lived)}</B> on purpose this week. </> : null}
      {top ? (
        <>
          {top.label ?? top.area} {Number(top.gap_hours) > 0 ? "ran " : "got "}
          <B>{hoursWord(Number(top.gap_hours))}</B>
          {Number(top.gap_hours) > 0 ? " over." : " less than planned."}
        </>
      ) : lived > 0 ? "It went about as planned." : "No time tracked this week yet."}
    </UIText>
  );
}

function AreaBar({ a, max, index }: { a: any; max: number; index: number }) {
  const actual = Number(a.actual_hours ?? 0);
  const planned = Number(a.planned_hours ?? 0);
  return (
    <Appear index={index} style={styles.barRow} testID={`week-bar-${a.area}`}>
      <UIText style={styles.barName} numberOfLines={1}>{a.label ?? a.area}</UIText>
      <View style={styles.track}>
        <Meter pct={(actual / max) * 100} style={[styles.fill, { backgroundColor: AREA_TINT[a.area] ?? colors.onSurfaceTertiary }]} />
        {planned ? <View style={[styles.mark, { left: `${Math.min(100, (planned / max) * 100)}%` }]} /> : null}
      </View>
      <CountUp style={styles.barHours} color={colors.onSurfaceSecondary} value={h(actual)} />
    </Appear>
  );
}

function Section({ title, children, testID }: { title: string; children: React.ReactNode; testID: string }) {
  return (
    <View style={styles.section} testID={testID}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

/** Weekly time report: commitments, time spent per area, time flow. */
export default function MyWeekScreen() {
  const router = useRouter();
  const [weekStart, setWeekStart] = useState(iso(new Date()));
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const reqId = useRef(0);

  const load = useCallback(async (ws: string) => {
    const id = ++reqId.current;
    setError("");
    try {
      const res = await api.getTimeReport(ws);
      if (id === reqId.current) setData(res);
    } catch (e) {
      if (id === reqId.current) setError((e as ApiError).message);
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(weekStart); }, [load, weekStart]));

  const shift = (days: number) => {
    const base = data?.week_start ?? weekStart;
    setLoading(true);
    setOpen(null);
    setWeekStart(addDays(base, days));
  };

  const c = data?.commitments ?? {};
  const total = Number(data?.total_hours ?? c.total_hours ?? 168) || 168;
  const parts = [
    { key: "fixed", label: "Fixed", v: Number(c.fixed_hours ?? 0), color: colors.onSurface },
    { key: "flex", label: "Flexible & set aside", v: Number(c.flexible_and_set_aside_hours ?? 0), color: colors.brandPrimary },
    { key: "free", label: "Free", v: Number(c.free_hours ?? 0), color: colors.borderStrong },
  ];
  const spent = data?.spent ?? {};
  const areas: any[] = spent.areas ?? [];
  const flow = data?.flow ?? {};
  const assets: any[] = c.time_assets_this_year ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.header}>
        {router.canGoBack() ? (
          <Tap onPress={() => router.back()} hitSlop={12} style={styles.iconBtn} testID="week-back" accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={22} color={colors.onSurfaceSecondary} />
          </Tap>
        ) : null}
        <Tap onPress={() => shift(-7)} style={styles.iconBtn} testID="week-prev" accessibilityLabel="Previous week">
          <Ionicons name="chevron-back-outline" size={18} color={colors.onSurfaceTertiary} />
        </Tap>
        <UIText color={colors.onSurfaceSecondary} testID="week-range">
          {data ? weekRange(data.week_start, data.week_end) : "This week"}
        </UIText>
        <Tap onPress={() => shift(7)} style={styles.iconBtn} testID="week-next" accessibilityLabel="Next week">
          <Ionicons name="chevron-forward-outline" size={18} color={colors.onSurfaceTertiary} />
        </Tap>
        <View style={{ flex: 1 }} />
        <HeaderAvatar />
      </View>

      {loading ? <SkeletonScreen kind="cards" header={false} /> : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(weekStart); setRefreshing(false); }} />}
        >
          {error ? <Text style={styles.error} testID="week-error">{error}</Text> : null}
          {data ? (
            <>
              {Number(data.untimed_checkins) > 0 ? (
                <View style={styles.notice} testID="week-untimed">
                  <Ionicons name="time-outline" size={16} color={colors.warning} />
                  <Text style={styles.noticeText}>
                    {data.untimed_checkins} check-in{Number(data.untimed_checkins) === 1 ? "" : "s"} this week {Number(data.untimed_checkins) === 1 ? "has" : "have"} no time
                  </Text>
                </View>
              ) : null}

              {data.headline ? (
                data.headline.lived_on_purpose_hours !== "0.0" && data.headline.text ? (
                  <UIText variant="title" style={styles.summary} testID="week-summary">{data.headline.text}</UIText>
                ) : null
              ) : <Summary spent={spent} areas={areas} />}
              {areas.length ? (
                <UIText variant="label" color={colors.onSurfaceSecondary} style={styles.barsLabel}>
                  Planned <UIText variant="label">|</UIText>  and lived
                </UIText>
              ) : null}
              <View style={{ gap: spacing.lg }}>
                {areas.map((a, i) => (
                  <AreaBar key={a.area} index={i} a={a} max={Math.max(1, ...areas.map((x) => Math.max(Number(x.actual_hours ?? 0), Number(x.planned_hours ?? 0))))} />
                ))}
              </View>
              <Tap onPress={() => setFull((f) => !f)} style={styles.fullLink} testID="week-see-full">
                <UIText color={colors.onSurfaceSecondary}>{full ? "Hide the full 168 hours" : "See the full 168 hours →"}</UIText>
              </Tap>
              <Tap onPress={() => router.push("/(tabs)/timeline")} style={styles.fullLink} testID="week-timeline-link">
                <UIText color={colors.onSurfaceSecondary}>Your timeline →</UIText>
              </Tap>
              {full ? (<>
              <Section title={`Commitments · out of ${h(total)}`} testID="week-commitments">
                <View style={styles.bar}>
                  {parts.map((p) => p.v > 0 ? <View key={p.key} style={{ flex: p.v / total, backgroundColor: p.color }} /> : null)}
                </View>
                {parts.map((p) => (
                  <View key={p.key} style={styles.row} testID={`week-commit-${p.key}`}>
                    <View style={[styles.dot, { backgroundColor: p.color }]} />
                    <Text style={styles.rowLabel}>{p.label}</Text>
                    <Text style={styles.rowVal}>{h(p.v)}</Text>
                  </View>
                ))}
                <Text style={styles.sub}>Time invested this year</Text>
                {assets.length === 0 ? <Text style={styles.muted}>Nothing yet.</Text> : assets.map((a, i) => (
                  <View key={i} style={styles.row} testID={`week-asset-${i}`}>
                    <Text style={styles.rowLabel}>{a.label ?? a.area}</Text>
                    <Text style={styles.rowVal}>{h(a.hours ?? a.hours_this_year ?? a.actual_hours)}</Text>
                  </View>
                ))}
              </Section>

              <Section title="Time spent" testID="week-spent">
                <View style={[styles.tRow, styles.tHead]}>
                  <Text style={[styles.tArea, styles.th]}>Area</Text>
                  <Text style={[styles.tNum, styles.th]}>Planned</Text>
                  <Text style={[styles.tNum, styles.th]}>Actual</Text>
                  <Text style={[styles.tNum, styles.th]}>Gap</Text>
                </View>
                {areas.length === 0 ? <Text style={styles.muted}>No planned or tracked time this week.</Text> : null}
                {areas.map((a) => {
                  const lines: any[] = a.lines ?? [];
                  const isOpen = open === a.area;
                  return (
                    <View key={a.area}>
                      <Tap onPress={lines.length ? () => setOpen(isOpen ? null : a.area) : undefined} style={styles.tRow} testID={`week-area-${a.area}`}>
                        <View style={[styles.tArea, styles.areaCell]}>
                          {lines.length ? <Ionicons name={isOpen ? "chevron-down" : "chevron-forward"} size={12} color={colors.onSurfaceSecondary} /> : null}
                          <Text style={styles.areaText}>{a.label ?? a.area}</Text>
                        </View>
                        <Text style={styles.tNum}>{h(a.planned_hours)}</Text>
                        <Text style={styles.tNum}>{h(a.actual_hours)}</Text>
                        <Text style={[styles.tNum, gapBad(a.area, a.gap_hours) && styles.bad]} testID={`week-gap-${a.area}`}>{signed(a.gap_hours)}</Text>
                      </Tap>
                      {isOpen ? lines.map((l, j) => (
                        <View key={j} style={[styles.tRow, styles.lineRow]} testID={`week-line-${a.area}-${j}`}>
                          <Text style={[styles.tArea, styles.lineText]} numberOfLines={2}>{l.label}</Text>
                          <Text style={[styles.tNum, styles.lineText]}>{l.planned_hours != null ? h(l.planned_hours) : ""}</Text>
                          <Text style={[styles.tNum, styles.lineText]}>{l.actual_hours != null ? h(l.actual_hours) : ""}</Text>
                          <Text style={[styles.tNum, styles.lineText]}>{l.gap_hours != null ? signed(l.gap_hours) : ""}</Text>
                        </View>
                      )) : null}
                    </View>
                  );
                })}
                {spent.show_soul ? (
                  <Text style={styles.soul} testID="week-soul">Soul (untracked): {h(spent.soul_hours)}</Text>
                ) : null}
                <Text style={styles.footnote} testID="week-waking">
                  Waking hours as planned: {Number(spent.waking_hours_as_planned_percent ?? 0)}%
                </Text>
              </Section>

              <Section title="Time flow" testID="week-flow">
                {[
                  ["Planned free", flow.planned_free_hours, "planned-free"],
                  ["Overruns", flow.overruns_hours, "overruns"],
                  ["Skipped plans", flow.skipped_plans_hours, "skipped"],
                  ["Untracked", flow.untracked_hours, "untracked"],
                ].map(([label, v, key], i) => (
                  <View key={String(key)} style={styles.flowRow} testID={`week-flow-${key}`}>
                    {i > 0 ? <Ionicons name="arrow-down" size={14} color={colors.onSurfaceTertiary} style={styles.flowArrow} /> : null}
                    <View style={styles.row}>
                      <Text style={styles.rowLabel}>{String(label)}</Text>
                      <Text style={styles.rowVal}>{h(v)}</Text>
                    </View>
                  </View>
                ))}
              </Section>
              </>) : null}
              {data.next_week ? (
                <Card style={{ marginTop: spacing.xl }} testID="week-next-week">
                  <UIText variant="label" color={colors.onSurfaceSecondary}>Next week</UIText>
                  <UIText style={{ marginTop: spacing.xs }}>{data.next_week.text}</UIText>
                </Card>
              ) : null}
            </>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: spacing.gutter, paddingTop: spacing.sm },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  weekRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.md },
  weekText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface, minWidth: 140, textAlign: "center" },
  scroll: { paddingHorizontal: spacing.gutter, paddingTop: spacing.lg, paddingBottom: spacing.xxxl * 2, gap: spacing.lg },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.label, letterSpacing: 0.6, color: colors.onSurfaceSecondary },
  card: { gap: spacing.sm },
  bar: { flexDirection: "row", height: 14, borderRadius: 7, overflow: "hidden", backgroundColor: colors.border, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 28, flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowLabel: { ...typography.small, flex: 1,  color: colors.onSurface },
  rowVal: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface, fontVariant: ["tabular-nums"] },
  sub: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface, marginTop: spacing.sm },
  muted: { ...typography.small, color: colors.onSurfaceSecondary },
  tRow: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: spacing.xs },
  tHead: { minHeight: 24, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  th: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurfaceSecondary },
  tArea: { flex: 1 },
  areaCell: { flexDirection: "row", alignItems: "center", gap: 4 },
  areaText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
  tNum: { ...typography.small, width: 62, textAlign: "right",  color: colors.onSurface, fontVariant: ["tabular-nums"] },
  bad: { color: colors.error, fontWeight: "700" },
  lineRow: { minHeight: 32, paddingLeft: spacing.lg },
  lineText: { ...typography.small, color: colors.onSurfaceSecondary },
  soul: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.sm, fontStyle: "italic" },
  footnote: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface },
  flowRow: { gap: 2 },
  flowArrow: { alignSelf: "flex-start", marginLeft: 2 },
  notice: { flexDirection: "row", gap: spacing.sm, alignItems: "center", backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.md, borderLeftWidth: 3, borderLeftColor: colors.warning },
  noticeText: { ...typography.small, flex: 1,  color: colors.onSurface },
  summary: { marginTop: spacing.xl },
  barsLabel: { marginTop: spacing.xl, marginBottom: spacing.sm },
  barRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  barName: { width: 96 },
  barHours: { width: 48, textAlign: "right" },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.surfaceTertiary, overflow: "visible" },
  fill: { height: 12, borderRadius: 6, opacity: 0.35 },
  mark: { position: "absolute", top: -3, width: 2, height: 16, marginLeft: -1, backgroundColor: colors.onSurface },
  fullLink: { minHeight: 44, justifyContent: "center" },
  error: { ...typography.small, color: colors.error },
});
