import { useState } from "react";
import Shake from "@/src/components/ui/Shake";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View, ActivityIndicator, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchQuestion = async () => {
    setError(null);
    if (!email) { setError("Enter your email."); return; }
    setBusy(true);
    try {
      const res = await api.getSecurityQuestion(email.trim().toLowerCase());
      setQuestion(res.security_question);
      setStep(2);
    } catch (e: any) {
      setError(e?.message || "Could not fetch question");
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async () => {
    setError(null);
    if (!answer || !newPassword) { setError("All fields are required."); return; }
    if (newPassword.length < 10) { setError("Password must be at least 10 characters."); return; }
    setBusy(true);
    try {
      await api.forgotPassword({
        email: email.trim().toLowerCase(),
        security_answer: answer.trim(),
        new_password: newPassword,
      });
      setStep(3);
    } catch (e: any) {
      setError(e?.message || "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Tap onPress={() => router.back()} testID="forgot-back-button" hitSlop={12}>
            <Text style={styles.back}>← Back</Text>
          </Tap>

          <View style={styles.hero}>
            <Text style={styles.brand}>Reset password</Text>
            <Text style={styles.tagline}>
              {step === 1 && "Enter your email to continue."}
              {step === 2 && "Answer your security question."}
              {step === 3 && "Password updated. You can sign in now."}
            </Text>
          </View>

          {step === 1 && (
            <>
              <Text style={styles.label}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.onSurfaceTertiary}
                keyboardType="email-address"
                autoCapitalize="none"
                testID="forgot-email-input"
              />
            </>
          )}

          {step === 2 && (
            <>
              <Text style={styles.label}>Your Security Question</Text>
              <Text style={styles.questionText}>{question}</Text>

              <Text style={styles.label}>Answer</Text>
              <TextInput
                style={styles.input}
                value={answer}
                onChangeText={setAnswer}
                placeholder="Your answer"
                placeholderTextColor={colors.onSurfaceTertiary}
                autoCapitalize="none"
                testID="forgot-answer-input"
              />

              <Text style={styles.label}>New Password</Text>
              <TextInput
                style={styles.input}
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="At least 10 characters"
                placeholderTextColor={colors.onSurfaceTertiary}
                secureTextEntry
                testID="forgot-new-password-input"
              />
            </>
          )}

          <Shake error={error} testID="forgot-error" />
        </ScrollView>

        <View style={styles.footer}>
          {step === 1 && (
            <Tap style={[styles.cta, busy && styles.ctaDisabled]} onPress={fetchQuestion} disabled={busy} testID="forgot-continue-button">
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.ctaText}>Continuing…</Text></View> : <Text style={styles.ctaText}>Continue</Text>}
            </Tap>
          )}
          {step === 2 && (
            <Tap style={[styles.cta, busy && styles.ctaDisabled]} onPress={submitReset} disabled={busy} testID="forgot-reset-button">
              {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.ctaText}>Resetting…</Text></View> : <Text style={styles.ctaText}>Reset password</Text>}
            </Tap>
          )}
          {step === 3 && (
            <Tap style={styles.cta} onPress={() => router.replace("/(auth)/sign-in")} testID="forgot-go-signin-button">
              <Text style={styles.ctaText}>Back to sign in</Text>
            </Tap>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl },
  back: { ...typography.small, color: colors.onSurfaceSecondary,  marginBottom: spacing.lg },
  hero: { marginBottom: spacing.xl },
  brand: { ...typography.display, fontFamily: fonts.displayBold, color: colors.onSurface },
  tagline: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.sm },
  label: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.lg, marginBottom: spacing.xs, letterSpacing: 0.5 },
  input: {
    ...typography.body,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.onSurface,
  },
  questionText: { ...typography.body, color: colors.onSurface, backgroundColor: colors.brandTertiary, padding: spacing.md, borderRadius: radius.sm, marginTop: spacing.xs },
  errorText: { ...typography.small, color: colors.error, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg },
  cta: { backgroundColor: colors.onSurface, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: "center" },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
});
