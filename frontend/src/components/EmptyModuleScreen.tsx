import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type Props = {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  message: string;
  testID: string;
};

export default function EmptyModuleScreen({ title, icon, message, testID }: Props) {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]} testID={testID}>
      <View style={styles.headerRow}>
        <Tap onPress={() => router.back()} hitSlop={12}>
          <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
        </Tap>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={{ width: 22 }} />
      </View>
      <View style={styles.wrap}>
        <Ionicons name={icon} size={44} color={colors.onSurfaceTertiary} />
        <Text style={styles.emptyTitle}>{title}</Text>
        <Text style={styles.text}>{message}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.xl, paddingTop: spacing.md, paddingBottom: spacing.md },
  headerTitle: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface },
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.xl, gap: spacing.sm },
  emptyTitle: { ...typography.title, fontFamily: fonts.displayBold, color: colors.onSurface,  marginTop: spacing.md },
  text: { ...typography.small, color: colors.onSurfaceSecondary, textAlign: "center" },
});
