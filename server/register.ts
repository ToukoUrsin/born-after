import { Database, type Statement } from "bun:sqlite";
import type { Company, Stats } from "../shared/types.ts";
import { normName, nsq as toNsq } from "./normalise.ts";
import { nameScore } from "./similarity.ts";

export const ACCEPT = 0.92;

interface Row {
  rid: number;
  id: string;
  kind: 0 | 1;
  name: string;
  nsq: string;
  reg: string | null;
  status: string;
  state: string;
  cls: string | null;
  paid: number | null;
  cluster: number | null;
  addr: string | null;
}

export interface Hit extends Company {
  rid: number;
  nsq: string;
  tokens: string[];
}

let db: Database | null = null;
const stmts = new Map<string, Statement>();

export function openRegister(path = process.env.MCA_DB ?? "data/mca.db") {
  if (!db) db = new Database(path, { readonly: true });
  return db;
}

function q(sql: string): Statement {
  let s = stmts.get(sql);
  if (!s) {
    s = openRegister().query(sql);
    stmts.set(sql, s);
  }
  return s;
}

/** Register dates outside 1850..export date are data-entry noise; treat as unknown. */
export function validReg(reg: string | null | undefined): reg is string {
  return !!reg && /^\d{4}-\d{2}-\d{2}$/.test(reg) && reg >= "1850-01-01" && reg <= "2026-12-11";
}

function toHit(r: Row): Hit {
  return {
    rid: r.rid,
    id: r.id,
    kind: r.kind,
    name: r.name,
    nsq: r.nsq,
    tokens: normName(r.name).split(" ").filter(Boolean),
    reg: validReg(r.reg) ? r.reg : "",
    status: r.status ?? "",
    state: r.state ?? "",
    cls: r.cls ?? "",
    paid: r.paid,
    cluster: r.cluster ?? 1,
    addr: r.addr || null,
  };
}

export function publicCompany(h: Hit): Company {
  const { rid: _r, nsq: _n, tokens: _t, ...c } = h;
  return c;
}

export function byId(id: string): Hit | null {
  const r = q("SELECT * FROM co WHERE id = ?").get(id.toUpperCase()) as Row | null;
  return r ? toHit(r) : null;
}

/** A company's CIN after it went public or listed ("U93030DL2010PTC198141" → L93030DL2010PLC198141): the listing
 * letter and the type code change; industry code, state, year and registration number stay. */
export function byOldCin(cin: string): Hit | null {
  const c = cin.toUpperCase();
  if (!/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(c)) return null;
  for (const l of ["L", "U"]) for (const t of ["PLC", "PTC", "OPC", "FLC", "FTC", "GOI", "SGC", "GAP", "GAT", "NPL", "ULL", "ULT", "GOV"]) {
    const id = l + c.slice(1, 12) + t + c.slice(15);
    if (id === c) continue;
    const h = byId(id);
    if (h) return h;
  }
  return null;
}

export function byNsq(n: string): Hit[] {
  return (q("SELECT * FROM co WHERE nsq = ? LIMIT 50").all(n) as Row[]).map(toHit);
}

function ftsQuote(tokens: string[], prefixLast = false) {
  return tokens.map((t, i) => (prefixLast && i === tokens.length - 1 ? `"${t}"*` : `"${t}"`)).join(" ");
}

export function fts(tokens: string[], limit = 50, prefixLast = false): Hit[] {
  if (!tokens.length) return [];
  return (
    q("SELECT co.* FROM fts JOIN co ON co.rid = fts.rowid WHERE fts MATCH ? LIMIT ?").all(
      ftsQuote(tokens, prefixLast),
      limit,
    ) as Row[]
  ).map(toHit);
}

/** FTS rows with at least `minPaid` paid-up capital (large companies only). */
export function ftsBig(tokens: string[], minPaid: number, limit = 40): Hit[] {
  if (!tokens.length) return [];
  return (
    q("SELECT co.* FROM fts JOIN co ON co.rid = fts.rowid WHERE fts MATCH ? AND co.paid >= ? LIMIT ?").all(ftsQuote(tokens), minPaid, limit) as Row[]
  ).map(toHit);
}

/** Rows whose first word starts with a two-letter prefix and that contain the given words (FTS5 prefix query). */
export function ftsPrefix(prefix: string, tokens: string[], limit = 200): Hit[] {
  const qy = [`${prefix.replace(/[^A-Z]/gi, "").toUpperCase()}*`, ...tokens.map((t) => `"${t.replace(/"/g, "")}"`)].join(" ");
  try {
    return (q("SELECT co.* FROM fts JOIN co ON co.rid = fts.rowid WHERE fts MATCH ? LIMIT ?").all(qy, limit) as Row[]).map(toHit);
  } catch {
    return [];
  }
}

