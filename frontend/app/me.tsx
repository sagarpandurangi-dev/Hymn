import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/lib/AuthContext";
import AccountDataSection from "@/src/components/AccountDataSection";
import PamphletIdCard from "@/src/components/PamphletIdCard";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";
import { InviteSection, PremiumRow, PrivacySection, WhatsAppSection } from "@/src/components/me/MeExtras";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import Switch from "@/src/components/ui/Switch";
import { loadHapticsEnabled, setHapticsEnabled, successHaptic } from "@/src/components/ui/haptics";

export default function MeScreen() {
  const router = useRouter();
  const { user, signOut, updateName } = useAuth();
  const [busy, setBusy] = useState(false);
  const [nameInput, setNameInput] = useState(user?.name || "");
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [vibrate, setVibrate] = useState(true);
  useEffect(() => { loadHapticsEnabled().then(setVibrate); }, []);
  const onVibrate = (on: boolean) => { setVibrate(on); setHapticsEnabled(on); };

  useEffect(() => {
    // Keep the input in sync when the auth-provided user hydrates.
    setNameInput(user?.name || "");
  }, [user?.name]);

  const onLogout = async () => {
    setBusy(true);
    try {
      await signOut();
    } finally {
      setBusy(false);
    }
  };

  const onSaveName = async () => {
    if (saving) return;
    setSuccessMsg(null);
    setErrorMsg(null);
    const trimmed = (nameInput || "").trim();
    if (!trimmed) {
      setErrorMsg("Enter your name.");
      return;
    }
    setSaving(true);
    try {
      await updateName(trimmed);
      setSuccessMsg("Name updated");
      successHaptic();
    } catch (e: any) {
      setErrorMsg(e?.message || "Could not update name");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID="me-screen">
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} testID="me-back" hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        <Text style={styles.headerTitle}>Me</Text>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.profile}>
          <View style={styles.avatar}>
            <Ionicons name="person" size={32} color={colors.onBrandPrimary} />
          </View>
          {user?.name ? (
            <Text style={styles.nameLabel} testID="me-name">{user.name}</Text>
          ) : (
            <Text style={styles.nameLabelMuted} testID="me-name-placeholder">Add your name</Text>
          )}
          <Text style={styles.email} testID="me-email">{user?.email || ""}</Text>
        </View>

        <PamphletIdCard hymnId={user?.hymn_id} hymnAlias={user?.hymn_alias} />

        <View style={styles.section}>
          <Text style={styles.editorLabel}>Name</Text>
          <Shake error={errorMsg} testID="me-name-error">
          <TextInput
            style={styles.input}
            value={nameInput}
            onChangeText={(v) => { setNameInput(v); setSuccessMsg(null); setErrorMsg(null); }}
            placeholder="Your name"
            placeholderTextColor={colors.onSurfaceTertiary}
            autoCapitalize="words"
            autoCorrect={false}
            testID="me-name-input"
          />
          </Shake>
          {successMsg ? <Text style={styles.success} testID="me-name-success">{successMsg}</Text> : null}
          <Button title="Save name" loadingTitle="Saving…" loading={saving} onPress={onSaveName} style={{ marginTop: spacing.md }} testID="me-save-name" />
        </View>

        <View style={styles.section}>
          <Tap style={styles.row} onPress={() => router.push("/domains")} testID="me-open-domains">
            <View style={styles.rowLeft}>
              <Ionicons name="grid-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Domains</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/goals")} testID="me-open-goals">
            <View style={styles.rowLeft}>
              <Ionicons name="flag-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Goals</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/projects")} testID="me-open-projects">
            <View style={styles.rowLeft}>
              <Ionicons name="briefcase-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Projects</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/tasks")} testID="me-open-tasks">
            <View style={styles.rowLeft}>
              <Ionicons name="list-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Tasks</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/portfolio")} testID="me-open-portfolio">
            <View style={styles.rowLeft}>
              <Ionicons name="pie-chart-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Portfolio</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/settings/overlay")} testID="me-open-overlay">
            <View style={styles.rowLeft}>
              <Ionicons name="layers-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Quick Check-in overlay</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/nudges" as any)} testID="me-open-nudges">
            <View style={styles.rowLeft}>
              <Ionicons name="notifications-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Notifications</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/settings/decomposition" as any)} testID="me-open-decomposition">
            <View style={styles.rowLeft}>
              <Ionicons name="git-network-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Planning after creation</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>

          <Tap style={styles.row} onPress={() => router.push("/(tabs)/planning-space" as any)} testID="me-open-old-planner">
            <View style={styles.rowLeft}>
              <Ionicons name="time-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Old planner</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
          </Tap>
        </View>

        <View style={styles.section}>
          <Text style={styles.editorLabel}>Settings</Text>
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Ionicons name="phone-portrait-outline" size={20} color={colors.onSurface} />
              <Text style={styles.rowText}>Vibration on taps</Text>
            </View>
            <Switch value={vibrate} onValueChange={onVibrate} testID="me-haptics-switch" />
          </View>
        </View>

        <View style={styles.section}>
          <PremiumRow />
          <WhatsAppSection />
          <InviteSection />
          <PrivacySection />
        </View>

        <AccountDataSection />

        <View style={styles.section}>
          <Tap style={styles.logoutButton} onPress={onLogout} disabled={busy} testID="logout-button">
            {busy ? <ActivityIndicator color={colors.error} /> : <>
              <Ionicons name="log-out-outline" size={20} color={colors.error} />
              <Text style={styles.logoutText}>Log out</Text>
            </>}
          </Tap>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md,
  },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingBottom: spacing.xxxl },
  profile: { alignItems: "center", paddingHorizontal: spacing.xl, paddingVertical: spacing.xl, gap: spacing.md },
  avatar: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandPrimary,
    alignItems: "center", justifyContent: "center",
  },
  email: { ...typography.small, color: colors.onSurfaceSecondary },
  nameLabel: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  nameLabelMuted: { ...typography.heading, color: colors.onSurfaceTertiary },
  editorLabel: { ...typography.small, color: colors.onSurfaceSecondary, letterSpacing: 0.5, marginBottom: spacing.xs },
  input: {
    ...typography.body,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,  color: colors.onSurface,
  },
  success: { ...typography.small, color: colors.brandPrimary,  marginTop: spacing.sm },
  errorText: { ...typography.small, color: colors.error,  marginTop: spacing.sm },
  saveButton: {
    backgroundColor: colors.onSurface, paddingVertical: spacing.md, borderRadius: radius.pill,
    alignItems: "center", marginTop: spacing.md,
  },
  saveButtonDisabled: { opacity: 0.5 },
  saveButtonText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  section: { paddingHorizontal: spacing.xl, marginTop: spacing.lg, gap: spacing.sm },
  row: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.md,
    paddingVertical: spacing.lg, paddingHorizontal: spacing.lg,
  },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  rowText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  logoutButton: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm,
    backgroundColor: colors.surfaceSecondary, paddingVertical: spacing.lg, borderRadius: radius.md,
  },
  logoutText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.error },
});
