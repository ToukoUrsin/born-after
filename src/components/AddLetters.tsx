import type { Company, LetterInput } from "@shared/types";
import { FileUp, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { fileText, getRulesOnly, searchCompany, setRulesOnly } from "@/lib/api";
import { UnsupportedFile } from "@/lib/docx";
import { cn } from "@/lib/utils";
import { splitLetters } from "@shared/split";

let counter = 0;
/** "15/06/2012", "15-06-2012", "15.06.2012" (day first, as written in India) or "2012-06-15" → ISO; null if not a real date. */
function isoOf(s: string): string | null {
  const t = s.trim();
  // A year alone, month/year or a written month ("June 2012", "1 June 2012") is passed on as written; the server reads it.
  if (/^(19|20)\d{2}$/.test(t) || /^(0?[1-9]|1[0-2])[\/.\-](19|20)\d{2}$/.test(t)) return t;
  if (/^(\d{1,2}(st|nd|rd|th)?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?\s+(\d{1,2}(st|nd|rd|th)?,?\s+)?(19|20)\d{2}$/i.test(t)) return t;
  const m = t.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/) ?? null;
  const [y, mo, d] = m ? [+m[3]!, +m[2]!, +m[1]!] : (t.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? []).slice(1).map(Number);
  if (!y || !mo || !d || y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
}
const nextId = () => `U${Date.now().toString(36)}${counter++}`;

/** Whether the server has a language model configured (/api/health reports model: null when it runs rules only). */
let modelState: boolean | null = null;
function useModelOn(): boolean {
  const [on, setOn] = useState(modelState ?? false);
  useEffect(() => {
    if (modelState !== null) return;
    fetch("/api/health").then((r) => r.json()).then((h: { model?: unknown }) => { modelState = !!h.model; setOn(modelState); }).catch(() => {});
  }, []);
  return on;
}

export function AddLetters({ onSubmit }: { onSubmit: (letters: (LetterInput & { name?: string })[]) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [rulesOnly, setRules] = useState(getRulesOnly);
  const modelOn = useModelOn();

  const skipped = useRef<string[]>([]);
  const run = async (fn: () => Promise<(LetterInput & { name?: string })[]>) => {
    setBusy(true);
    setError("");
    skipped.current = [];
    try {
      const letters = (await fn()).filter((l) => (l.text && l.text.trim()) || l.fields);
      if (!letters.length) throw new Error(skipped.current.length ? `Skipped ${skipped.current.join("; ")}.` : "No text found to check.");
      await onSubmit(letters);
      setStatus(skipped.current.length ? `Skipped ${skipped.current.join("; ")}.` : "");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Tabs defaultValue="drop" className="gap-4" onValueChange={() => { setError(""); setStatus(""); }}>
      <TabsList>
        <TabsTrigger value="drop">Files</TabsTrigger>
        <TabsTrigger value="paste">Paste</TabsTrigger>
        <TabsTrigger value="quick">Quick check</TabsTrigger>
      </TabsList>
      <TabsContent value="drop">
        <DropZone
          busy={busy}
          onFiles={(files) =>
            run(async () => {
              const out = [];
              for (const f of files) {
                try {
                  out.push({ id: nextId(), name: f.name, text: await fileText(f, setStatus) });
                } catch (e) {
                  if (!(e instanceof UnsupportedFile)) throw e;
                  skipped.current.push(`${f.name}: ${e.message}`);
                }
              }
              return out;
            })
          }
        />
      </TabsContent>
      <TabsContent value="paste">
        <Paste busy={busy} onText={(text) => run(async () => splitLetters(text).map((t) => ({ id: nextId(), text: t })))} />
      </TabsContent>
      <TabsContent value="quick">
        <Quick busy={busy} onCheck={(employer, start) => run(async () => [{ id: nextId(), fields: { employer, start } }])} />
      </TabsContent>
      {(status || error) && (
        <p className={cn("text-sm", error ? "text-red" : "text-muted-foreground")} role={error ? "alert" : "status"}>
          {error || status}
        </p>
      )}
      {modelOn && (
        <label className="text-muted-foreground flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={rulesOnly}
            onChange={(e) => {
              setRules(e.target.checked);
              setRulesOnly(e.target.checked);
            }}
            className="accent-foreground mt-0.5 size-3.5"
          />
          <span>Rules only: send nothing to OpenAI. Letters the rules cannot read are left for a hand check.</span>
        </label>
      )}
    </Tabs>
  );
}

function DropZone({ busy, onFiles }: { busy: boolean; onFiles: (f: File[]) => void }) {
  const modelOn = useModelOn();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
      }}
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-10 text-center transition-colors",
        over ? "border-foreground/40 bg-card" : "border-border",
      )}
    >
      {busy ? <Loader2 className="text-muted-foreground size-5 animate-spin" /> : <FileUp className="text-muted-foreground size-5" />}
      <p className="text-sm">Drop experience letters here</p>
      <p className="text-muted-foreground text-xs">PDF, photo or scan, Word .docx or .txt. Files are read in your browser; their text is sent to be checked and is not kept. {modelOn ? "If the rules cannot read a letter, its text also goes to OpenAI's API, unless you tick Rules only." : "It is checked by rules on this server and sent to no AI service."} Check with the candidate's consent, as for any background check.</p>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
        Choose files
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        accept=".pdf,.txt,.docx,image/*,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) onFiles([...e.target.files]);
          e.target.value = "";
        }}
      />
    </div>
  );
}

