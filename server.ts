// Born-After server: register checks over bun:sqlite (read-only) and the built frontend from dist/.
import path from "node:path";
import type { CheckResult, Extracted, LetterInput } from "./shared/types.ts";
import { checkExtracted, mergeFields, oneOff, verdictOf } from "./server/check.ts";
import { extract } from "./server/extract.ts";
import { fmtDate } from "./server/dates.ts";
import { acronymOf, hasDevanagari, hinglish, latinise, looksHinglish, originalOf } from "./server/indic.ts";
import { llmEnabled, llmExtract, llmFounded, llmFormer, llmLatin, mergeLlm, modelSeen, rulesOnly } from "./server/llm.ts";
import { bigFirstIds, byId, fts, ftsBig, ftsPrefix, publicCompany, rankBrand, resolveName, stats } from "./server/register.ts";
import { aliases, curated, successorOf } from "./server/alias.ts";
import { normName, nsq } from "./server/normalise.ts";
import { splitLetters } from "./shared/split.ts";

// A name spelled in Latin letters from an Indian script ("Teliparphormens", "Bayokan", "Hundai") rarely matches the
// register's English spelling. Its consonant skeleton (vowels, y and w dropped; ph = f, c/q = k, v = w) usually does:
// the first word is swapped for the large company's word with the same skeleton, and the person's words before the name
// ("Shri Ravi Avaru … Biocon Limited") are dropped when a shorter tail is on the register. Only exact register matches count.
// Tamil writes t/d, k/g, p/b with one letter each, and Bengali writes v as b, so those pairs share a skeleton letter.
const skel = (w: string) => w.toUpperCase().replace(/^U(?=[AEIOU])/, "W").replace(/C(?=[EIY])/g, "S").replace(/PH/g, "F").replace(/F/g, "P").replace(/TH/g, "T").replace(/SH/g, "S").replace(/[CQG]/g, "K").replace(/D/g, "T").replace(/[BV]/g, "P").replace(/Z/g, "S").replace(/(?!^)[AEIOUYWH]/g, "").replace(/^[AEIOU]/, "A").replace(/(.)\1+/g, "$1");
const VOCAB = "MOTOR MOTORS INDIA GLOBAL SERVICES SOLUTIONS TECHNOLOGIES TECHNOLOGY FINANCE FINANCIAL LOGISTICS RETAIL SYSTEMS SOFTWARE INFOTECH CONSULTANCY PHARMA PHARMACEUTICALS HEALTHCARE INDUSTRIES ENTERPRISES TRADERS BANK INSURANCE CAPITAL BUSINESS PROCESS OUTSOURCING COMMUNICATIONS ENGINEERING CONSTRUCTION FOODS ELECTRONICS ELECTRICALS AUTOMOTIVE TEXTILES STEEL POWER ENERGY TELECOM MEDIA DIGITAL LABS INTERNATIONAL NATIONAL CORPORATION COMPANY PRIVATE LIMITED TRANSPORT EXPRESS COURIER HOSPITALS HOTELS MARKETING".split(" ");
const vocabBySkel = new Map(VOCAB.map((w) => [skel(w), w] as const));
// Transliterations whose skeleton differs from the English word ("Solyushans": sh for t).
for (const [alt, w] of [["SOLYUSHANS", "SOLUTIONS"], ["SOLUSHANS", "SOLUTIONS"], ["SOLUSHAN", "SOLUTIONS"], ["KANSALTENSI", "CONSULTANCY"], ["TEKNOLAJIS", "TECHNOLOGIES"], ["PRAIBHET", "PRIVATE"], ["PRAIWET", "PRIVATE"]] as const) vocabBySkel.set(skel(alt), w);
const fixWord = (t: string) => { const v = vocabBySkel.get(skel(t)); return v && skel(t).length >= 3 ? v[0] + v.slice(1).toLowerCase() : t; };
let bigSkel: Map<string, string[]> | null = null;
function skelWord(w: string): string[] {
  if (!bigSkel) {
    bigSkel = new Map();
    for (const k of bigFirstIds().keys()) { const s = skel(k); if (s.length >= 3) bigSkel.set(s, [...(bigSkel.get(s) ?? []), k]); }
  }
  return bigSkel.get(skel(w)) ?? [];
}
const GENERIC_HEAD = /^(INDIA|INDIAN|BHARAT|GLOBAL|NATIONAL|INTERNATIONAL|SERVICES?|SOLUTIONS?|TECHNOLOGIES|TECHNOLOGY|LIMITED|LTD|PRIVATE|PVT|COMPANY|CORPORATION|AND|OF|THE)$/i;
/** First words on the register that start like this one and share its skeleton, among names with the same later words. */
function registerFirst(first: string, rest: string[]): string[] {
  const own = rest.map((t) => t.toUpperCase()).filter((t) => /^[A-Z]{3,}$/.test(t) && !/^(PRIVATE|LIMITED|LTD|PVT|LLP)$/.test(t)).slice(0, 2);
  const f = first.toUpperCase().replace(/[^A-Z]/g, "");
  if (f.length < 4) return [];
  const want = skel(f), out = new Set<string>();
  const pre = [f.slice(0, 3)];
  if (/[AEIOU]/.test(f[1]!)) pre.push(f[0]! + "Y" + f[1]!, f[0]! + (f[1] === "I" ? "E" : f[1] === "E" ? "I" : f[1] === "U" ? "O" : f[1] === "O" ? "U" : "A") + f[2]!);
  for (const p of pre) {
    for (const h of ftsPrefix(p, own, 1500)) { const w = h.tokens[0]; if (w && skel(w) === want) out.add(w); }
  }
  return [...out];
}
function byRegister(name: string, start?: string): string {
  const words = name.replace(/^M\/s\.?\s+/i, "").split(/\s+/).filter(Boolean).map((t, i) => (i === 0 ? t : fixWord(t)));
  // Several spellings can share a skeleton (Hunday: HYUNDAI and HONDA); the one whose letters are closest wins.
  const big = (s: string) => { const u = s.toUpperCase().replace(/Y/g, "I"); const out = new Set<string>(); for (let i = 0; i + 1 < u.length; i++) out.add(u.slice(i, i + 2)); return out; };
  const dice = (x: string, y: string) => { const A = big(x), B = big(y); let n = 0; for (const z of A) if (B.has(z)) n++; return (2 * n) / Math.max(1, A.size + B.size); };
  // Longest tail first: "Hyundai Motor India Limited" before "Motor India Limited".
  for (let k = 0; k < Math.min(words.length - 1, 7); k++) {
    const tail = words.slice(k);
    if (GENERIC_HEAD.test(tail[0]!)) continue;
    const own = tail[0]!.toUpperCase();
    // A trimmed tail must start with a distinctive word: "Chennai Retail …" is not "Retail …".
    if (k > 0 && VOCAB.includes(own)) continue;
    const acro = acronymOf(tail[0]!);
    // A word spelled out letter by letter ("एबीसी" = A-B-C) is initials, not a word to match by sound.
    const initials = !!acro && acro.length >= 3;
    const cands = [own, ...(acro ? [acro] : []), ...(initials ? [] : new Set([...skelWord(tail[0]!), ...registerFirst(tail[0]!, tail.slice(1))]))];
    let best: { t: string; s: number } | null = null;
    for (const w of cands) {
      const t = [w === own ? tail[0]! : w === acro ? w : w[0] + w.slice(1).toLowerCase(), ...tail.slice(1)].join(" ");
      if (resolveName(t, start).via !== "exact") continue;
      const s = w === own ? 2 : w === acro ? 1.5 : dice(w, own);
      if (s >= 0.15 && (!best || s > best.s)) best = { t, s };
    }
    // "Shri Ramu Infosys Limited": a person's name before a large company's name is not part of the company's name.
    if (best && ((resolveName(best.t, start).match?.paid ?? 0) < 1e7)) {
      for (let k2 = k + 1; k2 < words.length - 1; k2++) {
        const t2 = words.slice(k2).join(" ");
        const m2 = resolveName(t2, start);
        if (m2.via === "exact" && (m2.match?.paid ?? 0) >= 1e9) return t2;
      }
    }
    if (best) return best.t;
    if (initials) return [acro, ...tail.slice(1)].join(" ");
    // "Asok Leland Limited": every word matches a large company's name by skeleton (ASHOK LEYLAND LIMITED).
    const LEGALW = /^(PRIVATE|PVT|LIMITED|LTD|LLP|P)$/;
    const mineSk = tail.map((t) => t.toUpperCase()).filter((t) => !LEGALW.test(t)).map(skel);
    // The big row for a first word is one company (BAJAJ FINANCE); its live namesakes are tried too (BAJAJ AUTO).
    for (const w of skelWord(tail[0]!)) {
      const rows = [byId(bigFirstIds().get(w)!), ...ftsBig([w], 0, 60).filter((r) => r.tokens[0] === w && r.status === "Active")];
      for (const row of rows) {
        if (!row) continue;
        const theirs = row.tokens.filter((t) => !LEGALW.test(t)).map(skel);
        if (theirs.length === mineSk.length && theirs.every((s, i) => s === mineSk[i])) return row.name;
      }
    }
  }
  return name;
}

