import { Pressable, StyleSheet, View } from "react-native";

import Text from "./Text";
import { colors, spacing } from "@/src/lib/theme";

type Props = {
  title: string;
  subtitle?: string | null;
  value?: React.ReactNode;
  valueColor?: string;
  left?: React.ReactNode;
  onPress?: () => void;
  last?: boolean;
  testID?: string;
};

/** A plain row on the paper background with a hairline divider. */
export default function ListRow({ title, subtitle, value, valueColor, left, onPress, last, testID }: Props) {
  const content = (
    <>
      {left}
      <View style={styles.main}>
        <Text numberOfLines={2}>{title}</Text>
        {subtitle ? <Text variant="small" color={colors.onSurfaceSecondary} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {typeof value === "string" ? (
        <Text style={styles.value} color={valueColor ?? colors.onSurface}>{value}</Text>
      ) : value ?? null}
    </>
  );
  const style = [styles.row, !last && styles.divider];
  return onPress ? (
    <Pressable onPress={onPress} style={({ pressed }) => [...style, pressed && { opacity: 0.6 }]} testID={testID} accessibilityRole="button">
      {content}
    </Pressable>
  ) : (
    <View style={style} testID={testID}>{content}</View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  main: { flex: 1 },
  value: { fontVariant: ["tabular-nums"] },
});
