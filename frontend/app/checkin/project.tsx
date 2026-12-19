import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, View } from "react-native";
import Switch from "@/src/components/ui/Switch";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { api } from "@/src/lib/api";
import { useAuth } from "@/src/lib/AuthContext";
import { colors, spacing, typography } from "@/src/lib/theme";
import { formStyles as s } from "@/src/lib/formStyles";
import DateTimeField from "@/src/components/DateTimeField";
import DurationPicker, { DURATION_REQUIRED } from "@/src/components/DurationPicker";
import CurrencyPickerModal from "@/src/components/portfolio/CurrencyPickerModal";
import AccountPickerModal from "@/src/components/AccountPickerModal";
import { toLocalTimezoneIso } from "@/src/lib/finance/occurredAt";
import Tap from "@/src/components/ui/Tap";

const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const nowDate = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowTime = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

type Project = { id: string; title: string };
type Task = { id: string; title: string };

export default function ProjectCheckinScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [projectId, setProjectId] = useState<string>("");
  const [taskId, setTaskId] = useState<string>("");
  const [completeTask, setCompleteTask] = useState<boolean>(false);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState(nowDate());
  const [time, setTime] = useState(nowTime());
  const [notes, setNotes] = useState("");
  const [attachment, setAttachment] = useState("");
  const [addFollowUp, setAddFollowUp] = useState(false);
  const [followUpTitle, setFollowUpTitle] = useState("");
  // Optional money spent alongside this check-in. Amount is a decimal string;
  // currency is ISO 4217 and defaults to the user's reporting currency.
  const [moneySpent, setMoneySpent] = useState<string>("");
  const [moneyCurrency, setMoneyCurrency] = useState<string>(user?.portfolio_reporting_currency || "USD");
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  // Batch 2A: authoritative account linkage for money-bearing check-ins.
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountLabel, setAccountLabel] = useState<string>("Choose account");
  const [accountPickerOpen, setAccountPickerOpen] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  // Optional fuel log when this project belongs to a car or bike (Premium life objects).
  const [vehicleProjectIds, setVehicleProjectIds] = useState<string[]>([]);
  const [odometer, setOdometer] = useState("");
  const [pricePerLitre, setPricePerLitre] = useState("");
  const [litres, setLitres] = useState("");
  const [fullTank, setFullTank] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const ps = await api.listProjects();
        setProjects(ps.map((p) => ({ id: p.id, title: p.title })));
        if (ps.length > 0) setProjectId(ps[0].id);
      } catch { /* ignore */ }
    })();
    // Non-Premium users get a 403 here; the fuel fields simply stay hidden.
    api.listLifeObjects()
      .then((res: any) => {
        const list: any[] = Array.isArray(res) ? res : res?.items ?? res?.life_objects ?? [];
        setVehicleProjectIds(list.filter((o) => (o.kind === "car" || o.kind === "bike") && o.project_id).map((o) => o.project_id));
      })
      .catch(() => setVehicleProjectIds([]));
  }, []);
  const isVehicleProject = !!projectId && vehicleProjectIds.includes(projectId);

  useEffect(() => {
    if (!projectId) { setTasks([]); return; }
    (async () => {
      try {
        // Only surface open work — completed tasks don't need another check-in.
        const all = await api.listTasks({ includeCompleted: false });
        setTasks(all.filter((t) => t.project_id === projectId).map((t) => ({ id: t.id, title: t.title })));
        setTaskId("");
      } catch { setTasks([]); }
    })();
  }, [projectId]);

  const onSave = async () => {
    setError(null);
    if (!projectId) { setError("Create a project first."); return; }
    if (!title.trim()) { setError("Title is required."); return; }
    if (!duration) { setError(DURATION_REQUIRED); return; }
    const trimmedMoney = (moneySpent || "").trim();
    if (trimmedMoney && !/^\d+(\.\d+)?$/.test(trimmedMoney)) {
      setError("Money spent must be a positive number.");
      return;
    }
    if (trimmedMoney && !/^[A-Z]{3}$/.test(moneyCurrency)) {
      setError("Pick a currency for the money spent.");
      return;
    }
    setBusy(true);
    try {
      const payload: any = { type: "project", title: title.trim(), date, time, notes: notes.trim(), attachment, project_id: projectId, source: "manual", duration_minutes: duration };
      if (taskId) {
        payload.task_id = taskId;
        // Task completion is opt-in — a check-in is normally an update, not
        // a completion. The Switch below is only shown when a task is linked.
        payload.complete_task = completeTask;
      }
      if (trimmedMoney) {
        payload.money_spent = trimmedMoney;
        payload.money_currency = moneyCurrency;
        if (accountId) payload.account_id = accountId;
        const occ = toLocalTimezoneIso(date, time);
        if (occ) payload.occurred_at = occ;
      }
      if (isVehicleProject) {
        const data: Record<string, any> = {};
        if (odometer) data.odometer = Number(odometer);
        if (pricePerLitre) data.price_per_litre = pricePerLitre;
        if (litres) data.litres = litres;
        if (odometer || litres) data.full_tank = fullTank;
        if (Object.keys(data).length > 0) payload.data = data;
      }
      if (addFollowUp && followUpTitle.trim()) payload.follow_up_task = { title: followUpTitle.trim() };
      await api.createCheckin(payload);
      router.back();
    } catch (e: any) { setError(e?.message || "Could not save"); }
    finally { setBusy(false); }
  };

  return (
    <SafeAreaView style={s.safe} edges={["top", "bottom"]}>
      <View style={s.headerRow}>
        <Tap onPress={() => router.back()} testID="project-checkin-cancel" hitSlop={12}><Text style={s.cancel}>Cancel</Text></Tap>
        <Text style={s.headerTitle}>Project Check-in</Text>
        <View style={{ width: 56 }} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={s.flex}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Text style={s.label}>Project</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
            {projects.map((p) => {
              const sel = projectId === p.id;
              return (
                <Tap key={p.id} onPress={() => setProjectId(p.id)} style={[s.chip, sel && s.chipSelected]} testID={`project-checkin-project-chip-${p.id}`}>
                  <Text style={[s.chipText, sel && s.chipTextSelected]}>{p.title}</Text>
                </Tap>
              );
            })}
          </ScrollView>

          {tasks.length > 0 && (
            <>
              <Text style={s.label}>Update a task under this project (optional)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipRow}>
                <Tap onPress={() => setTaskId("")} style={[s.chip, taskId === "" && s.chipSelected]} testID="project-checkin-task-chip-none">
                  <Text style={[s.chipText, taskId === "" && s.chipTextSelected]}>None</Text>
                </Tap>
                {tasks.map((t) => {
                  const sel = taskId === t.id;
                  return (
                    <Tap key={t.id} onPress={() => setTaskId(t.id)} style={[s.chip, sel && s.chipSelected]} testID={`project-checkin-task-chip-${t.id}`}>
                      <Text style={[s.chipText, sel && s.chipTextSelected]} numberOfLines={1}>{t.title}</Text>
                    </Tap>
                  );
                })}
              </ScrollView>
              {!!taskId && (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.sm }}>
                  <Text style={{ ...typography.small, color: colors.onSurface }}>Mark this task complete</Text>
                  <Switch value={completeTask} onValueChange={setCompleteTask} testID="project-checkin-complete-task-switch" />
                </View>
              )}
            </>
          )}

          <Text style={s.label}>Title</Text>
          <TextInput style={s.titleInput} value={title} onChangeText={setTitle} placeholder="What did you do?" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-title-input" />

          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Date</Text>
              <DateTimeField mode="date" value={date} onChange={setDate} testID="project-checkin-date-input" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Time</Text>
              <DateTimeField mode="time" value={time} onChange={setTime} testID="project-checkin-time-input" />
            </View>
          </View>

          <DurationPicker value={duration} onChange={(m) => { setDuration(m); setError(null); }} testID="project-checkin-duration" />

          <Text style={s.label}>Notes</Text>
          <TextInput style={s.notes} value={notes} onChangeText={setNotes} multiline textAlignVertical="top" testID="project-checkin-notes-input" />

          <Text style={s.label}>Attachment (paste URL — placeholder)</Text>
          <TextInput style={s.input} value={attachment} onChangeText={setAttachment} placeholder="Optional" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-attachment-input" />

          {/* --- Optional money spent --- */}
          <Text style={s.label}>Money spent (optional)</Text>
          <View style={{ flexDirection: "row", gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <TextInput
                style={s.input}
                value={moneySpent}
                onChangeText={(v) => setMoneySpent(v.replace(/[^0-9.]/g, ""))}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.onSurfaceTertiary}
                testID="project-checkin-money-input"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Tap
                onPress={() => setCurrencyPickerOpen(true)}
                style={s.input}
                testID="project-checkin-currency-select"
              >
                <Text style={{ ...typography.small, color: colors.onSurface }}>{moneyCurrency}</Text>
              </Tap>
            </View>
          </View>
          {!!moneySpent.trim() && (
            <>
              <Text style={s.label}>Account (optional)</Text>
              <Tap
                onPress={() => setAccountPickerOpen(true)}
                style={s.input}
                testID="project-checkin-account-select"
              >
                <Text style={{ ...typography.small, color: accountId ? colors.onSurface : colors.onSurfaceTertiary }}>
                  {accountLabel}
                </Text>
              </Tap>
              {!accountId && (
                <Text style={{ ...typography.small, color: colors.onSurfaceSecondary, marginTop: spacing.xs }}>
                  We&apos;ll flag this as pending until you assign an account.
                </Text>
              )}
            </>
          )}

          {isVehicleProject && (
            <View testID="project-checkin-fuel">
              <Text style={s.label}>Odometer (optional)</Text>
              <TextInput style={s.input} value={odometer} onChangeText={(v) => setOdometer(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="km" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-odometer-input" />
              <View style={{ flexDirection: "row", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>Price per litre</Text>
                  <TextInput style={s.input} value={pricePerLitre} onChangeText={(v) => setPricePerLitre(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-price-per-litre-input" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>Litres</Text>
                  <TextInput style={s.input} value={litres} onChangeText={(v) => setLitres(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-litres-input" />
                </View>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.md }}>
                <Text style={{ ...typography.small, color: colors.onSurface }}>Full tank</Text>
                <Switch value={fullTank} onValueChange={setFullTank} testID="project-checkin-full-tank-switch" />
              </View>
            </View>
          )}

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: spacing.lg }}>
            <Text style={{ ...typography.small, color: colors.onSurface }}>Create follow-up task</Text>
            <Switch value={addFollowUp} onValueChange={setAddFollowUp} testID="project-checkin-followup-switch" />
          </View>
          {addFollowUp && (
            <TextInput style={[s.input, { marginTop: spacing.sm }]} value={followUpTitle} onChangeText={setFollowUpTitle} placeholder="Follow-up task title" placeholderTextColor={colors.onSurfaceTertiary} testID="project-checkin-followup-title-input" />
          )}

        </ScrollView>

        <View style={s.footer}>
          {error ? <Text style={[s.errorText, { marginTop: 0, marginBottom: spacing.sm }]} testID="project-checkin-error">{error}</Text> : null}
          <Tap style={[s.cta, busy && s.ctaDisabled]} onPress={onSave} disabled={busy} testID="project-checkin-save-button">
            {busy ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><ActivityIndicator size="small" color={colors.onSurfaceInverse} /><Text style={s.ctaText}>Saving…</Text></View> : <Text style={s.ctaText}>Save check-in</Text>}
          </Tap>
        </View>
      </KeyboardAvoidingView>

      <CurrencyPickerModal
        visible={currencyPickerOpen}
        selected={moneyCurrency}
        onSelect={(c) => { setMoneyCurrency(c); setAccountId(null); setAccountLabel("Choose account"); }}
        onClose={() => setCurrencyPickerOpen(false)}
      />
      <AccountPickerModal
        visible={accountPickerOpen}
        currency={moneyCurrency}
        selectedId={accountId}
        onSelect={async (id) => {
          setAccountId(id);
          if (!id) { setAccountLabel("Assign later"); return; }
          try {
            const rows = await api.listFinancialAccounts();
            const match = rows.find((r) => r.id === id);
            setAccountLabel(match ? `${match.name} (${match.currency})` : "Account selected");
          } catch {
            setAccountLabel("Account selected");
          }
        }}
        onClose={() => setAccountPickerOpen(false)}
      />
    </SafeAreaView>
  );
}
