import type { DateValue } from "../shared/types.ts";
// Optional LLM extraction for letters the rules cannot read (no employer or no start date).
// OpenAI-compatible endpoint from OPENAI_BASE_URL / OPENAI_API_KEY. If unset or failing, the rules stand.
import { AsyncLocalStorage } from "node:async_hooks";
import type { Extracted } from "../shared/types.ts";
import { parseDate } from "./dates.ts";

const MODEL = process.env.OPENAI_MODEL ?? "gpt-6-luna";
/** The model asked for, and the model the API last said answered (shown at /api/health). */
export const modelSeen = { requested: MODEL, answered: null as string | null, lastError: null as string | null, lastErrorAt: null as string | null };
/** A refused call (the API's budget spent, a bad key, an outage) is shown at /api/health, so a reader can tell why letters the rules miss stay unread. */
export async function noteFail(res: Response) {
  let code = "";
  try {
    const b = (await res.clone().json()) as { error?: { code?: string; type?: string } };
    code = b.error?.code ?? b.error?.type ?? "";
  } catch {}
  modelSeen.lastError = `HTTP ${res.status}${code ? ` (${code})` : ""}`;
  modelSeen.lastErrorAt = new Date().toISOString();
}
const cache = new Map<string, Partial<Extracted> | null>();

/** Set for a request that asked for rules only: nothing from it goes to the model. */
export const rulesOnly = new AsyncLocalStorage<boolean>();
export const llmEnabled = () => !rulesOnly.getStore() && !!(process.env.OPENAI_BASE_URL && process.env.OPENAI_API_KEY);

const PROMPT = `You read Indian experience and relieving letters. Answer with JSON only:
{"employer": string|null, "cin": string|null, "start": "YYYY-MM-DD"|"YYYY-MM"|"YYYY"|null, "end": same|null, "designation": string|null, "signatory": string|null}
employer = the company that employed the person, exactly as written. start/end = the employment period, not the letter date.`;

export async function llmExtract(text: string): Promise<Partial<Extracted> | null> {
  if (!llmEnabled()) return null;
  const key = new Bun.CryptoHasher("sha256").update(text).digest("hex");
  if (cache.has(key)) return cache.get(key)!;
  let out: Partial<Extracted> | null = null;
  // One retry: a cold relay or a slow answer should not leave a letter unread. Failures are not cached.
  for (let attempt = 0; attempt < 2 && out === null; attempt++) try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: PROMPT },
          { role: "user", content: text.slice(0, 8000) },
        ],
      }),
      signal: AbortSignal.timeout(attempt ? 15000 : 9000),
    });
    if (!res.ok) await noteFail(res);
    if (res.ok) {
      const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
      if (body.model) modelSeen.answered = body.model;
      const raw = body.choices?.[0]?.message?.content ?? "";
      const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      out = {};
      if (typeof j.employer === "string" && j.employer.trim()) out.employer = j.employer.trim();
      if (typeof j.cin === "string" && j.cin.trim()) out.cin = j.cin.trim().toUpperCase();
      const s = typeof j.start === "string" ? asWritten(parseDate(j.start), text) : null;
      if (s) out.start = s;
      const e = typeof j.end === "string" ? asWritten(parseDate(j.end), text) : null;
      if (e) out.end = e;
      if (typeof j.designation === "string") out.designation = j.designation;
      if (typeof j.signatory === "string") out.signatory = j.signatory;
    }
  } catch {
    out = null;
  }
  if (out) cache.set(key, out);
  return out;
}

const latinCache = new Map<string, string | null>();
/** An employer name written in an Indian script ("श्री साईं लॉजिस्टिक्स प्राइवेट लिमिटेड", Tamil, Bengali …), spelled in Latin letters the way the register writes it. */
export async function llmLatin(name: string): Promise<string | null> {
  if (!llmEnabled()) return null;
  if (latinCache.has(name)) return latinCache.get(name)!;
  let out: string | null = null;
  for (let attempt = 0; attempt < 2 && out === null; attempt++) try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'An Indian company name is written in an Indian script (Devanagari, Tamil, Bengali, Kannada, Telugu or another). Write it in English letters as the Ministry of Corporate Affairs register would (e.g. "SHRI SAI LOGISTICS PRIVATE LIMITED"). Answer JSON only: {"name": string}' },
          { role: "user", content: name.slice(0, 300) },
        ],
      }),
      signal: AbortSignal.timeout(attempt ? 15000 : 9000),
    });
    if (!res.ok) await noteFail(res);
    if (res.ok) {
      const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
      if (body.model) modelSeen.answered = body.model;
      const raw = body.choices?.[0]?.message?.content ?? "";
      const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      if (typeof j.name === "string" && /^[A-Za-z0-9 .,&'()-]{3,}$/.test(j.name.trim())) out = j.name.trim();
    }
  } catch {
    out = null;
  }
  if (out) latinCache.set(name, out);
  return out;
}