/** First words of large live companies (paid-up ₹50 crore or more), for spotting one-letter-off lookalikes such as "Infosis". */
// Scanning 3.9M rows for them blocks a 512 MB machine for seconds, so the list is shipped as data-cache/bigfirst.json
// (scripts/bigfirst.ts) and each company row is read by CIN only when a lookalike is found.
const BIGFIRST_FILE = process.env.BIGFIRST_FILE ?? "data-cache/bigfirst.json";
let bigFirst: Map<string, string> | null = null;
export function bigFirstIds(): Map<string, string> {
  if (bigFirst) return bigFirst;
  try {
    bigFirst = new Map(Object.entries(JSON.parse(require("node:fs").readFileSync(BIGFIRST_FILE, "utf8")) as Record<string, string>));
  } catch {
    bigFirst = new Map();
    const rows = (q("SELECT * FROM co WHERE paid >= 5e8 AND status = 'Active' ORDER BY paid DESC").all() as Row[]).map(toHit);
    for (const h of rows) {
      const w = h.tokens[0];
      if (w && w.length >= 5 && !bigFirst.has(w)) bigFirst.set(w, h.id);
    }
  }
  return bigFirst;
}

export interface Resolution {
  /** How the match was found: same normalised name, fuzzy name, or a brand that starts registered names. */
  via?: "exact" | "fuzzy" | "brand";
  match: Hit | null;
  /** All rows with the same normalised name as the match. */
  sameName: Hit[];
  candidates: Hit[];
}

/** Order rows that share a name: the one that fits the letter best first. */
export function rankSameName(rows: Hit[], start?: string): Hit[] {
  const fits = (h: Hit) => (start && h.reg && h.reg <= start ? 0 : 1);
  const active = (h: Hit) => (h.status === "Active" ? 0 : 1);
  return [...rows].sort(
    (a, b) => fits(a) - fits(b) || active(a) - active(b) || (b.paid ?? 0) - (a.paid ?? 0) || a.reg.localeCompare(b.reg),
  );
}

/** Resolve an employer name to a register entity: exact normalised name, else fuzzy (>= 0.92). */
export function resolveName(name: string, start?: string, wantLlp?: boolean): Resolution {
  const r = resolveOnce(name, start, wantLlp);
  // "E-Beam Solutions" is registered as EBEAM SOLUTIONS INDIA: a hyphenated single letter is one word on the register.
  const joined = name.replace(/\b([A-Za-z])[-\s](?=[A-Za-z]{2})/g, "$1");
  if ((r.match && r.via !== "brand") || joined === name) return r;
  const j = resolveOnce(joined, start, wantLlp);
  return j.match && (!r.match || j.via !== "brand") ? j : r;
}

