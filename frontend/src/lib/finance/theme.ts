/**
 * Fold-inspired finance visual language.
 *
 * Design intent (per user brief):
 *   • Big heavy display type for numbers (tabular, right-aligned)
 *   • Calm off-white page surface, white cards floated on grey
 *   • Hairline dividers between rows (no per-row cards)
 *   • Letter-spaced uppercase section labels
 *   • Restrained accent — Hymn's sage brand tint used sparingly for links
 *   • Muted status pills instead of saturated chips
 *
 * These tokens are strictly presentational — no math, no primitives touched.
 */

import { colors, fonts, typography } from "@/src/lib/theme";

export const financeColors = {
  page: colors.surface,
  card: colors.surfaceSecondary,
  cardBorder: colors.border,
  divider: colors.divider,
  ink: colors.onSurface,
  inkMuted: colors.onSurfaceSecondary,
  inkFaint: colors.onSurfaceTertiary,
  accent: colors.accent,
  accentSoft: colors.accentSoft,
  pillBg: colors.surfaceTertiary,
  pillInk: colors.onSurface,
  pillWarnBg: colors.accentSoft,
  pillWarnInk: colors.onBrandTertiary,
  pillErrBg: colors.surfaceTertiary,
  pillErrInk: colors.error,
  pillOkBg: colors.successSoft,
  pillOkInk: colors.success,
  pillInfoBg: colors.surfaceTertiary,
  pillInfoInk: colors.onSurfaceSecondary,
  positive: colors.success,
  negative: colors.error,
  danger: colors.error,
};

const nums = { fontVariant: ["tabular-nums" as const] };

export const financeType = {
  displayXL: { ...typography.display, color: financeColors.ink, ...nums },
  displayL: { ...typography.display, color: financeColors.ink, ...nums },
  displayM: { ...typography.title, color: financeColors.ink, ...nums },
  amount: { ...typography.body, fontFamily: fonts.bodyMedium, color: financeColors.ink, ...nums },
  amountLg: { ...typography.body, fontFamily: fonts.bodyBold, color: financeColors.ink, ...nums },
  rowLabel: { ...typography.body, color: financeColors.ink },
  rowMeta: { ...typography.small, color: financeColors.inkMuted },
  sectionLabel: { ...typography.label, color: financeColors.inkMuted },
  screenTitle: { ...typography.title, color: financeColors.ink },
  subtitle: { ...typography.small, color: financeColors.inkMuted },
  body: { ...typography.small, color: financeColors.ink },
  bodyMuted: { ...typography.small, color: financeColors.inkMuted },
};

export const financeSpace = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, xxxl: 40 };
export const financeRadius = { sm: 8, md: 10, lg: 18, pill: 999 };
