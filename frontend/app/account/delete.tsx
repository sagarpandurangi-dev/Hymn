import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { api, ApiError } from "@/src/lib/api";
import { useAuth } from "@/src/lib/AuthContext";
import { showToast } from "@/src/lib/toast";
import { formStyles as s } from "@/src/lib/formStyles";
import { colors, spacing, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

const GONE = [
  "Everything you've put into Hymn: check-ins, plans, money, notes and documents.",
  "People you look after, including their health data.",
  "Your Pamphlet ID is retired. It is never given to anyone else.",
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ready = password.length > 0 && confirm.trim() === "DELETE";

  const remove = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteAccount(password);
      showToast("Your account has been deleted.");
      void signOut(); // session is already gone server-side; don't wait for logout
    } catch (e) {
      setError((e as ApiError).message || "Couldn't delete your account. Try again.");
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <View style={s.headerRow}>
        <Tap onPress={() => router.back()} hitSlop={12} testID="delete-account-back"><Text style={s.cancel}>Back</Text></Tap>
        <Text style={s.headerTitle}>Delete account</Text>
        <View style={{ width: 56 }} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.lead}>{"This permanently deletes your Hymn account. It can't be undone."}</Text>
          <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
            {GONE.map((g) => (
              <View key={g} style={styles.bulletRow}>
                <Text style={styles.bullet}>•</Text>
                <Text style={styles.bulletText}>{g}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.tip}>{"Want a copy first? Use \u201cDownload my data\u201d on the Me screen."}</Text>

          <Text style={s.label}>Your password</Text>
          <TextInput
            style={s.input}
            value={password}
            onChangeText={(v) => { setPassword(v); setError(""); }}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            placeholder="Password"
            placeholderTextColor={colors.onSurfaceTertiary}
            testID="delete-account-password"
          />
          <Text style={s.label}>Type DELETE to confirm</Text>
          <TextInput
            style={s.input}
            value={confirm}
            onChangeText={(v) => { setConfirm(v); setError(""); }}
            autoCapitalize="characters"
            autoCorrect={false}
            placeholder="DELETE"
            placeholderTextColor={colors.onSurfaceTertiary}
            testID="delete-account-confirm"
          />
          {error ? <Text style={s.errorText} testID="delete-account-error">{error}</Text> : null}
          <Tap
            style={[styles.danger, (!ready || busy) && { opacity: 0.45 }]}
            onPress={remove}
            disabled={!ready || busy}
            accessibilityState={{ disabled: !ready || busy }}
            testID="delete-account-submit"
          >
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onSurfaceInverse} /><Text style={styles.dangerText}>Deleting…</Text></View> : <Text style={styles.dangerText}>Delete my account</Text>}
          </Tap>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  lead: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurface },
  bulletRow: { flexDirection: "row", gap: spacing.sm },
  bullet: { ...typography.small, color: colors.onSurfaceSecondary },
  bulletText: { ...typography.small, flex: 1,   color: colors.onSurfaceSecondary },
  tip: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.lg },
  danger: { backgroundColor: colors.error, minHeight: 52, borderRadius: 999, alignItems: "center", justifyContent: "center", marginTop: spacing.xl },
  dangerText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
});
