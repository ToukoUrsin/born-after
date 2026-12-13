import type { CheckResult } from "@shared/types";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { LifeLine } from "@/components/LifeLine";
import { CHIP, daysBetween, fmtDate, LEVEL_DOT, SHORT_VERDICT, VERDICT } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Chips({ r }: { r: CheckResult }) {
  const chips = r.flags.filter((f) => f.code !== "born_after" && f.level !== "green");
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((f) => (
        <Badge key={f.code} variant={f.level}>
          {f.code === "status"
            ? r.match?.status
            : f.code === "cluster"
              ? `${r.match?.cluster} at this address`
              : f.code === "brand" && r.match && r.match.status !== "Active"
                ? `${CHIP.brand} · ${r.match.status}`
                : CHIP[f.code]}
        </Badge>
      ))}
      {r.match && r.match.status === "Active" && <Badge variant="green">Active</Badge>}
      {r.extracted.cin && !r.flags.some((f) => f.code.startsWith("cin")) && r.cinCompany == null && r.match && (
        <Badge variant="green">CIN matches</Badge>
      )}
    </div>
  );
}

export function LetterRow({ r, employer, onOpen }: { r: CheckResult; employer?: string; onOpen: () => void }) {
  const v = VERDICT[r.verdict];
  const born = r.flags.find((f) => f.code === "born_after");
  const written = r.extracted.alias?.asWritten ?? r.extracted.employer ?? employer ?? "Employer not found";
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="group hover:bg-card focus-visible:ring-ring/50 w-full rounded-xl px-3 py-3.5 text-left transition-colors outline-none focus-visible:ring-[3px] sm:px-4"
      >
        <div className="flex items-start gap-3">
          <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", LEVEL_DOT[v.level])} title={v.label} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-medium">{written}</div>
                <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {r.match ? (
                    <>
                      <span className="truncate">
                        → {r.flags?.some((f) => f.code === "namesake" || f.code === "brand" || f.code === "other_state") ? "same name, maybe another firm: " : r.matchedBy === "brand" && r.flags?.some((f) => f.code === "born_after" && f.level === "red") ? "only a later namesake: " : ""}
                        {r.match.name}
                      </span>
                      <span className="bg-secondary text-foreground/80 rounded px-1.5 py-0.5 font-mono text-[10.5px] tracking-tight">
                        {r.match.id}
                      </span>
                    </>
                  ) : (
                    <span>→ no register entity with this name</span>
                  )}
                </div>
              </div>
              <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
                {SHORT_VERDICT[r.verdict]}
                <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </span>
            </div>
            <div className="mt-2.5">
              <LifeLine r={r} />
            </div>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs tabular-nums">
                <span className="text-muted-foreground">
                  Job {fmtDate(r.extracted.start)} – {r.extracted.end ? fmtDate(r.extracted.end) : r.extracted.current ? "today" : "end not given"}
                </span>
                {born && r.match && r.extracted.start && (
                  <span className={cn("ml-2 font-medium", born.level === "red" ? "text-red" : "text-amber")}>
                    {r.matchedBy === "brand"
                      ? `no entity of this name existed then (the first was registered in ${r.match.reg.slice(0, 4)})`
                      : `started ${daysBetween(r.extracted.start.latest, r.match.reg)} days before the company existed`}
                  </span>
                )}
              </div>
              <Chips r={r} />
            </div>
          </div>
        </div>
      </button>
    </li>
  );
}
