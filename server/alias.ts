// Trade names ("Ola", "Byju's") are not on the register. A language model suggests the registered
// legal names behind a trade name; only names the register itself confirms are used.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { llmEnabled, noteFail } from "./llm.ts";

const MODEL = process.env.OPENAI_MODEL ?? "gpt-6-luna";
const FILE = process.env.ALIAS_CACHE ?? "data-cache/aliases.json";
const cache: Record<string, string[]> = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

const PROMPT = `You know Indian companies. Given a brand or trade name an employee wrote on a CV or letter,
list the legal entity names registered in India (companies or LLPs on the MCA register) that operate or operated it,
including former registered names and, if it was renamed, converted to a public company or merged, the current
registered name (e.g. Zomato Limited is now Eternal Limited). The input may itself be an old legal name: then list the
name it has now, first. Only names you are confident of; [] if unsure or not an Indian entity.
Answer JSON only: {"names": [string, ...]} (at most 5).`;

export const aliasKey = (name: string) => name.trim().toUpperCase().replace(/\s+/g, " ");

/** Hand-checked former and brand names with their public source (data-cache/renames.json). */
/** until: the mapping holds only for jobs that started before this date (Tata Motors: the name passed to another company in October 2025). */
/** merged: the company joined another (Spectramind into Wipro); successor: the key is a newer company that took over the named one. */
export type Curated = { kind: "renamed" | "brand" | "successor" | "merged"; names: string[]; source: string; url: string; until?: string };
const RENAMES_FILE = process.env.RENAMES_FILE ?? "data-cache/renames.json";
const renames: Record<string, Curated> = existsSync(RENAMES_FILE) ? JSON.parse(readFileSync(RENAMES_FILE, "utf8")) : {};
const baseKey = (name: string) =>
  name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘`]/g, "'").toUpperCase().replace(/[.,()]/g, " ").replace(/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/g, " ").replace(/\s+/g, " ").trim();
export function curated(name: string): Curated | undefined {
  const k = baseKey(name);
  if (k.startsWith("_")) return undefined;
  if (renames[k]) return renames[k]!.kind === "successor" ? undefined : renames[k];
  // "XpressBees Logistics Solutions": a listed brand plus words its registered name also has (BUSYBEES LOGISTICS SOLUTIONS).
  const words = k.split(" ");
  for (let n = words.length - 1; n >= 1; n--) {
    const c = renames[words.slice(0, n).join(" ")];
    if (!c || c.kind === "successor" || c.kind === "merged") continue;
    const target = baseKey(c.names[0] ?? "").split(" ");
    return words.slice(n).every((w) => target.includes(w)) ? c : undefined;
  }
  return undefined;
}

/** A company formed to take over an older company's business (Aegis Customer Support Services, 2017, from Aegis Ltd). */
export function successorOf(name: string): Curated | undefined {
  const c = renames[baseKey(name)];
  return c?.kind === "successor" ? c : undefined;
}

/** The cached answer for this name, also when the letter adds or drops the legal form ("Shriram Transport Finance Company Limited"). */
function fromCache(name: string): string[] | undefined {
  const b = baseKey(name);
  return cache[aliasKey(name)] ?? cache[b] ?? cache[b.replace(/\s+(COMPANY|CO)$/, "")];
}
export function cachedAliases(name: string): string[] | undefined {
  return curated(name)?.names ?? fromCache(name);
}

export async function aliases(name: string, refresh = false): Promise<string[]> {
  const c = curated(name);
  if (c) return c.names;
  const k = aliasKey(name);
  if (!refresh && fromCache(name)) return fromCache(name)!;
  if (!llmEnabled()) return [];
  let out: string[] = [];
  try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: PROMPT },
          { role: "user", content: name.slice(0, 200) },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      await noteFail(res);
      return [];
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = body.choices?.[0]?.message?.content ?? "";
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    out = Array.isArray(j.names) ? j.names.filter((s: unknown) => typeof s === "string" && s.trim()).slice(0, 5) : [];
  } catch {
    return [];
  }
  cache[k] = out;
  try {
    writeFileSync(FILE, JSON.stringify(cache, null, 1));
  } catch {}
  return out;
}