function resolveOnce(name: string, start?: string, wantLlp?: boolean): Resolution {
  const n = toNsq(name);
  const toks = [...new Set(normName(name).split(" ").filter(Boolean))];
  if (!n) return { match: null, sameName: [], candidates: [] };

  let exact = byNsq(n);
  // Common abbreviations on letters vs the register's long forms ("Corp." / CORPORATION, LLP / LIMITED LIABILITY PARTNERSHIP).
  if (!exact.length) {
    const long = name
      .replace(/\bCorp\b\.?/gi, "Corporation").replace(/\bMfg\b\.?/gi, "Manufacturing")
      .replace(/\bInds?\b\.?/gi, "Industries").replace(/\bIntl\b\.?/gi, "International").replace(/\bMohd\b\.?/gi, "Mohammad");
    if (long !== name) exact = byNsq(toNsq(long));
    if (!exact.length && /\bLLP\b/i.test(name)) exact = byNsq(toNsq(name.replace(/\bLLP\b/i, "Limited Liability Partnership")));
  }
  // The legal form is part of the name: "Zentrix Infotech Private Limited" is not ZENTRIX INFOTECH LLP, a different
  // entity that may have been registered years later.
  const kindOk = (r: Hit) => wantLlp === undefined || (r.kind === 1) === wantLlp;
  const rows = exact.filter(kindOk);
  if (rows.length) {
    const ranked = rankSameName(rows, start);
    return { via: "exact", match: { ...ranked[0], score: 1 }, sameName: ranked, candidates: [] };
  }

  // A singular/plural slip after the first word ("Atlas Logistic" / ATLAS LOGISTICS PRIVATE LIMITED) is the same name;
  // it comes back as fuzzy so the check can say how it differs.
  // Only for names written with a legal form: "Royal Transport Company" is a firm, not a slip of ROYAL TRANSPORTS.
  const words = /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(name) ? normName(name).split(" ").filter(Boolean) : [];
  for (let i = 1; i < words.length; i++) {
    const w = words[i]!;
    if (w.length < 4) continue;
    const alt = w.endsWith("S") ? w.slice(0, -1) : w + "S";
    const hits = byNsq(words.map((x, j) => (j === i ? alt : x)).join("")).filter(kindOk);
    if (hits.length) {
      const ranked = rankSameName(hits, start);
      return { via: "fuzzy", match: { ...ranked[0], score: 0.97 }, sameName: ranked, candidates: [] };
    }
  }

  const seen = new Map<number, Hit>();
  const addAll = (hs: Hit[]) => hs.forEach((h) => seen.set(h.rid, h));
  addAll(fts(toks, 60));
  if (seen.size < 5 && toks.length > 1) {
    for (let i = 0; i < toks.length; i++) addAll(fts(toks.filter((_, j) => j !== i), 30));
  }
  if (seen.size < 5) addAll(fts(toks, 30, true));
  if (seen.size < 3 && toks[0] && toks[0].length >= 4) addAll(fts([toks[0].slice(0, 4)], 60, true));

  const scored = [...seen.values()]
    .filter(kindOk)
    .map((h) => ({ ...h, score: Math.round(nameScore(toks, n, h.tokens, h.nsq) * 1000) / 1000 }))
    .sort((a, b) => b.score! - a.score! || (a.status === "Active" ? -1 : 1));
  // A one-letter slip in the distinctive first word is another company (PATNI is not PATLI).
  const top = scored.find((h) => h.tokens[0] === toks[0] || h.nsq.startsWith(toks[0]));
  if (top && top.score! >= ACCEPT) {
    const same = rankSameName(scored.filter((h) => h.nsq === top.nsq), start);
    return { via: "fuzzy", match: { ...same[0], score: top.score }, sameName: same, candidates: [] };
  }

  // Brand: "Flipkart" on a CV or letterhead is not a registered name, but every
  // "FLIPKART ..." entity on the register is. Match it when the brand is distinctive.
  // A letter that writes out a legal form ("Sunshine Infotech Solutions Pvt Ltd") names one company: a register row that
  // shares only its first word (SUNSHINE INFRAENGINEERS) is another business, not this brand.
  const legal = /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(name);
  const core = normName(name).split(" ").filter((t) => t && !/^(PRIVATE|PVT|LIMITED|LTD|LLP|P)$/.test(t));
  for (const v of brandVariants(name)) {
    if (legal && v.length < core.length) continue;
    const rows = brandRows(v).filter(kindOk);
    if (rows.length && rows.length <= BRAND_MAX) {
      const ranked = rankBrand(rows, start);
      return { via: "brand", match: { ...ranked[0], score: 0 }, sameName: ranked, candidates: [] };
    }
  }

  const uniq: Hit[] = [];
  for (const h of scored) if (!uniq.some((u) => u.nsq === h.nsq)) uniq.push(h);
  // An entity of the same name but the other legal form comes first among the closest names.
  const otherForm = exact.filter((r) => !kindOk(r)).slice(0, 1);
  return { match: null, sameName: [], candidates: [...otherForm, ...uniq.filter((h) => !otherForm.some((o) => o.nsq === h.nsq))].slice(0, 3) };
}

/** Trailing words a CV adds to a brand ("Ola Cabs", "Naukri.com", "Kotak Mahindra Group"). */
const BRAND_TAIL = new Set(["GROUP", "CABS", "CLASSES", "COM", "IN", "INC", "CORP"]);
/** More registered names than this starting with the words means a common word, not a brand. */
export const BRAND_MAX = 40;

/** Name variants to try as a brand: without a bracketed part, before a comma, the bracketed part, minus trailing CV words. */
export function brandVariants(name: string): string[][] {
  const raw = [name.replace(/\([^)]*\)/g, " "), name.split(",")[0], ...(name.match(/\(([^)]*)\)/g) ?? []).map((s) => s.slice(1, -1))];
  const out: string[][] = [];
  for (const r of raw) {
    const t = normName(r).split(" ").filter(Boolean);
    while (t.length > 1 && BRAND_TAIL.has(t[t.length - 1])) t.pop();
    if (t.length && !out.some((o) => o.join(" ") === t.join(" "))) out.push(t);
  }
  return out;
}

/** Register rows whose first words spell the brand (spacing-insensitive: "ONE97" = "ONE 97"). */
export function brandRows(words: string[]): Hit[] {
  const qn = words.join("");
  if (qn.length < 4 || (words.length === 1 && GENERIC.has(words[0])) || words.every((t) => GENERIC.has(t))) return [];
  const rows = (q("SELECT * FROM co WHERE nsq >= ? AND nsq < ? LIMIT 2000").all(qn, qn + "~") as Row[]).map(toHit);
  // Same first words, or the letter splits a word the register writes joined ("Mu Sigma" = "MUSIGMA ..."),
  // never the reverse ("Unacademy" is not "UN ACADEMY ...").
  return rows.filter((r) => r.tokens.slice(0, words.length).join(" ") === words.join(" ") || r.tokens[0] === qn);
}

