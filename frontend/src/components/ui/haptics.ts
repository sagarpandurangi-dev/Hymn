import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const KEY = "hymn.hapticsEnabled";
let enabled = true;
AsyncStorage.getItem(KEY).then((v) => { if (v === "false") enabled = false; }).catch(() => undefined);

export const hapticsEnabled = () => enabled;
export async function setHapticsEnabled(on: boolean) {
  enabled = on;
  await AsyncStorage.setItem(KEY, on ? "true" : "false").catch(() => undefined);
}
export async function loadHapticsEnabled(): Promise<boolean> {
  const v = await AsyncStorage.getItem(KEY).catch(() => null);
  enabled = v !== "false";
  return enabled;
}

const run = (fn: () => Promise<void>) => {
  if (!enabled || Platform.OS === "web") return;
  fn().catch(() => undefined);
};

/** Ticking a task, primary buttons, switches. */
export const tapHaptic = () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
/** Something got finished. */
export const successHaptic = () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
/** A form has a problem. */
export const errorHaptic = () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