/** The other jobs a letter names are checked too; a register flag on one is added to the letter's result. */
const ALSO = new Set(["born_after", "not_found", "cin_other", "cin_unknown", "just_born"]);
function alsoCheckOthers(ex: Extracted, res: CheckResult): CheckResult {
  if (!ex.otherJobs?.length) return res;
  const add = ex.otherJobs.flatMap((j) => {
    const cur = curated(j.employer);
    const r = checkExtracted("other", { spans: [], via: "rules", employer: cur?.names[0] ?? j.employer, start: j.start, ...(j.end ? { end: j.end } : {}),
      ...(cur ? { alias: { asWritten: j.employer, suggested: cur.names, curated: { kind: cur.kind, source: cur.source, url: cur.url } } } : {}) });
    return r.flags.filter((f) => ALSO.has(f.code) && f.level !== "green").map((f) => ({ ...f, text: `The letter's other job, at ${j.employer} from ${fmtDate(j.start)}: ${f.text}` }));
  });
  const names = ex.otherJobs.map((j) => `${j.employer} (from ${fmtDate(j.start)})`).join(", ");
  const flags = [...add, ...res.flags.map((f) => (f.code === "other_employer"
    ? { ...f, level: "green" as const, text: `The text also names ${names}; that job was checked too${add.length ? ", see above" : ", with no register conflict"}.` }
    : f))];
  return { ...res, flags, verdict: verdictOf(flags) };
}

