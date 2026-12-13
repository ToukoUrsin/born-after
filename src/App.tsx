import type { CheckResult, LetterInput, Stats, Verdict } from "@shared/types";
import { Download, Plus, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { AddLetters } from "@/components/AddLetters";
import { Footer } from "@/components/Footer";
import { LetterDetail } from "@/components/LetterDetail";
import { LetterRow } from "@/components/LetterRow";
import { Button } from "@/components/ui/button";
import { checkLetters, getStats } from "@/lib/api";
import { byVerdict, LEVEL_DOT, SHORT_VERDICT, VERDICT } from "@/lib/format";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/csv";

const SAVED = "born-after:letters";
function loadSaved(): Item[] {
  try {
    const xs = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
    return Array.isArray(xs) ? xs : [];
  } catch {
    return [];
  }
}

interface Item {
  r: CheckResult;
  text: string;
  name?: string;
}

interface Sample {
  note: string;
  letters: { id: string; text: string; employer: string }[];
  results: CheckResult[];
}

function Counters({ items, filter, setFilter }: { items: Item[]; filter: Verdict | null; setFilter: (v: Verdict | null) => void }) {
  const n = (v: Verdict) => items.filter((i) => i.r.verdict === v).length;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by verdict">
      {(["verify", "check", "clear"] as Verdict[]).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={filter === v}
          onClick={() => setFilter(filter === v ? null : v)}
          className={cn(
            "focus-visible:ring-ring/50 flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors outline-none focus-visible:ring-[3px]",
            filter === v ? "bg-foreground text-background border-foreground" : "bg-card hover:border-foreground/30",
          )}
        >
          <span className={cn("size-2 rounded-full", LEVEL_DOT[VERDICT[v].level])} />
          {SHORT_VERDICT[v]}
          <span className="font-semibold tabular-nums">{n(v)}</span>
        </button>
      ))}
    </div>
  );
}

function Board({ items, onOpen }: { items: Item[]; onOpen: (i: Item) => void }) {
  return (
    <ul className="-mx-3 flex flex-col sm:-mx-4">
      {items.map((i) => (
        <LetterRow key={i.r.id} r={i.r} employer={i.name} onOpen={() => onOpen(i)} />
      ))}
    </ul>
  );
}

