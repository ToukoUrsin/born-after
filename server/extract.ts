import type { Extracted, Span } from "../shared/types.ts";
import { CIN_RE } from "./cin.ts";
import { GSTIN_RE } from "./gstin.ts";
import { findDates, type FoundDate } from "./dates.ts";
import { nsq } from "./normalise.ts";

const SUFFIX = String.raw`(?:private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp)(?![a-z])`;
const MS = String.raw`(?:m\s*\/\s*s\.?\s*)?`;

const HEADINGS =
  /^(to\s+whom(so)?ever|experience|relieving|service|employment|certificate|letter|date|dated|ref|sub(ject)?|offer|appointment|salary|private\s*&?\s*confidential|strictly)/i;

interface Cand {
  name: string;
  start: number;
  end: number;
  weight: number;
}

function clean(name: string): string {
  // A Hindi (or Tamil, Bengali …) sentence before an English company name ("... प्रमाणित किया जाता है ... Tech Mahindra Limited"): keep the name.
  if (/[\u0900-\u0DFF]/.test(name)) {
    const latin = name.match(/([A-Za-z][A-Za-z0-9 .,&'()\-]*)\s*$/);
    if (latin && latin[1].trim().length >= 3) name = latin[1];
  }
  // "Big Bazaar, Pantaloon Retail (India) Limited": a brand, then the legal name; keep the legal name.
  const parts = name.split(/,\s+/);
  if (parts.length === 2 && hasSuffix(parts[1]!.replace(/[.\s]+$/, "")) && !hasSuffix(parts[0]!)) name = parts[1]!;
  return name
    // "Employer: Quess Corp Limited" on a form-style letter: the label is not part of the name.
    .replace(/^\s*(?:name\s+of\s+(?:the\s+)?(?:employer|company|organi[sz]ation)|(?:employer|company|organi[sz]ation)(?:'?s)?(?:\s+name)?|(?:work|employment|job)\s+history|(?:previous|last|current)\s+employer|experience)\s*[:\-–]\s*/i, "")
    .replace(/^\s*m\s*\/\s*s\.?\s*/i, "")
    // "employed in our organisation Bajaj Finance Limited": the letter's word for itself before the name.
    .replace(/^(?:our|this|the)\s+(?:esteemed\s+|reputed\s+)?(?:organi[sz]ation|company|firm|concern|establishment|group)\s*,?\s+(?:i\.?e\.?\s*,?\s*|namely\s+|viz\.?\s+|M\/s\.?\s+)?(?=[A-Z])/i, "")
    .replace(/^[\s"'“”‘’(]+|[\s"'“”‘’,;:)]+$/g, "")
    .replace(/\s*\((?:a\s+)?(?:sole\s+)?(?:proprietor|partnership|registered\s+firm)[^)]*\)?\s*$/i, "")
    .replace(/\s*\([^)]*$/, "")
    // "Ekart Logistics in Hyderabad": the city is not part of the name.
    .replace(/(?<!\b(?:Bank|Corporation|Authority|Board|Bureau|Institute))\s+(?:in|at)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?$/, "")
    // "Zepto dark store, Andheri": the site, not the employer's name.
    .replace(/\s+(?:dark\s+store|warehouse|fulfil?l?ment\s+cent(?:er|re)|sort(?:ing)?\s+cent(?:er|re)|delivery\s+hub|hub|branch(?:\s+office)?|regional\s+office|head\s+office)$/i, (m, off, s: string) => (hasSuffix(s) ? m : ""))
    .replace(/(?<!\b(?:pvt|ltd|co|inc|corp))\.+$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasSuffix(s: string) {
  return new RegExp(String.raw`\b${SUFFIX}\.?\s*$`, "i").test(s.trim());
}

/** Shortest company name ending in a legal suffix at the start of `win`; else cut at a terminator. */
function nameAt(win: string): { name: string; len: number } | null {
  const suf = win.match(new RegExp(String.raw`^([^\n]{2,90}?\b${SUFFIX}\.?)`, "i"));
  if (suf && !/\b(as|from|since|during)\b\s/i.test(suf[1].replace(/\b(pvt|ltd)\./gi, ""))) {
    return { name: suf[1], len: suf[1].length };
  }
  const cut = win.match(/^([^\n]{2,80}?)(?=\s+(?:as|from|since|during|for\s+the\s+period|in\s+the\s+capacity|w\.?e\.?f|between|on)\b|[,;\n]|\.\s|\.$|$)/i);
  if (!cut) return null;
  return { name: cut[1], len: cut[1].length };
}

function employerCandidates(text: string): Cand[] {
  const out: Cand[] = [];
  const push = (raw: string, at: number, weight: number) => {
    // "Startek (Aegis Customer Support Services Pvt Ltd)": the legal name in brackets is the one on the register.
    const inner = raw.match(new RegExp(String.raw`\(\s*([^()]{3,90}?\b${SUFFIX}\.?)\s*\)?`, "i"));
    if (inner && !hasSuffix(raw.replace(inner[0], ""))) {
      at += raw.indexOf(inner[1]);
      raw = inner[1];
    }
    const name = clean(raw);
    // "employed with our organisation": the letter's own word for itself, not a name; the letterhead names it.
    if (name.length < 3 || /^(us|(?:our|this|the|your)(?:\s+(?:esteemed|reputed|above|said))?\s+(?:company|organi[sz]ation|firm|concern|establishment|group|institution|employer|enterprise))$/i.test(name)) return;
    // "worked as Sales Executive in our showroom": a place in the firm, not its name.
    if (/^(our|this|the|your|his|her|their|its)\s+(\w+\s+){0,3}(showroom|shop|store|office|branch|outlet|factory|plant|warehouse|godown|unit|department|division|team|firm|establishment|premises|site|hub|cent(?:er|re)|depot|location|facility|campus|project|client)s?\b/i.test(name)) return;
    // "worked at a call center in Noida": a description, not a name. A bare legal form ("LIMITED") is not a name either.
    if (/^(a|an)\s+[a-z]/.test(name) || /^(?:private|pvt\.?|limited|ltd\.?|llp|co\.?|company|\s)+$/i.test(name)) return;
    if (!/[a-z]{2}/i.test(name)) return;
    const offset = raw.indexOf(name.slice(0, 3));
    const s = at + Math.max(0, offset);
    out.push({ name, start: s, end: s + name.length, weight: weight + (hasSuffix(name) ? 2 : 0) });
  };

  // "employed with X", "working with X", "an employee of X", "associated with X"
  const phrase = new RegExp(
    String.raw`\b(?:(?:was|is|has\s+been|been)\s+)?(?:employed|working|worked|associated|engaged|serving|served)(?:\s+as\s+(?:an?\s+)?[A-Za-z][\w./&-]*(?:\s+[A-Za-z][\w./&-]*){0,3}?)?\s+(?:with|in|at|by)\s+(?:us\s+at\s+)?${MS}|\b(?:employee|employment|services?)\s+(?:of|with)\s+${MS}|\bon\s+the\s+rolls\s+of\s+${MS}`,
    "gi",
  );
  for (const m of text.matchAll(phrase)) {
    const at = m.index! + m[0].length;
    const n = nameAt(text.slice(at, at + 120));
    if (n) push(text.slice(at, at + n.len), at, 2);
  }

  // "Experience certificate from Grant Thornton Bharat LLP", "letter issued by X"
  for (const m of text.matchAll(new RegExp(String.raw`\b(?:certificate|letter)\s+(?:from|issued\s+by|of\s+service\s+(?:with|at))\s+${MS}`, "gi"))) {
    const at = m.index! + m[0].length;
    const n = nameAt(text.slice(at, at + 120));
    if (n && (hasSuffix(n.name) || /^[A-Z][a-z]+(?:\s+[A-Z][a-z&.]+){1,5}$/.test(n.name.trim()))) push(text.slice(at, at + n.len), at, 2);
  }

  // "served State Bank of India as Clerk", "joined Infosys Limited in 2012": the employer right after the verb.
  for (const m of text.matchAll(/\b(?:served|joined)\s+(?!as\b|us\b|our\b|with\b|in\b|at\b|the\s+(?:company|organi[sz]ation|firm)\b)(?=[A-Z])/g)) {
    const at = m.index! + m[0].length;
    const n = nameAt(text.slice(at, at + 120));
    if (n) push(text.slice(at, at + n.len), at, 2);
  }

  // "worked with Wipro …, and then with Cionix Technologies …": a later job in the same text.
  for (const m of text.matchAll(new RegExp(String.raw`\b(?:then|later|thereafter|subsequently|afterwards)\s+(?:(?:with|at|in)|joined)\s+${MS}`, "gi"))) {
    const at = m.index! + m[0].length;
    const n = nameAt(text.slice(at, at + 120));
    if (n) push(text.slice(at, at + n.len), at, 2);
  }

  // "Employer: X" / "Name of the Company: X" on a form-style letter
  for (const m of text.matchAll(/^[ \t]*(?:name\s+of\s+(?:the\s+)?(?:employer|company|organi[sz]ation)|(?:employer|company|organi[sz]ation)(?:'?s)?(?:\s+name)?)[ \t]*[:\-–][ \t]*(.+)$/gim)) {
    const raw = m[1]!;
    const at = m.index! + m[0].length - raw.length;
    const n = nameAt(raw);
    if (n) push(raw.slice(0, n.len), at, 3);
  }

  // "For X" sign-off line
  // "For and on behalf of" (or "On behalf of") may end its line, with the company on the next one.
  for (const m of text.matchAll(/^[ \t]*(?:for[ \t]+(?:and[ \t]+)?on[ \t]+behalf[ \t]+of|on[ \t]+behalf[ \t]+of|for\b)[ \t,:]*(?:\r?\n[ \t]*)?(.+)$/gim)) {
    const raw = m[1];
    if (/^(and\s+)?on\s+behalf\b/i.test(raw)) continue;
    if (/^(the\s+period|a\s+period|any|further|your|his|her|their|all|this|period|future)\b/i.test(raw)) continue;
    const at = m.index! + m[0].length - raw.length;
    const n = nameAt(raw);
    if (n) push(raw.slice(0, n.len), at, 2);
  }

  // Letterhead: one of the first non-empty lines
  // A letter written by the employer itself ("worked with us", "in our organisation") names it on the letterhead, often
  // with no legal form: "Vijay Sales Corp", "Big Bazaar, Andheri West, Mumbai".
  const firstPerson = /\b(with\s+us|for\s+us|in\s+our|at\s+our|our\s+(?:organi[sz]ation|company|firm|concern|establishment|store|shop|branch|office|agency|group)|(?:worked|working|employed|served|joined)\s+as|certify\s+that)\b/i.test(text);
  let pos = 0, seen = 0;
  for (const line of text.split("\n")) {
    const t = line.trim();
    // "Experience Letter" above the letterhead is a heading, not the first letterhead line.
    if (t && seen === 0 && headingLike(t) && t.split(/\s+/).length <= 4 && !hasSuffix(t)) { pos += line.length + 1; continue; }
    if (t && seen < 4) {
      seen++;
      const upper = t === t.toUpperCase() && /[A-Z]{3}/.test(t);
      // "S.R. Batliboi & Co. LLP (member firm of EY)", "ONGC Ltd (ONGC), Dehradun": the name ends at its legal form.
      const legal = t.match(/^(.{2,80}?\b(?:Private\s+Limited|Pvt\.?\s*Ltd\.?|Limited|Ltd\.?|LLP))(?=[\s,.(]|$)/i);
      // Without a legal form the name ends at the first comma or dash: the rest is the address.
      const head0 = legal && !hasSuffix(t) ? legal[1] : !legal && seen === 1 ? t.split(/\s*,\s*|\s+[-–|]\s+/)[0].replace(/\.$/, "") : t;
      // "State Bank of India. This is to certify that …": a letterhead run into the body on one line.
      const runIn = !legal && seen === 1 ? head0.match(/^(.{3,60}?)\.\s+(?:This\s+is\s+to|To\s+whom|We\s+(?:hereby|certify)|It\s+is\s+certified)/i) : null;
      const head = runIn ? runIn[1] : head0;
      // A sentence on the first line ("Ye pramanit kiya jata hai ki … Limited mein") is not a letterhead.
      if (head.split(/\s+/).filter((w) => /^[a-z]/.test(w) && !/^(and|of|the|for|&)$/.test(w)).length >= 3) { pos += line.length + 1; continue; }
      const bareHead = head.replace(/^m\s*\/\s*s\.?\s*/i, "").replace(/\s*\([^)]*\)?\s*$/, "");
      const upperHead = head === head.toUpperCase() && /[A-Z]{3}/.test(head);
      const titled = seen === 1 && firstPerson && /^[A-ZÀ-Þ][A-Za-zÀ-ÿ0-9&.'’-]*(?:\s+[A-Za-zÀ-ÿ0-9&.'’()-]+){0,5}$/.test(bareHead) && /[a-z]/.test(head) && !/:$/.test(head);
      if (!headingLike(head) && head.length <= 90 && !/\d{3,}/.test(head) && (hasSuffix(head) || ((upper || upperHead || titled) && seen === 1))) {
        push(head, pos + line.indexOf(t), 1);
      }
    }
    pos += line.length + 1;
  }
  // Nothing else found: any capitalised name that ends in a legal form ("humari company Amazon Seller Services Private
  // Limited mein", a translated letter) is a candidate.
  if (!out.length) {
    for (const m of text.matchAll(new RegExp(String.raw`\b([A-Z][\w&.'’-]*(?:[ \t]+(?:[A-Z][\w&.'’-]*|&|and|of)){0,6}?[ \t]+(?:[Pp]rivate[ \t]+[Ll]imited|PRIVATE[ \t]+LIMITED|[Pp]vt\.?[ \t]*[Ll]td|PVT\.?[ \t]*LTD|[Ll]imited|LIMITED|[Ll]td|LTD|LLP)\b\.?)`, "g"))) {
      // "Anupavas Certificate. Mr. Murukan … Chennai Retail Private Limited": keep the name after the last sentence break.
      const full = m[1]!;
      const cut = Math.max(full.lastIndexOf(". "), full.lastIndexOf(": "));
      const name = cut >= 0 ? full.slice(cut + 2) : full;
      push(name, m.index! + (cut >= 0 ? cut + 2 : 0), 1);
    }
  }
  return out;
}

function pickEmployer(cands: Cand[]): Cand[] {
  if (!cands.length) return [];
  const groups = new Map<string, { score: number; items: Cand[] }>();
  for (const c of cands) {
    const k = nsq(c.name);
    if (!k) continue;
    const g = groups.get(k) ?? { score: 0, items: [] };
    g.score += c.weight;
    g.items.push(c);
    groups.set(k, g);
  }
  let best: { score: number; items: Cand[] } | null = null;
  for (const g of groups.values()) if (!best || g.score > best.score) best = g;
  return best ? best.items : [];
}

const START_KW = /\b(from|since|joined|joining|doj|commenc\w*|w\.?\s?e\.?\s?f\.?|appointed|appointment|start\w*|employed\s+on)\b/gi;
const END_KW = /\b(to|till|until|upto|up\s+to|relieved|relieving|last\s+working\s+day|leaving|left|dor|dol|lwd|resign\w*|separat\w*|ending|exit|through)\b/gi;
// "Date: 15/06/2014" on its own line or after a sentence ("GSTIN: 23AB…Z9. Date: 15/06/2014."), or "दिनांक: 10/05/2016" as
// a header line: the date the letter was written. ("दिनांक 01/06/2012 से" without the colon dates the job.)
const ISSUE_KW = /(?:(?:^|\n)[ \t]*(?:date|dated)[ \t]*[:\-.]?|(?:^|[.;][ \t]+)(?:date|dated)[ \t]*[:\-]|(?:^|\n)[ \t]*(?:दिनांक|तारीख|தேதி|తేదీ|ದಿನಾಂಕ|তারিখ|તારીખ)[ \t]*[:\-])[ \t]*$/i;

type Role = "start" | "end" | "issue" | null;

function roleOf(text: string, d: FoundDate): Role {
  const before = text.slice(Math.max(0, d.start - 60), d.start);
  if (ISSUE_KW.test(before)) return "issue";
  // "is relieved from the services of the company at the close of business hours on 31st March 2019": the date that
  // closes a sentence about relieving ends the job, however far the verb is.
  const sent0 = text.slice(0, d.start).split(/[.\n](?=\s)|\n/).pop() ?? "";
  if (/\b(relieved|relieving|last\s+working\s+day)\b/i.test(sent0) && /\b(on|close\s+of\s+(?:business|working)(?:\s+hours)?)\s*(?:of\s+|on\s+)?$/i.test(sent0) && !/\b(joined|joining|appointed|doj|from)\b/i.test(sent0.replace(/relieved\s+from/gi, ""))) return "end";
  const last = (re: RegExp) => {
    let i = -1, w = "";
    for (const m of before.matchAll(re)) (i = m.index! + m[0].length), (w = m[0]);
    return { i, w };
  };
  const S = last(START_KW), En = last(END_KW);
  const s = S.i, e = En.i;
  if (s < 0 && e < 0) return null;
  const nearest = Math.max(s, e);
  if (before.length - nearest > 45) return null;
  // "relieved from the services of X Limited with effect from the close of business on 9 February 2018": in a sentence
  // about relieving, "with effect from" dates the relieving, however far the verb is.
  const sentence = text.slice(0, d.start).split(/[.\n](?=\s)|\n/).pop() ?? "";
  if (/\b(with\s+effect\s+from|w\.?\s?e\.?\s?f\.?)\b/i.test(sentence) && /\b(relieved|relieving|resign\w*|separat\w*|last\s+working\s+day)\b/i.test(sentence) && !/\b(joined|joining|appointed|doj)\b/i.test(sentence)) return "end";
  // "relieved from your duties with effect from 30 April 2012": the "from" belongs to the relieving, not the joining.
  if (s > e && e >= 0 && /^(from|w\.?\s?e\.?\s?f\.?)$/i.test(S.w) && /^(relieved|relieving|resign\w*|separat\w*|last\s+working\s+day|leaving|left|exit)$/i.test(En.w)) return "end";
  return s > e ? "start" : "end";
}

function designation(text: string): { value: string; start: number } | null {
  const lab = text.match(/\b(?:designation|position|role|post)\s*[:\-]\s*([^\n]{2,60})/i);
  if (lab) {
    const v = lab[1].trim();
    return { value: v, start: lab.index! + lab[0].length - lab[1].length + lab[1].indexOf(v) };
  }
  const as = text.match(
    /\bas\s+(?:an?\s+|our\s+)?((?:[A-Z][A-Za-z.&/-]*|of|and|in|-)(?:[ \t]+(?:[A-Z][A-Za-z.&/-]*|of|and|in|-)){0,6})(?=\s+(?:from|since|in|with|w\.?e\.?f|for|during|at|on|between)\b|[,.;\n(]|\s*$)/,
  );
  if (as && !/^(per|on|a\s|the\s|under)/i.test(as[1]) && !/\d/.test(as[1])) {
    const value = as[1].trim().replace(/\.$/, "");
    return { value, start: as.index! + as[0].indexOf(as[1]) };
  }
  return null;
}

function signatory(text: string, employerEnd: number | null): { value: string; start: number } | null {
  const anchors = [
    ...text.matchAll(/^[ \t]*for[ \t]+.+$/gim),
    ...text.matchAll(/yours\s+(?:faithfully|sincerely|truly)\s*,?/gi),
  ].map((m) => m.index! + m[0].length);
  if (employerEnd != null) anchors.push(employerEnd);
  const from = anchors.length ? Math.max(...anchors) : -1;
  if (from < 0) return null;
  let pos = from;
  for (const line of text.slice(from).split("\n")) {
    const t = line.trim();
    if (
      t &&
      /^(?:(?:Mr|Ms|Mrs|Dr)\.?\s+)?[A-Z][a-zA-Z.]*(?:\s+[A-Z][a-zA-Z.]*){1,3}$/.test(t) &&
      !/(signatory|manager|head|director|officer|hr|human|resources|limited|ltd|pvt|private|llp|sd\/?|seal|stamp|department|executive|lead|partner|president)/i.test(t)
    ) {
      return { value: t, start: pos + line.indexOf(t) };
    }
    pos += line.length + 1;
  }
  return null;
}

/** Register state names, with the cities letters usually give instead. */
const PLACES: [string, RegExp][] = [
  ["Delhi", /\b(new\s+delhi|delhi|karol\s+bagh|connaught\s+place|okhla|dwarka)\b/i],
  ["Maharashtra", /\b(maharashtra|mumbai|bombay|pune|thane|nagpur|nashik|navi\s+mumbai|aurangabad)\b/i],
  ["Karnataka", /\b(karnataka|bengaluru|bangalore|mysuru|mysore|mangaluru|mangalore|hubli)\b/i],
  ["Tamil Nadu", /\b(tamil\s+nadu|chennai|madras|coimbatore|madurai|tiruchirappalli)\b/i],
  ["Telangana", /\b(telangana|hyderabad|secunderabad|warangal)\b/i],
  ["West Bengal", /\b(west\s+bengal|kolkata|calcutta|howrah|durgapur)\b/i],
  ["Uttar Pradesh", /\b(uttar\s+pradesh|noida|lucknow|kanpur|ghaziabad|varanasi|agra)\b/i],
  ["Haryana", /\b(haryana|gurugram|gurgaon|faridabad|panipat)\b/i],
  ["Gujarat", /\b(gujarat|ahmedabad|surat|vadodara|baroda|rajkot|gandhinagar)\b/i],
  ["Kerala", /\b(kerala|kochi|cochin|thiruvananthapuram|trivandrum|kozhikode)\b/i],
  ["Rajasthan", /\b(rajasthan|jaipur|jodhpur|udaipur|kota)\b/i],
  ["Bihar", /\b(bihar|patna|gaya|muzaffarpur)\b/i],
  ["Madhya Pradesh", /\b(madhya\s+pradesh|indore|bhopal|gwalior|jabalpur)\b/i],
  ["Punjab", /\b(punjab|ludhiana|amritsar|jalandhar|mohali)\b/i],
  ["Andhra Pradesh", /\b(andhra\s+pradesh|visakhapatnam|vizag|vijayawada|guntur)\b/i],
  ["Orissa", /\b(odisha|orissa|bhubaneswar|cuttack)\b/i],
];
/** The same cities written in Devanagari, Tamil, Bengali or Kannada (no \b: it does not see letters of these scripts). */
const PLACES_INDIC: Record<string, RegExp> = {
  "Delhi": /दिल्ली|டெல்லி|দিল্লি/,
  "Maharashtra": /महाराष्ट्र|मुंबई|मुम्बई|पुणे|ठाणे|नागपुर|नाशिक|मुंबई/,
  "Karnataka": /कर्नाटक|बेंगलुरु|बेंगलूरु|बैंगलोर|ಬೆಂಗಳೂರು|ಕರ್ನಾಟಕ|ಮೈಸೂರು/,
  "Tamil Nadu": /तमिलनाडु|चेन्नई|தமிழ்நாடு|சென்னை|கோயம்புத்தூர்|மதுரை/,
  "Telangana": /तेलंगाना|हैदराबाद|ஹைதராபாத்/,
  "West Bengal": /पश्चिम बंगाल|कोलकाता|কলকাতা|পশ্চিমবঙ্গ|হাওড়া/,
  "Uttar Pradesh": /उत्तर प्रदेश|नोएडा|लखनऊ|कानपुर|गाज़ियाबाद|गाजियाबाद|वाराणसी|आगरा/,
  "Haryana": /हरियाणा|गुरुग्राम|गुड़गांव|गुडगाँव|फरीदाबाद|पानीपत/,
  "Gujarat": /गुजरात|अहमदाबाद|सूरत|वडोदरा|राजकोट/,
  "Rajasthan": /राजस्थान|जयपुर|जोधपुर|उदयपुर/,
  "Bihar": /बिहार|पटना|गया|मुजफ्फरपुर/,
  "Madhya Pradesh": /मध्य प्रदेश|इंदौर|भोपाल|ग्वालियर|जबलपुर/,
  "Punjab": /पंजाब|लुधियाना|अमृतसर|जालंधर/,
};
function placeOf(text: string): string | undefined {
  const hits = PLACES.filter(([s, re]) => re.test(text) || !!PLACES_INDIC[s]?.test(text)).map(([s]) => s);
  return hits.length === 1 ? hits[0] : undefined;
}

/** Common OCR slips in a scanned letter, fixed without changing the text's length (spans stay in place). */
function ocrFix(text: string): string {
  return text
    // "Te1eperformance G1obal": a 1 or 0 between letters is an l or an o.
    // (Only in words written mostly in lower case: a GSTIN, CIN or PAN keeps its digits.)
    .replace(/\b[A-Za-z0-9]*[a-z][A-Za-z0-9]*\b/g, (w) => (/[a-z].*[a-z].*[a-z]/.test(w) && !/\d{2}/.test(w) ? w.replace(/(?<=[A-Za-z])1(?=[A-Za-z])/g, "l").replace(/(?<=[A-Za-z])0(?=[A-Za-z])/g, "o").replace(/^([A-Z])1(?=[a-z])/, "$1l") : w))
    .replace(/\bL(?:irn|im)ited\b/g, (m) => (m.length === 8 ? "Limited " : m)).replace(/\bLIRNITED\b/g, "LIMITED ")
    .replace(/\b[0-9O]{1,4}\b/g, (m) => (/\d/.test(m) ? m.replace(/O/g, "0") : m))
    .replace(/\b[0-9Il|]{1,4}\b/g, (m) => (/\d/.test(m) && /^[0-9Il|]+$/.test(m) ? m.replace(/[Il|]/g, "1") : m));
}
const headingLike = (s: string) => HEADINGS.test(s.replace(/[1l|]/g, "i").replace(/0/g, "o").replace(/[1I]/g, "i"));

export function extract(text: string): Extracted {
  text = ocrFix(text);
  // Two columns on one line ("SRI GANESH KIRANA STORES      Date: 12/03/2015", "GSTIN: … Date: …"), as pdf.js gives
  // a two-column header: each column on its own line. Same length, so the highlighted spans still line up.
  text = text
    .replace(/([^\s])([ \t]{3,})(?=\S)/g, (_m, a: string, ws: string) => a + "\n" + ws.slice(1))
    .replace(/([^\s])([ \t]+)(?=(?:Date|Dated|DATE|GSTIN|CIN)\s*[:.\-])/g, (_m, a: string, ws: string) => a + "\n" + ws.slice(1))
    // Markup pasted with the text ("<b>Acme</b> Infotech"): the tags go, the words stay.
    .replace(/<\/?[A-Za-z][^<>\n]{0,200}>/g, "");
  const spans: Span[] = [];
  const ex: Extracted = { spans, via: "rules" };

  // CIN / LLPIN
  const cinRe = new RegExp(CIN_RE.source, "g");
  const cin = cinRe.exec(text.toUpperCase());
  if (cin) {
    ex.cin = cin[0];
    ex.cinKind = "CIN";
    spans.push({ field: "cin", start: cin.index, end: cin.index + 21 });
  } else {
    const llp = text.match(/\bLLP\s*(?:IN|ID|identification\s+number|reg(?:istration)?\.?\s*no\.?)\s*(?:no\.?)?\s*[:\-]?\s*([A-Z]{3}-\d{4})\b/i);
    if (llp) {
      ex.cin = llp[1].toUpperCase();
      ex.cinKind = "LLPIN";
      const s = llp.index! + llp[0].length - llp[1].length;
      spans.push({ field: "cin", start: s, end: s + llp[1].length });
    }
  }

  // "CIN: L123": a label with something that is not a CIN after it.
  if (!ex.cin) {
    const bad = text.match(/\bCIN\s*(?:No\.?|Number)?\s*[:\-–]\s*([A-Z0-9]{2,30})\b/i);
    if (bad && /\d/.test(bad[1]!)) ex.cinBad = bad[1]!.toUpperCase();
  }

  // GSTIN (printed by most businesses, including proprietorships that have no CIN)
  const gst = new RegExp(GSTIN_RE.source, "g").exec(text.toUpperCase());
  if (gst) {
    ex.gstin = gst[0];
    spans.push({ field: "gstin", start: gst.index, end: gst.index + 15 });
  }

  // Employer
  const chosen = pickEmployer(employerCandidates(text).filter((c) => !/^(our|us|we|my|the|this|its|their|your|his|her)$/i.test(c.name.trim())));
  // "Company: Paytm. Employee worked from 2005 …": a labelled employer in a note, with no letterhead.
  if (!chosen.length) {
    const lab = /\b(?:Company|Employer|Organi[sz]ation)(?:\s+name)?\s*[:\-–]\s*([A-Z][^\n.;,]{1,80})/.exec(text);
    // "Cionix, joined 4 June 2012": a name, a comma and the job.
    const lead = lab ? null : /^\s*([A-Z][A-Za-z0-9&.'’-]*(?:\s+[A-Z][A-Za-z0-9&.'’()-]*){0,5})\s*,\s*(?:joined|from|since|worked|w\.?e\.?f)/.exec(text);
    if (lead) chosen.push({ name: lead[1]!.trim(), start: lead.index + lead[0].indexOf(lead[1]!), end: lead.index + lead[0].indexOf(lead[1]!) + lead[1]!.trim().length, weight: 2 } as (typeof chosen)[number]);
    if (lab) {
      const s = lab.index + lab[0].length - lab[1]!.length;
      chosen.push({ name: lab[1]!.trim(), start: s, end: s + lab[1]!.trim().length, weight: 2 } as (typeof chosen)[number]);
    }
  }
  if (chosen.length) {
    const best = chosen.reduce((a, b) => (hasSuffix(b.name) && !hasSuffix(a.name) ? b : a));
    ex.employer = best.name;
    for (const c of chosen) spans.push({ field: "employer", start: c.start, end: c.end });
    // "worked with Genpact … then with Wipro BPO": a second employer in the same text is named, not checked.
    const first = (s: string) => s.toUpperCase().replace(/^FOR\s+|^M\/?S\.?\s+|^THE\s+/, "").replace(/^M\/?S\.?\s+|^THE\s+/, "").split(/[^A-Z0-9]+/).filter(Boolean)[0];
    const others = [...new Set(employerCandidates(text).filter((c) => c.weight >= 2 && !/^(the|our|this|your|its)\s/i.test(c.name) && /^[A-Z0-9]/.test(c.name) && !/^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s\-']+\d|^\d/i.test(c.name) && c.name.split(/\s+/).length <= 6 && !c.name.toUpperCase().includes(best.name.toUpperCase()) && first(c.name) !== first(best.name) && !chosen.some((k) => first(k.name) === first(c.name))).map((c) => c.name))];
    if (others.length) ex.others = others.slice(0, 3);
  }

  // Dates
  const cinSpan = spans.find((s) => s.field === "cin");
  const dates = findDates(text).filter((d) => !cinSpan || d.end <= cinSpan.start || d.start >= cinSpan.end);
  const roles = dates.map((d) => roleOf(text, d));
  let si = roles.indexOf("start");
  let ei = roles.findIndex((r, i) => r === "end" && (si < 0 || i > si));
  // "relieved … with effect from 15/07/2019. You joined us on 02/01/2016": the end can come before the start in the text.
  if (ei < 0 && si >= 0) ei = roles.findIndex((r, i) => r === "end" && dates[i].value.latest >= dates[si].value.iso);
  // "resigned on 15-06-2019 and was relieved with effect from 15-07-2019": the relieving date ends the job, not the resignation.
  const relievedNear = (i: number) => /\b(relieved|relieving|last\s+working\s+day|lwd)\b[^.\n]{0,40}$/i.test(text.slice(Math.max(0, dates[i].start - 60), dates[i].start));
  if (ei >= 0 && !relievedNear(ei)) {
    const rel = roles.findIndex((r, i) => r === "end" && i !== ei && relievedNear(i) && (si < 0 || dates[i].value.latest >= dates[si].value.iso));
    if (rel >= 0) ei = rel;
  }
  const loose = dates.map((_, i) => i).filter((i) => roles[i] === null);
  if (si < 0 && loose.length) si = loose[0];
  if (ei < 0) {
    // Several jobs in one text ("Firstsource, Jan 2015 - Dec 2017. Aegis, Jan 2012 - Dec 2014"): an unmarked date before
    // the start belongs to another job, not this one's end.
    const later = loose.filter((i) => i > si && dates[i].value.latest >= dates[si].value.iso);
    if (later.length) ei = later[later.length - 1];
  }
  if (si >= 0) {
    ex.start = dates[si].value;
    spans.push({ field: "start", start: dates[si].start, end: dates[si].end });
  }
  if (ei >= 0 && ei !== si) {
    ex.end = dates[ei].value;
    spans.push({ field: "end", start: dates[ei].start, end: dates[ei].end });
  }
  const ii = roles.indexOf("issue");
  if (ii >= 0) {
    ex.issued = dates[ii].value;
    spans.push({ field: "issued", start: dates[ii].start, end: dates[ii].end });
  }
  // Two employers with their own dates ("Wipro Limited from 2010 to 2012 and later joined Zomato … from 2006 to 2009"):
  // each employer takes the dates that follow its name, and the other jobs are kept to be checked too.
  if (ex.employer && ex.others?.length && dates.length >= 2) {
    const mainPos = Math.min(...spans.filter((s) => s.field === "employer").map((s) => s.start));
    const marks = [{ name: ex.employer, pos: mainPos, main: true }, ...ex.others.map((o) => ({ name: o, pos: text.indexOf(o), main: false }))]
      .filter((m) => m.pos >= 0).sort((a, b) => a.pos - b.pos);
    const jobs: { name: string; main: boolean; start?: FoundDate; end?: FoundDate }[] = [];
    marks.forEach((m, k) => {
      const until = k + 1 < marks.length ? marks[k + 1]!.pos : text.length;
      const inSeg = dates.filter((d) => d.start > m.pos && d.start < until && roleOf(text, d) !== "issue");
      jobs.push({ name: m.name, main: m.main, start: inSeg[0], end: inSeg[1] });
    });
    const main = jobs.find((j) => j.main);
    if (main?.start && main.start.value.iso !== ex.start?.iso) {
      ex.start = main.start.value;
      ex.end = main.end?.value;
    }
    const others = jobs.filter((j) => !j.main && j.start).map((j) => ({ employer: j.name, start: j.start!.value, ...(j.end ? { end: j.end.value } : {}) }));
    if (others.length) ex.otherJobs = others;
  }
  if (!ex.end && /\b(till|to|until)\s+(date|now|present|the\s+present)\b|\bcurrently\s+(working|employed)\b|\bis\s+working\b/i.test(text)) {
    ex.current = true;
  }

  if (/\b(we\s+are\s+(pleased|happy|delighted)\s+to\s+offer|offer\s+(letter|of\s+employment)|letter\s+of\s+(offer|appointment)|your\s+(date\s+of\s+joining|joining\s+date)\s+(will|shall)\s+be|you\s+will\s+(join|report)|annual\s+CTC|CTC\s+of)\b/i.test(text) &&
      !/\b(relieved|relieving|experience\s+(letter|certificate)|worked\s+with\s+us|was\s+employed|served\s+(as|with))\b/i.test(text)) ex.offer = true;
  const des = designation(text);
  if (des) {
    ex.designation = des.value;
    spans.push({ field: "designation", start: des.start, end: des.start + des.value.length });
  }
  const lastEmployer = chosen.length ? Math.max(...chosen.map((c) => c.end)) : null;
  const sig = signatory(text, lastEmployer && lastEmployer > text.length * 0.5 ? lastEmployer : null);
  if (sig) {
    ex.signatory = sig.value;
    spans.push({ field: "signatory", start: sig.start, end: sig.start + sig.value.length });
  }

  if (/\b(sole\s+)?proprietor(ship)?\b|\bprop\.\s/i.test(text)) ex.firm = "proprietorship";
  else if (/\bpartnership\s+firm\b|\bregistered\s+firm\b/i.test(text)) ex.firm = "partnership";
  // The PAN inside a GSTIN says who holds it: "P" is a person, "H" a Hindu undivided family. A shop whose GSTIN is held by
  // a person is a proprietorship, which is not on the company register, whatever company shares its name.
  else if (ex.gstin && /^[PH]$/.test(ex.gstin[5]!) && ex.employer && !/\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/i.test(ex.employer)) ex.firm = "proprietorship";
  const place = placeOf(text);
  if (place) ex.place = place;

  spans.sort((a, b) => a.start - b.start);
  return ex;
}
