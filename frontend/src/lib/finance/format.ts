/**
 * Finance-specific formatting helpers. These are DISPLAY ONLY. No math
 * happens here — every derived value comes from the backend.
 */
import { formatDay, formatMoney as fmtMoney } from "@/src/lib/format";

export const formatMoney = (value: string | number | null | undefined): string => {
  if (value === null || value === undefined) return "0";
  const s = typeof value === "number" ? String(value) : value;
  const [intPart, fracPart] = s.split(".");
  const withThousands = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fracPart ? `${withThousands}.${fracPart}` : withThousands;
};

/**
 * Rupees with Indian grouping from an amount string: "125000.00" → "₹1,25,000",
 * "-2500.5" → "-₹2,500.50". Display only.
 */
export const formatINR = (value: string | number | null | undefined): string => fmtMoney(value, "INR");

/** Human-readable month label (e.g. "Jul 2026") from YYYY-MM. */
export const monthLabel = (m: string): string => {
  if (!m || m.length !== 7) return m;
  const [y, mo] = m.split("-");
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const idx = Math.max(0, Math.min(11, parseInt(mo, 10) - 1));
  return `${names[idx]} ${y}`;
};

/** Friendly day label (Today, Tomorrow, Thursday, 24 Nov). */
export const dateLabel = (d: string): string => formatDay(d);

export const stateLabel = (s: string): string => {
  switch (s) {
    case "draft": return "Draft";
    case "reserved": return "Reserved";
    case "completed": return "Completed";
    case "cancelled": return "Cancelled";
    case "expired": return "Expired";
    default: return s;
  }
};

export const todayIso = (): string => {
  const d = new Date();
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const currentMonthIso = (): string => {
  const d = new Date();
  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
