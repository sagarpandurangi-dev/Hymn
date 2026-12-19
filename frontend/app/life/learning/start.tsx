import { useState } from "react";
import { ActivityIndicator, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import Text from "@/src/components/ui/Text";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { Chip, Chips, ls } from "@/src/components/learning/bits";
import { colors, spacing, typography } from "@/src/lib/theme";

type Q = { key: string; question: string; options?: string[] };

/** Start a journey: the goal, then the server's questions one at a time. */
export default function StartLearning() {
  const router = useRouter();
  const [goal, setGoal] = useState("");
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<Q[]>([]);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const submitGoal = async () => {
    if (!goal.trim()) { setError("Tell Hymn what you want to learn or pass."); return; }
    setBusy(true); setError("");
    try {
      const res = await api.startLearning(goal.trim());
      const qs: Q[] = res?.questions ?? [];
      setJourneyId(res?.id ?? res?.journey?.id);
      if (qs.length === 0) return finish(res?.id ?? res?.journey?.id, {});
      setQuestions(qs);
      setStep(0);
    } catch (e) {
      setError((e as ApiError).message || "Couldn't start that.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async (id: string, all: Record<string, string>) => {
    setChecking(true); setError("");
    try {
      const j = await api.answerLearning(id, all);
      router.replace({ pathname: "/life/learning/[id]", params: { id: j?.id ?? id } } as any);
    } catch (e) {
      setChecking(false);
      setError((e as ApiError).message || "Couldn't check that right now.");
    }
  };

  const answer = (value: string) => {
    const q = questions[step];
    const all = { ...answers, [q.key]: value };
    setAnswers(all);
    setText("");
    if (step + 1 < questions.length) setStep(step + 1);
    else if (journeyId) finish(journeyId, all);
  };

  const q = questions[step];

  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]}>
      <HealthHeader title="Start learning" testID="learning-start" hidePerson />
      <ScrollView contentContainerStyle={ls.scroll} keyboardShouldPersistTaps="handled">
        {checking ? (
          <View style={{ alignItems: "flex-start", gap: spacing.md, paddingTop: spacing.xl }} testID="learning-checking">
            <ActivityIndicator color={colors.brandPrimary} />
            <Text variant="heading">Checking the facts…</Text>
            <Text color={colors.onSurfaceSecondary}>This can take up to a minute.</Text>
            {error ? <Shake error={error} testID="learning-checking-error" /> : null}
          </View>
        ) : !q ? (
          <>
            <Text variant="heading">What do you want to learn or pass?</Text>
            <Shake error={error} testID="learning-goal-error">
              <TextInput
                value={goal}
                onChangeText={(v) => { setGoal(v); setError(""); }}
                placeholder="e.g. Pass CA Foundation in May"
                placeholderTextColor={colors.onSurfaceTertiary}
                style={[ls.input, typography.body]}
                testID="learning-goal-input"
              />
            </Shake>
            <Button title="Next" loadingTitle="Thinking…" loading={busy} onPress={submitGoal} testID="learning-goal-next" />
          </>
        ) : (
          <View style={{ gap: spacing.md }} testID={`learning-question-${q.key}`}>
            <Text variant="small" color={colors.onSurfaceSecondary}>Question {step + 1} of {questions.length}</Text>
            <Text variant="heading">{q.question}</Text>
            {q.options && q.options.length > 0 ? (
              <Chips>
                {q.options.map((o) => <Chip key={o} label={o} onPress={() => answer(o)} testID={`learning-option-${o}`} />)}
              </Chips>
            ) : (
              <>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder="Your answer"
                  placeholderTextColor={colors.onSurfaceTertiary}
                  style={[ls.input, typography.body]}
                  testID="learning-answer-input"
                />
                <Button title={step + 1 < questions.length ? "Next" : "Done"} onPress={() => text.trim() && answer(text.trim())} disabled={!text.trim()} testID="learning-answer-next" />
              </>
            )}
            {error ? <Shake error={error} /> : null}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
