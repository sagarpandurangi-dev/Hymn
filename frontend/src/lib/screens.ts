/** Server screen keys → app routes. */
export const SCREEN_ROUTES: Record<string, string> = {
  settings: "/nudges",
  "portfolio/setup": "/portfolio",
  work: "/life/work",
  people: "/life/family",
  family: "/life/family",
  "plan-chat": "/planner",
  plans: "/planner",
  planner: "/planner",
  health: "/life/health",
  learning: "/(tabs)/knowledge",
  "inbox/dump": "/inbox/dump",
  "inbox/review": "/inbox/review",
  review: "/inbox/review",
  "finance/planned": "/finance/planned",
  finance: "/(tabs)/finance",
  tasks: "/tasks",
};

export const routeFor = (screen?: string | null): string | null => (screen ? SCREEN_ROUTES[screen] ?? null : null);