/** A name spelled in Latin letters from an Indian script may have matched a different company: its reds become amber. */
function softenTranslit(ex: Extracted, res: CheckResult): CheckResult {
  if (!ex.latinFrom || !res.flags.some((f) => f.level === "red" && (f.code === "born_after" || f.code === "not_found"))) return res;
  const flags = res.flags.map((f) =>
    f.level === "red" && (f.code === "born_after" || f.code === "not_found")
      ? { ...f, level: "amber" as const, text: `${f.text} The employer's name was written in an Indian script and spelled in English letters here ("${ex.employer}"), so the register row may be another company: check the spelling against the CIN.` }
      : f,
  );
  return { ...res, flags, verdict: verdictOf(flags) };
}

const PORT = Number(process.env.PORT ?? 8080);
const DIST = path.resolve(import.meta.dir, "dist");
const MAX_LETTERS = 200;
const MAX_TEXT = 50_000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export async function checkLetters(letters: LetterInput[]): Promise<CheckResult[]> {
  return Promise.all(
    letters.map(async (raw) => {
      // Text copied from a web page or an email may carry HTML tags ("<b>Wipro Limited</b>"): they are not part of any name.
      // A script or style block is code, not letter text. Blanks keep the length, so highlights still line up.
      const blank = (m: string) => " ".repeat(m.length);
      const l = raw.text
        ? { ...raw, text: raw.text.replace(/<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, blank).replace(/<\/?[a-z][^<>]{0,200}>/gi, "").replace(/&nbsp;/g, blank).replace(/&amp;/g, "&    ") }
        : raw;
      let ex = mergeFields(extract(l.text ?? ""), l.fields);
      if ((!ex.employer || !ex.start) && l.text && llmEnabled()) ex = mergeLlm(ex, await llmExtract(l.text));
      // A Hindi letter the rules (and the model, when it answers) could not read: put its Devanagari words in Latin
      // letters with a word list and a plain transliteration, and read it again with the same rules.
      // Hinglish ("humari company X mein … se … tak"): the same phrases in English, read again.
      if (l.text && looksHinglish(l.text) && (!ex.employer || !ex.start || /\b(humari|hamari|hamaari|kampni|mein)\b/i.test(ex.employer))) {
        const hx = extract(hinglish(l.text));
        const bad = !ex.employer || /\b(humari|hamari|hamaari|kampni|mein)\b/i.test(ex.employer);
        ex = { ...ex, ...(bad && hx.employer ? { employer: hx.employer } : {}), ...(!ex.start && hx.start ? { start: hx.start } : {}), ...(!ex.end && hx.end ? { end: hx.end } : {}), ...(!ex.designation && hx.designation ? { designation: hx.designation } : {}) };
      }
      if ((!ex.employer || !ex.start) && l.text && hasDevanagari(l.text)) {
        const lt = latinise(l.text);
        const lx = extract(lt.text);
        const add: Partial<Extracted> = {};
        if (!ex.employer && lx.employer) {
          // "Shri Manjunath Avaru Infosys Limited": the person's words before the name; keep the longest tail the register knows.
          const raw0 = lx.employer;
          lx.employer = byRegister(lx.employer, lx.start?.latest);
          add.employer = lx.employer;
          const n = lx.employer.split(/\s+/).length;
          const orig = originalOf(lx.employer.replace(/^M\/s\.?\s+/i, ""), lt.words) ?? originalOf(raw0.replace(/^M\/s\.?\s+/i, "").split(/\s+/).slice(-n).join(" "), lt.words);
          if (orig && hasDevanagari(orig)) add.latinFrom = orig;
          if (lx.firm && !ex.firm) add.firm = lx.firm;
        }
        if (!ex.start && lx.start) add.start = lx.start;
        if (!ex.end && lx.end) add.end = lx.end;
        if (!ex.designation && lx.designation) add.designation = lx.designation;
        if (Object.keys(add).length) ex = { ...ex, ...add };
      }
      // A name in an Indian script cannot match the register, which is in Latin letters.
      if (ex.employer && INDIC.test(ex.employer)) {
        const latin = await llmLatin(ex.employer);
        if (latin) ex = { ...ex, employer: latin, latinFrom: ex.employer, via: "llm" };
        else if (hasDevanagari(ex.employer)) {
          const lt = latinise(ex.employer).text.replace(/^M\/s\.?\s+/i, "").replace(/\s+/g, " ").trim();
          if (lt && !INDIC.test(lt)) ex = { ...ex, employer: byRegister(lt, ex.start?.latest), latinFrom: ex.employer };
        }
      }
      const res0 = softenTranslit(ex, takenOver(await olderBusiness(checkExtracted(String(l.id), ex))));
      let res = alsoCheckOthers(ex, res0);
      // "Wipro Limted": the legal form misspelt. The name is matched with it corrected, and the slip itself is amber.
      const slipFixed = ex.employer?.replace(/\b(Limted|Limitd|Limied|Limitted|Lmited|Limite|Pvt\.? Ltdd|Privte|Privat|Pivate|Prvate)\b/gi, (w) => (/^(pvt\.? ltdd)$/i.test(w) ? "Pvt Ltd" : /^l/i.test(w) ? "Limited" : "Private"));
      if (!res.match && ex.employer && slipFixed && slipFixed !== ex.employer) {
        const fixed = checkExtracted(String(l.id), { ...ex, employer: slipFixed });
        if (fixed.match) {
          const flags = [{ level: "amber" as const, code: "near_name" as const, text: `The letter misspells its own legal form ("${ex.employer}"); with it spelt right, ${fixed.match.name} is on the register. A real letterhead spells its own name right: ask for the CIN and check it is this company.`, source: "Letter text; MCA register row" }, ...fixed.flags];
          res = { ...fixed, flags, verdict: verdictOf(flags) };
        }
      }
      // A one-letter-off copy of a big company's name is the lookalike trick, not a former name: keep that flag.
      const lookalike = res.flags.some((f) => f.code === "near_name") && !res.match;
      if (!ex.employer || !needsAlias(res, ex.employer)) return formerCompany(res);
      const next = await viaAlias(String(l.id), ex, res);
      // The model "corrects" Infosis to INFOSYS; a real brand (Vistara) maps to another name (TATA SIA AIRLINES).
      const first = (s: string) => normName(s).split(" ")[0] ?? "";
      if (lookalike && next.match && oneOff(first(ex.employer), first(next.match.name))) return formerCompany(res);
      return formerCompany(await olderBusiness(next));
    }),
  );
}

