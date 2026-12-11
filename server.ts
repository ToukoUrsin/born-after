// Born-After server: register checks over bun:sqlite (read-only) and the built frontend from dist/.
import path from "node:path";
import type { CheckResult, Extracted, LetterInput } from "./shared/types.ts";
import { checkExtracted, mergeFields } from "./server/check.ts";
import { extract } from "./server/extract.ts";
import { llmEnabled, llmExtract, mergeLlm } from "./server/llm.ts";
import { fts, publicCompany, rankBrand, resolveName, stats } from "./server/register.ts";
import { aliases } from "./server/alias.ts";
import { normName } from "./server/normalise.ts";

const PORT = Number(process.env.PORT ?? 8080);
const DIST = path.resolve(import.meta.dir, "dist");
const MAX_LETTERS = 200;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export async function checkLetters(letters: LetterInput[]): Promise<CheckResult[]> {
  return Promise.all(
    letters.map(async (l) => {
      let ex = mergeFields(extract(l.text ?? ""), l.fields);
      if ((!ex.employer || !ex.start) && l.text && llmEnabled()) ex = mergeLlm(ex, await llmExtract(l.text));
      const res = checkExtracted(String(l.id), ex);
      return ex.employer && needsAlias(res, ex.employer) ? (await viaAlias(String(l.id), ex, res)) : res;
    }),
  );
}

/** Trade names: not on the register, or a brand (the closest registered name sharing the word may be an unrelated company). */
const conflict = (r: CheckResult) => r.flags.some((f) => f.code === "born_after" || f.code === "group_restructure");
const LEGAL_FORM = /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i;
const needsAlias = (r: CheckResult, written: string) =>
  r.matchedBy === null || r.matchedBy === "brand" ||
  // A register row without a registration date is an old-name shell, not an employer the date can be checked against.
  ((r.matchedBy === "exact" || r.matchedBy === "fuzzy") && !!r.match && !r.match.reg) ||
  // A near-miss spelling of a short trade name ("Practo" ~ "PRACTONICS") is not evidence of the employer.
  (r.matchedBy === "fuzzy" && !LEGAL_FORM.test(written)) ||
  (r.matchedBy === "exact" && !LEGAL_FORM.test(written) && (conflict(r) || (!!r.match && r.match.status !== "Active")));

/** Try registered names a language model suggests for a trade name; keep only what the register confirms. */
async function viaAlias(id: string, ex: Extracted, res: CheckResult): Promise<CheckResult> {
  const names = await aliases(ex.employer!);
  const found = names
    .map((n) => resolveName(n, ex.start?.latest))
    .filter((r) => r.match && r.via === "exact")
    .map((r) => r.match!);
  if (!found.length) return res;
  const best = rankBrand(found, ex.start?.latest)[0];
  // A conflicting match is only replaced by an entity that existed earlier; otherwise the confirmed legal entity wins
  // over a company that merely shares the brand word.
  if (conflict(res) && res.match && res.match.reg && best.reg && best.reg >= res.match.reg) return res;
  const next = await checkExtracted(id, { ...ex, employer: best.name, alias: { asWritten: ex.employer!, suggested: names } });
  // An exact match that is merely no longer active is only swapped for a live alias that does not raise a new conflict.
  if (res.matchedBy === "exact" && !conflict(res) && conflict(next)) return res;
  return next;
}

async function api(req: Request, url: URL): Promise<Response> {
  if (url.pathname === "/api/check" && req.method === "POST") {
    let body: { letters?: LetterInput[] };
    try {
      body = (await req.json()) as { letters?: LetterInput[] };
    } catch {
      return json({ error: "Body must be JSON: {letters:[{id,text}]}" }, 400);
    }
    const letters = Array.isArray(body.letters) ? body.letters.slice(0, MAX_LETTERS) : null;
    if (!letters) return json({ error: "Body must be JSON: {letters:[{id,text}]}" }, 400);
    return json(await checkLetters(letters.filter((l) => l && (typeof l.text === "string" || l.fields))));
  }
  if (url.pathname === "/api/company" && req.method === "GET") {
    const qs = (url.searchParams.get("q") ?? "").slice(0, 120);
    if (!normName(qs)) return json([]);
    const r = resolveName(qs);
    const list = r.match ? [r.match, ...r.sameName.filter((h) => h.rid !== r.match!.rid)] : r.candidates;
    const more = list.length < 8 ? fts(normName(qs).split(" "), 8, true) : [];
    const seen = new Set<string>();
    const out = [...list, ...more].filter((h) => !seen.has(h.id) && seen.add(h.id)).slice(0, 8);
    return json(out.map(publicCompany));
  }
  if (url.pathname === "/api/stats") return json(await stats());
  if (url.pathname === "/api/health") return json({ ok: true });
  return json({ error: "Not found" }, 404);
}

async function serveStatic(url: URL): Promise<Response> {
  const rel = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const file = path.resolve(DIST, rel || "index.html");
  if (file.startsWith(DIST + path.sep)) {
    const f = Bun.file(file);
    if (rel && (await f.exists())) {
      const immutable = rel.startsWith("assets/");
      return new Response(f, {
        headers: { "cache-control": immutable ? "public, max-age=31536000, immutable" : "public, max-age=300" },
      });
    }
  }
  const index = Bun.file(path.join(DIST, "index.html"));
  if (await index.exists()) return new Response(index, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
  return new Response("Frontend not built: run `bun run build`.", { status: 503 });
}

if (import.meta.main) {
  const server = Bun.serve({
    port: PORT,
    hostname: "0.0.0.0",
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/api/")) {
        try {
          return await api(req, url);
        } catch (e) {
          console.error(e);
          return json({ error: "Server error" }, 500);
        }
      }
      return serveStatic(url);
    },
  });
  console.log(`Born-After on http://${server.hostname}:${server.port}`);
  // Warm the register in the background; the page never waits for it.
  setTimeout(() => void stats(), 50);
}
