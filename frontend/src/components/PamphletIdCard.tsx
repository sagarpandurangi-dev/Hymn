import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@react-native-vector-icons/ionicons";
import { colors, radius, spacing, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

function CopyButton({ value, testID }: { value: string; testID: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await Clipboard.setStringAsync(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <Tap onPress={copy} hitSlop={8} style={styles.copyBtn} testID={testID} accessibilityLabel={`Copy ${value}`}>
      <Ionicons name={copied ? "checkmark" : "copy-outline"} size={18} color={colors.brandPrimary} />
      <Text style={styles.copyText}>{copied ? "Copied" : "Copy"}</Text>
    </Tap>
  );
}

/** "Your Pamphlet ID" card: alias (large, if set) and the Hymn ID, each copyable. */
export default function PamphletIdCard({ hymnId, hymnAlias }: { hymnId?: string | null; hymnAlias?: string | null }) {
  if (!hymnId && !hymnAlias) return null;
  return (
    <View style={styles.card} testID="me-pamphlet-card">
      <Text style={styles.title}>Your Pamphlet ID</Text>
      {hymnAlias ? (
        <View style={styles.row}>
          <Text style={styles.alias} selectable testID="me-hymn-alias">{hymnAlias}</Text>
          <CopyButton value={hymnAlias} testID="me-copy-hymn-alias" />
        </View>
      ) : null}
      {hymnId ? (
        <View style={styles.row}>
          <Text style={styles.id} selectable testID="me-hymn-id">{hymnId}</Text>
          <CopyButton value={hymnId} testID="me-copy-hymn-id" />
        </View>
      ) : null}
      <Text style={styles.note}>One ID for Hymn and Pamphlet — share it instead of your phone number.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.xl, marginBottom: spacing.lg, backgroundColor: colors.surfaceSecondary, borderRadius: radius.md, padding: spacing.lg, gap: spacing.sm },
  title: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurfaceSecondary, letterSpacing: 0.5 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
  alias: { ...typography.title, fontFamily: fonts.displayBold, flex: 1,   color: colors.onSurface, letterSpacing: 1 },
  id: { ...typography.body, flex: 1,  color: colors.onSurfaceSecondary, letterSpacing: 1 },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: spacing.sm },
  copyText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.brandPrimary },
  note: { ...typography.small, color: colors.onSurfaceSecondary },
});
