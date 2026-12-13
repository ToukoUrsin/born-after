import type { CheckResult } from "@shared/types";
import { cn } from "@/lib/utils";
import { fmtDate, TODAY, yearOf } from "@/lib/format";

/** Years of context shown before the job starts when the company is much older. */
const MAX_LEAD = 5;

function ticks(lo: number, hi: number, max: number): number[] {
  const span = hi - lo;
  const step = [1, 2, 5, 10, 20, 25, 50].find((s) => span / s <= max) ?? 100;
  const out: number[] = [];
  const pad = span * 0.04; // keep labels inside the row
  for (let y = Math.ceil((lo + pad) / step) * step; y <= hi - pad; y += step) out.push(y);
  return out;
}

/**
 * The claimed employment as a bar on a time axis, with the company's registration
 * date as a seal. Any part of the bar before the seal is red and cracked.
 */
export function LifeLine({ r, size = "sm" }: { r: CheckResult; size?: "sm" | "lg" }) {
  const start = r.extracted.start;
  const reg = r.match?.reg || "";
  const endIso = r.extracted.end?.latest ?? (start ? TODAY : "");
  if (!start) {
    return <p className="text-muted-foreground text-sm">No start date found on the letter.</p>;
  }

  const s = yearOf(start.iso);
  const b = reg ? yearOf(reg) : null;
  // No end date and no "till date": the bar fades after a year (or at the birth date) instead of running to today.
  const open = !r.extracted.end && !r.extracted.current;
  const e = open ? s + 1 : Math.max(yearOf(endIso), s + 0.25);
  let lo = Math.min(s, b ?? s) - 0.6;
  const clipped = b != null && s - b > MAX_LEAD;
  if (clipped) lo = s - MAX_LEAD;
  const hi = Math.max(e, b ?? e) + 0.6;
  const x = (y: number) => `${((y - lo) / (hi - lo)) * 100}%`;

  const cut = b != null && b > s ? Math.min(b, e) : null; // pre-birth part of the bar
  const restructure = r.flags.some((f) => f.code === "group_restructure");
  // Only a red born-after draws the red zigzag; an amber one (a brand older than its company) is drawn in amber.
  const red = r.flags.some((f) => f.code === "born_after" && f.level === "red");
  const amberBorn = r.flags.some((f) => f.code === "born_after" && f.level === "amber");
  const lg = size === "lg";
  const barH = lg ? "h-3.5" : "h-2.5";
  const tickList = ticks(lo, hi, lg ? 8 : 5);

  return (
    <div className={cn("relative select-none", lg ? "h-24" : "h-[4.25rem]")} aria-hidden={!lg}>
      {/* axis */}
      <div className="bg-border absolute inset-x-0 top-[62%] h-px" />
      {tickList.map((t) => (
        <div key={t} className="absolute top-[62%]" style={{ left: x(t) }}>
          <div className="bg-border h-1.5 w-px" />
          <div className="text-muted-foreground -translate-x-1/2 pt-0.5 text-[10px] tabular-nums">{t}</div>
        </div>
      ))}

      {/* employment bar */}
      <div
        className={cn("absolute top-[62%] -translate-y-1/2 overflow-hidden rounded-full", barH)}
        style={{ left: x(s), width: `calc(${x(e)} - ${x(s)})` }}
      >
        <div className={cn("absolute inset-0", r.verdict === "clear" ? "bg-green/70" : "bg-foreground/55")} />
        {!r.extracted.end && (r.extracted.current || open) && (
          <div className="absolute inset-y-0 right-0 w-6 bg-gradient-to-r from-transparent to-background/80" />
        )}
        {cut != null && (
          <div
            className={cn("absolute inset-y-0 left-0", red ? "bg-red" : restructure || amberBorn ? "bg-amber" : "bg-red")}
            style={{ width: `${((cut - s) / (e - s)) * 100}%` }}
          >
            {red && (
              <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 10">
                <polyline
                  points="0,6 8,2 15,8 22,3 31,7 38,1 46,6 55,3 62,9 70,4 78,7 86,2 93,6 100,4"
                  fill="none"
                  stroke="white"
                  strokeWidth={lg ? 1.6 : 1.3}
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="bevel"
                />
              </svg>
            )}
          </div>
        )}
      </div>

      {/* registration seal */}
      {b != null && (
        <div className="absolute top-0 bottom-[38%]" style={{ left: clipped ? "0%" : x(b) }}>
          <div
            className={cn(
              "absolute bottom-0 w-px",
              red ? "bg-red" : "bg-foreground/40",
              clipped && "border-foreground/30 border-l border-dashed bg-transparent",
            )}
            style={{ top: lg ? "1.6rem" : "1.25rem" }}
          />
          <div
            className={cn(
              "absolute top-0 flex items-center gap-1 whitespace-nowrap text-[11px] font-medium tabular-nums",
              (b - lo) / (hi - lo) > 0.6 ? "right-0 flex-row-reverse" : "left-0",
              red ? "text-red" : "text-foreground/70",
            )}
            style={{ transform: (b - lo) / (hi - lo) > 0.6 ? "translateX(6px)" : "translateX(-6px)" }}
          >
            <span
              className={cn(
                "inline-block size-3 shrink-0 rounded-full border-2",
                red ? "border-red bg-red-soft" : "border-foreground/50 bg-background",
              )}
            />
            <span>
              {clipped ? "← " : ""}born {fmtDate(reg)}
            </span>
          </div>
        </div>
      )}
      {r.match == null && (
        <div className="text-muted-foreground absolute top-0 left-0 text-[11px]">
          Not on the register: no registration date to compare
        </div>
      )}
    </div>
  );
}
