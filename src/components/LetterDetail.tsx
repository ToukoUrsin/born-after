import type { CheckResult, Field } from "@shared/types";
import { SOURCE_LINE } from "@shared/types";
import { Check, Copy, ExternalLink, Printer } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LifeLine } from "@/components/LifeLine";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { fmtDate, inr, LEVEL_DOT, LEVEL_TEXT, VERDICT } from "@/lib/format";
import { cn } from "@/lib/utils";

const FIELD_STYLE: Record<Field, { label: string; cls: string }> = {
  employer: { label: "Employer", cls: "bg-sky-100 decoration-sky-500" },
  cin: { label: "CIN", cls: "bg-violet-100 decoration-violet-500" },
  gstin: { label: "GSTIN", cls: "bg-fuchsia-100 decoration-fuchsia-500" },
  start: { label: "Start", cls: "bg-emerald-100 decoration-emerald-600" },
  end: { label: "End", cls: "bg-stone-200 decoration-stone-500" },
  designation: { label: "Designation", cls: "bg-amber-100 decoration-amber-500" },
  signatory: { label: "Signatory", cls: "bg-rose-100 decoration-rose-400" },
  issued: { label: "Letter date", cls: "bg-slate-200 decoration-slate-500" },
};

function Highlighted({ text, r }: { text: string; r: CheckResult }) {
  const spans = [...r.extracted.spans].sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let pos = 0;
  spans.forEach((s, i) => {
    if (s.start < pos) return;
    out.push(text.slice(pos, s.start));
    out.push(
      <mark
        key={i}
        title={FIELD_STYLE[s.field].label}
        className={cn("rounded-[3px] px-0.5 text-inherit underline decoration-2 underline-offset-[3px]", FIELD_STYLE[s.field].cls)}
      >
        {text.slice(s.start, s.end)}
      </mark>,
    );
    pos = s.end;
  });
  out.push(text.slice(pos));
  return <pre className="font-sans text-[13px] leading-relaxed whitespace-pre-wrap">{out}</pre>;
}

function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-muted-foreground shrink-0">{k}</dt>
      <dd className="text-right tabular-nums">{v}</dd>
    </div>
  );
}

function CopyCin({ cin }: { cin: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      className="font-mono print:hidden"
      onClick={() => {
        navigator.clipboard?.writeText(cin).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        });
      }}
    >
      {done ? <Check /> : <Copy />}
      {cin}
    </Button>
  );
}

export function LetterDetail({
  r,
  text,
  onClose,
}: {
  r: CheckResult | null;
  text: string;
  onClose: () => void;
}) {
  const open = r != null;
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="verification-note">
        {r && <Detail r={r} text={text} />}
      </SheetContent>
    </Sheet>
  );
}

