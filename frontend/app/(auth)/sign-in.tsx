import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View, ActivityIndicator, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Link } from "expo-router";
import { useAuth } from "@/src/lib/AuthContext";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function SignInScreen() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async () => {
    setError(null);
    if (!email || !password) {
      setError("Please enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (e: any) {
      setError(e?.message || "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <Text style={styles.brand} testID="hymn-wordmark">Hymn.</Text>
            <Text style={styles.tagline}>Remember what mattered.</Text>
          </View>

          <View style={styles.form}>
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
              testID="sign-in-email-input"
            />
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.onSurfaceTertiary}
              secureTextEntry
              testID="sign-in-password-input"
            />
            {error ? <Text style={styles.errorText} testID="sign-in-error">{error}</Text> : null}

            <Link href="/(auth)/forgot-password" asChild>
              <Tap testID="forgot-password-link"><Text style={styles.link}>Forgot password?</Text></Tap>
            </Link>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <Tap
            style={[styles.cta, busy && styles.ctaDisabled]}
            onPress={onSubmit}
            disabled={busy}
            testID="sign-in-submit-button"
          >
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onBrandPrimary} /><Text style={styles.ctaText}>Signing in…</Text></View> : <Text style={styles.ctaText}>Sign in</Text>}
          </Tap>

          <View style={styles.footerRow}>
            <Text style={styles.footerText}>New here? </Text>
            <Link href="/(auth)/sign-up" asChild>
              <Tap testID="go-to-sign-up-link"><Text style={styles.link}>Create an account</Text></Tap>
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
  scroll: { paddingHorizontal: spacing.xl, paddingTop: spacing.xxl, paddingBottom: spacing.xl },
  hero: { alignItems: "center", marginTop: spacing.xxl, marginBottom: spacing.xxxl },
  brand: { ...typography.display, fontFamily: fonts.displayBold, color: colors.onSurface },
  tagline: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.sm },
  form: { gap: spacing.sm },
  label: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.md, marginBottom: spacing.xs, letterSpacing: 0.5 },
  input: {
    ...typography.body,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    color: colors.onSurface,
  },
  errorText: { ...typography.small, color: colors.error, marginTop: spacing.sm },
  link: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.brandPrimary,  marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md },
  cta: {
    backgroundColor: colors.onSurface,
    paddingVertical: spacing.lg,
    borderRadius: radius.pill,
    alignItems: "center",
  },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  footerRow: { flexDirection: "row", justifyContent: "center", alignItems: "center" },
  footerText: { ...typography.small, color: colors.onSurfaceSecondary },
});
