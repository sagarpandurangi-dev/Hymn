import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import DraftNote from "@/src/components/DraftNote";
import HealthProfileForm from "@/src/components/health/HealthProfileForm";
import { HealthHeader, hs, RedFlags, statusColour } from "@/src/components/health/ui";
import PersonSwitcher from "@/src/components/health/PersonSwitcher";
import { CarePerson, useHealthPerson } from "@/src/lib/healthPerson";
import { colors, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

/** Metrics the 30-second daily log can fill in. */
export const DAILY_METRICS = ["energy", "mood", "stress", "digestion", "bowel", "sleep_hours", "steps", "active_minutes", "strength_session", "veg_fruit_portions", "protein_servings", "sugary_items", "outside_meals", "water_glasses"];

function Consent({ options, onSaved, person }: { options: any; onSaved: (p: any) => void; person: CarePerson | null }) {
  const [agreed, setAgreed] = useState(false);
  if (person) {
    return (
      <View>
        <Text style={hs.h}>A little about {person.name}</Text>
        <Text style={hs.body}>This helps Hymn use the ranges that fit them. Skip anything you don&apos;t know.</Text>
        <HealthProfileForm key={person.id} initial={null} options={options} forOther saveLabel="Save and continue" onSaved={onSaved} />
      </View>
    );
  }
  return (
    <>
      <View style={hs.card} testID="health-consent">
        <Text style={hs.h}>Before we start</Text>
        <View style={{ gap: spacing.sm }}>
          {[
            ["document-text-outline", "Hymn stores your answers and the readings you add — like sleep, steps or a blood test."],
            ["lock-closed-outline", "Nothing is shared with anyone."],
            ["trash-outline", "You can delete all of it any time, in one tap."],
          ].map(([icon, text]) => (
            <View key={text} style={{ flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" }}>
              <Ionicons name={icon as any} size={18} color={colors.brandPrimary} style={{ marginTop: 2 }} />
              <Text style={[hs.body, { flex: 1 }]}>{text}</Text>
            </View>
          ))}
        </View>
        <Tap style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 }} onPress={() => setAgreed(!agreed)} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} testID="health-consent-checkbox">
          <Ionicons name={agreed ? "checkbox" : "square-outline"} size={24} color={agreed ? colors.brandPrimary : colors.onSurfaceSecondary} />
          <Text style={[hs.body, { flex: 1, color: colors.onSurface, fontWeight: "600" }]}>I agree to Hymn storing my health data</Text>
        </Tap>
      </View>
      {agreed ? (
        <View>
          <Text style={hs.h}>A little about you</Text>
          <Text style={hs.body}>This helps Hymn use the ranges that fit you. Skip anything you don&apos;t want to answer.</Text>
          <HealthProfileForm initial={null} options={options} saveLabel="Save and continue" onSaved={onSaved} />
        </View>
      ) : null}
    </>
  );
}

