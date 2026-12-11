// Optional LLM extraction for letters the rules cannot read (no employer or no start date).
// OpenAI-compatible endpoint from OPENAI_BASE_URL / OPENAI_API_KEY. If unset or failing, the rules stand.
import type { Extracted } from "../shared/types.ts";
import { parseDate } from "./dates.ts";

const MODEL = process.env.OPENAI_MODEL ?? "gpt-6-luna";
const cache = new Map<string, Partial<Extracted> | null>();

export const llmEnabled = () => !!(process.env.OPENAI_BASE_URL && process.env.OPENAI_API_KEY);

const PROMPT = `You read Indian experience and relieving letters. Answer with JSON only:
{"employer": string|null, "cin": string|null, "start": "YYYY-MM-DD"|"YYYY-MM"|"YYYY"|null, "end": same|null, "designation": string|null, "signatory": string|null}
employer = the company that employed the person, exactly as written. start/end = the employment period, not the letter date.`;

export async function llmExtract(text: string): Promise<Partial<Extracted> | null> {
  if (!llmEnabled()) return null;
  const key = new Bun.CryptoHasher("sha256").update(text).digest("hex");
  if (cache.has(key)) return cache.get(key)!;
  let out: Partial<Extracted> | null = null;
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
          { role: "user", content: text.slice(0, 8000) },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const raw = body.choices?.[0]?.message?.content ?? "";
      const j = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
      out = {};
      if (typeof j.employer === "string" && j.employer.trim()) out.employer = j.employer.trim();
      if (typeof j.cin === "string" && j.cin.trim()) out.cin = j.cin.trim().toUpperCase();
      const s = typeof j.start === "string" ? parseDate(j.start) : null;
      if (s) out.start = s;
      const e = typeof j.end === "string" ? parseDate(j.end) : null;
      if (e) out.end = e;
      if (typeof j.designation === "string") out.designation = j.designation;
      if (typeof j.signatory === "string") out.signatory = j.signatory;
    }
  } catch {
    out = null;
  }
  cache.set(key, out);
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