/** Order a brand's entities: one registered by the start date and active first, else the oldest. */
export function rankBrand(rows: Hit[], start?: string): Hit[] {
  const fits = (h: Hit) => (start && h.reg && h.reg <= start ? 0 : 1);
  const active = (h: Hit) => (h.status === "Active" ? 0 : 1);
  // A live company with ₹100 crore or more paid up that existed by the start date is the brand's operating company
  // (BLUE DART EXPRESS, listed, not a small BLUE DART FINANCE registered earlier); a listed company first, then ₹10 crore or more paid up.
  const big = (h: Hit) => (fits(h) === 0 && h.status === "Active" ? (/^L/.test(h.id) ? 0 : (h.paid ?? 0) >= 1e8 ? 1 : 2) : 2);
  return [...rows].sort(
    (a, b) => big(a) - big(b) || (big(a) < 2 ? (b.paid ?? 0) - (a.paid ?? 0) : 0) || fits(a) - fits(b) || (fits(a) === 0 ? active(a) - active(b) : 0) || (a.reg || "9").localeCompare(b.reg || "9"),
  );
}

const GENERIC = new Set([
  "SHRI", "SRI", "SREE", "SHREE", "NEW", "INDIA", "INDIAN", "GLOBAL", "M", "S", "MS", "ONE", "THE", "AND", "OF",
  "SAI", "OM", "JAI", "MAA", "MAHA", "UNITED", "NATIONAL", "INTERNATIONAL", "ROYAL", "STAR", "SUPER", "GREEN",
  "BLUE", "RED", "GOLDEN", "SUN", "NEXT", "SMART", "FIRST", "BEST", "TOP", "GOOD", "ALL",
]);

/** Brand tokens: the first word, or first two when the first is generic or short. */
export function brandOf(tokens: string[]): string[] {
  if (!tokens.length) return [];
  if (tokens.length > 1 && (GENERIC.has(tokens[0]) || tokens[0].length < 4)) return tokens.slice(0, 2);
  return tokens.slice(0, 1);
}

const LEGAL = new Set(["LIMITED", "LTD", "PRIVATE", "PVT", "LLP", "COMPANY", "CO", "CORPORATION", "INDIA", "AND"]);

/** Group companies: other entities whose names begin with the same distinctive brand. */
export function groupOf(h: Hit): { brand: string; siblings: Hit[] } {
  let brand = brandOf(h.tokens);
  // A dotted brand ("CULT.FIT", "PAYTM.COM") is one name: its group shares both parts.
  if (/^[A-Z0-9]{2,}\.[A-Z]{2,}\b/i.test(h.name) && h.tokens.length > 1) brand = h.tokens.slice(0, 2);
  if (!brand.length || brand.join("").length < 4) return { brand: "", siblings: [] };
  const rowsOf = (b: string[]) => fts(b, 600).filter((r) => r.tokens.slice(0, b.length).join(" ") === b.join(" "));
  let rows = rowsOf(brand);
  // A common first word ("TATA", "RELIANCE") with a distinctive second word: the group is the two-word prefix.
  const next = h.tokens[brand.length];
  if (rows.length > 40 && next && next.length >= 3 && !LEGAL.has(next)) {
    brand = h.tokens.slice(0, brand.length + 1);
    rows = rowsOf(brand);
  }
  const prefix = brand.join(" ");
  // A brand shared by more than 40 entities is a common word, not a group.
  if (rows.length > 40) return { brand: prefix, siblings: [] };
  return {
    brand: prefix,
    siblings: rows.filter((r) => r.rid !== h.rid).sort((a, b) => (a.reg || "9").localeCompare(b.reg || "9")),
  };
}

let statsCache: Stats | null = null;
let statsPromise: Promise<Stats> | null = null;

// The register is a fixed export, so its counts are computed once and shipped as data-cache/stats.json.
// Counting 3.9M rows on a cold 512 MB machine blocks the server for about 35 s.
const STATS_FILE = process.env.STATS_FILE ?? "data-cache/stats.json";
try {
  statsCache = JSON.parse(await Bun.file(STATS_FILE).text()) as Stats;
} catch {
  statsCache = null;
}

export function stats(): Promise<Stats> {
  if (statsCache) return Promise.resolve(statsCache);
  statsPromise ??= new Promise((resolve) => {
    setTimeout(() => {
      const row = q(
        "SELECT count(*) AS total, sum(kind = 0) AS companies, sum(kind = 1) AS llps, sum(status = 'Active') AS active FROM co",
      ).get() as { total: number; companies: number; llps: number; active: number };
      statsCache = { ...row, exported: "2026-12-11", through: "2026-12-03" };
      resolve(statsCache);
    }, 0);
  });
  return statsPromise;
}
