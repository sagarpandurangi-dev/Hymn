import { useCallback, useState } from "react";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ActivityIndicator, Alert, Platform, ScrollView, Text, View, RefreshControl } from "react-native";
import useRefresh from "@/src/components/ui/useRefresh";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import Ionicons from "@react-native-vector-icons/ionicons";

import { api, ApiError } from "@/src/lib/api";
import { HealthHeader, hs, niceDay } from "@/src/components/health/ui";
import { colors, spacing, typography } from "@/src/lib/theme";
import Tap from "@/src/components/ui/Tap";

const sourceName = (s: any) => s?.label ?? s?.name ?? String(s?.source_app ?? s?.app ?? "").replace(/_/g, " ");
const sourceId = (s: any) => String(s?.source_app ?? s?.app ?? s?.id ?? "");

/** Two questions: disconnect, then keep or delete its readings. */
const askDisconnect = (name: string, run: (deleteData: boolean) => void) => {
  const body = `Stop syncing from ${name}? You can keep the readings it already sent, or delete them.`;
  if (Platform.OS === "web") {
    if (!window.confirm(body)) return;
    run(window.confirm("Also delete the readings it sent? Press Cancel to keep them."));
    return;
  }
  Alert.alert("Disconnect", body, [
    { text: "Cancel", style: "cancel" },
    { text: "Keep readings", onPress: () => run(false) },
    { text: "Delete readings", style: "destructive", onPress: () => run(true) },
  ]);
};

export default function WatchScreen() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api.getHealthSync());
      setError("");
    } catch (e) {
      setError((e as ApiError).message || "Couldn't load this.");
    }
  }, []);
  const refresh = useRefresh(load);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const disconnect = (s: any) => askDisconnect(sourceName(s), async (deleteData) => {
    setBusy(sourceId(s));
    try {
      await api.disconnectHealthSource(sourceId(s), deleteData);
      await load();
    } catch (e) {
      setError((e as ApiError).message || "Couldn't disconnect. Try again.");
    } finally {
      setBusy("");
    }
  });

  const hubs: any[] = data?.hubs ?? [];
  const sources: any[] = data?.sources ?? [];

  return (
    <SafeAreaView style={hs.safe} edges={["top", "bottom"]} testID="watch-screen">
      <HealthHeader title="Connect a watch" testID="watch" />
      <ScrollView refreshControl={<RefreshControl refreshing={refresh.refreshing} onRefresh={refresh.onRefresh} tintColor={colors.brandPrimary} colors={[colors.brandPrimary]} />} contentContainerStyle={hs.scroll}>
        {!data ? (error ? <Text style={hs.error}>{error}</Text> : <SkeletonScreen kind="list" header={false} />) : (
          <>
            {data.note ? <Text style={hs.body}>{data.note}</Text> : null}
            {error ? <Text style={hs.error}>{error}</Text> : null}
            {hubs.map((h, i) => (
              <View key={i} style={hs.card} testID={`watch-hub-${i}`}>
                <Text style={hs.muted}>{h.phone}</Text>
                <Text style={hs.h}>{h.hub}</Text>
                <Text style={hs.body}>{h.works_with}</Text>
                {h.hub !== "No watch" ? (
                  <>
                    <Tap style={[hs.secondary, { opacity: 0.45 }]} disabled accessibilityState={{ disabled: true }} testID={`watch-connect-${i}`}>
                      <Ionicons name="link-outline" size={18} color={colors.onSurface} />
                      <Text style={hs.secondaryText}>Connect</Text>
                    </Tap>
                    <Text style={[hs.muted, { textAlign: "center" }]}>Coming in the next app update</Text>
                  </>
                ) : null}
              </View>
            ))}

            <View style={{ gap: spacing.sm }}>
              <Text style={hs.section}>CONNECTED</Text>
              {sources.length === 0 ? <Text style={hs.muted} testID="watch-no-sources">Nothing connected yet.</Text> : sources.map((s) => (
                <View key={sourceId(s)} style={[hs.card, { flexDirection: "row", alignItems: "center", gap: spacing.sm }]} testID={`watch-source-${sourceId(s)}`}>
                  <View style={{ flex: 1 }}>
                    <Text style={[hs.h, { ...typography.small }]}>{sourceName(s)}</Text>
                    <Text style={hs.muted}>{s.last_sync ? `Last sync ${niceDay(s.last_sync)}` : "Not synced yet"}</Text>
                  </View>
                  <Tap style={[hs.chip, { minHeight: 36 }]} onPress={() => disconnect(s)} disabled={busy === sourceId(s)} testID={`watch-disconnect-${sourceId(s)}`}>
                    {busy === sourceId(s) ? <ActivityIndicator size="small" color={colors.onSurface} /> : <Text style={hs.chipText}>Disconnect</Text>}
                  </Tap>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
