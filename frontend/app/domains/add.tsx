import { useState } from "react";
import Shake from "@/src/components/ui/Shake";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function AddDomainScreen() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSave = async () => {
    setError(null);
    if (!name.trim()) { setError("Name is required."); return; }
    setBusy(true);
    try {
      await api.createDomain(name.trim());
      router.back();
    } catch (e: any) {
      setError(e?.message || "Could not save");
    } finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="add-domain-cancel" hitSlop={12}>
          <Text style={styles.cancel}>Cancel</Text>
        </Tap>
        <Text style={styles.headerTitle}>New Domain</Text>
        <View style={{ width: 56 }} />
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.label}>Name</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Craft, Family"
            placeholderTextColor={colors.onSurfaceTertiary}
            testID="add-domain-name-input"
            autoFocus
          />
          <Shake error={error} testID="add-domain-error" />
        </ScrollView>

        <View style={styles.footer}>
          <Tap style={[styles.cta, busy && styles.ctaDisabled]} onPress={onSave} disabled={busy} testID="add-domain-save-button">
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onSurfaceInverse} /><Text style={styles.ctaText}>Creating…</Text></View> : <Text style={styles.ctaText}>Create domain</Text>}
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  cancel: { ...typography.small, color: colors.onSurfaceSecondary },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  label: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.lg, marginBottom: spacing.sm, letterSpacing: 0.5 },
  input: { ...typography.body, backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,  color: colors.onSurface },
  errorText: { ...typography.small, color: colors.error, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  cta: { backgroundColor: colors.onSurface, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: "center" },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
});