export default function App() {
  const [sample, setSample] = useState<Item[] | null>(null);
  const [note, setNote] = useState("");
  // Checked letters stay in this browser only (localStorage), so a reload does not lose the batch.
  const [mine, setMine] = useState<Item[]>(loadSaved);
  useEffect(() => {
    try {
      localStorage.setItem(SAVED, JSON.stringify(mine.slice(0, 200)));
    } catch {}
  }, [mine]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [filter, setFilter] = useState<Verdict | null>(null);
  const [open, setOpen] = useState<Item | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  // Once you have checked letters of your own, the counters count those; the made-up sample batch folds away below them.
  const [showSample, setShowSample] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // The detail panel is a history entry, so the phone's Back button closes it instead of leaving the page.
  const openItem = (i: Item) => {
    if (!history.state?.letter) history.pushState({ letter: i.r.id }, "");
    setOpen(i);
  };
  const closeItem = () => {
    if (history.state?.letter) history.back();
    else setOpen(null);
  };
  useEffect(() => {
    const onPop = () => setOpen(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    fetch("/sample.json")
      .then((r) => r.json() as Promise<Sample>)
      .then((s) => {
        const text = new Map(s.letters.map((l) => [l.id, l.text]));
        setNote(s.note);
        setSample(s.results.map((r) => ({ r, text: text.get(r.id) ?? "" })).sort((a, b) => byVerdict(a.r, b.r)));
      })
      .catch(() => setLoadError(true));
    getStats().then(setStats);
  }, []);

  const show = (xs: Item[]) => (filter ? xs.filter((i) => i.r.verdict === filter) : xs);

  const submit = async (letters: (LetterInput & { name?: string })[]) => {
    const results = await checkLetters(letters.map(({ name: _n, ...l }) => l));
    const items = results.map((r) => {
      const l = letters.find((x) => x.id === r.id)!;
      return { r, text: l.text ?? "", name: l.fields?.employer ?? l.name };
    });
    // Checking the same letter again (as text, PDF or photo) replaces its earlier row instead of adding a duplicate.
    const key = (i: Item) => `${i.text.trim()}\u0000${i.name ?? ""}`;
    const same = (i: Item) => {
      const e = i.r.extracted;
      const who = e.alias?.asWritten ?? e.employer;
      return who && e.start ? [who.toUpperCase().replace(/[^A-Z0-9\u0900-\u0DFF]/g, ""), e.start.iso, e.end?.iso ?? "", e.designation ?? ""].join("|") : key(i);
    };
    const fresh = new Set([...items.map(key), ...items.map(same)]);
    const batch = items.filter((i, n) => items.findIndex((j) => same(j) === same(i)) === n);
    const merged = items.length - batch.length;
    setNotice(merged ? `${merged + 1 > 2 ? "Some files" : "Two files"} read as the same letter (same employer and dates), so it is shown once.` : "");
    setMine((m) => [...batch, ...m.filter((i) => !fresh.has(key(i)) && !fresh.has(same(i)))].sort((a, b) => byVerdict(a.r, b.r)));
    setAdding(false);
    setFilter(null);
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-10 pb-16 sm:pt-14 print:hidden">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-balance sm:text-[28px]">
              Did this company exist when the job started?
            </h1>
            <p className="text-muted-foreground mt-2 text-sm">
              {stats
                ? `Each letter is checked against ${stats.total.toLocaleString("en-IN")} companies and LLPs on India's company register (MCA, exported 11 Dec 2026).`
                : "Each letter is checked against India's company register (MCA company and LLP master data, exported 11 Dec 2026)."}
            </p>
          </div>
          <Button
            variant={adding ? "outline" : "default"}
            className="shrink-0"
            onClick={() => setAdding((a) => !a)}
            aria-expanded={adding}
            aria-label={adding ? "Close" : "Add letters"}
          >
            {adding ? <X /> : <Plus />}
            <span>{adding ? "Close" : "Add letters"}</span>
          </Button>
        </header>

        {adding && (
          <section className="bg-card mt-8 rounded-xl border p-4 sm:p-5" aria-label="Add letters">
            <AddLetters onSubmit={submit} />
          </section>
        )}

        <div className="mt-8">
          {!mine.length && <p className="text-muted-foreground mb-2 text-xs">Made-up sample batch below; check your own letters to replace these counts.</p>}
          <Counters items={mine.length ? mine : (sample ?? [])} filter={filter} setFilter={setFilter} />
        </div>

        {mine.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Your letters</h2>
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => downloadCsv(mine)}>
                  <Download />
                  CSV
                </Button>
                <Button variant="ghost" size="sm" onClick={() => window.confirm(`Remove all ${mine.length} checked letters from this browser?`) && setMine([])} aria-label="Clear your letters">
                  <Trash2 />
                  <span>Clear</span>
                </Button>
              </div>
            </div>
            {notice && <p className="text-muted-foreground mt-2 text-sm" role="status">{notice}</p>}
            <div className="mt-2">
              {filter && show(mine).length === 0 ? (
                <p className="text-muted-foreground py-6 text-sm">
                  None of your letters is in this group.{" "}
                  <button type="button" className="text-foreground underline underline-offset-2" onClick={() => setFilter(null)}>
                    Show all
                  </button>
                </p>
              ) : (
                <Board items={show(mine)} onOpen={openItem} />
              )}
            </div>
          </section>
        )}

        <section className="mt-8">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Sample batch</h2>
            {mine.length > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setShowSample((s) => !s)} aria-expanded={showSample}>
                {showSample ? "Hide" : `Show ${sample?.length ?? ""} made-up letters`}
              </Button>
            )}
          </div>
          {(mine.length === 0 || showSample) && (<>
          <p className="bg-muted/60 text-foreground mt-2 rounded-lg border px-3 py-2 text-sm text-pretty">
            {note || "These letters are made up. Each names a real company; a red one claims a job that started before that company existed. The letter is the fake, not the company."}
          </p>
          <div className="mt-3">
            {sample ? (
              <Board items={show(sample)} onOpen={openItem} />
            ) : loadError ? (
              <p className="text-red text-sm">The sample batch did not load. Reload the page.</p>
            ) : (
              <ul className="flex flex-col gap-3" aria-busy="true">
                {Array.from({ length: 5 }, (_, i) => (
                  <li key={i} className="bg-muted h-28 animate-pulse rounded-xl" />
                ))}
              </ul>
            )}
          </div>
          </>)}
        </section>
      </main>
      <Footer />
      <LetterDetail r={open?.r ?? null} text={open?.text ?? ""} onClose={closeItem} />
    </div>
  );
}