const FOUNDED_FILE = process.env.FOUNDED_CACHE ?? "data-cache/founded.json";
const foundedCache: Record<string, { year: number; how: string } | null> = (() => {
  try {
    return JSON.parse(require("node:fs").readFileSync(FOUNDED_FILE, "utf8"));
  } catch {
    return {};
  }
})();
/**
 * When the business behind a large company began, if it ran before the company was incorporated
 * (TCS was a division of Tata Sons from 1968; the company was incorporated in 1995).
 */
export async function llmFounded(name: string): Promise<{ year: number; how: string } | null> {
  const key = name.trim().toUpperCase();
  if (key in foundedCache) return foundedCache[key];
  if (!llmEnabled()) return null;
  let out: { year: number; how: string } | null = null;
  try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'You know Indian companies. Given a company on the MCA register, give the year its business first employed people in India under this name or brand, counting time as a division of another company, a partnership firm, a statutory body or a foreign company\'s branch before this company was incorporated. Only if you are confident; otherwise null. Answer JSON only: {"year": number | null, "how": string (at most 12 words, e.g. "began 1968 as a division of Tata Sons")}' },
          { role: "user", content: name.slice(0, 200) },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      await noteFail(res);
      return null;
    }
    const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
      if (body.model) modelSeen.answered = body.model;
    const raw = body.choices?.[0]?.message?.content ?? "";
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    if (Number.isInteger(j.year) && j.year > 1800 && j.year < 2100 && typeof j.how === "string") out = { year: j.year, how: j.how.trim().slice(0, 120) };
  } catch {
    return null;
  }
  foundedCache[key] = out;
  try {
    require("node:fs").writeFileSync(FOUNDED_FILE, JSON.stringify(foundedCache, null, 1));
  } catch {}
  return out;
}

/** Fill only the gaps the rules left. */
export function mergeLlm(ex: Extracted, llm: Partial<Extracted> | null): Extracted {
  if (!llm) return ex;
  const out = { ...ex };
  let used = false;
  for (const k of ["employer", "cin", "start", "end", "designation", "signatory"] as const) {
    if (out[k] === undefined && llm[k] !== undefined) {
      (out as Record<string, unknown>)[k] = llm[k];
      used = true;
    }
  }
  if (used) {
    out.via = "llm";
    if (out.cin && !out.cinKind) out.cinKind = /^[A-Z]{3}-\d{4}$/.test(out.cin) ? "LLPIN" : "CIN";
  }
  return out;
}

const FORMER_FILE = process.env.FORMER_CACHE ?? "data-cache/former.json";
const formerCache: Record<string, { what: string } | null> = (() => {
  try {
    return JSON.parse(require("node:fs").readFileSync(FORMER_FILE, "utf8"));
  } catch {
    return {};
  }
})();
/**
 * What became of a company that is not on today's register (Daksh eServices became IBM Daksh and merged into IBM India).
 * Null unless the model knows the company by this exact legal name.
 */
export async function llmFormer(name: string): Promise<{ what: string } | null> {
  const key = name.trim().toUpperCase().replace(/\s+/g, " ");
  if (key in formerCache) return formerCache[key];
  if (!llmEnabled()) return null;
  let out: { what: string } | null = null;
  try {
    const res = await fetch(`${process.env.OPENAI_BASE_URL!.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'You know Indian companies. The user gives a company legal name that is not on the MCA register today. If you know for certain that an Indian company with exactly this legal name employed people and was later merged into another company, acquired and renamed, or closed, say what became of it. If you do not know this exact company, answer null: many such names are invented. Answer JSON only: {"known": boolean, "what": string | null (at most 14 words, e.g. "renamed IBM Daksh in 2004, merged into IBM India in 2011")}' },
          { role: "user", content: name.slice(0, 200) },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      await noteFail(res);
      return null;
    }
    const body = (await res.json()) as { model?: string; choices?: { message?: { content?: string } }[] };
      if (body.model) modelSeen.answered = body.model;
    const raw = body.choices?.[0]?.message?.content ?? "";
    const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
    if (j.known === true && typeof j.what === "string" && j.what.trim()) out = { what: j.what.trim().slice(0, 140) };
  } catch {
    return null;
  }
  formerCache[key] = out;
  try {
    require("node:fs").writeFileSync(FORMER_FILE, JSON.stringify(formerCache, null, 1));
  } catch {}
  return out;
}

/** "2018 se 2023 tak": a model may answer 2018-01-01 for a year the letter gives alone; keep only what the letter says. */
export function asWritten(d: DateValue | null, text: string): DateValue | null {
  if (!d || d.precision === "year") return d;
  const y = d.iso.slice(0, 4);
  if (!text.includes(y)) return d;
  const fuller = new RegExp(`\\d{1,2}\\s*[./-]\\s*\\d{1,2}\\s*[./-]\\s*${y}|${y}\\s*[./-]\\s*\\d{1,2}|[A-Za-z\\u0900-\\u0DFF]{3,}\\.?,?\\s+(?:\\d{1,2}(?:st|nd|rd|th)?,?\\s+)?${y}|\\d{1,2}\\s*[./-]\\s*${y}`);
  return fuller.test(text) ? d : parseDate(y);
}
