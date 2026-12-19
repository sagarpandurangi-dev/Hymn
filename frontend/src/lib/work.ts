import AsyncStorage from "@react-native-async-storage/async-storage";

/** Work helpers: labels and a small on-phone record of bookings and wins (the server has no list for these). */

export const ROLE_TYPES = [
  { code: "salaried", label: "Salaried job" },
  { code: "self_employed", label: "Self-employed" },
  { code: "business_owner", label: "Business owner" },
  { code: "freelancer", label: "Freelancer" },
  { code: "articleship", label: "Articleship" },
  { code: "looking_for_work", label: "Looking for work" },
  { code: "homemaker", label: "Homemaker" },
];
export const roleTypeLabel = (c?: string) => ROLE_TYPES.find((t) => t.code === c)?.label ?? "Work";
export const hasLeave = (type?: string) => type === "salaried" || type === "articleship";

export const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
export const dayShort = (d: string) => d.slice(0, 3).replace(/^./, (c) => c.toUpperCase());

export const LEAVE_KEYS = [
  { code: "earned", label: "Earned leave" },
  { code: "casual", label: "Casual leave" },
  { code: "sick", label: "Sick leave" },
  { code: "other", label: "Other leave" },
];

export const QUICK = [
  { label: "+30m", minutes: 30 },
  { label: "+1h", minutes: 60 },
  { label: "+2h", minutes: 120 },
  { label: "Left 1h early", minutes: -60 },
  { label: "Half day", minutes: -240 },
];

export const hrs = (v: any) => {
  const n = Math.round((Number(v) || 0) * 10) / 10;
  return `${String(n).replace(/\.0$/, "")} h`;
};
export const days = (v: any) => {
  const n = Math.round((Number(v) || 0) * 10) / 10;
  return `${String(n).replace(/\.0$/, "")} day${n === 1 ? "" : "s"}`;
};

export const roleName = (r: any) => [r?.title, r?.organisation].filter(Boolean).join(" · ") || roleTypeLabel(r?.type);

type Saved = { id: string; [k: string]: any };
const key = (kind: "leave" | "wins", roleId: string) => `hymn.work.${kind}.${roleId}`;

export async function loadSaved(kind: "leave" | "wins", roleId: string): Promise<Saved[]> {
  try {
    const v = await AsyncStorage.getItem(key(kind, roleId));
    return v ? JSON.parse(v) : [];
  } catch {
    return [];
  }
}
export async function saveSaved(kind: "leave" | "wins", roleId: string, list: Saved[]) {
  await AsyncStorage.setItem(key(kind, roleId), JSON.stringify(list.slice(0, 100))).catch(() => undefined);
}
