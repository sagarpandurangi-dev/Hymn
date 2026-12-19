/** Learning helpers: display only, the server does all the planning. */

export const SUBJECT_STATUSES = [
  { code: "not_started", label: "Not started" },
  { code: "attending_classes", label: "Attending classes" },
  { code: "classes_done", label: "Classes done" },
  { code: "first_reading_done", label: "First reading done" },
  { code: "revising", label: "Revising" },
  { code: "done", label: "Done" },
];

const num = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const hoursText = (h: any) => {
  const n = Math.round(num(h) * 10) / 10;
  return `${String(n).replace(/\.0$/, "")} h`;
};

/** "On track", "Behind by 3 h", "Ahead by 2 h" from the server's pace (string or object). */
export function paceText(pace: any): string {
  if (!pace) return "";
  if (typeof pace === "string") {
    if (pace === "on_track") return "On track";
    const m = /^(behind|ahead)(?:_by)?_?(\d+(?:\.\d+)?)?/.exec(pace);
    if (m) return `${m[1] === "behind" ? "Behind" : "Ahead"}${m[2] ? ` by ${hoursText(m[2])}` : ""}`;
    return pace.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  }
  const status = pace.status ?? pace.state ?? pace.kind;
  const hrs = pace.hours ?? pace.by_hours ?? pace.behind_hours ?? pace.ahead_hours;
  if (pace.label) return pace.label;
  if (status === "on_track") return "On track";
  if (status === "behind") return `Behind by ${hoursText(hrs)}`;
  if (status === "ahead") return `Ahead by ${hoursText(hrs)}`;
  return status ? String(status).replace(/_/g, " ") : "";
}

export const isBehind = (pace: any) =>
  (typeof pace === "string" ? pace : pace?.status ?? "").startsWith("behind");

export const isActive = (j: any) => ["active", "started", "accepted", "in_progress"].includes(j?.status);

/** Minutes learned today across active journeys. */
export const todayMinutes = (list: any[]) =>
  list.filter(isActive).reduce((sum, j) => sum + num(j.today_minutes), 0);

/** Stages from the journey, wherever the server puts them. */
export const stagesOf = (j: any): any[] => j?.plan?.stages ?? j?.stages ?? [];
export const subjectsOf = (stage: any): any[] => stage?.subjects ?? [];
export const phasesOf = (j: any): any[] => j?.plan?.phases ?? j?.phases ?? [];
export const factsOf = (j: any): any[] => j?.facts ?? j?.plan?.facts ?? [];

export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