/**
 * A large company can be younger than its business: TCS ran as a division of Tata Sons from 1968 and was incorporated
 * in 1995. A red "born after" on such a company becomes amber when a language model dates the business before the start.
 */
async function olderBusiness(res: CheckResult): Promise<CheckResult> {
  const i = res.flags.findIndex((f) => f.code === "born_after" && f.level === "red");
  const m = res.match;
  const start = res.extracted.start?.latest;
  // Large (₹100 crore paid up) or listed (CIN starting with L) companies only: their history is public.
  // A brand ("Flipkart") is dated as the business the letter names, whatever its first company's size.
  // So is a name the letter gives that maps to a company of another name (Ekart Logistics, run by INSTAKART SERVICES since 2015).
  const asWritten = res.extracted.alias?.asWritten ?? res.extracted.employer;
  const brand = (res.matchedBy === "brand" || res.matchedBy === "alias") && !!asWritten;
  if (i < 0 || !m || ((m.paid ?? 0) < 1e9 && !/^L/.test(m.id) && !brand) || !start) return res; // founding years: hand-checked cache first, then the model (when it answers)
  // Asked by the company's name and, for a brand or a name mapped to it, by the letter's own name: the earlier answer counts.
  const answers = (await Promise.all([llmFounded(m.name), brand && asWritten !== m.name ? llmFounded(asWritten!) : null])).filter((a) => !!a);
  const f = answers.sort((a, b) => a!.year - b!.year)[0] ?? null;
  // Strictly earlier: "began 1994 as a newly incorporated bank" for a January 1994 start is no reason to soften the red.
  if (!f || f.year >= Number(start.slice(0, 4))) return res;
  const flags = res.flags.slice();
  flags[i] = {
    ...flags[i]!,
    level: "amber",
    text: `${flags[i]!.text} But the business is older than this company: ${f.how} (a language model's answer, not the register). Ask which entity ran payroll.`,
  };
  return { ...res, flags, verdict: verdictOf(flags) };
}

