export const colors = {
  surface: "#FAF7F1",
  onSurface: "#1F2340",
  surfaceSecondary: "#FFFFFF",
  onSurfaceSecondary: "#6B7180",
  surfaceTertiary: "#F1ECE3",
  onSurfaceTertiary: "#A3A7B0",
  surfaceInverse: "#1F2340",
  onSurfaceInverse: "#FAF7F1",
  brand: "#1F2340",
  brandPrimary: "#1F2340",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#E0812A",
  brandTertiary: "#FBEBDB",
  onBrandTertiary: "#7A3E0C",
  success: "#5E7B63",
  warning: "#C9822B",
  error: "#B5483B",
  onError: "#FFFFFF",
  border: "#ECE6DB",
  borderStrong: "#DDD5C8",
  divider: "#ECE6DB",
  accent: "#E0812A",
  accentSoft: "#FBEBDB",
  successSoft: "#E4ECE3",
  tintLearning: "#E6E8F3",
  tintWork: "#F1E9DE",
  paperSoft: "#F7F3EC",
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48, gutter: 20 };
export const radius = { sm: 6, md: 12, lg: 20, pill: 999, card: 18, button: 14 };

export const fonts = {
  display: "Outfit_500Medium",
  displayLight: "Outfit_400Regular",
  displayBold: "Outfit_600SemiBold",
  body: "Figtree_400Regular",
  bodyMedium: "Figtree_500Medium",
  bodyBold: "Figtree_600SemiBold",
};

/** The only six text styles in the app. */
export const typography = {
  display: { fontFamily: fonts.displayLight, fontSize: 34, lineHeight: 40 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32 },
  heading: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.bodyBold, fontSize: 12, lineHeight: 16, textTransform: "uppercase" as const, letterSpacing: 1 },
};
export type TypeVariant = keyof typeof typography;

export const GOAL_STATUSES = ["active", "paused", "completed", "abandoned"] as const;
export const EO_STATUSES = ["active", "paused", "completed", "abandoned"] as const;
export const PROJECT_STATUSES = ["active", "paused", "completed", "abandoned"] as const;
export const TASK_STATUSES = ["todo", "done", "deferred"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export const CHECKIN_TYPES = ["goal", "project", "life"] as const;
export const CHECKIN_SOURCES = ["manual", "share", "whatsapp", "email", "statement", "system"] as const;
export const TASK_ASSIGNMENT_TYPES = ["self", "external"] as const;
export const OUTCOME_TYPES = ["generic", "weight", "study", "revenue", "project_milestone", "count"] as const;
export const CHECKIN_CADENCES = ["daily", "weekly", "monthly", "manual"] as const;
export type CheckinCadence = (typeof CHECKIN_CADENCES)[number];
export type GoalStatus = (typeof GOAL_STATUSES)[number];

export const EVENT_TYPES = [
  "Note",
  "Task",
  "Check-in",
  "Meeting",
  "Reflection",
  "Milestone",
];
