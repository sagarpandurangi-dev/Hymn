/** Tiny bus: any 403 that mentions Premium asks PremiumHost to show a gentle prompt. */
type Listener = (message: string) => void;
const listeners = new Set<Listener>();

export function showPremiumPrompt(message: string) {
  listeners.forEach((l) => l(message));
}
export function subscribePremium(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** One-line plan summary from GET /api/billing. */
export function planLine(b: any): string {
  if (!b) return "";
  const fmt = (d?: string) => {
    if (!d) return "";
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
    if (!m) return d;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${Number(m[3])} ${months[Number(m[2]) - 1]}`;
  };
  if (b.in_trial) return `Premium · free trial, ${b.trial_days_left} day${b.trial_days_left === 1 ? "" : "s"} left`;
  if (b.plan !== "premium") return "Free";
  if (b.subscription?.ends_on) return `Premium · ends ${fmt(b.subscription.ends_on)}`;
  if (b.subscription?.renews_on) return `Premium · renews ${fmt(b.subscription.renews_on)}`;
  if (b.source === "beta" || b.source === "beta_pass" || b.source === "code") return "Premium · beta pass";
  return "Premium";
}
