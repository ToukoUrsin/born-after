import type { CheckResult, Company, Extracted, Flag, LetterInput, Verdict } from "../shared/types.ts";
import { outsideRegister, outsideText } from "./outside.ts";
import { SOURCE_LINE } from "../shared/types.ts";
import { decodeCin } from "./cin.ts";
import { decodeGstin } from "./gstin.ts";
import { daysBetween, fmtDate, parseDate } from "./dates.ts";
import { extract } from "./extract.ts";
import { normName, nsq } from "./normalise.ts";
import { ACCEPT, bigFirstIds, byId, byOldCin, fts, ftsBig, groupOf, publicCompany, resolveName, type Hit } from "./register.ts";
import { nameScore } from "./similarity.ts";

/** Most telling first within a level. */
const CODE_ORDER: Flag["code"][] = [
  "born_after", "llp_early", "gstin_early", "cin_other", "cin_unknown", "cin_year", "group_restructure", "just_born", "not_found", "alias", "brand",
  "near_name", "cin_malformed", "namesake", "gstin_invalid", "gstin_holder", "gstin_state", "dates_order", "other_state", "status", "cluster", "start_future", "outside_register", "gstin", "other_employer", "cin_earlier", "no_cin", "no_start", "no_employer", "not_experience",
];

/** Days of slack before "start earlier than registration" is raised. */
export const GRACE_DAYS = 31;
/** The LLP Act 2008 came into force on 31 March 2009 (Act 6 of 2009). */
const LLP_ACT = "2009-03-31";

/** "Just born": a company younger than this at the start date (five years). */
export const JUST_BORN_DAYS = 1826;

function rupees(n: number): string {
  if (n >= 1e7) return `₹${(n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 1 })} crore`;
  if (n >= 1e5) return `₹${(n / 1e5).toLocaleString("en-IN", { maximumFractionDigits: 1 })} lakh`;
  return `₹${n.toLocaleString("en-IN")}`;
}

const LAW_CIN = "Companies Act 2013, s.12(3)(c): name, registered office and CIN on all business letters";
const LAW_LLPIN = "LLP Act 2008, s.21: name, registered office and LLPIN on official correspondence";
const LAW_CIN_FORMAT = "CIN format (MCA): characters 9–12 are the year of incorporation";

const STATUS_MEANING: [RegExp, string][] = [
  [/^strike off-awaiting/i, "struck off, awaiting publication in the Gazette"],
  [/^strike off/i, "removed from the register by the Registrar (Companies Act 2013 s.248); it no longer exists"],
  [/process of strik/i, "the Registrar has started removing it from the register"],
  [/^amalgamated/i, "merged into another company; its business continues there. The register gives no merger date: if the job ran after the merger, the letter should come from the company it merged into (the PF passbook shows which one paid)"],
  [/^converted to llp/i, "converted into an LLP; the company itself ended"],
  [/converted/i, "converted and dissolved"],
  [/under liquidation/i, "being wound up"],
  [/dissolved/i, "wound up and dissolved"],
  [/cirp/i, "in insolvency resolution under the Insolvency and Bankruptcy Code"],
  [/dormant/i, "registered as dormant (s.455): no significant business"],
  [/inactive|not available/i, "marked inactive for not filing returns with the Registrar"],
  [/vanished/i, "listed by the Registrar as vanished: not traceable at its address"],
];

/** Ends that say nothing about whether the company was real: it merged, converted, or went through insolvency. */
const BENIGN_END = /^amalgamated|converted|under liquidation|liquidated|dissolved|cirp/i;

export function statusMeaning(status: string): string {
  return STATUS_MEANING.find(([re]) => re.test(status))?.[1] ?? "not active";
}

function regRow(h: Company): string {
  return `MCA register row ${h.id}: ${h.name}, registered ${h.reg || "date not recorded"}, ${h.status}.`;
}
const regSource = (h: Company) => `${regRow(h)} ${SOURCE_LINE}`;

/**
 * A brand-sharing entity counts as a likely group company only when it is the same kind (company/LLP)
 * and either sits in the same state or has large capital (>= INR 10 crore paid up). Unrelated
 * small companies that happen to share a word (e.g. older "ZEPTO ..." shells) do not soften a red flag.
 */
export function isGroupPeer(match: Company, s: Company): boolean {
  if (s.kind !== match.kind) return false;
  // A tiny company that is long closed (HYUNDAI INDO STONE, struck off, ₹10,000) is a namesake, not a predecessor.
  const shell = s.status !== "Active" && (s.paid ?? 0) < 1e6;
  return (s.state === match.state && !shell) || (s.paid ?? 0) >= 1e8;
}

