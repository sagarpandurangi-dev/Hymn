import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs } from "@/src/components/health/ui";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import Text from "@/src/components/ui/Text";
import Card from "@/src/components/ui/Card";
import Button from "@/src/components/ui/Button";
import Shake from "@/src/components/ui/Shake";
import Tap from "@/src/components/ui/Tap";
import { successHaptic } from "@/src/components/ui/haptics";
import { Chip, Chips, ls } from "@/src/components/learning/bits";
import { colors, radius, spacing, typography } from "@/src/lib/theme";

const MAX = 280;

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <View style={{ gap: spacing.xs }}>
    <Text variant="small" color={colors.onSurfaceSecondary}>{label}</Text>
    {children}
  </View>
);

/** Add or edit a group. */
export default function GroupForm() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [opts, setOpts] = useState<any>(null);
  const [orig, setOrig] = useState<any>(null);
  const [name, setName] = useState("");
  const [cause, setCause] = useState("");
  const [area, setArea] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [commitment, setCommitment] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [sensitive, setSensitive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    (async () => {
      const [c, p, m] = await Promise.all([
        api.purposeCauses().catch(() => null),
        api.getPurposeProfile().catch(() => null),
        id ? api.myPurposeGroups().catch(() => null) : Promise.resolve(null),
      ]);
      setOpts(c ?? { causes: [], commitments: [] });
      if (p?.city) setCity(p.city);
      const g = id ? (m?.groups ?? []).find((x: any) => x.id === id) : null;
      if (g) {
        setOrig(g);
        setName(g.name ?? ""); setCause(g.cause_tag ?? g.cause ?? ""); setArea(g.area ?? ""); setCity(g.city ?? p?.city ?? "Bengaluru");
        setCommitment(g.commitment ?? ""); setDescription(g.description ?? ""); setLink(g.join_link ?? ""); setSensitive(!!g.sensitive);
      }
    })();
  }, [id]);

  const save = async () => {
    setError("");
    const body: Record<string, any> = {
      name: name.trim(), cause_tag: cause, area: area.trim(), city: city.trim(), commitment,
      description: description.trim(), join_link: link.trim(), sensitive,
    };
    let send = body;
    if (orig) {
      const before: Record<string, any> = {
        name: orig.name, cause_tag: orig.cause_tag ?? orig.cause, area: orig.area, city: orig.city, commitment: orig.commitment,
        description: orig.description, join_link: orig.join_link, sensitive: !!orig.sensitive,
      };
      send = Object.fromEntries(Object.entries(body).filter(([k, v]) => v !== (before[k] ?? (typeof v === "boolean" ? false : ""))));
      if (!Object.keys(send).length) { router.back(); return; }
    }
    setSaving(true);
    try {
      const res = orig ? await api.updatePurposeGroup(orig.id, send) : await api.addPurposeGroup(send);
      successHaptic();
      if (res?.status === "pending") setPending(true);
      else router.back();
    } catch (e) {
      setError((e as ApiError).message || "Couldn't save the group.");
    } finally { setSaving(false); }
  };

  if (!opts) return <SafeAreaView style={hs.safe}><HealthHeader title="Add a group" testID="purpose-group" hidePerson /><SkeletonScreen kind="detail" header={false} /></SafeAreaView>;

  if (pending) {
    return (
      <SafeAreaView style={hs.safe} edges={["top"]}>
        <HealthHeader title="Thanks" testID="purpose-group" hidePerson />
        <View style={[ls.scroll, { paddingTop: spacing.lg }]}>
          <Card variant="good" testID="purpose-group-pending">
            <Text>Thanks. Hymn checks groups that work with children or vulnerable people before others can see them.</Text>
          </Card>
          <Button title="Done" onPress={() => router.back()} testID="purpose-group-done" />
        </View>
      </SafeAreaView>
    );
  }

  const input = [ls.input, typography.body];
  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]}>
      <HealthHeader title={orig ? "Edit group" : "Add a group"} testID="purpose-group" hidePerson />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={ls.scroll} keyboardShouldPersistTaps="handled">
          <Field label="Name"><TextInput value={name} onChangeText={setName} style={input} testID="purpose-group-name" /></Field>
          <Field label="Cause">
            <Chips>{(opts.causes ?? []).map((c: string) => <Chip key={c} label={c} on={cause === c} onPress={() => setCause(c)} testID={`purpose-group-cause-${c}`} />)}</Chips>
          </Field>
          <Field label="Area"><TextInput value={area} onChangeText={setArea} placeholder="e.g. Indiranagar" placeholderTextColor={colors.onSurfaceTertiary} style={input} testID="purpose-group-area" /></Field>
          <Field label="City"><TextInput value={city} onChangeText={setCity} style={input} testID="purpose-group-city" /></Field>
          <Field label="How often">
            <Chips>{(opts.commitments ?? []).map((c: any) => <Chip key={c.key} label={c.label} on={commitment === c.key} onPress={() => setCommitment(c.key)} testID={`purpose-group-commitment-${c.key}`} />)}</Chips>
          </Field>
          <Field label="Short description">
            <TextInput value={description} onChangeText={(v) => setDescription(v.slice(0, MAX))} multiline maxLength={MAX} style={[input, { minHeight: 96, textAlignVertical: "top" }]} testID="purpose-group-description" />
            <Text variant="small" color={colors.onSurfaceTertiary} style={{ alignSelf: "flex-end" }} testID="purpose-group-counter">{description.length}/{MAX}</Text>
          </Field>
          <Field label="Link (WhatsApp, Instagram or website)">
            <TextInput value={link} onChangeText={setLink} autoCapitalize="none" keyboardType="url" placeholder="https://" placeholderTextColor={colors.onSurfaceTertiary} style={input} testID="purpose-group-link" />
          </Field>
          <Tap onPress={() => setSensitive(!sensitive)} style={[ls.row, { alignItems: "flex-start", paddingVertical: spacing.sm }]} testID="purpose-group-sensitive" accessibilityRole="checkbox" accessibilityState={{ checked: sensitive }}>
            <View style={{ width: 22, height: 22, borderRadius: radius.sm, borderWidth: 1.5, borderColor: sensitive ? colors.brandPrimary : colors.borderStrong, backgroundColor: sensitive ? colors.brandPrimary : "transparent", alignItems: "center", justifyContent: "center", marginTop: 2 }}>
              {sensitive ? <Ionicons name="checkmark" size={14} color={colors.onBrandPrimary} /> : null}
            </View>
            <Text style={{ flex: 1 }}>This group works with children or vulnerable people</Text>
          </Tap>
          <Shake error={error} testID="purpose-group-error" />
          <Button title={orig ? "Save" : "Add group"} loadingTitle={orig ? "Saving…" : "Adding…"} loading={saving} onPress={save} testID="purpose-group-save" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