/**
 * A company formed to take over an older one's business carries its staff's earlier service: a red "born after" on it
 * becomes amber when a hand-checked source names the older company and that one existed at the start date.
 */
function takenOver(res: CheckResult): CheckResult {
  const i = res.flags.findIndex((f) => f.code === "born_after" && f.level === "red");
  const start = res.extracted.start?.latest;
  const cur = res.match ? successorOf(res.match.name) : undefined;
  if (i < 0 || !cur || !start) return res;
  const pred = resolveName(cur.names[0]!, start).match;
  if (!pred?.reg || pred.reg > start) return res;
  const flags = res.flags.slice();
  flags[i] = {
    ...flags[i]!,
    level: "amber",
    text: `${flags[i]!.text} But ${cur.source}: a job that began earlier may have started at ${pred.name} (registered ${pred.reg.slice(0, 4)}) and moved over. Ask which entity ran payroll at the start date.`,
    source: `${cur.url}. MCA register row ${pred.id}: ${pred.name}, registered ${pred.reg}, ${pred.status}. ${flags[i]!.source}`,
  };
  return { ...res, flags, verdict: verdictOf(flags) };
}

/**
 * The register lists today's companies only. A red "not on the register" for a legal name the model knows as a real
 * company that merged, was renamed or closed (Daksh eServices, now part of IBM India) becomes amber.
 */
