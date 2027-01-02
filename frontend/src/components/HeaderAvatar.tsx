import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/src/lib/AuthContext";
import { colors, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type Props = { testID?: string };

export default function HeaderAvatar({ testID = "header-avatar" }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const initial = ((user?.name?.trim() || user?.email || "?").charAt(0) || "?").toUpperCase();

  return (
    <Tap
      onPress={() => router.push("/me")}
      style={({ pressed }) => [styles.wrap, pressed && { opacity: 0.75 }]}
      hitSlop={10}
      testID={testID}
      accessibilityLabel="Profile"
      accessibilityRole="button"
    >
      <View style={styles.circle}>
        <Text style={styles.text}>{initial}</Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 2 },
  circle: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: colors.brandPrimary,
    alignItems: "center", justifyContent: "center",
  },
  text: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onBrandPrimary },
});
