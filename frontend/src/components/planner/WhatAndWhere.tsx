import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import Text from "@/src/components/ui/Text";
import Tap from "@/src/components/ui/Tap";
import Sheet from "@/src/components/ui/Sheet";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import { Chip, Chips, ls } from "@/src/components/learning/bits";
import { formatMoney } from "@/src/lib/format";
import { colors, spacing, typography } from "@/src/lib/theme";

/** A plan's "What and where" row and its edit sheet. */
export default function WhatAndWhere({ plan, onChanged }: { plan: any; onChanged: (p: any) => void }) {
  const intent = plan?.intent ?? {};
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<any[]>([]);
  const [category, setCategory] = useState("");
  const [form, setForm] = useState("");
  const [budget, setBudget] = useState("");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [pincode, setPincode] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const catLabel = (k: string) => options.find((o) => o.key === k)?.label ?? k.replace(/_/g, " ");
  const parts = [
    intent.category ? catLabel(intent.category) : "",
    intent.form,
    Number(intent.budget_inr) ? formatMoney(intent.budget_inr) : "",
    [intent.area, intent.city].filter(Boolean).join(", "),
  ].filter(Boolean);

  const show = async () => {
    setCategory(intent.category ?? ""); setForm(intent.form ?? ""); setBudget(intent.budget_inr ? String(intent.budget_inr) : "");
    setCity(intent.city ?? ""); setArea(intent.area ?? ""); setPincode(intent.pincode ?? ""); setError("");
    setOpen(true);
    if (!options.length) {
      try { const r = await api.demandOptions(); setOptions(r?.categories ?? []); } catch { /* pickers stay empty */ }
    }
  };

  const save = async () => {
    const next: Record<string, any> = {
      category: category || null, form: form || null, budget_inr: budget.trim() ? Number(budget) : null,
      city: city.trim() || null, area: area.trim() || null, pincode: pincode.trim() || null,
    };
    const body = Object.fromEntries(Object.entries(next).filter(([k, v]) => (v ?? null) !== (intent[k] ?? null)));
    if (!Object.keys(body).length) { setOpen(false); return; }
    setSaving(true); setError("");
    try {
      const res = await api.updatePlanDemand(String(plan.id), body);
      onChanged(res?.plan ?? (res?.intent ? { ...plan, intent: res.intent } : { ...plan, intent: { ...intent, ...body } }));
      setOpen(false);
    } catch (e) { setError((e as ApiError).message || "Couldn't save that."); }
    finally { setSaving(false); }
  };

  const forms: string[] = options.find((o) => o.key === category)?.forms ?? [];
  const input = [ls.input, typography.body];

  return (
    <>
      <Tap onPress={show} style={styles.row} testID="plan-what-where">
        <Ionicons name="location-outline" size={18} color={colors.onSurfaceSecondary} />
        <View style={{ flex: 1 }}>
          <Text variant="small" color={colors.onSurfaceSecondary}>What and where</Text>
          <Text numberOfLines={2}>{parts.length ? parts.join(" · ") : "Add what it is and where"}</Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
      </Tap>
      <Sheet visible={open} onClose={() => setOpen(false)} testID="plan-what-where-sheet" backdropTestID="plan-what-where-backdrop">
        <Text variant="heading">What and where</Text>
        <Chips>
          {options.map((o) => <Chip key={o.key} label={o.label} on={category === o.key} onPress={() => { setCategory(o.key); setForm(""); }} testID={`demand-cat-${o.key}`} />)}
        </Chips>
        {forms.length ? <Chips>{forms.map((f) => <Chip key={f} label={f} on={form === f} onPress={() => setForm(f)} testID={`demand-form-${f}`} />)}</Chips> : null}
        <TextInput value={budget} onChangeText={setBudget} keyboardType="numeric" placeholder="Budget in ₹" placeholderTextColor={colors.onSurfaceTertiary} style={input} testID="demand-budget" />
        <View style={[ls.row]}>
          <TextInput value={city} onChangeText={setCity} placeholder="City" placeholderTextColor={colors.onSurfaceTertiary} style={[input, { flex: 1 }]} testID="demand-city" />
          <TextInput value={area} onChangeText={setArea} placeholder="Area" placeholderTextColor={colors.onSurfaceTertiary} style={[input, { flex: 1 }]} testID="demand-area" />
        </View>
        <TextInput value={pincode} onChangeText={setPincode} keyboardType="numeric" placeholder="Pincode" placeholderTextColor={colors.onSurfaceTertiary} style={input} testID="demand-pincode" />
        <Shake error={error} testID="demand-error" />
        <Button title="Save" loadingTitle="Saving…" loading={saving} onPress={save} testID="demand-save" />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 56, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
});
