import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useAuth } from "@/src/lib/AuthContext";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

export default function Index() {
  const { loading, startupError, retryStartup } = useAuth();

  if (startupError) {
    return (
      <View style={styles.container} testID="root-auth-error">
        <View style={styles.errorCard}>
          <Text style={styles.title}>Hymn couldn’t start</Text>
          <Text style={styles.message}>{startupError}</Text>
          <Tap
            style={styles.retryButton}
            onPress={() => void retryStartup()}
            disabled={loading}
            testID="root-auth-retry"
          >
            <Text style={styles.retryButtonText}>Try again</Text>
          </Tap>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container} testID="root-loader">
      <ActivityIndicator color={colors.brandPrimary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    padding: spacing.xl,
  },
  errorCard: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
  },
  title: {
    ...typography.title,
    color: colors.onSurface,
    textAlign: "center",
  },
  message: {
    ...typography.small,
    color: colors.onSurfaceSecondary,
    textAlign: "center",
  },
  retryButton: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.brandPrimary,
  },
  retryButtonText: {
    ...typography.small,
    fontFamily: fonts.bodyBold,
    color: colors.onBrandPrimary,
  },
});
