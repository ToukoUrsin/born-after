import type { CheckResult } from "@shared/types";
import { fmtDate, SHORT_VERDICT } from "@/lib/format";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** One row per letter, for a BGV tracker or ATS import. */
export function toCsv(rows: { r: CheckResult; name?: string }[]): string {
  const head = ["Employer on letter", "Verdict", "Registered entity", "CIN / LLPIN", "Registered", "Status today", "Job start", "Job end", "Flags", "Sources"];
  const lines = rows.map(({ r, name }) => {
    // Every flag and note except the routine "no CIN" note: a green "not a company: verify with its HR" matters to the BGV team too.
    const flags = r.flags.filter((f) => f.code !== "no_cin");
    return [
      r.extracted.alias?.asWritten ?? r.extracted.employer ?? name ?? "",
      SHORT_VERDICT[r.verdict],
      r.match?.name ?? "",
      r.match?.id ?? "",
      r.match?.reg ?? "",
      r.match?.status ?? "",
      fmtDate(r.extracted.start),
      r.extracted.end ? fmtDate(r.extracted.end) : r.extracted.current ? "today" : "",
      flags.map((f) => `[${f.level}] ${f.text}`).join(" | "),
      flags.map((f) => f.source).join(" | "),
    ].map(cell).join(",");
  });
  return [head.join(","), ...lines].join("\r\n") + "\r\n";
}

export function downloadCsv(rows: { r: CheckResult; name?: string }[]) {
  const blob = new Blob(["\ufeff" + toCsv(rows)], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `born-after-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
