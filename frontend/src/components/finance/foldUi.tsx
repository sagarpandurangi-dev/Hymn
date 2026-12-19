/**
 * Fold-inspired reusable primitives for the Finance engine.
 *
 * These components ONLY change presentation. Any data, callbacks, testIDs and
 * IDs must be forwarded exactly as passed by the parent — the finance primitives
 * (position, commitments, forecast, events) remain untouched.
 */

import React from "react";
import { formatMoney } from "@/src/lib/format";
import Appear from "@/src/components/ui/Appear";
import { Pressable, StyleSheet, Text, TextStyle, View, ViewStyle } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { financeColors, financeRadius, financeSpace, financeType } from "@/src/lib/finance/theme";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

// ---------------------------------------------------------------------------
// Card — white surface floated on the greyed page. Rows inside share hairlines.
// ---------------------------------------------------------------------------
export function FoldCard({ children, style, testID }: { children: React.ReactNode; style?: ViewStyle; testID?: string }) {
  return <Appear style={[cardStyles.card, style]} testID={testID}>{children}</Appear>;
}

const cardStyles = StyleSheet.create({
  // Sections sit on the paper background as plain rows; no box per section.
  card: {
    backgroundColor: "transparent",
  },
});

// ---------------------------------------------------------------------------
// SectionHeader — uppercase letter-spaced label with optional action link.
// ---------------------------------------------------------------------------
export function FoldSectionHeader({
  label,
  hint,
  action,
  testID,
}: {
  label: string;
  hint?: string;
  action?: { label: string; onPress: () => void; testID?: string };
  testID?: string;
}) {
  return (
    <View style={sectionStyles.wrap} testID={testID}>
      <View style={{ flex: 1 }}>
        <Text style={financeType.sectionLabel}>{label}</Text>
        {hint ? <Text style={sectionStyles.hint}>{hint}</Text> : null}
      </View>
      {action ? (
        <Tap onPress={action.onPress} hitSlop={12} testID={action.testID}>
          <Text style={sectionStyles.action}>{action.label}</Text>
        </Tap>
      ) : null}
    </View>
  );
}

const sectionStyles = StyleSheet.create({
  wrap: { flexDirection: "row", alignItems: "flex-end", gap: financeSpace.sm, marginBottom: financeSpace.xs, marginTop: financeSpace.xl },
  hint: { ...typography.small, color: financeColors.inkFaint, marginTop: 3 },
  action: { ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.accent,  letterSpacing: 0.2 },
});

// ---------------------------------------------------------------------------
// Row — a single line inside a card. Left label, right amount, optional chev.
// ---------------------------------------------------------------------------
export function FoldRow({
  label,
  meta,
  right,
  onPress,
  first,
  chevron,
  testID,
  strong,
  danger,
}: {
  label: string | React.ReactNode;
  meta?: string | React.ReactNode;
  right?: string | React.ReactNode;
  onPress?: () => void;
  first?: boolean;
  chevron?: boolean;
  testID?: string;
  strong?: boolean;
  danger?: boolean;
}) {
  // Rows whose amount is zero are hidden.
  if (React.isValidElement(right) && right.type === FoldAmount) {
    const v = Number(String((right.props as any).value ?? "").replace(/,/g, ""));
    if (v === 0) return null;
  }
  const Wrap: any = onPress ? Pressable : View;
  return (
    <Wrap
      testID={testID}
      onPress={onPress}
      style={[rowStyles.row, !first && rowStyles.rowDivider]}
    >
      <View style={{ flex: 1 }}>
        {typeof label === "string" ? (
          <Text style={[financeType.rowLabel, strong && rowStyles.strongLabel]} numberOfLines={1}>{label}</Text>
        ) : (
          label
        )}
        {meta ? (
          typeof meta === "string" ? <Text style={financeType.rowMeta} numberOfLines={2}>{meta}</Text> : meta
        ) : null}
      </View>
      {right ? (
        typeof right === "string" ? (
          <Text style={[strong ? financeType.amountLg : financeType.amount, danger && { color: financeColors.danger }]}>
            {right}
          </Text>
        ) : (
          right
        )
      ) : null}
      {chevron && onPress ? (
        <Ionicons name="chevron-forward" size={14} color={financeColors.inkFaint} style={{ marginLeft: 6 }} />
      ) : null}
    </Wrap>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: financeSpace.md,
    minHeight: 56,
    gap: financeSpace.md,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: financeColors.divider,
  },
  strongLabel: { fontFamily: fonts.bodyBold },
});

