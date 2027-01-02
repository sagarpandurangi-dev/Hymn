import { useCallback, useState } from "react";
import { Alert, Platform, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import ListRow from "@/src/components/ui/ListRow";
import SectionLabel from "@/src/components/ui/SectionLabel";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { successHaptic } from "@/src/components/ui/haptics";
import { LinkButton, ls } from "@/src/components/learning/bits";
import { formatMoney } from "@/src/lib/format";
import { planLine } from "@/src/lib/premium";
import { colors, fonts, spacing, typography } from "@/src/lib/theme";

const PREMIUM_ONLY: Record<string, string> = {
  statements: "Reading statements, investments and payslips",
  life_objects: "Things I own & owe",
};

/** Premium: a calm comparison, prices, buying on the web, cancel and codes. */
export default function PremiumScreen() {
  const router = useRouter();
  const [plans, setPlans] = useState<any>(null);
  const [billing, setBilling] = useState<any>(null);
  const [error, setError] = useState("");
  const [buying, setBuying] = useState<string | null>(null);
  const [buyMsg, setBuyMsg] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelMsg, setCancelMsg] = useState("");
  const [code, setCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);
  const [codeMsg, setCodeMsg] = useState("");
  const [codeErr, setCodeErr] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadBilling = useCallback(async () => {
    setBilling(await api.getBilling().catch(() => null));
  }, []);
  const load = useCallback(async () => {
    try { setPlans(await api.getPlans()); setError(""); } catch (e) { setError((e as ApiError).message || "Couldn't load Premium."); }
    await loadBilling();
  }, [loadBilling]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const buy = async (plan: "monthly" | "yearly") => {
    setBuying(plan); setBuyMsg("");
    try {
      const res = await api.checkout(plan);
      if (res?.short_url) await WebBrowser.openBrowserAsync(res.short_url);
      await loadBilling();
    } catch (e) {
      const err = e as ApiError;
      setBuyMsg(err.status === 409 ? "You already have Premium" : err.status === 503 ? "Payments are coming soon." : err.message || "Couldn't open payment.");
    } finally { setBuying(null); }
  };

  const doCancel = async () => {
    setCancelling(true); setCancelMsg("");
    try { const res = await api.cancelPremium(); setCancelMsg(res?.detail ?? "Cancelled."); await loadBilling(); }
    catch (e) { setCancelMsg((e as ApiError).message || "Couldn't cancel."); }
    finally { setCancelling(false); }
  };
  const cancel = () => {
    const msg = "You keep Premium until the end of what you've paid for.";
    if (Platform.OS === "web") { if (window.confirm(`Cancel Premium?\n${msg}`)) doCancel(); return; }
    Alert.alert("Cancel Premium?", msg, [{ text: "Keep Premium", style: "cancel" }, { text: "Cancel Premium", style: "destructive", onPress: doCancel }]);
  };

  const redeem = async () => {
    if (!code.trim()) return;
    setRedeeming(true); setCodeMsg(""); setCodeErr("");
    try { const res = await api.redeemCode(code.trim()); setCodeMsg(res?.detail ?? "Code applied."); setCode(""); successHaptic(); await loadBilling(); }
    catch (e) { setCodeErr((e as ApiError).message || "That code didn't work."); }
    finally { setRedeeming(false); }
  };

  const isPremium = billing?.plan === "premium" || billing?.in_trial;
  const founding = !!billing?.founding_member;
  const monthly = plans?.monthly ?? billing?.prices?.monthly;
  const yearlyFull = plans?.yearly ?? billing?.prices?.yearly;
  const yearly = founding && billing?.prices?.founding_yearly ? billing.prices.founding_yearly : yearlyFull;
  const save = monthly && yearly ? Math.round((1 - Number(yearly) / (Number(monthly) * 12)) * 100) : 0;
  const canBuy = !!billing?.can_buy_on_web;
  const neverTrialled = !billing || (!billing.in_trial && billing.plan !== "premium" && !billing.trial_used && !billing.had_trial && !billing.trial_ended_on);
  const sub = billing?.subscription;
  const provider = sub?.provider;

  return (
    <SafeAreaView style={hs.safe} edges={["top"]}>
      <HealthHeader title="Premium" testID="premium" hidePerson />
      <ScrollView
        contentContainerStyle={ls.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />}
      >
        {error ? <Shake error={error} testID="premium-error" /> : null}
        {!plans && !error ? <SkeletonScreen kind="cards" rows={3} header={false} /> : null}
        {billing ? (
          <View testID="premium-current">
            <Text variant="heading">{planLine(billing)}</Text>
            {founding ? <Text variant="small" color={colors.accent} style={{ fontFamily: fonts.bodyBold }}>Founding member</Text> : null}
          </View>
        ) : null}

        {plans ? (
          <>
            {neverTrialled && plans.trial_days ? (
              <Text color={colors.onSurfaceSecondary} testID="premium-trial-line">Try every Premium feature free for {plans.trial_days} days</Text>
            ) : null}

            <View testID="premium-limits">
              <View style={[ls.row, { marginTop: spacing.xl, marginBottom: spacing.xs }]}>
                <Text variant="label" color={colors.onSurfaceSecondary} style={{ flex: 1 }}>What you get</Text>
                <Text variant="label" color={colors.onSurfaceSecondary} style={{ width: 72, textAlign: "right" }}>Free</Text>
                <Text variant="label" color={colors.onSurfaceSecondary} style={{ width: 88, textAlign: "right" }}>Premium</Text>
              </View>
              {(plans.limits ?? []).map((l: any, i: number) => (
                <ListRow
                  key={l.key}
                  index={i}
                  title={l.name.replace(/^./, (c: string) => c.toUpperCase())}
                  value={
                    <View style={ls.row}>
                      <Text style={{ width: 72, textAlign: "right" }} color={colors.onSurfaceSecondary}>{l.free}</Text>
                      <Text style={{ width: 88, textAlign: "right", fontFamily: fonts.bodyBold }}>{l.premium == null ? "No limit" : l.premium}</Text>
                    </View>
                  }
                  testID={`premium-limit-${l.key}`}
                />
              ))}
              {(plans.premium_only ?? []).map((k: string, i: number, arr: string[]) => (
                <ListRow
                  key={k}
                  title={PREMIUM_ONLY[k] ?? k.replace(/_/g, " ")}
                  value={
                    <View style={ls.row}>
                      <Text style={{ width: 72, textAlign: "right" }} color={colors.onSurfaceTertiary}>—</Text>
                      <Text style={{ width: 88, textAlign: "right" }} color={colors.success}>✓</Text>
                    </View>
                  }
                  last={i === arr.length - 1}
                  testID={`premium-only-${k}`}
                />
              ))}
            </View>

            <SectionLabel>Price</SectionLabel>
            <Card testID="premium-prices">
              <Text variant="title" style={{ fontFamily: fonts.displayBold }}>{formatMoney(monthly)} <Text color={colors.onSurfaceSecondary}>a month</Text></Text>
              <Text variant="heading" style={{ marginTop: spacing.sm }}>
                {formatMoney(yearly)} <Text color={colors.onSurfaceSecondary}>a year</Text>
                {save > 0 ? <Text variant="small" color={colors.success}>{`  save ${save}%`}</Text> : null}
              </Text>
              {founding && billing?.prices?.founding_yearly ? (
                <Text variant="small" color={colors.accent}>Founding member price for your first year</Text>
              ) : null}
            </Card>

            {!isPremium || billing?.in_trial ? (
              canBuy ? (
                <View style={{ gap: spacing.sm }}>
                  <Button title="Get Premium monthly" loadingTitle="Opening…" loading={buying === "monthly"} disabled={!!buying} onPress={() => buy("monthly")} testID="premium-buy-monthly" />
                  <Button title="Get Premium yearly" variant="secondary" loadingTitle="Opening…" loading={buying === "yearly"} disabled={!!buying} onPress={() => buy("yearly")} testID="premium-buy-yearly" />
                  <Shake error={buyMsg} testID="premium-buy-message" />
                </View>
              ) : (
                <Text color={colors.onSurfaceSecondary} testID="premium-coming-soon">Coming soon</Text>
              )
            ) : null}

            {sub && provider === "razorpay" && !sub.ends_on ? (
              <View style={{ gap: spacing.sm }}>
                <Button title="Cancel Premium" variant="danger" loadingTitle="Cancelling…" loading={cancelling} onPress={cancel} testID="premium-cancel" />
                {cancelMsg ? <Text variant="small" color={colors.onSurfaceSecondary} testID="premium-cancel-detail">{cancelMsg}</Text> : null}
              </View>
            ) : sub && (provider === "google_play" || provider === "play_store" || provider === "google") ? (
              <Text variant="small" color={colors.onSurfaceSecondary} testID="premium-manage-store">Manage in Google Play</Text>
            ) : sub && (provider === "app_store" || provider === "apple") ? (
              <Text variant="small" color={colors.onSurfaceSecondary} testID="premium-manage-store">Manage in the App Store</Text>
            ) : null}

            {billing ? (
              <View>
                <SectionLabel>Have a code?</SectionLabel>
                <View style={ls.row}>
                  <TextInput value={code} onChangeText={(v) => { setCode(v); setCodeErr(""); }} autoCapitalize="characters" placeholder="Code" placeholderTextColor={colors.onSurfaceTertiary} style={[ls.input, typography.body, { flex: 1 }]} testID="premium-code-input" />
                  <Button title="Use" loadingTitle="Checking…" loading={redeeming} disabled={!code.trim()} onPress={redeem} testID="premium-code-redeem" />
                </View>
                <Shake error={codeErr} testID="premium-code-error" />
                {codeMsg ? <Text variant="small" color={colors.success} testID="premium-code-detail">{codeMsg}</Text> : null}
              </View>
            ) : null}
          </>
        ) : null}
        <LinkButton label="Not now" color={colors.onSurfaceSecondary} onPress={() => (router.canGoBack() ? router.back() : router.replace("/(tabs)/today" as any))} testID="premium-not-now" />
      </ScrollView>
    </SafeAreaView>
  );
}
