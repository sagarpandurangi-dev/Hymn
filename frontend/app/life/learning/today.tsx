import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import Tap from "@/src/components/ui/Tap";
import { successHaptic } from "@/src/components/ui/haptics";
import { Chip, Chips, LinkButton, ls } from "@/src/components/learning/bits";
import { paceText, todayIso } from "@/src/lib/learning";
import { formatDuration } from "@/src/lib/format";
import { showToast } from "@/src/lib/toast";
import { colors, fonts, spacing } from "@/src/lib/theme";

const ORDER: Record<string, number> = { revision: 0, revise: 0, new: 1, chapter: 1, new_chapter: 1, practice: 2 };
const KIND_LABEL: Record<string, string> = { revision: "Revise", revise: "Revise", new: "New chapter", chapter: "New chapter", new_chapter: "New chapter", practice: "Practice" };
const isRevision = (s: any) => ORDER[s.kind] === 0;

/** Recall questions: question first, tap to reveal. */
function Recall({ journeyId, chapterKey }: { journeyId: string; chapterKey: string }) {
  const [qs, setQs] = useState<any[] | null>(null);
  const [fallback, setFallback] = useState("");
  const [shown, setShown] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);

  const open = async () => {
    setLoading(true);
    try {
      const res = await api.chapterQuestions(journeyId, chapterKey);
      setQs(Array.isArray(res) ? res : res?.questions ?? []);
    } catch (e) {
      setFallback((e as ApiError).status === 503 ? "Revise from your notes" : (e as ApiError).message || "Revise from your notes");
    } finally { setLoading(false); }
  };

  if (fallback) return <Text variant="small" color={colors.onSurfaceSecondary} testID={`recall-fallback-${chapterKey}`}>{fallback}</Text>;
  if (!qs) return <LinkButton label={loading ? "Loading questions…" : "Test yourself first"} onPress={open} testID={`recall-open-${chapterKey}`} />;
  if (qs.length === 0) return <Text variant="small" color={colors.onSurfaceSecondary}>Revise from your notes</Text>;
  return (
    <View style={{ gap: spacing.sm }} testID={`recall-${chapterKey}`}>
      {qs.map((q, i) => (
        <Tap key={i} onPress={() => setShown((s) => (s.includes(i) ? s : [...s, i]))} style={{ paddingVertical: spacing.sm }} testID={`recall-q-${chapterKey}-${i}`}>
          <Text>{q.question ?? q.q ?? String(q)}</Text>
          {shown.includes(i) ? (
            <Text variant="small" color={colors.success}>{q.answer ?? q.a ?? ""}</Text>
          ) : (
            <Text variant="small" color={colors.onSurfaceTertiary}>Tap to see the answer</Text>
          )}
        </Tap>
      ))}
    </View>
  );
}

function Session({ s, journeyId, index, onDone }: { s: any; journeyId: string; index: number; onDone: (res: any) => void }) {
  const [rating, setRating] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(Boolean(s.done));
  const minutes = Number(s.minutes ?? s.planned_minutes ?? 0);
  const late = Number(s.overdue_days ?? 0);

  const finish = async () => {
    if (isRevision(s) && !rating) { setError("Pick Easy, OK or Hard first."); return; }
    setBusy(true); setError("");
    try {
      const res = await api.logLearningSession(journeyId, {
        kind: s.kind,
        ...(s.chapter_key ? { chapter_key: s.chapter_key } : { subject_key: s.subject_key }),
        minutes,
        date: todayIso(),
        ...(isRevision(s) ? { rating: rating! } : {}),
      });
      setDone(true);
      successHaptic();
      onDone(res);
    } catch (e) {
      setError((e as ApiError).message || "Couldn't save that.");
    } finally { setBusy(false); }
  };

  return (
    <Card index={index} variant={done ? "good" : "default"} style={{ marginBottom: spacing.md }} testID={`learning-session-${index}`}>
      <Text variant="small" color={colors.onSurfaceSecondary}>
        {KIND_LABEL[s.kind] ?? s.kind}{minutes ? ` · ${formatDuration(minutes)}` : ""}{late > 0 ? ` · ${late} day${late === 1 ? "" : "s"} late` : ""}
      </Text>
      <Text variant="heading" style={{ fontFamily: fonts.displayBold }}>{s.title ?? s.chapter_title ?? s.subject_title ?? s.chapter_key ?? s.subject_key}</Text>
      {s.subject_title && s.title ? <Text variant="small" color={colors.onSurfaceSecondary}>{s.subject_title}</Text> : null}
      {done ? (
        <Text color={colors.success} style={{ marginTop: spacing.sm }}>Done ✓</Text>
      ) : (
        <View style={{ gap: spacing.md, marginTop: spacing.md }}>
          {isRevision(s) && s.chapter_key ? <Recall journeyId={journeyId} chapterKey={s.chapter_key} /> : null}
          {isRevision(s) ? (
            <Chips>
              {["easy", "ok", "hard"].map((r) => (
                <Chip key={r} label={r === "ok" ? "OK" : r[0].toUpperCase() + r.slice(1)} on={rating === r} onPress={() => { setRating(r); setError(""); }} testID={`learning-rate-${index}-${r}`} />
              ))}
            </Chips>
          ) : null}
          <Shake error={error} testID={`learning-session-error-${index}`} />
          <Button title="Done" loadingTitle="Saving…" loading={busy} onPress={finish} testID={`learning-session-done-${index}`} />
        </View>
      )}
    </Card>
  );
}

/** Today's study sessions for one journey. */
export default function LearningToday() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [pace, setPace] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try { const res = await api.learningToday(String(id)); setData(res); setPace(res?.pace ?? null); setError(""); }
    catch (e) { setError((e as ApiError).message || "Couldn't load today."); }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const sessions: any[] = [...(data?.sessions ?? [])].sort((a, b) => (ORDER[a.kind] ?? 3) - (ORDER[b.kind] ?? 3));

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title={data?.title ?? "Today's learning"} testID="learning-today" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="learning-today-error" /> : null}
        {!data && !error ? <SkeletonScreen kind="cards" rows={3} header={false} /> : null}
        {pace ? <Text variant="heading" testID="learning-pace">{paceText(pace)}</Text> : null}
        {data && sessions.length === 0 ? (
          <Text color={colors.onSurfaceSecondary} testID="learning-today-empty">Nothing to study today. Enjoy the break.</Text>
        ) : null}
        {sessions.length > 0 ? <SectionLabel>In this order</SectionLabel> : null}
        {sessions.map((s, i) => (
          <Session
            key={`${s.kind}-${s.chapter_key ?? s.subject_key ?? i}`}
            s={s}
            index={i}
            journeyId={String(id)}
            onDone={(res) => {
              if (res?.pace) { setPace(res.pace); showToast(`Saved. ${paceText(res.pace)}.`); }
              else showToast("Saved.");
            }}
          />
        ))}
        <LinkButton label="See the plan" onPress={() => router.push({ pathname: "/life/learning/[id]", params: { id } } as any)} testID="learning-today-plan" />
      </ScrollView>
    </SafeAreaView>
  );
}