function Detail({ r, text }: { r: CheckResult; text: string }) {
  const v = VERDICT[r.verdict];
  const m = r.match;
  const cin = m?.id ?? r.extracted.cin;
  return (
    <div className="flex flex-col gap-8 px-5 pt-6 pb-10 sm:px-8">
      <header className="pr-8">
        <p className="text-muted-foreground hidden text-xs print:block">Born-After verification note · {fmtDate("2026-12-11")}</p>
        <div className={cn("flex items-center gap-2 text-sm font-medium", LEVEL_TEXT[v.level])}>
          <span className={cn("size-2.5 rounded-full", LEVEL_DOT[v.level])} />
          {v.label}
        </div>
        <SheetTitle className="mt-2 text-xl tracking-tight text-balance">
          {r.extracted.alias?.asWritten ?? r.extracted.employer ?? m?.name ?? "Employer not found"}
        </SheetTitle>
        <SheetDescription className="mt-1">
          Job {fmtDate(r.extracted.start) || "?"} – {r.extracted.end ? fmtDate(r.extracted.end) : r.extracted.current ? "today" : "end not given"}
          {r.extracted.designation ? ` · ${r.extracted.designation}` : ""}
        </SheetDescription>
      </header>

      <section>
        <LifeLine r={r} size="lg" />
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold">What the register says</h3>
        {!r.flags.some((f) => f.level !== "green") && (
          <p className="text-sm">No conflict: the registered entity existed when the job started{r.flags.length ? ". Notes:" : "."}</p>
        )}
        <ul className="flex flex-col gap-4">
          {r.flags.map((f) => (
            <li key={f.code} className="flex gap-3">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", LEVEL_DOT[f.level])} />
              <div className="min-w-0">
                <p className="text-[15px] leading-snug">{f.text}</p>
                <p className="text-muted-foreground mt-1 text-xs leading-relaxed break-words">{f.source}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {m && (
        <section>
          <h3 className="text-sm font-semibold">Register row</h3>
          <dl className="divide-border mt-2 divide-y">
            <Row k="Name" v={m.name} />
            <Row k={m.kind === 1 ? "LLPIN" : "CIN"} v={<span className="font-mono text-[13px]">{m.id}</span>} />
            <Row k="Registered" v={fmtDate(m.reg) || "not recorded"} />
            <Row k="Status today" v={m.status} />
            <Row k="State" v={m.state} />
            {m.cls && <Row k="Industry" v={m.cls} />}
            {m.kind === 0 && <Row k="Paid-up capital" v={inr(m.paid)} />}
            <Row k="Entities at this address" v={m.cluster} />
          </dl>
          {r.cinInfo && (
            <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
              CIN on the letter reads: {r.cinInfo.listed ? "listed" : "unlisted"} · industry code {r.cinInfo.nic} · {r.cinInfo.state} ·
              incorporated {r.cinInfo.year} · {r.cinInfo.typeLabel} · no. {r.cinInfo.number}
            </p>
          )}
          <p className="text-muted-foreground mt-2 text-xs">{SOURCE_LINE}</p>
        </section>
      )}

      {r.cinCompany && (
        <section>
          <h3 className="text-sm font-semibold">Who owns the CIN on the letter</h3>
          <p className="mt-2 text-sm">
            {r.cinCompany.name} · {r.cinCompany.id} · registered {fmtDate(r.cinCompany.reg)}
          </p>
        </section>
      )}

      {!m && r.candidates.length > 0 && (
        <section>
          <h3 className="text-sm font-semibold">Closest register names</h3>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {r.candidates.map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span className="truncate">{c.name}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums">{c.reg.slice(0, 4)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {r.siblings.length > 0 && (
        <section className="print:hidden">
          <h3 className="text-sm font-semibold">Same name, other entities</h3>
          <ul className="mt-2 flex flex-col gap-1 text-sm">
            {r.siblings.slice(0, 6).map((c) => (
              <li key={c.id} className="flex justify-between gap-3">
                <span className="truncate">{c.name}</span>
                <span className="text-muted-foreground shrink-0 tabular-nums">
                  {c.reg.slice(0, 4)} · {c.status}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <h3 className="text-sm font-semibold">How to verify by hand</h3>
        <ol className="mt-3 flex list-decimal flex-col gap-3 pl-5 text-sm leading-relaxed">
          <li>
            Open the company on the MCA site with its CIN (View Company or LLP Master Data).
            <div className="mt-2 flex flex-wrap gap-2">
              {cin && <CopyCin cin={cin} />}
              <Button variant="outline" size="sm" asChild className="print:hidden">
                <a href="https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html" target="_blank" rel="noreferrer">
                  MCA master data <ExternalLink />
                </a>
              </Button>
            </div>
          </li>
          <li>
            Search the employer in the EPFO establishment search and look for PF payments in the claimed months.
            <div className="mt-2">
              <Button variant="outline" size="sm" asChild className="print:hidden">
                <a
                  href="https://unifiedportal-emp.epfindia.gov.in/publicPortal/no-auth/misReport/home/loadEstSearchHome"
                  target="_blank"
                  rel="noreferrer"
                >
                  EPFO establishment search <ExternalLink />
                </a>
              </Button>
            </div>
          </li>
          <li>Ask the candidate for Form 16 or the PF passbook for those years.</li>
        </ol>
      </section>

      <section>
        <h3 className="text-sm font-semibold">The letter</h3>
        <div className="mt-2 mb-3 flex flex-wrap gap-1.5 print:hidden">
          {(Object.keys(FIELD_STYLE) as Field[])
            .filter((f) => r.extracted.spans.some((s) => s.field === f))
            .map((f) => (
              <span key={f} className={cn("rounded px-1.5 py-0.5 text-[11px]", FIELD_STYLE[f].cls)}>
                {FIELD_STYLE[f].label}
              </span>
            ))}
          {r.extracted.via !== "rules" && (
            <span className="text-muted-foreground text-[11px]">
              {r.extracted.via === "form" ? "Entered in the quick form" : "Some fields read by a language model"}
            </span>
          )}
        </div>
        {text ? (
          <div className="bg-card rounded-xl border p-4">
            <Highlighted text={text} r={r} />
          </div>
        ) : (
          <p className="text-muted-foreground text-sm">Quick check: no letter text.</p>
        )}
      </section>

      <div className="print:hidden">
        <Button onClick={() => window.print()}>
          <Printer /> Print verification note
        </Button>
      </div>
    </div>
  );
}