async function formerCompany(res: CheckResult): Promise<CheckResult> {
  const i = res.flags.findIndex((f) => f.code === "not_found" && f.level === "red");
  const name = res.extracted.employer;
  if (i < 0 || res.match || !name) return res; // cached answers work without the model
  const f = await llmFormer(name);
  if (!f) return res;
  const flags = res.flags.slice();
  flags[i] = {
    ...flags[i]!,
    level: "amber",
    text: `Not on today's register, which drops merged and closed companies. A language model says: ${f.what.replace(/\.$/, "")} (not the register). Ask for the CIN: the MCA keeps the record of a merged company.`,
  };
  return { ...res, flags, verdict: verdictOf(flags) };
}

/** Trade names: not on the register, or a brand (the closest registered name sharing the word may be an unrelated company). */
const conflict = (r: CheckResult) => r.flags.some((f) => f.code === "born_after" || f.code === "group_restructure");
const LEGAL_FORM = /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i;
const INDIC = /[\u0900-\u0DFF]/;
const needsAlias = (r: CheckResult, written: string) =>
  !r.flags.some((f) => f.code === "outside_register") && (
  r.matchedBy === null || r.matchedBy === "brand" ||
  // A hand-checked brand or rename beats a same-name register row ("Reliance Fresh Limited": a ₹1 lakh namesake).
  (!!r.match && !!curated(written) && curated(written)!.kind !== "merged" && (!curated(written)!.until || !r.extracted.start || r.extracted.start.latest < curated(written)!.until!) &&
    !curated(written)!.names.some((n) => nsq(n) === nsq(r.match!.name))) ||
  // IKYA HUMAN CAPITAL SOLUTIONS PRIVATE LIMITED was Quess Corp's name until 2015; a new company took it in 2021.
  (r.matchedBy === "exact" && conflict(r) && !!r.match?.reg) ||
  // A register row without a registration date is an old-name shell, not an employer the date can be checked against.
  ((r.matchedBy === "exact" || r.matchedBy === "fuzzy") && !!r.match && !r.match.reg) ||
  // A near-miss spelling of a short trade name ("Practo" ~ "PRACTONICS") is not evidence of the employer.
  (r.matchedBy === "fuzzy" && !LEGAL_FORM.test(written)) ||
  (r.matchedBy === "exact" && !LEGAL_FORM.test(written) && (conflict(r) || (!!r.match && r.match.status !== "Active") ||
    // "Amazon India" is also a tiny company at a crowded address; the brand's real employer is another entity.
    (!!r.match && (r.match.paid ?? 0) < 1e7 && (r.match.cluster ?? 1) >= 10))));

