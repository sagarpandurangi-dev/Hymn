import { useCallback, useState } from "react";
import { Linking, Share, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import Text from "@/src/components/ui/Text";
import Tap from "@/src/components/ui/Tap";
import Button from "@/src/components/ui/Button";
import Switch from "@/src/components/ui/Switch";
import Shake from "@/src/components/ui/Shake";
import SectionLabel from "@/src/components/ui/SectionLabel";
import { LinkButton } from "@/src/components/learning/bits";
import { showToast } from "@/src/lib/toast";
import { planLine } from "@/src/lib/premium";
import { colors, fonts, radius, spacing } from "@/src/lib/theme";

/** Me → Premium: the plan in one line. */
export function PremiumRow() {
  const router = useRouter();
  const [b, setB] = useState<any>(null);
  useFocusEffect(useCallback(() => { api.getBilling().then(setB).catch(() => setB(null)); }, []));
  return (
    <View testID="me-premium">
      <SectionLabel>Premium</SectionLabel>
      <Tap onPress={() => router.push("/premium" as any)} style={[styles.row, { minHeight: 56 }]} testID="me-premium-open">
        <View style={{ flex: 1 }}>
          <Text>{b ? planLine(b) : "Premium"}</Text>
          {b?.founding_member ? <Text variant="small" color={colors.accent} style={{ fontFamily: fonts.bodyBold }}>Founding member</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
      </Tap>
    </View>
  );
}

/** Me → WhatsApp. Shown only when the server says it's available. */
export function WhatsAppSection() {
  const [wa, setWa] = useState<any>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => { api.getWhatsApp().then(setWa).catch(() => setWa(null)); }, []);
  useFocusEffect(load);

  if (!wa?.available) return null;

  const connect = async () => {
    setBusy(true); setError("");
    try {
      const res = await api.linkWhatsApp();
      if (res?.url) await Linking.openURL(res.url);
      showToast("Tap send in WhatsApp to finish.");
    } catch (e) { setError((e as ApiError).message || "Couldn't start that."); }
    finally { setBusy(false); }
  };
  const pause = async (paused: boolean) => {
    setWa({ ...wa, paused });
    try { await api.pauseWhatsApp(paused); } catch (e) { setWa({ ...wa, paused: !paused }); showToast((e as ApiError).message || "Couldn't change that."); }
  };
  const disconnect = async () => {
    try { await api.unlinkWhatsApp(); showToast("WhatsApp disconnected."); load(); } catch (e) { showToast((e as ApiError).message || "Couldn't disconnect."); }
  };

  return (
    <View testID="me-whatsapp">
      <SectionLabel>WhatsApp</SectionLabel>
      {wa.linked ? (
        <View style={{ gap: spacing.sm }}>
          <Text>Connected{wa.number ? ` · ${wa.number}` : ""}</Text>
          <View style={styles.row}>
            <Text style={{ flex: 1 }}>Pause messages</Text>
            <Switch value={!!wa.paused} onValueChange={pause} testID="me-whatsapp-pause" />
          </View>
          <LinkButton label="Disconnect" color={colors.error} onPress={disconnect} testID="me-whatsapp-disconnect" />
        </View>
      ) : (
        <View style={{ gap: spacing.md }}>
          <Tap onPress={() => setAgree(!agree)} style={styles.consent} testID="me-whatsapp-consent" accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
            <View style={[styles.box, agree && styles.boxOn]}>
              {agree ? <Ionicons name="checkmark" size={14} color={colors.onBrandPrimary} /> : null}
            </View>
            <Text variant="small" style={{ flex: 1 }}>{wa.consent_text}</Text>
          </Tap>
          <Shake error={error} testID="me-whatsapp-error" />
          <Button title="Connect WhatsApp" loadingTitle="Connecting…" loading={busy} disabled={!agree} onPress={connect} testID="me-whatsapp-connect" />
        </View>
      )}
    </View>
  );
}

/** Me → Invite friends. */
export function InviteSection() {
  const [inv, setInv] = useState<any>(null);
  useFocusEffect(useCallback(() => { api.myInvites().then(setInv).catch(() => setInv(null)); }, []));
  if (!inv?.code) return null;
  const message = `Join me on Hymn. My invite code: ${inv.code}${inv.link ? `\n${inv.link}` : ""}`;
  return (
    <View testID="me-invites">
      <SectionLabel>Invite friends</SectionLabel>
      <Text variant="display" style={{ fontFamily: fonts.displayBold, letterSpacing: 2 }} testID="me-invite-code">{inv.code}</Text>
      <Text variant="small" color={colors.onSurfaceSecondary}>{inv.left} invite{inv.left === 1 ? "" : "s"} left</Text>
      <View style={[styles.row, { marginTop: spacing.md }]}>
        <Button title="Copy" variant="secondary" onPress={async () => { await Clipboard.setStringAsync(inv.code); showToast("Code copied."); }} style={{ flex: 1 }} testID="me-invite-copy" />
        <Button title="Share" onPress={() => Share.share({ message }).catch(() => undefined)} style={{ flex: 1 }} testID="me-invite-share" />
      </View>
    </View>
  );
}

/** Me → Privacy: local demand insights. Off unless turned on. */
export function PrivacySection() {
  const [c, setC] = useState<{ on: boolean; text: string } | null>(null);
  useFocusEffect(useCallback(() => { api.getDemandConsent().then(setC).catch(() => setC(null)); }, []));
  if (!c) return null;
  const toggle = async (on: boolean) => {
    setC({ ...c, on });
    try { await api.setDemandConsent(on); } catch (e) { setC({ ...c, on: !on }); showToast((e as ApiError).message || "Couldn't change that."); }
  };
  return (
    <View testID="me-privacy">
      <SectionLabel>Privacy</SectionLabel>
      <View style={styles.row}>
        <Text style={{ flex: 1 }}>Help local sellers understand what people are planning</Text>
        <Switch value={c.on} onValueChange={toggle} testID="me-demand-switch" />
      </View>
      <Text variant="small" color={colors.onSurfaceSecondary} style={{ marginTop: spacing.xs }}>{c.text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  consent: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  box: { width: 22, height: 22, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center", marginTop: 2 },
  boxOn: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
});