export default function HealthHome() {
  const router = useRouter();
  const person = useHealthPerson();
  const [profile, setProfile] = useState<any>(null);
  const [options, setOptions] = useState<any>(null);
  const [dash, setDash] = useState<any>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [showAllMissing, setShowAllMissing] = useState(false);

  const load = useCallback(async () => {
    setDash(null);
    setSuggestions([]);
    try {
      const [p, o] = await Promise.all([api.getHealthProfile(), api.getHealthOptions().catch(() => null)]);
      setProfile(p);
      setOptions(o);
      if (p?.consent) {
        const [d, s] = await Promise.all([api.getHealthDashboard(), api.getHealthSuggestions().catch(() => [])]);
        setDash(d);
        setSuggestions((Array.isArray(s) ? s : s?.items ?? s?.suggestions ?? []).slice(0, 3));
      }
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Couldn't load your health right now.");
    }
  }, [person]); // eslint-disable-line react-hooks/exhaustive-deps
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const consent = !!profile?.consent;
  const missing: any[] = dash?.missing ?? [];
  const shownMissing = showAllMissing ? missing : missing.slice(0, 6);
  const seeDoctor: string[] = dash?.screening?.see_doctor_first_because ?? [];

  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]} testID="health-home">
      <HealthHeader
        title={person ? `${person.name}'s health` : "Health"}
        hidePerson
        testID="health-home"
        right={consent ? (
          <Tap onPress={() => router.push("/life/health/settings" as any)} hitSlop={8} style={hs.iconBtn} testID="health-open-settings">
            <Ionicons name="settings-outline" size={22} color={colors.onSurface} />
          </Tap>
        ) : undefined}
      />
      <PersonSwitcher />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          contentContainerStyle={hs.scroll}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        >
          {!profile ? (
            error ? <Text style={hs.error}>{error}</Text> : <SkeletonScreen kind="cards" header={false} />
          ) : !consent ? (
            <Consent options={options} onSaved={() => load()} person={person} />
          ) : (
            <>
              <RedFlags flags={dash?.red_flags ?? []} />
              {dash?.rules_reviewed === false ? <DraftNote /> : null}
              {error ? <Text style={hs.error}>{error}</Text> : null}

              <Tap style={hs.primary} onPress={() => router.push("/life/health/daily" as any)} testID="health-open-daily">
                <Text style={hs.primaryText}>Log today · 30 seconds</Text>
              </Tap>
              {!person ? (
                <>
                  <Tap style={hs.secondary} onPress={() => router.push("/life/health/food" as any)} testID="health-open-food">
                    <Ionicons name="restaurant-outline" size={18} color={colors.onSurface} />
                    <Text style={hs.secondaryText}>Food</Text>
                  </Tap>
                  <Tap style={hs.secondary} onPress={() => router.push("/life/health/habits" as any)} testID="health-open-habits">
                    <Ionicons name="leaf-outline" size={18} color={colors.onSurface} />
                    <Text style={hs.secondaryText}>Habits to change</Text>
                  </Tap>
                </>
              ) : null}
              <View style={hs.card} testID="health-more">
                {[
                  ["medkit-outline", "Check-ups", "/life/health/checkups", "health-open-checkups"],
                  ["flask-outline", "Lab reports", "/life/health/labs", "health-open-labs"],
                  ["trending-up-outline", "90-day report", "/life/health/progress", "health-open-progress"],
                  ["document-text-outline", "For my doctor", "/life/health/doctor", "health-open-doctor"],
                  ...(person ? [] : [
                    ["people-outline", "People I look after", "/life/health/people", "health-open-people"],
                    ["watch-outline", "Connect a watch", "/life/health/watch", "health-open-watch"],
                  ]),
                ].map(([icon, label, path, tid]) => (
                  <Tap key={path} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 }} onPress={() => router.push(path as any)} testID={tid}>
                    <Ionicons name={icon as any} size={20} color={colors.brandPrimary} />
                    <Text style={[hs.body, { flex: 1, color: colors.onSurface, fontWeight: "600" }]}>{label}</Text>
                    <Ionicons name="chevron-forward" size={18} color={colors.onSurfaceTertiary} />
                  </Tap>
                ))}
              </View>

              {seeDoctor.length > 0 ? (
                <View style={hs.card} testID="health-see-doctor">
                  <Text style={hs.h}>Good to check with your doctor first</Text>
                  {seeDoctor.map((r, i) => <Text key={i} style={hs.body}>• {r}</Text>)}
                </View>
              ) : null}

              {suggestions.length > 0 ? (
                <View style={{ gap: spacing.sm }} testID="health-suggestions">
                  <Text style={hs.section}>WORTH TRYING</Text>
                  {suggestions.map((s, i) => (
                    <View key={i} style={hs.card} testID={`health-suggestion-${i}`}>
                      <Text style={hs.h}>{s.what}</Text>
                      {s.why ? <Text style={hs.body}>{s.why}</Text> : null}
                      {s.action ? <Text style={[hs.body, { color: colors.onSurface }]}><Text style={{ fontWeight: "700" }}>Try: </Text>{s.action}</Text> : null}
                      {s.review_in_days ? <Text style={hs.muted}>Check again in {s.review_in_days} {s.review_in_days === 1 ? "day" : "days"}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}

              {dash ? (
                <View style={{ gap: spacing.sm }}>
                  <Text style={hs.section}>SIX AREAS</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }} testID="health-domains">
                    {(dash.domains ?? []).map((d: any) => (
                      <Tap key={d.domain} style={({ pressed }) => [hs.card, { width: "48.5%", minHeight: 116 }, pressed && { opacity: 0.85 }]} onPress={() => router.push(`/life/health/domain?key=${d.domain}` as any)} testID={`health-domain-${d.domain}`}>
                        <View style={[hs.dot, { backgroundColor: statusColour(d.colour) }]} testID={`health-domain-dot-${d.domain}-${d.colour}`} />
                        <Text style={[hs.h, { ...typography.small }]}>{d.label}</Text>
                        <Text style={{ ...typography.small, fontStyle: "italic", color: colors.onSurfaceTertiary }}>{d.lens}</Text>
                      </Tap>
                    ))}
                  </View>
                </View>
              ) : null}

              {(dash?.risks ?? []).length > 0 ? (
                <View style={hs.card} testID="health-risks">
                  <Text style={hs.h}>Things to keep an eye on</Text>
                  {dash.risks.map((r: any, i: number) => (
                    <Text key={i} style={hs.body}>• {typeof r === "string" ? r : [r.what ?? r.label, r.why ?? r.note].filter(Boolean).join(" — ")}</Text>
                  ))}
                </View>
              ) : null}

              {missing.length > 0 ? (
                <View style={hs.card} testID="health-missing">
                  <Text style={hs.h}>Add when you can</Text>
                  <Text style={hs.body}>A fuller picture makes the suggestions better. No rush.</Text>
                  {shownMissing.map((m, i) => {
                    const daily = DAILY_METRICS.includes(m.metric);
                    return (
                      <View key={`${m.metric}-${i}`} style={{ flexDirection: "row", alignItems: "center", minHeight: 44, gap: spacing.sm }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[hs.body, { color: colors.onSurface }]}>{m.label}</Text>
                          <Text style={hs.muted}>{m.domain}</Text>
                        </View>
                        {daily ? (
                          <Tap style={[hs.chip, { minHeight: 36 }]} onPress={() => router.push("/life/health/daily" as any)} testID={`health-missing-add-${m.metric}`}>
                            <Text style={hs.chipText}>Add</Text>
                          </Tap>
                        ) : <Text style={hs.muted}>At a check-up</Text>}
                      </View>
                    );
                  })}
                  {missing.length > 6 ? (
                    <Tap onPress={() => setShowAllMissing(!showAllMissing)} style={{ minHeight: 40, justifyContent: "center" }} testID="health-missing-toggle">
                      <Text style={[hs.body, { fontWeight: "600", color: colors.brandPrimary }]}>{showAllMissing ? "Show fewer" : `Show all ${missing.length}`}</Text>
                    </Tap>
                  ) : null}
                </View>
              ) : null}

              {dash?.note ? <Text style={hs.muted} testID="health-note">{dash.note}</Text> : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