/** Try registered names a language model suggests for a trade name; keep only what the register confirms. */
async function viaAlias(id: string, ex: Extracted, res: CheckResult): Promise<CheckResult> {
  const names = await aliases(ex.employer!);
  const found = names
    .map((n) => resolveName(n, ex.start?.latest))
    .filter((r) => r.match && r.via === "exact")
    .map((r) => r.match!)
    // The model may hand back the letter's own name with another legal form ("Zentrix Infotech Private Limited" ->
    // ZENTRIX INFOTECH LLP): that is a different entity of the same name, not where the employer went.
    .filter((h) => !(h.nsq === nsq(ex.employer!) && LEGAL_FORM.test(ex.employer!) && (h.kind === 1) !== /\bLLP\b/i.test(ex.employer!)));
  const cur = curated(ex.employer!);
  // A merged company still on the register under its old name (ICICI LIMITED, 1955) is matched as itself.
  if (cur?.kind === "merged" && res.match && !conflict(res)) return res;
  // A hand-checked operator the register export does not list (Rivigo Services): its reds against a namesake become amber.
  if (!found.length) {
    if (!cur || !res.flags.some((f) => f.level === "red")) return res;
    const flags = res.flags.map((f) => (f.level === "red" && (f.code === "born_after" || f.code === "not_found") ? { ...f, level: "amber" as const } : f));
    flags.unshift({ level: "amber", code: "alias", text: `"${ex.employer}" is run by ${cur.names.join(" or ")} (${cur.source}), which this register export does not list. A register row of the same name may be another business: ask for the CIN.`, source: cur.url });
    return { ...res, flags, verdict: verdictOf(flags) };
  }
  // A brand entity that existed at the start date beats suggested group companies that were all formed later.
  const fits = (h?: { reg?: string } | null) => !!h?.reg && !!ex.start && h.reg <= ex.start.latest;
  // The model lists the brand's main employer first ("HCL" -> HCL Technologies, not HCL Infosystems): take the first
  // suggestion that existed at the start date, else the register's best fit.
  const best = found.find((h) => fits(h)) ?? rankBrand(found, ex.start?.latest)[0];
  if (!cur && res.matchedBy === "brand" && !conflict(res) && fits(res.match) && !fits(best)) return res;
  // A conflicting match is only replaced by an entity that existed earlier; otherwise the confirmed legal entity wins
  // over a company that merely shares the brand word.
  // (A hand-checked brand or rename is used even then: STARTEK ELECTRICALS is not Startek.)
  if (!cur && conflict(res) && res.match && res.match.reg && best.reg && best.reg >= res.match.reg) return res;
  const reused = res.matchedBy === "exact" && conflict(res) && res.match && res.match.reg ? { name: res.match.name, id: res.match.id, reg: res.match.reg } : undefined;
  const next = await checkExtracted(id, { ...ex, employer: best.name, alias: { asWritten: ex.employer!, suggested: names, ...(reused ? { reused } : {}), ...(cur ? { curated: { kind: cur.kind, source: cur.source, url: cur.url } } : {}) } });
  // An exact match that is merely no longer active is only swapped for a live alias that does not raise a new conflict.
  if (!cur && res.matchedBy === "exact" && !conflict(res) && conflict(next)) return res;
  return next;
}

/** Text with no year, no date and no employment word ("hello world lorem ipsum") is not a letter: it is not checked or counted. */
// A year or date alone ("Pune was hot in May 2019") is not enough: some employment or company word must be there too.
const looksLikeLetter = (t: string) =>
  /[\u0900-\u0DFF]/.test(t) ||
  /\b(work|worked|working|employ|employed|employment|experience|certif|join|joined|relie|resign|appoint|designation|salary|company|limited|ltd|pvt|llp|private|services|technologies|industries|enterprises|cin|gstin|hr|kaam|naukri)\w*/i.test(t);