// ---------------------------------------------------------------------------
const heroAmount = (amount: string, currency: string) => {
  const n = Number(String(amount ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? formatMoney(n, currency) : amount;
};

// Hero — very large display number for the top of a screen (e.g. Net Worth).
// ---------------------------------------------------------------------------
export function FoldHero({
  currency,
  amount,
  caption,
  size = "xl",
  testID,
}: {
  currency: string;
  amount: string;
  caption?: string;
  size?: "xl" | "l" | "m";
  testID?: string;
}) {
  const num = size === "xl" ? financeType.displayXL : size === "l" ? financeType.displayL : financeType.displayM;
  return (
    <View style={heroStyles.wrap} testID={testID}>
      <Text style={num as TextStyle}>{heroAmount(amount, currency)}</Text>
      {caption ? <Text style={heroStyles.caption}>{caption}</Text> : null}
    </View>
  );
}

const heroStyles = StyleSheet.create({
  wrap: { paddingVertical: financeSpace.sm },
  caption: {
    ...typography.small,
    color: financeColors.inkMuted,
    marginTop: 6,
    letterSpacing: 0.3,
  },
});

// ---------------------------------------------------------------------------
// Pill — muted status pill (Fold doesn't use saturated chips).
// ---------------------------------------------------------------------------
export function FoldPill({
  label,
  tone = "neutral",
  size = "sm",
}: {
  label: string;
  tone?: "neutral" | "warn" | "err" | "ok" | "info";
  size?: "sm" | "xs";
}) {
  const palette = {
    neutral: { bg: financeColors.pillBg, fg: financeColors.pillInk },
    warn: { bg: financeColors.pillWarnBg, fg: financeColors.pillWarnInk },
    err: { bg: financeColors.pillErrBg, fg: financeColors.pillErrInk },
    ok: { bg: financeColors.pillOkBg, fg: financeColors.pillOkInk },
    info: { bg: financeColors.pillInfoBg, fg: financeColors.pillInfoInk },
  }[tone];
  return (
    <View
      style={{
        backgroundColor: palette.bg,
        paddingHorizontal: size === "xs" ? 6 : 8,
        paddingVertical: size === "xs" ? 2 : 3,
        borderRadius: financeRadius.pill,
        alignSelf: "flex-start",
      }}
    >
      <Text style={{ ...typography.label, color: palette.fg }}>
        {label}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Amount — right-aligned tabular number (default helper for consistency).
// ---------------------------------------------------------------------------
export function FoldAmount({
  currency,
  value,
  size = "md",
  tone = "ink",
  sign,
}: {
  currency?: string;
  value: string;
  size?: "sm" | "md" | "lg" | "xl";
  tone?: "ink" | "positive" | "negative" | "muted";
  sign?: "+" | "-" | null;
}) {
  const face =
    size === "xl" ? financeType.displayL :
    size === "lg" ? financeType.displayM :
    size === "md" ? financeType.amountLg :
    financeType.amount;
  const color =
    tone === "positive" ? financeColors.positive :
    tone === "negative" ? financeColors.negative :
    tone === "muted" ? financeColors.inkMuted :
    financeColors.ink;
  const n = Number(String(value ?? "").replace(/,/g, ""));
  const shown = Number.isFinite(n)
    ? formatMoney(sign === "-" ? -Math.abs(n) : n, currency || "INR", { incoming: sign === "+" })
    : value;
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "flex-end" }}>
      <Text style={[face as TextStyle, { color, textAlign: "right" }]}>{shown}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// FoldScreen — page background wrapper for consistent off-white surface.
// ---------------------------------------------------------------------------
export const foldPageStyle: ViewStyle = { flex: 1, backgroundColor: financeColors.page };

// ---------------------------------------------------------------------------
// SoftBanner — muted informational banner (replaces the loud brandTertiary).
// ---------------------------------------------------------------------------
export function FoldBanner({
  icon,
  text,
  action,
  tone = "neutral",
  testID,
}: {
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  text: string;
  action?: { label: string; onPress: () => void; testID?: string };
  tone?: "neutral" | "warn" | "info";
  testID?: string;
}) {
  const bg =
    tone === "warn" ? financeColors.pillWarnBg :
    tone === "info" ? financeColors.pillInfoBg :
    colors.surfaceTertiary;
  const ink =
    tone === "warn" ? financeColors.pillWarnInk :
    tone === "info" ? financeColors.pillInfoInk :
    financeColors.ink;
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: financeSpace.md,
        paddingHorizontal: financeSpace.lg,
        paddingVertical: financeSpace.md,
        backgroundColor: bg,
        borderRadius: financeRadius.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: financeColors.cardBorder,
      }}
    >
      {icon ? <Ionicons name={icon} size={16} color={ink} /> : null}
      <Text style={{ ...typography.small, fontFamily: fonts.bodyMedium, flex: 1,  color: ink }}>{text}</Text>
      {action ? (
        <Tap onPress={action.onPress} hitSlop={10} testID={action.testID}>
          <Text style={{ ...typography.small, fontFamily: fonts.bodyBold, color: financeColors.accent,  letterSpacing: 0.3 }}>
            {action.label}
          </Text>
        </Tap>
      ) : null}
    </View>
  );
}
