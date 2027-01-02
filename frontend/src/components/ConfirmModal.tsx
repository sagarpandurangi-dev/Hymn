import { ActivityIndicator, Modal, StyleSheet, Text, View } from "react-native";
import { colors, fonts, radius, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  testID?: string;
};

export default function ConfirmModal({
  visible, title, message, confirmLabel = "Confirm", cancelLabel = "Cancel",
  danger, busy, error, onCancel, onConfirm, testID = "confirm-modal",
}: Props) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => (busy ? null : onCancel())}>
      <View style={styles.backdrop} testID={testID}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          {message ? <Text style={styles.body}>{message}</Text> : null}
          {error ? <Text style={styles.err} testID={`${testID}-error`}>{error}</Text> : null}
          <View style={styles.row}>
            <Tap style={[styles.btn, styles.btnSecondary]} onPress={onCancel} disabled={busy} testID={`${testID}-cancel`}>
              <Text style={styles.btnSecondaryText}>{cancelLabel}</Text>
            </Tap>
            <Tap
              style={[styles.btn, danger ? styles.btnDanger : styles.btnPrimary, busy && styles.btnDisabled]}
              onPress={onConfirm}
              disabled={busy}
              testID={`${testID}-confirm`}
            >
              {busy ? (
                <ActivityIndicator color={danger ? colors.onError : colors.onSurfaceInverse} />
              ) : (
                <Text style={danger ? styles.btnDangerText : styles.btnPrimaryText}>{confirmLabel}</Text>
              )}
            </Tap>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(30,30,28,0.55)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  card: { width: "100%", maxWidth: 360, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.xl },
  title: { ...typography.heading, fontFamily: fonts.displayBold, color: colors.onSurface,  marginBottom: spacing.sm },
  body: { ...typography.small, color: colors.onSurfaceSecondary },
  err: { ...typography.small, color: colors.error,  marginTop: spacing.md },
  row: { flexDirection: "row", gap: spacing.md, marginTop: spacing.xl },
  btn: { flex: 1, paddingVertical: spacing.md + 2, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  btnSecondary: { backgroundColor: colors.surfaceSecondary },
  btnSecondaryText: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  btnPrimary: { backgroundColor: colors.onSurface },
  btnPrimaryText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurfaceInverse },
  btnDanger: { backgroundColor: colors.error },
  btnDangerText: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onError },
  btnDisabled: { opacity: 0.7 },
});