export async function api(req: Request, url: URL): Promise<Response> {
  if (url.pathname === "/api/check" && req.method === "POST") {
    let body: { letters?: LetterInput[]; rulesOnly?: boolean };
    try {
      body = (await req.json()) as { letters?: LetterInput[]; rulesOnly?: boolean };
    } catch {
      return json({ error: "Body must be JSON: {letters:[{id,text}]}" }, 400);
    }
    // A letter sent without an id gets its place in the batch, so two such letters never share a result.
    // Several letters in one text (a line of "---" between them, or repeated letter headings) are checked one by one,
    // as in the web app: the second is "<id>.2", and so on.
    const letters = Array.isArray(body.letters)
      ? body.letters
          .flatMap((l) => {
            if (!l || typeof l !== "object" || typeof l.text !== "string" || l.fields) return [l];
            const parts = splitLetters(l.text);
            return parts.length > 1 ? parts.map((text, i) => ({ ...l, text, ...(i ? { id: `${l.id ?? ""}.${i + 1}` } : {}) })) : [l];
          })
          .slice(0, MAX_LETTERS).map((l, i) => (l && typeof l === "object" && (l.id === undefined || l.id === null || l.id === "") ? { ...l, id: String(i + 1) } : l))
      : null;
    if (!letters) return json({ error: "Body must be JSON: {letters:[{id,text}]}" }, 400);
    if (Array.isArray(body.letters) && body.letters.length > MAX_LETTERS) return json({ error: `At most ${MAX_LETTERS} letters per request; this one has ${body.letters.length}. Send them in batches.` }, 400);
    // A letter is a page or two. A 300 KB paste is a whole file or mailbox: say so instead of trying to read it.
    const long = letters.findIndex((l) => typeof l?.text === "string" && l.text.length > MAX_TEXT);
    if (long >= 0) return json({ error: `Letter ${long + 1} is ${letters[long]!.text!.length.toLocaleString("en-IN")} characters, longer than any letter (${MAX_TEXT.toLocaleString("en-IN")} at most): paste one letter at a time.` }, 400);
    const filled = (l: LetterInput) =>
      !!l && ((typeof l.text === "string" && /[A-Za-z\u0900-\u0DFF]{2}/.test(l.text) && looksLikeLetter(l.text)) || !!(l.fields?.employer?.trim() || l.fields?.cin?.trim()));
    const usable = letters.filter(filled);
    if (!usable.length) return json({ error: "Nothing to check: no employer, date or employment words in the text." }, 400);
    // An empty letter still gets a row ("No employer name found"), so a batch never loses one silently.
    // rulesOnly: the user asked that nothing be sent to the model (no extraction, aliases or founding dates).
    const done = new Map((await rulesOnly.run(body.rulesOnly === true, () => checkLetters(usable))).map((r) => [r.id, r]));
    return json(letters.filter(Boolean).map((l) => done.get(String(l.id)) ?? checkExtracted(String(l.id), {} as Extracted)));
  }
  if (url.pathname === "/api/company" && req.method === "GET") {
    const qs = (url.searchParams.get("q") ?? "").slice(0, 120);
    if (!normName(qs)) return json([]);
    const r = resolveName(qs);
    // A hand-checked brand or rename ("Blinkit" → BLINK COMMERCE) comes first.
    const cur = curated(qs);
    const curHits = cur ? cur.names.map((n) => resolveName(n).match).filter((h): h is NonNullable<typeof h> => !!h && h.status === "Active") : [];
    const list = [...curHits, ...(r.match ? [r.match, ...r.sameName.filter((h) => h.rid !== r.match!.rid)] : r.candidates)];
    const more = list.length < 8 ? fts(normName(qs).split(" "), 8, true) : [];
    const seen = new Set<string>();
    const out = [...list, ...more].filter((h) => !seen.has(h.id) && seen.add(h.id)).slice(0, 8);
    return json(out.map(publicCompany));
  }
  if (url.pathname === "/api/stats") return json(await stats());
  if (url.pathname === "/api/health") return json({ ok: true, model: llmEnabled() ? { ...modelSeen, note: "answered: the model named in the API's last reply since this machine started (it stops when idle); null until a letter needs the model. lastError: the API's last refusal (for example its spend limit reached); while it refuses, letters are read by the rules alone, Hindi included." } : null });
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
