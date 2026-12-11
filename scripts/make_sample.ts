// Builds the sample batch: 24 synthetic letters (placeholder people, real register companies).
// Seeded and deterministic. Writes public/sample.json with the letters and their pre-computed checks.
// Run: bun scripts/make_sample.ts   (needs data/mca.db)
import { checkLetter } from "../server/check.ts";
import { byId, resolveName } from "../server/register.ts";
import type { CheckResult, Verdict } from "../shared/types.ts";

type Category =
  | "born_after"
  | "not_on_register"
  | "cin_mismatch"
  | "struck_off"
  | "address_cluster"
  | "group_restructure"
  | "genuine";

interface Case {
  category: Category;
  /** Employer as written on the letter. */
  employer: string;
  /** CIN printed on the letter (undefined = none printed). */
  cin?: string;
  /** Register CIN the employer should resolve to (undefined = not on the register). */
  expect?: string;
  start: string; // YYYY-MM-DD
  end?: string; // YYYY-MM-DD, undefined = still employed
  verdict: Verdict;
  codes: string[]; // flag codes that must be present
}

const CASES: Case[] = [
  // 7 born-after: start well before incorporation (well-known companies)
  { category: "born_after", employer: "One 97 Communications Limited", cin: "L72200DL2000PLC108985", expect: "L72200DL2000PLC108985", start: "1998-07-01", end: "2003-03-31", verdict: "verify", codes: ["born_after", "cin_year"] },
  { category: "born_after", employer: "Zepto Limited", expect: "U46909MH2020PLC351339", start: "2018-08-16", end: "2022-05-31", verdict: "verify", codes: ["born_after"] },
  { category: "born_after", employer: "Ola Electric Mobility Limited", cin: "L74999KA2017PLC099619", expect: "L74999KA2017PLC099619", start: "2015-01-05", end: "2019-06-28", verdict: "verify", codes: ["born_after", "cin_year"] },
  { category: "born_after", employer: "Dreamplug Technologies Pvt. Ltd.", expect: "U93090MH2018PTC308253", start: "2016-02-29", end: "2020-10-15", verdict: "verify", codes: ["born_after"] },
  { category: "born_after", employer: "Meesho Limited", cin: "L74900KA2015PLC082263", expect: "L74900KA2015PLC082263", start: "2013-04-01", verdict: "verify", codes: ["born_after", "cin_year"] },
  { category: "born_after", employer: "Swiggy Limited", expect: "L74110KA2013PLC096530", start: "2011-11-14", end: "2016-01-29", verdict: "verify", codes: ["born_after"] },
  { category: "born_after", employer: "Razorpay Software Limited", cin: "U62099KA2013PLC097389", expect: "U62099KA2013PLC097389", start: "2011-06-20", end: "2015-12-31", verdict: "verify", codes: ["born_after", "cin_year"] },
  // 3 employers not on the register (invented names)
  { category: "not_on_register", employer: "Nexora Quantlytics Solutions Pvt. Ltd.", start: "2019-03-11", end: "2022-08-31", verdict: "verify", codes: ["not_found"] },
  { category: "not_on_register", employer: "Brightvane Talentsphere Services Pvt. Ltd.", start: "2017-07-03", end: "2021-02-26", verdict: "verify", codes: ["not_found"] },
  { category: "not_on_register", employer: "Veltrix Infoserve Technologies", start: "2020-01-06", end: "2023-04-30", verdict: "check", codes: ["not_found"] },
  // 2 CIN problems: CIN of another company; CIN encoding a later year (and not on the register)
  { category: "cin_mismatch", employer: "PhonePe Limited", cin: "U80902MH2012PTC258559", expect: "U67190KA2012PLC176031", start: "2016-09-01", end: "2020-03-31", verdict: "verify", codes: ["cin_other"] },
  { category: "cin_mismatch", employer: "Reliance Jio Infocomm Limited", cin: "U72900GJ2012PLC105869", expect: "U72900GJ2007PLC105869", start: "2010-04-12", end: "2014-09-30", verdict: "verify", codes: ["cin_unknown", "cin_year"] },
  // 2 struck-off employers
  { category: "struck_off", employer: "Durafast Automotive Private Limited", cin: "U34102AP2005PTC047854", expect: "U34102AP2005PTC047854", start: "2008-06-02", end: "2011-11-30", verdict: "check", codes: ["status"] },
  { category: "struck_off", employer: "Vaibhav Sky Scapes Limited", cin: "U45400AP2007PLC053922", expect: "U45400AP2007PLC053922", start: "2009-01-19", end: "2012-05-31", verdict: "check", codes: ["status"] },
  // 1 address cluster
  { category: "address_cluster", employer: "Kintsugi Technologies Private Limited", cin: "U62011AP2024PTC113629", expect: "U62011AP2024PTC113629", start: "2024-04-01", end: "2025-09-30", verdict: "check", codes: ["cluster"] },
  // 1 group-company restructure (amber, not red)
  { category: "group_restructure", employer: "Flipkart Internet Private Limited", expect: "U51109KA2012PTC066107", start: "2010-06-01", end: "2015-03-31", verdict: "check", codes: ["group_restructure"] },
  // 8 genuine: start after incorporation, Active
  { category: "genuine", employer: "Infosys Limited", cin: "L85110KA1981PLC013115", expect: "L85110KA1981PLC013115", start: "2010-07-12", end: "2014-11-30", verdict: "clear", codes: [] },
  { category: "genuine", employer: "Tata Consultancy Services Limited", cin: "L22210MH1995PLC084781", expect: "L22210MH1995PLC084781", start: "2012-08-06", end: "2018-02-28", verdict: "clear", codes: [] },
  { category: "genuine", employer: "Wipro Limited", cin: "L32102KA1945PLC020800", expect: "L32102KA1945PLC020800", start: "2014-01-20", end: "2016-06-30", verdict: "clear", codes: [] },
  { category: "genuine", employer: "Sorting Hat Technologies Private Limited", cin: "U72200KA2015PTC082063", expect: "U72200KA2015PTC082063", start: "2016-02-29", end: "2021-07-16", verdict: "clear", codes: [] },
  { category: "genuine", employer: "Paytm Payments Bank Limited", cin: "U65999DL2016PLC304713", expect: "U65999DL2016PLC304713", start: "2018-04-02", end: "2023-01-31", verdict: "clear", codes: [] },
  { category: "genuine", employer: "upGrad Education Private Limited", cin: "U80902MH2012PTC258559", expect: "U80902MH2012PTC258559", start: "2016-05-16", verdict: "clear", codes: [] },
  { category: "genuine", employer: "FSN E-Commerce Ventures Limited", cin: "L52600MH2012PLC230136", expect: "L52600MH2012PLC230136", start: "2015-10-01", end: "2019-12-31", verdict: "clear", codes: [] },
  { category: "genuine", employer: "ANI Technologies Pvt. Ltd.", cin: "U72900KA2010PTC086596", expect: "U72900KA2010PTC086596", start: "2013-09-09", end: "2017-08-25", verdict: "clear", codes: [] },
];

