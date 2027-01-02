import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View, ActivityIndicator, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { useAuth } from "@/src/lib/AuthContext";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function SignUpScreen() {
  const { signUp } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!name || !email || !password || !question || !answer) {
      setError("All fields are required.");
      return;
    }
    if (password.length < 10) {
      setError("Password must be at least 10 characters.");
      return;
    }
    setBusy(true);
    try {
      await signUp(name.trim(), email.trim().toLowerCase(), password, question.trim(), answer.trim(), invite.trim() || undefined);
    } catch (e: any) {
      setError(e?.message || "Sign up failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.flex}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <Text style={styles.brand}>Hymn.</Text>
            <Text style={styles.tagline}>Begin your record.</Text>
          </View>

          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={colors.onSurfaceTertiary}
            autoCapitalize="words"
            autoCorrect={false}
            testID="sign-up-name-input"
          />

          <Text style={styles.label}>Email</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.onSurfaceTertiary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            testID="sign-up-email-input"
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="At least 10 characters"
            placeholderTextColor={colors.onSurfaceTertiary}
            secureTextEntry
            testID="sign-up-password-input"
          />

          <Text style={styles.label}>Security Question</Text>
          <TextInput
            style={styles.input}
            value={question}
            onChangeText={setQuestion}
            placeholder="e.g. What is your favorite color?"
            placeholderTextColor={colors.onSurfaceTertiary}
            testID="sign-up-security-question-input"
          />

          <Text style={styles.label}>Security Answer</Text>
          <TextInput
            style={styles.input}
            value={answer}
            onChangeText={setAnswer}
            placeholder="Answer"
            placeholderTextColor={colors.onSurfaceTertiary}
            autoCapitalize="none"
            testID="sign-up-security-answer-input"
          />

          <Text style={styles.label}>Invite code (optional)</Text>
          <TextInput
            style={styles.input}
            value={invite}
            onChangeText={setInvite}
            placeholder="If a friend gave you one"
            placeholderTextColor={colors.onSurfaceTertiary}
            autoCapitalize="characters"
            autoCorrect={false}
            testID="sign-up-invite-input"
          />

          {error ? <Text style={styles.errorText} testID="sign-up-error">{error}</Text> : null}
        </ScrollView>

        <View style={styles.footer}>
          <Tap
            style={[styles.cta, busy && styles.ctaDisabled]}
            onPress={onSubmit}
            disabled={busy}
            testID="sign-up-submit-button"
          >
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.ctaText}>Creating…</Text></View> : <Text style={styles.ctaText}>Create account</Text>}
          </Tap>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>Already have an account? </Text>
            <Link href="/(auth)/sign-in" asChild>
              <Tap testID="go-to-sign-in-link"><Text style={styles.link}>Sign in</Text></Tap>
            </Link>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  scroll: { paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.xl },
  hero: { alignItems: "center", marginTop: spacing.lg, marginBottom: spacing.xl },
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
  errorText: { ...typography.small, color: colors.error, marginTop: spacing.md },
  link: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.brandPrimary },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  cta: { backgroundColor: colors.onSurface, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: "center" },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  footerRow: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  footerText: { ...typography.small, color: colors.onSurfaceSecondary },
});