/** Entities that often continue an older body under a new registration: the register date is not the employer's birth. */
/** Entities whose name starts with the same rare first word (at most 6 on the whole register). */
/** True when a and b differ by one letter: one substitution, insertion, deletion or swap of neighbours. */
export function oneOff(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const d = [...a].map((c, i) => (c === b[i] ? -1 : i)).filter((i) => i >= 0);
    return d.length === 1 || (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

const firstWord = (s: string) => s.trim().replace(/^M\/?S\.?\s+|^THE\s+/i, "").split(/\s+/)[0] ?? s;

/** A large live company whose first word is one letter off the letter's ("Infosis" / INFOSYS). */
function lookalikeOf(employer: string): Hit | null {
  const [first = "", ...rest] = normName(employer).split(" ");
  if (first.length < 6 || GENERIC.has(first)) return null;
  const big = bigFirstIds();
  if (big.has(first)) return null;
  // A word that registered companies already start with ("Nirmala": a common name) is not a slip for another word.
  if (ftsBig([first], 0, 10).filter((r) => r.tokens[0] === first).length >= 3) return null;
  // The rest of the name must fit the big company too ("Infosis Technologies" / INFOSYS), so "Sharma Electronics" is not SHARDA CROPCHEM.
  const own = rest.filter((t) => !GENERIC.has(t) && !/^(PRIVATE|PVT|LIMITED|LTD|LLP|CO|COMPANY|CORPORATION)$/.test(t));
  for (const [w, id] of big) {
    // One letter off, or two for a long word ("Accenchure" for ACCENTURE), same first letter.
    if (!oneOff(first, w) && !(first.length >= 8 && w.length >= 8 && first[0] === w[0] && Math.abs(first.length - w.length) <= 2 && lev(first, w) <= 2)) continue;
    const h = byId(id);
    if (!h || !own.every((t) => h.tokens.includes(t))) continue;
    // "Wiprro Limited" is a copy of WIPRO LIMITED, not of the larger WIPRO ENTERPRISES: prefer the bare brand's entity.
    const bare = ftsBig([w], 0, 30).find((r) => r.tokens.length === 1 && r.tokens[0] === w && r.status === "Active" && (r.paid ?? 0) >= 5e8);
    return bare && own.every((t) => bare.tokens.includes(t)) ? bare : h;
  }
  return null;
}

/** An entity on the register that shares the letter's distinctive first word and already existed at the start date. */
function olderKin(employer: string, start?: string): Hit | null {
  const [first = "", ...rest] = normName(employer).split(" ");
  if (first.length < 5 || GENERIC.has(first) || NAMEWORDS.has(first)) return null;
  // Only "<brand> Technologies Limited"-style names: any other distinctive word must itself be on the register.
  // A slip in a generic word ("Technologis") still counts as that word.
  const genericish = (t: string) => GENERIC.has(t) || (t.length >= 6 && [...GENERIC].some((g) => g.length >= 6 && oneOff(t, g)));
  if (rest.some((t) => !genericish(t) && !/^(PRIVATE|PVT|LIMITED|LTD|LLP|CO|COMPANY|CORPORATION)$/.test(t))) return null;
  // A common first word (SUNSHINE: hundreds of unrelated firms) says nothing about a rename.
  const all = ftsBig([first], 0, 60).filter((r) => r.tokens[0] === first);
  // …unless one large live company is that word alone (WIPRO LIMITED for "Wipro Technologies Limited", a division's name).
  if (all.length >= 40) {
    const bare = all.find((r) => r.tokens.length === 1 && r.status === "Active" && (r.paid ?? 0) >= 1e9 && !!r.reg && (!start || r.reg <= start));
    return bare ?? null;
  }
  const rows = all.filter((r) => !!r.reg && (!start || r.reg <= start));
  return rows.sort((a, b) => (b.paid ?? 0) - (a.paid ?? 0))[0] ?? null;
}

function familyOf(employer: string): Hit[] {
  const first = normName(employer).split(" ")[0] ?? "";
  if (first.length < 6 || NAMEWORDS.has(first)) return [];
  const rows = fts([first], 7).filter((r) => r.tokens[0] === first);
  if (rows.length > 6) return [];
  // Only a real group counts: at least two entities with paid-up capital of ₹1 crore or more, in one state.
  const big = rows.filter((r) => (r.paid ?? 0) >= 1e7);
  return big.length >= 2 && new Set(big.map((r) => r.state)).size === 1 ? big : [];
}

function conversionNote(m: Hit, by: CheckResult["matchedBy"], written?: string, same: Hit[] = []): string | null {
  const own = m.kind === 0 ? m.id.slice(12, 15) : "";
  if (own === "GOI" || own === "SGC")
    return "It is a government company: many were formed from an older statutory body or department (ONGC in 1993, BSNL in 2000) — ask for the earlier body's records.";
  if (m.kind === 1 && by !== "brand") {
    // A letter that says "Private Limited" was not written by a partnership firm. A company that became an LLP stays on
    // the register under its old name with the status "Converted to LLP": without one, the excuse does not apply.
    if (written && /\b(PRIVATE|PVT|LIMITED|LTD)\b/i.test(written) && !/\bLLP\b/i.test(written)) {
      const conv = same.find((h) => h.kind === 0 && /convert/i.test(h.status ?? ""));
      return conv
        ? `The register's ${conv.name} (${conv.id}, registered ${fmtDate(conv.reg) || "date not recorded"}) shows "${conv.status}": the company became this LLP, so the employer may be older — ask for the company's CIN.`
        : null;
    }
    return "Partnership firms could convert into LLPs from 2009 (LLP Act 2008, s.55), so the firm may be older — ask for its firm registration.";
  }
  return null;
}

const HONORIFIC = new Set(["SRI", "SHRI", "SHREE", "SREE", "SHRE", "SRIMATI", "SMT", "NEW", "THE", "M/S", "MS", "MAA", "OM", "JAI", "JAY"]);

/** Words too common to tie a letter's name to a register name. */
/** Common personal and family names: a first word like KUMAR or SHARMA says nothing about a group or an old name. */
const NAMEWORDS = new Set(["KUMAR", "SHARMA", "SINGH", "GUPTA", "AGARWAL", "AGGARWAL", "PATEL", "SHAH", "JAIN", "REDDY", "RAO", "VERMA", "MEHTA", "JOSHI", "IYER", "NAIR", "PILLAI", "KHAN", "BANSAL", "GOYAL", "MISHRA", "PANDEY", "YADAV", "CHOUDHARY", "MALHOTRA", "KAPOOR", "SETHI", "SRI", "SHREE", "SHRI", "SAI", "GANESH", "LAKSHMI", "LAXMI", "KRISHNA", "DURGA", "HANUMAN", "MAHALAXMI", "VINAYAKA", "MURUGAN", "SRINIVASA", "VENKATESWARA", "RAJ", "RAM", "SHIVA", "OM", "JAI", "MAA", "NEW", "ROYAL"]);
const GENERIC = new Set(["INDIA", "SERVICES", "SERVICE", "SOLUTIONS", "SOLUTION", "TECHNOLOGIES", "TECHNOLOGY", "GLOBAL",
  "INTERNATIONAL", "CONSULTANCY", "CONSULTANTS", "CONSULTING", "ENTERPRISES", "INDUSTRIES", "GROUP", "AND", "OF", "SYSTEMS",
  "INFOTECH", "SOFTWARE", "INFO", "TECH", "PRODUCTS", "TRADING", "VENTURES"]);

/**
 * A large live company that carries the letter's distinctive words. Big employers get renamed (BAJAJ GENERAL INSURANCE
 * LIMITED was Bajaj Allianz) and the export lists current names only, so a letter naming one is not proof of a fake.
 */
export function bigKin(employer: string): Hit | null {
  // "Sri", "Shree", "New" open thousands of unrelated names: the distinctive words start after them.
  const toks = normName(employer).split(" ").filter(Boolean);
  while (toks.length > 1 && HONORIFIC.has(toks[0]!)) toks.shift();
  const first = toks[0];
  if (!first || first.length < 3 || GENERIC.has(first)) return null;
  const rest = toks.slice(1).filter((t) => !GENERIC.has(t));
  const pool = new Map<number, Hit>();
  const add = (hs: Hit[]) => hs.forEach((h) => pool.set(h.rid, h));
  for (const t of rest.slice(0, 4)) add(ftsBig([first, t], 1e8));
  if (toks.length === 1) add(ftsBig([first], 1e8));
  const shared = (h: Hit) => rest.filter((t) => h.tokens.includes(t)).length;
  const ok = [...pool.values()].filter((h) =>
    h.status === "Active" && h.tokens.includes(first) &&
    (rest.length ? shared(h) >= 1 && (h.paid ?? 0) >= 1e8 : toks.length === 1 && h.tokens.length <= 2 && (h.paid ?? 0) >= 1e8),
  );
  ok.sort((a, b) => shared(b) - shared(a) || (b.paid ?? 0) - (a.paid ?? 0));
  return ok[0] ?? null;
}

/** Edit distance between two strings (short company names only). */
function lev(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** The letter's name is a misspelling ("Servises", "Limted") or a cut-short form ("Hinduja Glo") of the registered name. */
export function misspelt(written: string, reg: string): boolean {
  const all = (s: string) => normName(s).split(" ").filter((t) => t && t !== "P");
  const core = (s: string) => all(s).filter((t) => !/^(PRIVATE|PVT|LIMITED|LTD|LLP)$/.test(t));
  // A misspelt legal form ("Limted", "Pvt Limitd") survives normName, which drops only the right spellings.
  const legalSlip = (t: string) => t.length >= 5 && ["LIMITED", "PRIVATE"].some((w) => lev(t, w) <= 2);
  const [a0, b] = [core(written), core(reg)];
  const a = a0.filter((t) => !legalSlip(t));
  if (a.length < a0.length && a.join("") === b.join("")) return true;
  if (a.join("") === b.join("")) return false;
  if (lev(all(written).join(""), all(reg).join("")) <= 2 || lev(a.join(""), b.join("")) <= 2) return true;
  const i = a.length - 1;
  return i >= 1 && a.slice(0, i).every((t, k) => b[k] === t) && !!b[i] && b[i] !== a[i] && b[i]!.startsWith(a[i]!);
}

export const verdictOf = (flags: Flag[]): Verdict =>
  flags.some((f) => f.level === "red") ? "verify" : flags.some((f) => f.level === "amber") ? "check" : "clear";

function sameEntityName(a: string, b: Hit): boolean {
  const toks = normName(a).split(" ").filter(Boolean);
  return nameScore(toks, nsq(a), b.tokens, b.nsq) >= ACCEPT;
}

/** Apply quick-form fields on top of what was read from the text. */
export function mergeFields(ex: Extracted, f: LetterInput["fields"]): Extracted {
  if (!f) return ex;
  const out = { ...ex };
  if (f.employer?.trim()) out.employer = f.employer.trim();
  if (f.cin?.trim()) {
    out.cin = f.cin.trim().toUpperCase();
    out.cinKind = /^[A-Z]{3}-\d{4}$/.test(out.cin) ? "LLPIN" : "CIN";
  }
  const s = f.start ? parseDate(f.start) : null;
  if (s) out.start = s;
  const e = f.end ? parseDate(f.end) : null;
  if (e) out.end = e;
  if (f.employer || f.start) out.via = ex.spans.length ? ex.via : "form";
  return out;
}

const PLAIN = new Set(["PRIVATE", "PVT", "LIMITED", "LTD", "LLP", "INDIA", "THE", "AND", "OF", "COMPANY", "CO", "SERVICES", "SOLUTIONS", "TECHNOLOGIES", "TECHNOLOGY", "GLOBAL", "INDUSTRIES", "ENTERPRISES", "P"]);
/** The letter's name and a register row share a distinctive word (IDEA in "Idea Cellular" and VODAFONE IDEA). */
function sharesWord(name: string, h: Hit): boolean {
  const mine = normName(name).split(" ").filter((t) => t.length >= 3 && !PLAIN.has(t));
  return mine.some((t) => h.tokens.includes(t));
}

/** Run every register check on extracted letter fields. Deterministic, no I/O beyond the read-only register. */
export function checkExtracted(id: string, ex: Extracted): CheckResult {
  const t0 = performance.now();
  // "M/s Tread Stone Ltd." — M/s (Messrs) is a courtesy prefix, not part of the registered name.
  if (ex.employer && /^\s*(M\/s\.?|Messrs\.?)\s+\S/i.test(ex.employer)) ex = { ...ex, employer: ex.employer.replace(/^\s*(M\/s\.?|Messrs\.?)\s+/i, "") };
  const flags: Flag[] = [];
  const start = ex.start;
  // The letter's legal form picks the kind of entity: a company name never matches an LLP, nor the reverse.
  const wantLlp = ex.cinKind === "LLPIN" || (ex.employer && /\bLLP\b/i.test(ex.employer))
    ? true
    : ex.employer && /\b(PRIVATE\s+LIMITED|PVT\.?\s*LTD|LIMITED|LTD)\b\.?/i.test(ex.employer) ? false : undefined;

  // 3. CIN decode
  const cinInfo = ex.cin && ex.cinKind === "CIN" ? decodeCin(ex.cin) : null;

  // 4. CIN on the register
  const cinNow = ex.cin ? byId(ex.cin) : null;
  // A CIN printed before the company went public or listed: same registration, new letter and type code.
  const cinHit = cinNow ?? (ex.cin && ex.cinKind === "CIN" ? byOldCin(ex.cin) : null);
  const cinEarlier = !cinNow && !!cinHit;

  // 5. Resolve the employer name
  let match: Hit | null = null;
  let sameName: Hit[] = [];
  let candidates: Hit[] = [];
  let matchedBy: CheckResult["matchedBy"] = null;
  if (ex.employer) {
    // "Roppen Transportation Services Pvt Ltd (Rapido)": a brand in brackets after the legal suffix is not part of the name.
    const legalName = ex.employer.replace(/(\b(?:LIMITED|LTD|LLP)\.?)\s*\([^)]*\)\s*$/i, "$1");
    const r = resolveName(legalName, start?.latest, wantLlp);
    // A statutory bank or government body is not a company: a brand-word or fuzzy hit ("IDBI" in IDBI CAPITAL
    // MARKETS) would be some other entity. Only an exact register name is kept (THE BANK OF BARODA LIMITED, 1911).
    const notCo = !ex.alias && !!outsideRegister(ex.employer) && r.via !== "exact";
    match = notCo ? null : r.match;
    matchedBy = match ? (ex.alias ? "alias" : r.via ?? null) : null;
    // "Balaji Traders" with no legal form: a trade name many proprietorships share. A company that merely starts with
    // it (BALAJI TRADERS AND PACKERS PRIVATE LIMITED) is not a guess worth showing.
    if (matchedBy === "brand" && !ex.alias && !ex.firm && /^\s*[A-Za-z.]+(?:\s+[A-Za-z.]+){0,2}\s+(ENTERPRISES?|TRADERS|TRADING(\s+CO(MPANY)?)?|AGENC(Y|IES)|ASSOCIATES|INDUSTRIES|STORES?|&\s*(CO|SONS)\.?|BROTHERS|CONSULTANTS|CONSULTANCY|MANPOWER(\s+SERVICES)?|SERVICES|SWEETS|BAKERY|BAKERS|RESTAURANT|HOTEL|MOTORS|ELECTRICALS|ELECTRONICS|TEXTILES|JEWELLERS|MEDICALS?|PHARMACY|GARMENTS|FOODS|TRAVELS|TRANSPORT)\s*$/i.test(ex.employer) && !/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.employer)) {
      match = null; matchedBy = null;
    }
    sameName = r.sameName;
    candidates = r.candidates;
  }
  let cinCompany: Hit | null = null;
  let cinRenamed: { asWritten: string; row: Hit } | null = null;
  if (cinHit) {
    if (!ex.employer || sameEntityName(ex.employer, cinHit) || (match && match.rid === cinHit.rid)) {
      match = { ...cinHit, score: match?.rid === cinHit.rid ? match.score : ex.employer ? 1 : undefined };
      matchedBy = "cin";
      candidates = [];
    } else if (ex.employer && !(match && matchedBy === "exact") && sharesWord(ex.employer, cinHit)) {
      // "Idea Cellular Limited" with CIN L32100GJ1996PLC030976: the name is not on today's register, and the CIN's
      // company (VODAFONE IDEA LIMITED) shares a distinctive word. A renamed company keeps its CIN, so this is the
      // same company under a former name: the CIN's row is the employer.
      cinRenamed = { asWritten: ex.employer, row: cinHit };
      match = { ...cinHit, score: 1 };
      matchedBy = "cin";
      sameName = [];
      candidates = [];
    } else {
      cinCompany = cinHit;
    }
  }
  if (cinRenamed) {
    flags.push({
      level: "amber",
      code: "alias",
      text: `The CIN on the letter is ${cinRenamed.row.name}'s (registered ${fmtDate(cinRenamed.row.reg) || "date not recorded"}). "${cinRenamed.asWritten}" is not on today's register; a renamed company keeps its CIN, so it is probably ${cinRenamed.row.name}'s former name. Its name history is on the MCA site (View Company Master Data).`,
      source: `${regRow(cinRenamed.row)} ${SOURCE_LINE}`,
    });
  }

  // An offer or appointment letter promises a job; it does not vouch for one that happened.
  if (ex.offer) {
    flags.push({ level: "amber", code: "not_experience", text: "This reads as an offer or appointment letter, not an experience or relieving letter: it shows a job was offered, not that it was done. Ask for the relieving letter or the UAN service history.", source: "Letter text" });
  }
  if (!ex.employer && !cinHit) {
    flags.push({
      level: "amber",
      code: "no_employer",
      text: start ? "No employer name found on the letter. Type the employer and joining date in Quick check, or paste the letter with its letterhead and sign-off." : "This does not read as an employment letter: no employer name and no date found. Check the file.",
      source: "Letter text",
    });
  }

  // GSTIN: its check character and the PAN inside it can be read without any lookup.
  if (ex.gstin) {
    const g = decodeGstin(ex.gstin);
    const SRC_G = "GSTIN format (CGST Rules 2017, rule 10): state code, the holder's PAN, entity number, Z, check character.";
    const form = ex.employer ?? "";
    const wantHolder = /\bLLP\b/i.test(form) ? "F" : /\b(PRIVATE|PVT|LIMITED|LTD)\b/i.test(form) ? "C" : ex.firm === "proprietorship" ? "P" : null;
    // A non-individual's PAN carries the first letter of its name as its 5th character ("The" and "M/s" are not part of it).
    const initial = (s: string) => normName(s).split(" ").filter((t) => t && !["THE", "M", "S", "MS"].includes(t))[0]?.[0];
    const names = [form, match?.name ?? ""].filter(Boolean);
    const initialOk = g.holderCode === "P" || g.holderCode === "H" || !names.length || names.some((n) => initial(n) === g.pan[4]);
    // GST numbers did not exist before GST: enrolment for provisional GSTINs opened on 8 November 2016, and GST began on
    // 1 July 2017. A letter dated earlier that prints one was written later than it says.
    if (ex.issued && ex.issued.latest < "2017-07-01") {
      const before = ex.issued.latest < "2016-11-08";
      flags.push({
        level: before ? "red" : "amber",
        code: "gstin_early",
        text: before
          ? `The letter is dated ${fmtDate(ex.issued)} but prints a GSTIN, and GST numbers were first issued in November 2016. The letter was written later than its date: ask for the original issued at the time.`
          : `The letter is dated ${fmtDate(ex.issued)}, before GST began on 1 July 2017, but prints a GSTIN. Only provisional numbers existed then: ask when the letter was written.`,
        source: "GSTN enrolment of existing taxpayers opened 8 Nov 2016 (CBIC migration FAQ, https://cbic-gst.gov.in/hindi/faq-migration-gst.html); GST in force from 1 Jul 2017.",
      });
    }
    if (!g.valid) {
      flags.push({
        level: "amber",
        code: "gstin_invalid",
        text: `The GSTIN on the letter, ${g.gstin}, is not a valid number: ${g.state ? `for its first 14 characters the last one should be ${g.expected}` : `${g.gstin.slice(0, 2)} is not a state code`}. Made-up GST numbers usually fail this check; so does a misread or mistyped character. Check the original.`,
        source: SRC_G,
      });
    } else if ((wantHolder && g.holderCode !== wantHolder) || !initialOk) {
      flags.push({
        level: "amber",
        code: "gstin_holder",
        text: wantHolder && g.holderCode !== wantHolder
          ? `The GSTIN ${g.gstin} belongs to ${g.holder ?? "another kind of holder"} (PAN ${g.pan}), but the letter names ${form}. Ask whose GST registration this is.`
          : `The PAN inside the GSTIN ${g.gstin} (${g.pan}) is of ${g.holder ?? "a holder"} whose name starts with "${g.pan[4]}", not ${form || match?.name}. Ask whose GST registration this is.`,
        source: SRC_G,
      });
    } else if (ex.place && g.state && !g.state.startsWith(ex.place) && !(ex.place === "Andhra Pradesh" && g.state.startsWith("Telangana"))) {
      flags.push({
        level: "amber",
        code: "gstin_state",
        text: `The GSTIN ${g.gstin} is registered in ${g.state}, but the letter's address is in ${ex.place}. A business holds one GSTIN per state and prints the one of the office it writes from: ask which office issued the letter.`,
        source: `${SRC_G} Search: https://services.gst.gov.in/services/searchtp`,
      });
    } else {
      flags.push({
        level: "green",
        code: "gstin",
        text: `GSTIN ${g.gstin} is well formed: ${g.holder ?? "holder type unknown"}, registered in ${g.state}. The GST portal's free taxpayer search shows whether it is active and whose it is.`,
        source: `${SRC_G} Search: https://services.gst.gov.in/services/searchtp`,
      });
    }
  }

  // "Bundl Technologies … (Swiggy)": a name that is the matched company's own (its brand) is not another employer.
  const otherNames = (ex.others ?? []).filter((o) => !(match && match.tokens.includes(normName(o).split(" ")[0] ?? "")));
  if (otherNames.length) {
    flags.push({
      level: "amber",
      code: "other_employer",
      text: `The text also names ${otherNames.join(", ")}. Only ${ex.employer} was checked: paste the part about the other job as its own letter.`,
      source: "Letter text",
    });
  }
  if (start && ex.end && ex.end.latest < start.iso) {
    flags.push({ level: "amber", code: "dates_order", text: `The end date ${fmtDate(ex.end)} is before the start date ${fmtDate(start)}. A typing slip or an edited letter: check both dates with the employer.`, source: "Letter text" });
  }
  if (start && start.iso > new Date().toISOString().slice(0, 10)) {
    flags.push({ level: "red", code: "start_future", text: `The start date ${fmtDate(start)} is in the future: no letter can vouch for a job that has not begun. An edited or made-up letter, or a typing slip.`, source: "Letter text" });
  } else if (ex.end && ex.end.iso > new Date().toISOString().slice(0, 10)) {
    // An experience or relieving letter describes a job that has ended; one dated to end later is a slip or an edited letter.
    flags.push({ level: "amber", code: "start_future", text: `The end date ${fmtDate(ex.end)} is in the future: an experience letter cannot vouch for months not yet worked. A typing slip or an edited letter: check the dates with the employer.`, source: "Letter text" });
  }

  // 2. CIN present?
  const isLlp = ex.cinKind === "LLPIN" || (match?.kind === 1 && matchedBy !== "brand") || (!!ex.employer && /\bLLP\b/i.test(ex.employer));
  // A typed-in employer has no letter to read a CIN from; only a letter that was read can be missing one.
  if (!ex.cin) {
    // Most real experience letters omit it, so on its own it is a note, not a flag.
    // A proprietorship or partnership firm has no CIN or LLPIN to print.
    if (ex.cinBad) flags.push({
      level: "amber",
      code: "cin_malformed",
      text: `The letter prints "${ex.cinBad}" as its CIN, but that is not a CIN: a real one has 21 characters (L or U, a five-digit industry code, the state, the year, the company type and a six-digit number). A typing slip or a made-up number: ask for the CIN and look it up on the MCA site.`,
      source: `${LAW_CIN_FORMAT}.`,
    });
    else if (ex.via !== "form" && !ex.firm && (ex.employer || cinHit)) flags.push(
      isLlp
        ? { level: "green", code: "no_cin", text: "No LLPIN on the letter (LLP Act 2008 s.21 requires it on official correspondence). Ask for it if anything else looks off.", source: LAW_LLPIN }
        : { level: "green", code: "no_cin", text: "No CIN on the letter (Companies Act 2013 s.12(3)(c) requires it on business letters). Ask for it if anything else looks off.", source: LAW_CIN },
    );
  } else if (!cinHit) {
    flags.push({
      level: "red",
      code: "cin_unknown",
      text: `${ex.cinKind ?? "CIN"} ${ex.cin} is not on the register.`,
      source: `No row with this ${ex.cinKind ?? "CIN"} among 3,884,608 entities. ${SOURCE_LINE}`,
    });
  } else if (cinCompany) {
    flags.push({
      level: "red",
      code: "cin_other",
      text: `The ${ex.cinKind ?? "CIN"} on the letter belongs to ${cinCompany.name}, not ${ex.employer}.`,
      source: `${regSource(cinCompany)} A renamed company keeps its registration number: check its name history on the MCA site.`,
    });
  }
  if (cinEarlier && cinHit && !cinCompany) {
    flags.push({
      level: "green",
      code: "cin_earlier",
      text: `The CIN on the letter, ${ex.cin}, is ${cinHit.name}'s earlier CIN; today it is ${cinHit.id}. The registration number, state and year are the same: the first letter and the type code change when a private company becomes public or lists.`,
      source: `${regSource(cinHit)} ${LAW_CIN_FORMAT}.`,
    });
  }

  // Group companies (used by the restructure guard)
  const group = match ? groupOf(match) : { brand: "", siblings: [] as Hit[] };
  const others = [...group.siblings, ...sameName.filter((h) => h.rid !== match?.rid && !group.siblings.some((s) => s.rid === h.rid))];
  // A group is named by what the candidate wrote: when a language model mapped a trade name ("Jupiter") to a legal
  // entity ("AMICA FINANCIAL ..."), older companies sharing the legal name's first word are not its group.
  const groupApplies = !(matchedBy === "alias" && ex.alias && group.brand && !normName(ex.alias.asWritten).includes(group.brand));
  const olderSibling =
    start && match && groupApplies
      ? others
          .filter((s) => s.reg && s.reg <= start.latest && isGroupPeer(match!, s))
          .sort((a, b) => a.reg.localeCompare(b.reg))[0]
      : undefined;

  const guardText = (s: Hit) =>
    `${match?.name} was incorporated ${fmtDate(match?.reg ?? "")}, after the start date, but ${s.name}, a group company sharing its first word, existed since ${fmtDate(s.reg)}. The employer may have restructured, or the letter may name a company that did not exist yet: ask which entity issued payroll, and its CIN.`;

  // 3b. CIN year after the start year
  if (cinInfo && start) {
    const startYear = Number(start.latest.slice(0, 4));
    if (cinInfo.year > startYear) {
      const guarded = cinHit && match?.rid === cinHit.rid && olderSibling;
      flags.push({
        level: guarded ? "amber" : "red",
        code: "cin_year",
        text: `The CIN on the letter encodes incorporation in ${cinInfo.year}, after the start date ${fmtDate(start)}.`,
        source: `${LAW_CIN_FORMAT} (${ex.cin}).`,
      });
    }
  }

  // 5b. Not on the register
  const kin = ex.employer && !match ? familyOf(ex.employer) : [];
  const look = ex.employer && !match && !ex.firm ? lookalikeOf(ex.employer) : null;
  if (look) {
    flags.push({
      level: "amber",
      code: "near_name",
      text: `"${ex.employer}" is not on the register, but its first word "${firstWord(ex.employer ?? "")}" is one letter off ${look.name}, a large registered company. It may be a scan or typing slip, or a lookalike name, a known trick: ask for the CIN and check it is this company.`,
      source: `${regRow(look)} ${SOURCE_LINE}`,
    });
  }
  const legalForm = !!ex.employer && /\b(PRIVATE\s+LIMITED|PVT\.?\s*LTD|LIMITED|LTD|LLP)\b\.?/i.test(ex.employer);
  const older = ex.employer && !match && legalForm && !look ? olderKin(ex.employer, start?.latest) : null;
  // The letter's first word is a large company's own first word ("Sodexo Food Solutions", "Infosys Technolgies"): point
  // at that company, which existed by the start date, rather than at small namesakes.
  const bigRow = (() => {
    if (!ex.employer || match || !legalForm || look) return null;
    const w = normName(ex.employer).split(" ")[0] ?? "";
    const id = w.length >= 4 && !GENERIC.has(w) && !NAMEWORDS.has(w) ? bigFirstIds().get(w) : undefined;
    const h = id ? byId(id) : null;
    // Only a distinctive word: SUNSHINE or PRIME open hundreds of unrelated names.
    if (h && ftsBig([w], 0, 60).filter((r) => r.tokens[0] === w).length >= 40) return null;
    return h && h.status === "Active" && h.reg && (!start || h.reg <= start.latest) ? h : null;
  })();
  const outside = ex.employer && !match ? outsideRegister(ex.employer) : null;
  if (outside) {
    // Amber, not green: the register cannot vouch for it, so a forged letter in a statutory body's name must not land in "No conflict".
    flags.push({ level: "amber", code: "outside_register", text: outsideText[outside], source: `Letter text. ${SOURCE_LINE}` });
  } else if (ex.employer && match && ex.latinFrom && !flags.some((f) => f.code === "alias")) {
    flags.push({
      level: "green",
      code: "alias",
      text: `The letter writes the employer in an Indian script ("${ex.latinFrom}"); it was spelled in English letters and found on the register as ${match.name.replace(/\.$/, "")}. Check the spelling matches if anything else looks off.`,
      source: `${regRow(match)} ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match && ex.latinFrom) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: `The letter writes the employer in an Indian script ("${ex.latinFrom}"). Spelled in English letters as ${ex.employer}, it is not on the register, but the register's spelling may differ: ask for the CIN.`,
      source: candidates.length
        ? `Closest register names: ${candidates.map((c) => `${c.name} (${c.id})`).join("; ")}. ${SOURCE_LINE}`
        : `No similar name among 3,884,608 entities. ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match && ex.firm) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: `The letter is from a ${ex.firm} firm, and those are not on the company register. Check the firm's GST or Shops and Establishments registration instead.`,
      source: `Letter text. ${SOURCE_LINE}`,
    });
  } else if (bigRow) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: `No company of this exact name is on the register, but ${bigRow.name} (registered ${fmtDate(bigRow.reg) || "date not recorded"}), a large company with the same first word, existed by the start date. The letter may give a group company's or an old name, or misspell it: ask for the CIN, which stays the same after a rename.`,
      source: `${regRow(bigRow)} ${SOURCE_LINE}`,
    });
  } else if (kin.length >= 2) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: `No entity of this exact name is on the register, but ${kin.length} registered entities start with the rare word "${kin[0].tokens[0]}" — it may be a group company missing from the export or renamed. Ask for the CIN.`,
      source: `Register names: ${kin.slice(0, 4).map((c) => `${c.name} (${c.id}, ${c.reg || "no date"})`).join("; ")}. ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match && /\b(PRIVATE\s+LIMITED|PVT\.?\s*LTD|LIMITED|LTD|LLP)\b\.?/i.test(ex.employer) && bigKin(ex.employer)) {
    const k = bigKin(ex.employer)!;
    flags.push({
      level: "amber",
      code: "not_found",
      text: `No company of this exact name is on the register, but ${k.name} (registered ${fmtDate(k.reg) || "date not recorded"}) shares its main words. Large employers are often renamed and the register shows current names only: ask for the CIN, which stays the same after a rename.`,
      source: `${regRow(k)} ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match && older) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: `No company of this exact name is on the register, but ${older.name} (registered ${fmtDate(older.reg) || "date not recorded"}) shares its first word and existed by the start date. Companies that merged into another or were renamed leave the register under their old name: ask for the CIN.`,
      source: `${regRow(older)} ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match && !look && /\b(PRIVATE\s+LIMITED|PVT\.?\s*LTD|LIMITED|LTD|LLP)\b\.?/i.test(ex.employer)) {
    flags.push({
      level: "red",
      code: "not_found",
      text: candidates[0] && candidates[0].nsq === nsq(ex.employer) && (candidates[0].kind === 1) !== !!wantLlp
        ? `Calls itself a ${wantLlp ? "registered LLP" : "registered company"}, but none of this name is on the register. ${candidates[0].name} (${candidates[0].kind === 1 ? "an LLP" : "a company"}, registered ${fmtDate(candidates[0].reg) || "date not recorded"}) only shares the name.`
        : "Calls itself a registered company or LLP, but no such name is on the register.",
      source: candidates.length
        ? `Closest register names: ${candidates.map((c) => `${c.name} (${c.id})`).join("; ")}. ${SOURCE_LINE}`
        : `No similar name among 3,884,608 entities. ${SOURCE_LINE}`,
    });
  } else if (ex.employer && !match) {
    flags.push({
      level: "amber",
      code: "not_found",
      text: "No company or LLP of this name is on the register today. The register lists current names only, so a renamed company may not match under its old name: ask for the CIN, which stays the same after a rename. Proprietorships and partnership firms are not on it either; check their GST registration.",
      source: candidates.length
        ? `Closest register names: ${candidates.map((c) => `${c.name} (${c.id})`).join("; ")}. ${SOURCE_LINE}`
        : `No similar name among 3,884,608 entities. ${SOURCE_LINE}`,
    });
  }

  // An LLP could not exist in India before the LLP Act 2008 came into force on 31 March 2009.
  const llpForm = ex.cinKind === "LLPIN" || (!!ex.employer && /\bLLP\b/i.test(ex.employer));
  if (llpForm && start && start.latest < LLP_ACT && (!match || !match.reg || match.reg > start.latest)) {
    const before = !ex.end || ex.end.latest < LLP_ACT;
    flags.push({
      level: before ? "red" : "amber",
      code: "llp_early",
      text: before
        ? `The letter calls the employer an LLP, but LLPs could only be formed in India from 31 March 2009, when the LLP Act 2008 came into force. This job ran from ${fmtDate(start)}${ex.end ? ` to ${fmtDate(ex.end)}` : ""}, before any LLP existed.`
        : `The letter calls the employer an LLP, but this job started ${fmtDate(start)}, before LLPs could be formed in India (31 March 2009, LLP Act 2008). A firm that became an LLP later may use its new name: ask for the firm's registration from before 2009.`,
      source: "LLP Act 2008 (Act 6 of 2009), in force from 31 March 2009 (indiacode.nic.in).",
    });
  }

  if (match && matchedBy === "alias" && ex.alias && nsq(ex.alias.asWritten) !== match.nsq) {
    // A letter that spells out a legal name the register does not carry is worth a question; a trade name is not.
    const legal = /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.alias.asWritten);
    const cur = ex.alias.curated;
    const when = fmtDate(match.reg) || "date not recorded";
    // "Tata Consultancy Servises", "Wipro Limted", "Hinduja Glo": the model reads past a misspelt or cut-short name,
    // but a real employer's letterhead spells its own name right.
    if (!cur && !ex.alias.reused && misspelt(ex.alias.asWritten, match.name)) {
      flags.push({
        level: "amber",
        code: "near_name",
        text: `"${ex.alias.asWritten}" is not how the register spells ${match.name} (registered ${when}). A misspelt or cut-short name of a real firm is a known trick: ask for the CIN and check it is this company.`,
        source: `Registered name suggested by a language model (${ex.alias.suggested.join("; ")}) and confirmed on the register. ${regRow(match)} ${SOURCE_LINE}`,
      });
    } else flags.push({
      level: cur ? (cur.kind === "brand" && legal ? "amber" : "green") : "green",
      code: "alias",
      text: cur
        ? cur.kind === "merged"
          ? `"${ex.alias.asWritten}": ${cur.source}. Its business is now part of ${match.name}, registered ${when}; the old company has left the register. Ask for the old company's CIN if anything else looks off.`
          : cur.kind === "renamed"
          ? /^(renamed|the company|Zomato's|Infosys's|IBM)/i.test(cur.source) || /^renamed/i.test(cur.source)
            ? `"${ex.alias.asWritten}" was ${cur.source}. The register lists it as ${match.name}, registered ${when}.`
            : `"${ex.alias.asWritten}": ${cur.source}. The register lists it as ${match.name}, registered ${when}.`
          : legal
          ? `No company is called "${ex.alias.asWritten}". ${cur.source}: ${match.name}, registered ${when}. Ask for the CIN.`
          : `"${ex.alias.asWritten}" is a brand of ${match.name}, registered ${when} (${cur.source}).`
        : ex.alias.reused
        ? `The register's ${ex.alias.reused.name} (${ex.alias.reused.id}) was incorporated ${fmtDate(ex.alias.reused.reg)}, after the start date. A stored language-model answer says "${ex.alias.asWritten}" was the former name of ${match.name}, registered ${fmtDate(match.reg) || "date not recorded"}: a name freed by a rename can be taken by a new company. Ask for the CIN to see which one it was.`
        : legal
        ? `No company called "${ex.alias.asWritten}" is on the register today. A stored language-model answer (no letter text is sent to a model for it) reads it as ${match.name} (a former name, a trade name or a misspelling); it could also be another company of the same name: ask for the CIN.`
        : `"${ex.alias.asWritten}" is a trade or former name of ${match.name}, registered ${fmtDate(match.reg) || "date not recorded"}.`,
      source: cur
        ? `${cur.url}. ${regRow(match)} ${SOURCE_LINE}`
        : `Registered name suggested by a language model (${ex.alias.suggested.join("; ")}) and confirmed on the register. ${regRow(match)} ${SOURCE_LINE}`,
    });
  }

  // A lookalike of a real firm's name ("Sunrise Global Solutions" vs SUNRISE GLOBAL SOLUTION) is how some fake employers pass a search.
  const toks = (s: string) => normName(s).split(" ").filter((t) => t && t !== "P"); // "(P) Ltd" is Private Limited
  const tight = (s: string) => toks(s).join("");
  const loose = (s: string) => toks(s).map((t) => t.replace(/(IES|S)$/, "")).join("");
  if (match && matchedBy === "fuzzy" && ex.employer && tight(ex.employer) !== tight(match.name)) {
    // A plural slip ("Accountant"/ACCOUNTANTS) on an established firm is a typo; on a tiny company it is the lookalike trick.
    const slip = loose(ex.employer) === loose(match.name);
    const small = match.kind === 0 && (match.paid ?? 0) < 1e7;
    flags.push({
      // A note, not a flag: court records and real letters misspell registered names all the time (HBL GLOBEL for
      // HBL GLOBAL); the dates are still checked against the registered company.
      level: "green",
      code: "near_name",
      text: slip && !small
        ? `Spelled slightly differently from the registered name ${match.name}.`
        : `The register has "${match.name}", not exactly "${ex.employer}". Lookalike names of real firms are a known trick: ask for the CIN and check it is this company.`,
      source: `${regRow(match)} ${SOURCE_LINE}`,
    });
  }

  const tier = (h: Hit) => (h.status === "Active" && !!start && !!h.reg && h.reg <= start.latest ? (/^L/.test(h.id) ? 2 : (h.paid ?? 0) >= 1e8 ? 1 : 0) : 0);
  const bigBrand = !!match && matchedBy === "brand" && tier(match) > 0 && !sameName.some((h) => h.rid !== match.rid && tier(h) >= tier(match));
  if (match && bigBrand) {
    flags.push({
      level: "green",
      code: "brand",
      text: `"${ex.employer}" is a brand, not a registered name. Of the ${sameName.length} registered entities that start with it, ${match.name} is the only live ${/^L/.test(match.id) ? "listed company" : "company with ₹10 crore or more paid up"} that existed by the start date (registered ${fmtDate(match.reg)}). If the letter came from a group company, its CIN will show it.`,
      source: `${regRow(match)} ${SOURCE_LINE}`,
    });
  } else if (match && matchedBy === "brand" && !ex.firm) {
    const fits = start && match.reg && match.reg <= start.latest;
    flags.push({
      level: "amber",
      code: "brand",
      text: `${/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.employer ?? "") ? `No company of exactly the name "${ex.employer}" is on the register.` : `"${ex.employer}" is a brand, not a registered name.`} ${sameName.length === 1 ? "One registered entity starts with it:" : `${sameName.length} registered entities start with it. The oldest${fits ? " that existed by the start date" : ""} is`} ${match.name} (${[match.cls, match.state, match.status && match.status !== "Active" ? match.status : ""].filter(Boolean).join(", ")}); it may be an unrelated business — ask which entity ran payroll.`,
      source: `${regRow(match)} ${SOURCE_LINE}`,
    });
  }

  // "Bluechip … Ltd" on the letter, BLUECHIP … PRIVATE LIMITED on the register: letters often drop "Private", but say so.
  if (match && ex.employer && /\b(LIMITED|LTD)\b/i.test(ex.employer) && !/\b(PRIVATE|PVT|P)\b\.?/i.test(ex.employer) && /\bPRIVATE\b/.test(match.name) && (matchedBy === "exact" || matchedBy === "fuzzy")) {
    flags.push({ level: "green", code: "near_name", text: `The letter calls the employer a public "Limited" company; the register's ${match.name} is a private one. Letters often drop "Private": if anything else looks off, ask for the CIN.`, source: `${regRow(match)} ${SOURCE_LINE}` });
  }
  // A proprietorship or partnership firm is not on the company register: a company of the same name is another business.
  const noForm = !!ex.employer && !/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.employer);
  const byName = matchedBy === "exact" || matchedBy === "fuzzy" || matchedBy === "brand";
  const firmNamesake = !!match && noForm && byName && !!ex.firm;
  // "Sai Enterprises" with no legal form, CIN or firm type: several registered entities carry the name, so the register
  // cannot say which one (if any) issued the letter.
  // A plain trade name ("Sharma Enterprises") is shared by many proprietorships, which are not on the register.
  const tradeName = !!ex.employer && /^\s*[A-Za-z.]+(?:\s+[A-Za-z.]+){0,2}\s+(ENTERPRISES?|TRADERS|LOGISTICS|COURIERS?|CATERERS|SECURITY(\s+SERVICES)?|TRADING(\s+CO(MPANY)?)?|AGENC(Y|IES)|ASSOCIATES|INDUSTRIES|STORES?|& (CO|SONS)\.?|BROTHERS|CONSULTANTS|CONSULTANCY|SWEETS|BAKERY|BAKERS|RESTAURANT|HOTEL|MOTORS|ELECTRICALS|ELECTRONICS|TEXTILES|JEWELLERS|MEDICALS?|PHARMACY|GARMENTS|FOODS|TRAVELS|TRANSPORT)\s*$/i.test(ex.employer);
  // "Wipro": WIPRO LIMITED is live and large; the other WIPRO entity is a dormant shell. One live large entity of the name settles it.
  const liveSame = sameName.filter((h) => h.status === "Active");
  const settled = !!match && liveSame.length === 1 && liveSame[0]!.rid === match.rid && (match.paid ?? 0) >= 1e8 && !tradeName;
  const genericNamesake = !!match && !firmNamesake && noForm && (matchedBy === "exact" || matchedBy === "fuzzy") && !ex.cin && !settled && (sameName.length >= 2 || tradeName);
  if (match && genericNamesake) {
    flags.push({
      level: "amber",
      code: "namesake",
      text: sameName.length >= 2
        ? `${sameName.length} registered entities are called ${match.name.replace(/\s+(PRIVATE\s+)?LIMITED\.?$|\s+LLP\.?$/i, "")}, and the letter gives no legal form or CIN, so the register cannot tell which one this is, or whether it is a proprietorship. Ask for the CIN or GST number.`
        : `Names like "${ex.employer}" are common among proprietorships and partnership firms, which are not on the company register. The register's ${match.name} (${match.state || "state not recorded"}, registered ${fmtDate(match.reg) || "date not recorded"}) may be a different business, and the letter gives no legal form or CIN: ask for the CIN or GST number.`,
      source: `Register rows: ${sameName.slice(0, 4).map((c) => `${c.name} (${c.id}, ${c.state || "state not recorded"}, ${c.reg || "no date"})`).join("; ")}. ${SOURCE_LINE}`,
    });
  }
  // "Amazon India" on a letter: the exact name is a tiny company elsewhere, while the brand runs through large ones.
  const brandWord = normName(ex.employer ?? "").split(" ")[0] ?? "";
  const bigOfWord = brandWord ? bigFirstIds().get(brandWord) : undefined;
  const bigOther = !!match && noForm && matchedBy === "exact" && !ex.cin && (match.paid ?? 0) < 1e6 && !!bigOfWord && bigOfWord !== match.id ? byId(bigOfWord) : null;
  if (match && bigOther && !genericNamesake && !firmNamesake) {
    flags.push({
      level: "amber",
      code: "namesake",
      text: `${match.name} (${match.state || "state not recorded"}, ${match.paid != null ? `${rupees(match.paid)} paid up` : "paid-up capital not recorded"}) only shares the name: "${firstWord(ex.employer ?? "")}" is the brand of large companies such as ${bigOther.name}. The letter gives no legal form or CIN: ask for the CIN to see which company issued it.`,
      source: `${regRow(match)} ${regRow(bigOther)} ${SOURCE_LINE}`,
    });
  }
  if (match && firmNamesake) {
    flags.push({
      level: "amber",
      code: "namesake",
      text: `The letter is from a ${ex.firm}${ex.gstin && /^[PH]$/.test(ex.gstin[5] ?? "") ? ` (its GSTIN ${ex.gstin} is held by a person, not a company)` : ""}, and those are not on the company register. ${match.name} (${match.state || "state not recorded"}, registered ${fmtDate(match.reg) || "date not recorded"}) only shares the name${start && match.reg && match.reg > start.latest ? ", and was registered after this job began, so it is not this employer" : ""}. Check the firm's GST or Shops and Establishments registration instead.`,
      source: `Letter text; ${regRow(match)} ${SOURCE_LINE}`,
    });
  }

  if (match && !firmNamesake) {
    // 6. Born after
    if (start && match.reg) {
      const gap = daysBetween(start.latest, match.reg);
      // The letter's address is in another state and it gives no legal form: the register row may be a namesake.
      // A namesake born years after the job does not explain the letter either: no entity of the name existed then, so
      // the born-after flag stands (Cionix: an LLP of 2026 in Uttar Pradesh, a Bengaluru letter of 2012).
      const elsewhere = noForm && byName && !!ex.place && !!match.state && ex.place.toLowerCase() !== match.state.toLowerCase() && (gap <= 730 || tradeName);
      if (gap > GRACE_DAYS && elsewhere) {
        flags.push({
          level: "amber",
          code: "namesake",
          text: `The register's ${match.name} was incorporated ${fmtDate(match.reg)}, ${gap} days after the start date ${fmtDate(start)}, but it is in ${match.state} and the letter's address is in ${ex.place}. It may be a different business with the same name: ask for the CIN or GST number.`,
          source: regSource(match),
        });
      } else if (gap > GRACE_DAYS && !genericNamesake) {
        if (olderSibling) {
          flags.push({
            level: "amber",
            code: "group_restructure",
            text: guardText(olderSibling),
            source: `${regRow(match)} Group company: ${regRow(olderSibling)} ${SOURCE_LINE}`,
          });
        } else if (conversionNote(match, matchedBy, ex.alias?.asWritten ?? ex.employer, sameName)) {
          flags.push({
            level: "amber",
            code: "born_after",
            text: `Incorporated ${fmtDate(match.reg)} — ${daysBetween(start.latest, match.reg)} days after the letter's start date ${fmtDate(start)}. ${conversionNote(match, matchedBy, ex.alias?.asWritten ?? ex.employer, sameName)}`,
            source: regSource(match),
          });
        } else if (matchedBy === "alias" && ex.alias?.curated?.kind === "merged") {
          // The job began at the older company, which later merged into this one (ICICI into ICICI Bank): no conflict;
          // the alias note says so.
        } else if (matchedBy === "alias" && (ex.alias?.curated?.kind === "brand" || ex.alias?.curated?.kind === "renamed") && !/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.alias.asWritten)) {
          // A brand can be older than the company that runs it now (Byju's coaching before THINK & LEARN): amber.
          flags.push({
            level: "amber",
            code: "born_after",
            text: `"${ex.alias.asWritten}" is ${ex.alias.curated?.kind === "renamed" ? "an earlier name of" : "a brand of"} ${match.name}, which was incorporated ${fmtDate(match.reg)}, ${gap} days after the letter's start date ${fmtDate(start)}. A brand can be older than the company that runs it today (its founder may have run it alone, or through another company): ask which entity paid the salary, and its CIN. If it was this company, the job is impossible.`,
            source: regSource(match),
          });
        } else if (matchedBy === "alias" && ex.alias && ex.alias.curated?.kind !== "renamed" && /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.alias.asWritten)) {
          // The letter's legal name is not on the register; the match is a language model's guess at its successor.
          flags.push({
            level: "amber",
            code: "born_after",
            text: `${match.name}, which ${ex.alias.curated ? "the brand's own site" : "a language model"} names as the company behind "${ex.alias.asWritten}", was incorporated ${fmtDate(match.reg)}, ${daysBetween(start.latest, match.reg)} days after the letter's start date ${fmtDate(start)}. If that is the same company, the job is impossible; ask for the CIN to see which company it was.`,
            source: regSource(match),
          });
        } else {
          flags.push({
            // A near-spelling match ("Sunrise Global Solutions" → SUNRISE GLOBAL SOLUTION) may be another firm: amber.
            // A trade name with no legal form ("Shree Ganesh Logistics") is usually a proprietorship: a company that took
            // the words later is likely another business, so amber.
            level: matchedBy === "fuzzy" || (noForm && tradeName) ? "amber" : "red",
            code: "born_after",
            text: matchedBy === "fuzzy"
              ? `The closest registered name, ${match.name}, was incorporated ${fmtDate(match.reg)}, ${daysBetween(start.latest, match.reg)} days after the letter's start date ${fmtDate(start)}. If it is the employer, the job is impossible; if not, the employer is not on the register under this spelling. Ask for the CIN.`
              : matchedBy === "brand"
              ? legalForm
                ? `No company named "${ex.employer}" is on the register, and no entity whose name starts with it existed at the start date ${fmtDate(start)}: ${sameName.length > 1 ? `the earliest of ${sameName.length}, ` : "the only one, "}${match.name}, was incorporated ${fmtDate(match.reg)}, ${daysBetween(start.latest, match.reg)} days later, and may be a different business. If the employer was renamed, its CIN will show it.`
                : `No registered entity named "${ex.employer}" existed at the start date ${fmtDate(start)}: ${sameName.length > 1 ? `the earliest of ${sameName.length}, ` : "the only one, "}${match.name}, was incorporated ${fmtDate(match.reg)}, ${daysBetween(start.latest, match.reg)} days later. If the employer was renamed, its CIN will show it.`
              : `Incorporated ${fmtDate(match.reg)} — ${daysBetween(start.latest, match.reg)} days after the letter's start date ${fmtDate(start)}.`,
            source: regSource(match),
          });
        }
      }
    }
    if (!start) {
      flags.push({ level: "amber", code: "no_start", text: "No start date found on the letter.", source: "Letter text" });
    }

    // 6b. Just born: under five years old at the start date, with under ₹1 crore paid up. Fake-letter rackets register
    // small new companies (₹1 lakh, the usual minimum) to issue letters; real startups look the same, so it is amber.
    if (start && match.reg && matchedBy !== "brand" && !genericNamesake && !olderSibling && !(ex.alias && (ex.alias.curated || normName(ex.alias.asWritten).split(" ")[0] !== match.tokens[0])) && (match.paid != null ? match.paid < 1e7 : match.kind === 1 && -daysBetween(start.latest, match.reg) < 366) && !(/FTC\d{6}$/.test(match.id) && match.tokens[0] && bigFirstIds().has(match.tokens[0]) && bigFirstIds().get(match.tokens[0]) !== match.id)) {
      // (A subsidiary of a foreign company whose brand runs a large Indian company, e.g. AMAZON DEVELOPMENT CENTRE, is not
      // the racket pattern even when its own paid-up capital is small.)
      const age = -daysBetween(start.latest, match.reg);
      if (age >= -GRACE_DAYS && age < JUST_BORN_DAYS) {
        const months = Math.max(0, Math.floor(age / 30.44));
        const old = months < 1 ? "under a month" : months < 24 ? `${months} month${months === 1 ? "" : "s"}` : `${Math.floor(months / 12)} years ${months % 12} month${months % 12 === 1 ? "" : "s"}`;
        flags.push({
          level: "amber",
          code: "just_born",
          text: `${match.name} was ${old} old when the job started (incorporated ${fmtDate(match.reg)}) and ${match.paid != null ? `has ${rupees(match.paid)} paid-up capital` : "is an LLP (the register shows no capital for LLPs)"}. Fake-letter rackets often use small new companies; so do real startups. Ask for payslips with PF deductions or the UAN service history.`,
          source: regSource(match),
        });
      }
    }

    // 7. Status (a brand's closest fit may be an unrelated company: its status goes in the brand flag, not here)
    if (match.status && match.status !== "Active" && matchedBy !== "brand") {
      flags.push({
        level: BENIGN_END.test(match.status) ? "green" : "amber",
        code: "status",
        text: `Status today: ${match.status} — ${statusMeaning(match.status)}.`,
        source: regSource(match),
      });
    }

    // 7b. A small company in another state than the letterhead: a same-name company elsewhere is not the employer.
    // Telangana was carved out of Andhra Pradesh in June 2014, and Hyderabad companies registered around then are still
    // listed under Andhra Pradesh: the two count as one state here.
    // Delhi-registered companies run offices across the NCR (Gurugram in Haryana, Noida in Uttar Pradesh): one region here.
    const st = (s: string) => s.toLowerCase().replace(/^telangana$/, "andhra pradesh").replace(/^(delhi|haryana|uttar pradesh)$/, "ncr");
    if (ex.place && match.state && st(ex.place) !== st(match.state) && matchedBy !== "brand" && match.paid != null && match.paid < 1e8 &&
        !flags.some((f) => f.text.includes("the letter's address is in"))) {
      flags.push({
        level: "amber",
        code: "other_state",
        text: `The letter's address is in ${ex.place}, but ${match.name} (${match.paid ? `${rupees(match.paid)} paid up` : "paid-up capital not recorded"}) is registered in ${match.state}. A company of the same name in another state, with under ₹10 crore paid up, may be a different business: ask for the CIN or GST number.`,
        source: regSource(match),
      });
    }

    // 8. Address cluster
    // Large groups register many companies at their head office (Reliance at Navi Mumbai): only small ones are a cluster signal.
    if (match.cluster >= 10 && matchedBy !== "brand" && (match.paid ?? 0) < 1e8) {
      flags.push({
        level: "green",
        code: "cluster",
        text: `${match.cluster} companies registered at this address.`,
        source: `MCA register: registered office of ${match.id}${match.addr ? `, ${match.addr}` : ""}. ${SOURCE_LINE}`,
      });
    }
  }

  // When the only entity of the name was born after the job began, the born-after flag already says so; the brand
  // flag's "ask which entity ran payroll" would point HR at a company the letter could not have come from.
  if (sameName.length <= 1 && flags.some((f) => f.code === "born_after")) {
    const i = flags.findIndex((f) => f.code === "brand");
    if (i >= 0) flags.splice(i, 1);
  }
  const hideMatch = !!match && firmNamesake && !!start && !!match.reg && match.reg > start.latest;
  // One namesake note per letter (two rules can name the same register row).
  const ns = flags.findIndex((f) => f.code === "namesake");
  for (let i = flags.length - 1; ns >= 0 && i > ns; i--) if (flags[i]!.code === "namesake") flags.splice(i, 1);
  const order = { red: 0, amber: 1, green: 2 };
  const rank = (f: Flag) => CODE_ORDER.indexOf(f.code);
  flags.sort((a, b) => order[a.level] - order[b.level] || rank(a) - rank(b));

  return {
    id,
    extracted: ex,
    cinInfo,
    // A proprietorship's namesake company born after the job started is not the employer: no register match to show.
    match: hideMatch ? null : match ? publicCompany(match) : null,
    matchedBy: hideMatch ? null : matchedBy,
    cinCompany: cinCompany ? publicCompany(cinCompany) : null,
    candidates: candidates.map(publicCompany),
    siblings: others.slice(0, 12).map(publicCompany),
    flags,
    verdict: verdictOf(flags),
    ms: Math.round((performance.now() - t0) * 100) / 100,
  };
}

export function checkLetter(input: LetterInput): CheckResult {
  const ex = mergeFields(extract(input.text ?? ""), input.fields);
  return checkExtracted(input.id, ex);
}
