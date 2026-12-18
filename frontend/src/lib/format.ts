/** Display formatting for money, days and durations. No calculations here. */

const trim = (n: number, digits: number) => n.toFixed(digits).replace(/\.?0+$/, "");

const indianGroup = (intPart: string) => {
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  return rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}` : last3;
};

const toNumber = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === "") return 0;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s₹]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

/**
 * ₹12,450 · ₹1.84 L · ₹2.5 Cr · USD 1,250. Incoming money: "+ ₹1.1 L".
 * Never ".00" and never "INR" before a rupee amount.
 */
export function formatMoney(
  value: string | number | null | undefined,
  currency: string = "INR",
  opts: { incoming?: boolean } = {},
): string {
  const n = toNumber(value);
  const abs = Math.abs(n);
  let body: string;
  if (!currency || currency === "INR") {
    if (abs >= 1e7) body = `₹${trim(abs / 1e7, 2)} Cr`;
    else if (abs >= 1e5) body = `₹${trim(abs / 1e5, 2)} L`;
    else {
      const [i, f = ""] = abs.toFixed(2).split(".");
      body = `₹${indianGroup(i)}${/[1-9]/.test(f) ? `.${f}` : ""}`;
    }
  } else {
    const [i, f = ""] = abs.toFixed(2).split(".");
    body = `${currency} ${i.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${/[1-9]/.test(f) ? `.${f}` : ""}`;
  }
  if (opts.incoming) return `+ ${body}`;
  return n < 0 ? `-${body}` : body;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Today / Tomorrow / Yesterday, a weekday within the coming week, else "24 Nov" (+ year if not this year). */
export function formatDay(value: string | Date | null | undefined): string {
  if (!value) return "";
  let d: Date;
  if (value instanceof Date) d = value;
  else {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!m) return value;
    d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }
  const now = new Date();
  const a = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const b = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((b - a) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()];
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** "45 min", "3h", "3h 20m" from minutes. */
export function formatDuration(minutes: number | null | undefined): string {
  const m = Math.round(Number(minutes) || 0);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}

/** Plain words for status codes: "pending_account_assignment" → "Waiting for an account". */
const STATUS_WORDS: Record<string, string> = {
  todo: "To do",
  done: "Done",
  deferred: "Later",
  cancelled: "Cancelled",
  pending_account_assignment: "Waiting for an account",
  on_track: "On track",
  off_track: "Needs a look",
  at_risk: "Needs a look",
  in_progress: "In progress",
};
export function statusWords(code: string | null | undefined): string {
  if (!code) return "";
  if (STATUS_WORDS[code]) return STATUS_WORDS[code];
  const s = code.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}
