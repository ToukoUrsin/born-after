// Format test for frontline letters: made-up letters from small shops, agencies and transport firms, in the plain formats
// frontline candidates bring. Not a detection test (there are no fakes here): it measures whether the employer is read and how
// often a plain small-firm letter is marked red. Writes eval/frontline.json.
import { checkLetters } from "../server.ts";
import { writeFileSync } from "node:fs";
import path from "node:path";

const NAMES = ["Shree Balaji Enterprises", "Sai Traders", "Om Sai Agencies", "Sharma Enterprises", "Gupta Traders", "Krishna Enterprises",
  "Jai Mata Di Traders", "Ganesh Agencies", "Laxmi Stores", "Royal Transport Company", "Tiger Security Services", "Shiv Shakti Enterprises",
  "Hanuman Traders", "Sri Venkateswara Agencies", "Ambika Enterprises", "New India Traders", "Patel Brothers", "Mehta & Sons",
  "Annapurna Caterers", "Sunrise Courier Services"];
const CITIES = ["Lucknow", "Pune", "Chennai", "Jaipur", "Indore", "Patna", "Surat", "Kochi", "Nagpur", "Bhopal"];
const ROLES = ["telecaller", "delivery executive", "sales executive", "store helper", "security guard", "driver", "accounts assistant", "cashier"];
const PEOPLE = ["Anita Verma", "Ravi Kumar", "Imran Khan", "Priya Nair", "Sunil Yadav", "Kavita Joshi", "Arjun Das", "Meena Pillai"];
const pick = <T>(xs: T[], i: number) => xs[i % xs.length];
const letters: { id: string; text: string; employer: string; form: string }[] = [];
NAMES.forEach((n, i) => {
  const city = pick(CITIES, i), role = pick(ROLES, i), who = pick(PEOPLE, i), y = 2008 + (i % 12);
  letters.push({ id: `p${i}`, employer: n, form: "one line",
    text: `Experience Certificate\n\n${who} worked as ${role} at ${n}, ${city} from 01/06/${y} to 31/03/${y + 3}. We wish them well.\n\nFor ${n}\nProprietor` });
  letters.push({ id: `q${i}`, employer: n, form: "to whom it may concern",
    text: `${n.toUpperCase()}\nShop ${10 + i}, Main Market, ${city}\n\nTO WHOM IT MAY CONCERN\n\nThis is to certify that ${who} was employed with us as ${role} from April ${y} to March ${y + 2}. Their work and conduct were good.\n\nFor ${n}\nAuthorised Signatory` });
});
const res = await checkLetters(letters.map(({ id, text }) => ({ id, text })));
const rows = res.map((r) => {
  const l = letters.find((x) => x.id === r.id)!;
  return { id: r.id, employer: l.employer, form: l.form, read: r.extracted.employer ?? null, verdict: r.verdict, codes: r.flags.map((f) => `${f.level}:${f.code}`) };
});
const read = rows.filter((r) => r.read && r.read.toLowerCase().replace(/\W/g, "") === r.employer.toLowerCase().replace(/\W/g, "")).length;
const red = rows.filter((r) => r.verdict === "verify").length;
const out = { note: "Made-up frontline letters (small shops, agencies, transport firms) in two plain formats. Not real outcomes: a format and false-red test.", letters: rows.length, employer_read: read, red, check: rows.filter((r) => r.verdict === "check").length, clear: rows.filter((r) => r.verdict === "clear").length, rows };
writeFileSync(path.resolve(import.meta.dir, "../eval/frontline.json"), JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify({ letters: out.letters, employer_read: read, red, check: out.check, clear: out.clear }));
for (const r of rows) if (r.verdict === "verify" || r.read?.toLowerCase().replace(/\W/g, "") !== r.employer.toLowerCase().replace(/\W/g, "")) console.log(JSON.stringify(r));
