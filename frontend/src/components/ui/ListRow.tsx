import { StyleSheet, View } from "react-native";

import Appear from "./Appear";
import Tap from "./Tap";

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
  /** Staggered arrival position. */
  index?: number;
};

/** A plain row on the paper background with a hairline divider. */
export default function ListRow({ title, subtitle, value, valueColor, left, onPress, last, testID, index = 0 }: Props) {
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
  return (
    <Appear index={index}>
      {onPress ? (
        <Tap onPress={onPress} style={style} testID={testID} accessibilityRole="button">
          {content}
        </Tap>
      ) : (
        <View style={style} testID={testID}>{content}</View>
      )}
    </Appear>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  main: { flex: 1 },
  value: { fontVariant: ["tabular-nums"] },
});
