import { StyleSheet } from "react-native";
import { colors, radius, spacing, fonts, typography } from "@/src/lib/theme";

export const formStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },
  headerRow: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md,
  },
  cancel: { ...typography.small, color: colors.onSurfaceSecondary },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  scroll: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl },
  label: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.lg, marginBottom: spacing.sm, letterSpacing: 0.5 },
  titleInput: {
    ...typography.heading,
    color: colors.onSurface,
    paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border,
  },
  input: {
    ...typography.small,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,  color: colors.onSurface,
  },
  notes: {
    ...typography.small,
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm,
    padding: spacing.md,  color: colors.onSurface, minHeight: 120,
  },
  chipRow: { gap: spacing.sm, paddingRight: spacing.xl },
  chip: {
    flexShrink: 0, height: 36, paddingHorizontal: spacing.lg, borderRadius: radius.pill,
    backgroundColor: colors.brandTertiary, alignItems: "center", justifyContent: "center",
  },
  chipSelected: { backgroundColor: colors.brandPrimary },
  chipText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onBrandTertiary },
  chipTextSelected: { color: colors.onBrandPrimary },
  errorText: { ...typography.small, color: colors.error, marginTop: spacing.md },
  footer: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md, paddingTop: spacing.sm },
  cta: { backgroundColor: colors.onSurface, paddingVertical: spacing.lg, borderRadius: radius.pill, alignItems: "center" },
  ctaDisabled: { opacity: 0.5 },
  ctaText: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  row: {
    flexDirection: "row", gap: spacing.md, alignItems: "center",
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.md,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md, marginBottom: spacing.sm,
  },
  rowTitle: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  rowMeta: { ...typography.small, color: colors.onSurfaceTertiary, marginTop: 2 },
  readonlyRow: {
    backgroundColor: colors.surfaceSecondary, borderRadius: radius.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderWidth: 1, borderColor: colors.border,
  },
  readonlyText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