function Paste({ busy, onText }: { busy: boolean; onText: (t: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        onText(text);
      }}
    >
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Paste one or more letters (put a line of --- between letters)"
        className="min-h-40"
        aria-label="Letter text"
      />
      <Button type="submit" disabled={busy || text.trim().length < 20} className="self-start">
        {busy && <Loader2 className="animate-spin" />} Check letter
      </Button>
    </form>
  );
}

function Quick({ busy, onCheck }: { busy: boolean; onCheck: (employer: string, start: string) => void }) {
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [hits, setHits] = useState<Company[]>([]);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (name.trim().length < 3) {
      setHits([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(() => searchCompany(name, ac.signal).then(setHits).catch(() => {}), 180);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [name]);
  return (
    <form
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onCheck(name, isoOf(date)!);
      }}
    >
      <label className="relative flex flex-1 flex-col gap-1.5 text-sm">
        Company name
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onFocus={() => setFocus(true)}
          onBlur={() => setTimeout(() => setFocus(false), 150)}
          onKeyDown={(e) => e.key === "Escape" && setFocus(false)}
          placeholder="As written on the letter"
          autoComplete="off"
        />
        {focus && hits.length > 0 && (
          <ul className="bg-popover z-10 mt-1 w-full overflow-hidden rounded-lg border shadow-md sm:absolute sm:top-full">
            {hits.slice(0, 6).map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  className="hover:bg-accent flex w-full justify-between gap-3 px-3 py-2 text-left text-sm"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setName(h.name);
                    setFocus(false);
                  }}
                >
                  <span className="truncate">{h.name}</span>
                  <span className="text-muted-foreground shrink-0 tabular-nums">{h.reg.slice(0, 4)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </label>
      <label className="flex flex-col gap-1.5 text-sm sm:w-44">
        Joining date
        <Input placeholder="15/06/2012, June 2012 or 2012" value={date} onChange={(e) => setDate(e.target.value)} aria-invalid={!!date && !isoOf(date)} />
        {!!date.trim() && !isoOf(date) && <span className="text-amber text-xs">Write the date as 15/06/2012, June 2012 or 2012.</span>}
      </label>
      <Button type="submit" disabled={busy || name.trim().length < 2 || !isoOf(date)}>
        {busy && <Loader2 className="animate-spin" />} Check
      </Button>
    </form>
  );
}