// ---- deterministic randomness ----
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261211);
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

const DESIGNATIONS = [
  "Software Engineer", "Senior Analyst", "Customer Support Executive", "Process Associate", "Business Analyst",
  "Team Lead", "Sales Executive", "Associate Consultant", "Data Analyst", "Product Manager", "Quality Analyst",
  "Accounts Executive", "Operations Executive", "Systems Engineer", "HR Executive", "Graphic Designer",
];
const SIGN_TITLES = ["Manager - Human Resources", "Authorised Signatory", "Head - HR Operations", "HR Business Partner"];
const NUMBER_WORDS = ["One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];

// ---- date styles used in Indian letters ----
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const parts = (iso: string) => iso.split("-").map(Number) as [number, number, number];
const p2 = (n: number) => String(n).padStart(2, "0");
const ord = (d: number) => d + (d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th");
const STYLES: ((iso: string) => string)[] = [
  (s) => { const [y, m, d] = parts(s); return `${p2(d)}/${p2(m)}/${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${p2(d)}-${p2(m)}-${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${d} ${MONTH[m - 1]} ${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${MON[m - 1]} ${d}, ${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${ord(d)} ${MONTH[m - 1]} ${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${p2(d)}-${MON[m - 1]}-${y}`; },
  (s) => { const [y, m, d] = parts(s); return `${p2(d)}.${p2(m)}.${y}`; },
];

function issueDate(c: Case): string {
  const base = c.end ?? "2026-11-01";
  const [y, m, d] = parts(base);
  const t = new Date(Date.UTC(y, m - 1, d + 1 + Math.floor(rand() * 20)));
  return t.toISOString().slice(0, 10);
}

interface Ctx {
  c: Case;
  person: string;
  pronoun: { sub: string; obj: string; pos: string };
  designation: string;
  signer: string;
  title: string;
  date: (iso: string) => string;
  letterhead: string;
  issued: string;
}

const cinLine = (c: Case) => (c.cin ? `CIN: ${c.cin}\n` : "");

const TEMPLATES: ((x: Ctx) => string)[] = [
  // Classic "to whomsoever" experience letter
  (x) => `${x.letterhead}
${cinLine(x.c)}
Date: ${x.date(x.issued)}

TO WHOMSOEVER IT MAY CONCERN

This is to certify that ${x.person} was employed with ${x.c.employer} as ${x.designation} from ${x.date(x.c.start)} to ${x.c.end ? x.date(x.c.end) : "date"}.

During ${x.pronoun.pos} tenure we found ${x.pronoun.obj} sincere and hardworking. We wish ${x.pronoun.obj} all the best.

For ${x.c.employer}

${x.signer}
${x.title}`,
  // Experience certificate, "worked with M/s."
  (x) => `${x.letterhead}
${cinLine(x.c)}
EXPERIENCE CERTIFICATE

Dated: ${x.date(x.issued)}

This is to certify that ${x.person} worked with M/s. ${x.c.employer} as ${x.designation} from ${x.date(x.c.start)} ${x.c.end ? `till ${x.date(x.c.end)}` : "till date"}.

${x.pronoun.sub[0].toUpperCase() + x.pronoun.sub.slice(1)} has been relieved of ${x.pronoun.pos} duties after completing all formalities.

Yours faithfully,
For ${x.c.employer}

${x.signer}
${x.title}`,
  // Tabular service certificate
  (x) => `${x.letterhead}
${cinLine(x.c)}
SERVICE CERTIFICATE

Date: ${x.date(x.issued)}

Employee Name: ${x.person}
Designation: ${x.designation}
Date of Joining: ${x.date(x.c.start)}
${x.c.end ? `Date of Relieving: ${x.date(x.c.end)}` : "Status: Currently working with us"}

The above employee was on the rolls of ${x.c.employer}. This certificate is issued at the request of the employee.

For ${x.c.employer}

${x.signer}
${x.title}`,
  // Relieving letter
  (x) => `${x.letterhead}
${cinLine(x.c)}
Date: ${x.date(x.issued)}

RELIEVING LETTER

Dear ${x.person},

This has reference to your resignation. You are relieved from the services of ${x.c.employer} with effect from the close of business hours.
Your period of service: from ${x.date(x.c.start)} to ${x.c.end ? x.date(x.c.end) : "date"}, last designation ${x.designation}.

We thank you for your contribution.

For ${x.c.employer}

${x.signer}
${x.title}`,
];

function letterhead(c: Case): string {
  const reg = c.expect ? byId(c.expect) : null;
  const where = reg?.state ? `Registered Office: ${reg.state}, India` : "Registered Office: India";
  return `${c.employer.toUpperCase()}\n${where}`;
}

const letters: { id: string; category: Category; employer: string; text: string }[] = [];
const results: CheckResult[] = [];
const problems: string[] = [];

CASES.forEach((c, i) => {
  const n = i + 1;
  const pron = pick([
    { sub: "he", obj: "him", pos: "his" },
    { sub: "she", obj: "her", pos: "her" },
    { sub: "they", obj: "them", pos: "their" },
  ]);
  const ctx: Ctx = {
    c,
    person: `Candidate ${p2(n)}`,
    pronoun: pron,
    designation: pick(DESIGNATIONS),
    signer: `Sample Signer ${NUMBER_WORDS[i % NUMBER_WORDS.length]}`,
    title: pick(SIGN_TITLES),
    date: pick(STYLES),
    letterhead: letterhead(c),
    issued: issueDate(c),
  };
  const text = TEMPLATES[i % TEMPLATES.length](ctx);
  const id = `S${p2(n)}`;
  const r = checkLetter({ id, text });
  letters.push({ id, category: c.category, employer: c.employer, text });
  results.push(r);

  // Self-check: the sample must say what it was built to say.
  const codes: string[] = r.flags.map((f) => f.code);
  if (r.verdict !== c.verdict) problems.push(`${id} ${c.employer}: verdict ${r.verdict}, want ${c.verdict} (${codes})`);
  for (const k of c.codes) if (!codes.includes(k)) problems.push(`${id} ${c.employer}: missing ${k} (${codes})`);
  if (r.extracted.start?.iso !== c.start) problems.push(`${id}: start read as ${r.extracted.start?.iso}, want ${c.start}`);
  if ((r.extracted.end?.iso ?? undefined) !== c.end) problems.push(`${id}: end read as ${r.extracted.end?.iso}, want ${c.end}`);
  if (c.expect && r.match?.id !== c.expect) problems.push(`${id}: matched ${r.match?.id}, want ${c.expect}`);
  if (!c.expect && resolveName(c.employer).match) problems.push(`${id}: invented name ${c.employer} is on the register`);
});

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const order: Record<Verdict, number> = { verify: 0, check: 1, clear: 2 };
const counts = { verify: 0, check: 0, clear: 0 };
for (const r of results) counts[r.verdict]++;

const out = {
  note: "These 24 letters are made up to show each check. Most name real companies, which did nothing wrong: a red letter claims a job that began before the company existed, quotes a CIN that is not the company's, or names a company that is not on the register.",
  generated: "2026-12-11",
  seed: 20261211,
  counts,
  letters: letters.sort((a, b) => order[results.find((r) => r.id === a.id)!.verdict] - order[results.find((r) => r.id === b.id)!.verdict]),
  results: results.sort((a, b) => order[a.verdict] - order[b.verdict]).map((r) => ({ ...r, ms: 0 })),
};
await Bun.write("public/sample.json", JSON.stringify(out, null, 1) + "\n");
console.log(`public/sample.json: ${letters.length} letters · Verify by hand ${counts.verify} · Check ${counts.check} · No conflict ${counts.clear}`);
