// Batch 2A: account selector for money-bearing check-ins.
//
// When a user enters `money_spent` on a check-in we MUST persist the
// authoritative account it came out of. This lightweight modal lists the
// user's accounts filtered by currency so a mismatched account is not
// selectable at the UI layer (the backend also enforces this). Skipping
// the selection is allowed — the resulting event is created in
// `pending_account_assignment` and shows up in the Finance dashboard as
// a warning that the position isn't fully confident.
import { useEffect, useMemo, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { FlatList, Modal, StyleSheet, Text, View } from "react-native";
import { api } from "@/src/lib/api";
import { colors, spacing, typography, fonts } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

type AccountRow = {
  id: string;
  name: string;
  account_type: string;
  currency: string;
  current_value: string;
  liquidity_type: string;
};

// Batch 2A Correction 1: only ASSET account types are eligible to pay a
// money-bearing check-in. Liabilities (credit card, loan, mortgage) are
// NOT supported by the current financial-event pipeline and MUST NOT be
// shown here. Kept in sync with ``portfolio_manager.ASSET_ACCOUNT_TYPES``.
const ASSET_ACCOUNT_TYPES: ReadonlySet<string> = new Set([
  "cash", "bank", "fixed_deposit", "recurring_deposit", "mutual_fund",
  "stock", "bond", "crypto", "gold", "real_estate", "other_asset",
]);

type Props = {
  visible: boolean;
  currency: string; // ISO 4217 — only accounts in this currency are shown
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onClose: () => void;
};

export default function AccountPickerModal({ visible, currency, selectedId, onSelect, onClose }: Props) {
  const [accounts, setAccounts] = useState<AccountRow[] | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const rows = (await api.listFinancialAccounts()) as any as AccountRow[];
        if (!cancelled) setAccounts(rows || []);
      } catch {
        if (!cancelled) setAccounts([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [visible]);

  const filtered = useMemo(
    () => (accounts || []).filter(
      (a) => a.currency === currency && ASSET_ACCOUNT_TYPES.has(a.account_type),
    ),
    [accounts, currency],
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Which account?</Text>
            <Tap onPress={onClose} hitSlop={12} testID="account-picker-close">
              <Text style={styles.close}>Done</Text>
            </Tap>
          </View>
          {loading && !accounts ? (
            <View style={styles.loading}><SkeletonScreen kind="list" header={false} /></View>
          ) : filtered.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No {currency} asset accounts</Text>
              <Text style={styles.emptyBody}>
                Add a {currency} bank, cash, or investment account in Portfolio to link this
                spend. Liability accounts (credit cards, loans) aren&apos;t supported yet — save
                the check-in now and assign an account later.
              </Text>
            </View>
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(a) => a.id}
              renderItem={({ item }) => {
                const active = item.id === selectedId;
                return (
                  <Tap
                    onPress={() => { onSelect(item.id); onClose(); }}
                    style={[styles.row, active && styles.rowActive]}
                    testID={`account-picker-option-${item.id}`}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowName}>{item.name}</Text>
                      <Text style={styles.rowMeta}>{item.account_type} · {item.liquidity_type}</Text>
                    </View>
                    <Text style={styles.rowValue}>{item.currency} {item.current_value}</Text>
                  </Tap>
                );
              }}
              ItemSeparatorComponent={() => <View style={styles.sep} />}
            />
          )}
          <Tap
            onPress={() => { onSelect(null); onClose(); }}
            style={styles.pendingRow}
            testID="account-picker-skip"
          >
            <Text style={styles.pendingText}>Save without an account (assign later)</Text>
          </Tap>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: spacing.xl,
    maxHeight: "80%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  title: { ...typography.body, fontFamily: fonts.bodyBold, color: colors.onSurface },
  close: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.brand },
  loading: { padding: spacing.xl },
  empty: { padding: spacing.xl },
  emptyTitle: { ...typography.small, fontFamily: fonts.bodyBold, color: colors.onSurface, marginBottom: spacing.sm },
  emptyBody: { ...typography.small, color: colors.onSurfaceSecondary },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.lg,
    gap: spacing.md,
  },
  rowActive: { backgroundColor: colors.surfaceSecondary },
  rowName: { ...typography.small, fontFamily: fonts.bodyMedium, color: colors.onSurface },
  rowMeta: { ...typography.small, color: colors.onSurfaceSecondary, marginTop: 2 },
  rowValue: { ...typography.small, color: colors.onSurfaceSecondary },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: spacing.lg },
  pendingRow: {
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  pendingText: { ...typography.small, color: colors.onSurfaceSecondary, textAlign: "center" },
});
