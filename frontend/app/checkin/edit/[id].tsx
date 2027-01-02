import { useEffect, useState } from "react";
import Shake from "@/src/components/ui/Shake";
import { SkeletonScreen } from "@/src/components/ui/Skeleton";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import { colors, spacing } from "@/src/lib/theme";
import { formStyles as s } from "@/src/lib/formStyles";
import DateTimeField from "@/src/components/DateTimeField";
import DurationPicker, { DURATION_REQUIRED } from "@/src/components/DurationPicker";
import Tap from "@/src/components/ui/Tap";

export default function EditCheckinScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [attachment, setAttachment] = useState("");
  const [duration, setDuration] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    (async () => {
      try {
        const c = await api.getCheckin(id);
        setTitle(c.title); setDate(c.date); setTime(c.time); setNotes(c.notes || ""); setAttachment(c.attachment || "");
        setDuration(typeof c.duration_minutes === "number" ? c.duration_minutes : null);
      } catch (e: any) { setError(e?.message || "Could not load"); }
      finally { setLoading(false); }
    })();
  }, [id]);

  const onSave = async () => {
    if (!id) return;
    setError(null);
    if (!title.trim()) { setError("Title is required."); return; }
    if (!duration) { setError(DURATION_REQUIRED); return; }
    setBusy(true);
    try {
      await api.updateCheckin(id, { title: title.trim(), date, time, notes: notes.trim(), attachment: attachment.trim(), duration_minutes: duration });
      router.back();
    } catch (e: any) { setError(e?.message || "Could not save"); }
    finally { setBusy(false); }
  };

  if (loading) return <SafeAreaView style={s.safe}><View style={s.center}><SkeletonScreen kind="detail" header={false} /></View></SafeAreaView>;

  return (
    <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
      <View style={s.headerRow}>
        <Tap onPress={() => router.back()} testID="edit-checkin-cancel" hitSlop={12}><Text style={s.cancel}>Cancel</Text></Tap>
        <Text style={s.headerTitle}>Edit Check-in</Text>
        <View style={{ width: 56 }} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={s.flex}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>Title</Text>
          <TextInput style={s.titleInput} value={title} onChangeText={setTitle} testID="edit-checkin-title-input" />
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Date</Text>
              <DateTimeField mode="date" value={date} onChange={setDate} testID="edit-checkin-date-input" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Time</Text>
              <DateTimeField mode="time" value={time} onChange={setTime} testID="edit-checkin-time-input" />
            </View>
          </View>
          <DurationPicker value={duration} onChange={(m) => { setDuration(m); setError(null); }} testID="edit-checkin-duration" />
          <Text style={s.label}>Notes</Text>
          <TextInput style={s.notes} value={notes} onChangeText={setNotes} multiline textAlignVertical="top" testID="edit-checkin-notes-input" />
          <Text style={s.label}>Attachment</Text>
          <TextInput style={s.input} value={attachment} onChangeText={setAttachment} testID="edit-checkin-attachment-input" />
          <Shake error={error} testID="edit-checkin-error" />
        </ScrollView>
        <View style={s.footer}>
          <Tap style={[s.cta, busy && s.ctaDisabled]} onPress={onSave} disabled={busy} testID="edit-checkin-save-button">
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onSurfaceInverse} /><Text style={s.ctaText}>Saving…</Text></View> : <Text style={s.ctaText}>Save changes</Text>}
          </Tap>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
