import type { CheckResult, DateValue, Level, Verdict } from "@shared/types";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(v: string | DateValue | undefined | null): string {
  if (!v) return "";
  const d = typeof v === "string" ? { iso: v, precision: "day" as const } : v;
  const [y, m, day] = d.iso.split("-").map(Number);
  if (d.precision === "year") return String(y);
  if (d.precision === "month") return `${MON[m - 1]} ${y}`;
  return `${day} ${MON[m - 1]} ${y}`;
}

/** Fractional year for placing a date on the axis. */
export function yearOf(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return y + (m - 1) / 12 + (d - 1) / 365;
}

export const TODAY = "2026-12-11";

export const VERDICT: Record<Verdict, { label: string; level: Level }> = {
  verify: { label: "Verify by hand", level: "red" },
  check: { label: "Check", level: "amber" },
  clear: { label: "No conflict with the register", level: "green" },
};

export const SHORT_VERDICT: Record<Verdict, string> = {
  verify: "Verify by hand",
  check: "Check",
  clear: "No conflict",
};

export const LEVEL_TEXT: Record<Level, string> = {
  red: "text-red",
  amber: "text-[oklch(0.5_0.12_60)]",
  green: "text-green",
};

export const LEVEL_DOT: Record<Level, string> = {
  red: "bg-red",
  amber: "bg-amber",
  green: "bg-green",
};

export const ORDER: Record<Verdict, number> = { verify: 0, check: 1, clear: 2 };
export const byVerdict = (a: CheckResult, b: CheckResult) => ORDER[a.verdict] - ORDER[b.verdict];

export function inr(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n >= 1e7) return `₹${(n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 1 })} crore`;
  if (n >= 1e5) return `₹${(n / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 1 })} lakh`;
  return `₹${n.toLocaleString("en-IN")}`;
}

/** Short chip label for each flag code. */
export const CHIP: Record<string, string> = {
  born_after: "Born after start",
  just_born: "New small company",
  cin_other: "CIN of another company",
  cin_unknown: "CIN not on register",
  cin_year: "CIN year after start",
  group_restructure: "Group company older",
  outside_register: "Not a company",
  not_found: "Not on register",
  status: "Status",
  cluster: "Address cluster",
  no_cin: "No CIN",
  no_start: "No start date",
  no_employer: "No employer",
  near_name: "Lookalike name",
  namesake: "Same name, other firm?",
  start_future: "Start in future",
  dates_order: "Ends before it starts",
  other_state: "Registered in another state",
  gstin_invalid: "GSTIN fails its check",
  gstin_holder: "GSTIN of another holder",
  gstin_early: "GSTIN older than GST",
  gstin_state: "GSTIN of another state",
  other_employer: "Names another employer",
  gstin: "GSTIN well formed",
  brand: "Brand, closest guess",
  alias: "Not the registered name",
};

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}
