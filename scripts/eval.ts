// Real-label evaluation: Born-After against a plain language model, on labels the register did not make.
//   positives  eval/fake_employers*.jsonl   employers police, courts or news called fake (source URL + quote)
//   negatives  eval/genuine_*.jsonl         real careers from public bios (source URL + quote)
// A case counts as flagged when the check raises a register flag: not on the register, born after,
// or a CIN conflict. Writes eval/rows.jsonl and numbers.json (bootstrap 95% CIs, 2,000 resamples).
// Run: bun scripts/eval.ts   (OPENAI_BASE_URL/OPENAI_API_KEY only needed for uncached model calls)
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { checkLetters } from "../server.ts";
import { aliases, cachedAliases } from "../server/alias.ts";
import { openRegister, stats } from "../server/register.ts";

openRegister(process.env.MCA_DB);
const DIR = path.resolve(import.meta.dir, "../eval");
const read = (prefix: string) =>
  readdirSync(DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".jsonl"))
    .sort()
    .flatMap((f) => readFileSync(path.join(DIR, f), "utf8").trim().split("\n").filter(Boolean).map((l) => ({ ...JSON.parse(l), _file: f })));
// Collected after the method was frozen (11 Dec 2026 03:44 UTC) and run once without changes: the held-out set.
const HELD_OUT = new Set(["fake_employers_more.jsonl", "genuine_employees.jsonl"]);
// A second held-out set, collected by separate agents after the method was frozen at tag freeze-2 (11 Dec 2026) and run once.
const HELD_OUT_2 = new Set(["fake_employers_ho2.jsonl", "genuine_ho2.jsonl"]);
// A third, collected after tag freeze-3 with a narrower brief: names printed on fake experience documents, and careers from 2005 on.
const HELD_OUT_3 = new Set(["fake_employers_ho3.jsonl", "genuine_ho3.jsonl"]);
// A fourth, collected after tag freeze-4 (which added the "just born" flag): fake-document names, and employments at Indian
// companies established in court and tribunal judgments (ordinary employees, mostly of smaller firms).
const HELD_OUT_4 = new Set(["fake_employers_ho4.jsonl", "genuine_ho4.jsonl"]);

const seen = new Set<string>();
const uniq = <T extends { employer: string; start?: string }>(xs: T[]) =>
  xs.filter((x) => {
    const k = (x.employer + "|" + (x.start ?? "")).toLowerCase();
    return !seen.has(k) && !!seen.add(k);
  });
// A fake-employer source gives no claimed start: the letter was in use by the article date, so its employment began no later.
const pos = uniq(read("fake_employers").map((f) => ({ label: 1, employer: f.employer, start: f.claimed_start ?? f.date_published, url: f.url, held_out: HELD_OUT.has(f._file), held_out_2: HELD_OUT_2.has(f._file), held_out_3: HELD_OUT_3.has(f._file), held_out_4: HELD_OUT_4.has(f._file), kind: f.kind })));
const neg = uniq(
  read("genuine_").map((g) => ({
    label: 0,
    employer: g.employer,
    start: g.start,
    url: g.url,
    held_out: HELD_OUT.has(g._file),
    held_out_2: HELD_OUT_2.has(g._file),
    held_out_3: HELD_OUT_3.has(g._file),
    held_out_4: HELD_OUT_4.has(g._file),
    not_a_company: !!g.not_a_company,
    hard: !!g.hard_case,
    // The second set was collected as salaried employees only ("employee": true).
    founder: !g.employee && /found|started|launched|set up|establish|began|incorporat/i.test(g.quote ?? ""),
  })),
);

const CACHE = path.join(DIR, "llm_cache.json");
const cache: Record<string, { flag: boolean; reason: string }> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
const PROMPTS = {
  // Strict: asks the model what it believes.
  strict: (e: string, s?: string) =>
    `An Indian job candidate's experience letter says they worked at "${e}"${s ? ` starting ${s}` : ""}. Using what you know about Indian companies, is this claim likely false — the employer fake or not yet existing on that date? Reply only JSON: {"likely_false": true|false, "reason": "..."}`,
  // Cautious: asks whether to send it for manual checks.
  cautious: (e: string, s?: string) =>
    `An Indian job candidate's experience letter says they worked at "${e}"${s ? ` starting ${s}` : ""}. As an HR background-verification analyst, should this employer be flagged for manual verification because it may be fake, non-existent, or not yet existing at that start date? Reply only JSON: {"flag": true|false, "reason": "..."}`,
};
async function model(q: string): Promise<boolean | null> {
  if (cache[q]) return cache[q].flag;
  if (!process.env.OPENAI_API_KEY) return null;
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(process.env.OPENAI_BASE_URL + "/chat/completions", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + process.env.OPENAI_API_KEY },
        body: JSON.stringify({ model: process.env.OPENAI_MODEL ?? "gpt-6-luna", messages: [{ role: "user", content: q }], max_tokens: 300 }),
      });
      const j: any = await r.json();
      await Bun.sleep(2100);
      const o = JSON.parse(j.choices[0].message.content.match(/\{[\s\S]*\}/)[0]);
      cache[q] = { flag: !!(o.likely_false ?? o.flag), reason: o.reason };
      return cache[q].flag;
    } catch {
      await Bun.sleep(5000);
    }
  }
  return null;
}

const REGISTER_FLAGS = new Set(["not_found", "born_after", "just_born", "cin_unknown", "cin_other", "cin_year"]);
const rows: any[] = [];
for (const c of [...pos, ...neg]) {
  if (cachedAliases(c.employer) === undefined && process.env.OPENAI_API_KEY) {
    await aliases(c.employer);
    await Bun.sleep(2100);
  }
  const [res] = await checkLetters([{ id: c.employer, fields: { employer: c.employer, start: c.start } }]);
  const codes = res.flags.filter((f) => REGISTER_FLAGS.has(f.code)).map((f) => f.code);
  rows.push({
    ...c,
    ours: codes.length ? 1 : 0,
    red: res.flags.some((f) => f.level === "red") ? 1 : 0,
    codes,
    matched_by: res.matchedBy,
    match: res.match ? `${res.match.name} (${res.match.id}, ${res.match.reg})` : null,
    llm_strict: (await model(PROMPTS.strict(c.employer, c.start))) ? 1 : 0,
    llm_cautious: (await model(PROMPTS.cautious(c.employer, c.start))) ? 1 : 0,
  });
}
writeFileSync(CACHE, JSON.stringify(cache, null, 1));
writeFileSync(path.join(DIR, "rows.jsonl"), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");

// The second held-out set's first run is saved once and never rewritten: later changes cannot move its numbers.
const HO2_FILE = path.join(DIR, "held_out_2_first_run.jsonl");
if (!existsSync(HO2_FILE)) writeFileSync(HO2_FILE, rows.filter((r) => r.held_out_2).map((r) => JSON.stringify(r)).join("\n") + "\n");
const FIRST_RUN_2 = readFileSync(HO2_FILE, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const HO3_FILE = path.join(DIR, "held_out_3_first_run.jsonl");
if (!existsSync(HO3_FILE) && rows.some((r) => r.held_out_3)) writeFileSync(HO3_FILE, rows.filter((r) => r.held_out_3).map((r) => JSON.stringify(r)).join("\n") + "\n");
const FIRST_RUN_3 = existsSync(HO3_FILE) ? readFileSync(HO3_FILE, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const HO4_FILE = path.join(DIR, "held_out_4_first_run.jsonl");
if (!existsSync(HO4_FILE) && rows.some((r) => r.held_out_4)) writeFileSync(HO4_FILE, rows.filter((r) => r.held_out_4).map((r) => JSON.stringify(r)).join("\n") + "\n");
const FIRST_RUN_4 = existsSync(HO4_FILE) ? readFileSync(HO4_FILE, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];

const P0 = rows.filter((r) => r.label === 1);
const N0 = rows.filter((r) => r.label === 0);
const P = P0, N = N0;
type K = "ours" | "red" | "llm_strict" | "llm_cautious";
const rate = (xs: any[], k: K) => (xs.length ? xs.filter((r) => r[k]).length / xs.length : 0);
function rng(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
function withCi(k: K, P = P0, N = N0) {
  const R = rng(42);
  const rec: number[] = [];
  const fpr: number[] = [];
  for (let b = 0; b < 2000; b++) {
    rec.push(rate(P.map(() => P[Math.floor(R() * P.length)]), k));
    fpr.push(rate(N.map(() => N[Math.floor(R() * N.length)]), k));
  }
  const ci = (xs: number[]) => (xs.sort((a, b) => a - b), [r3(xs[50]), r3(xs[1949])]);
  return {
    caught_fake: { value: r3(rate(P, k)), ci95: ci(rec), n: P.length },
    false_alarm: { value: r3(rate(N, k)), ci95: ci(fpr), n: N.length },
    false_alarm_employees: r3(rate(N.filter((r) => !r.founder), k)),
    false_alarm_founders: r3(rate(N.filter((r) => r.founder), k)),
  };
}
const FIRST_RUN = readFileSync(path.join(DIR, "held_out_first_run.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
function heldOut(xs: any[], note: string) {
  // What a register lookup gives without the date: the same matching, flagging only "not on the register".
  xs = xs.map((r) => ({ ...r, lookup: (r.codes ?? []).includes("not_found") ? 1 : 0 }));
  const hp = xs.filter((r) => r.label === 1), hn = xs.filter((r) => r.label === 0);
  const cnt = (ys: any[], k: K) => ys.filter((r) => r[k]).length;
  const m = (k: K) => ({ ...withCi(k, hp, hn), fakes_flagged: cnt(hp, k), real_flagged: cnt(hn, k), real_employees_flagged: cnt(hn.filter((r) => !r.founder), k) });
  return {
    note,
    cases: { fake_employers: hp.length, genuine_tenures: hn.length, genuine_employees: hn.filter((r) => !r.founder).length },
    born_after_any_flag: m("ours"),
    born_after_red_only: m("red"),
    register_lookup_without_date: m("lookup" as K),
    plain_llm_strict: m("llm_strict"),
    plain_llm_cautious: m("llm_cautious"),
  };
}
const st = await stats();
const numbers = {
  generated: new Date().toISOString().slice(0, 10),
  register: { entities: st.total, companies: st.companies, llps: st.llps, source: "MCA company & LLP master data, exported 11 Dec 2026 (registrations to 3 Dec 2026)" },
  cases: { fake_employers: P.length, genuine_tenures: N.length, genuine_employees: N.filter((r) => !r.founder).length, genuine_founders: N.filter((r) => r.founder).length, genuine_hard: N.filter((r) => r.hard).length },
  born_after_any_flag: withCi("ours"),
  born_after_red_only: withCi("red"),
  plain_llm_strict: withCi("llm_strict"),
  plain_llm_cautious: withCi("llm_cautious"),
  // The headline held-out numbers are the first run, saved before any later change to the method.
  held_out: heldOut(FIRST_RUN, "Collected after the method was frozen at commit df3746f (11 Dec 2026) and run once; these rows are that run, saved in eval/held_out_first_run.jsonl."),
  held_out_2: heldOut(FIRST_RUN_2, "Second held-out set: 40 fake employers and 100 salaried careers collected by separate agents after the method was frozen at tag freeze-2 (11 Dec 2026), run once; rows in eval/held_out_2_first_run.jsonl."),
  held_out_2_companies_only: heldOut(FIRST_RUN_2.filter((r) => !r.not_a_company), "The same run without the 35 careers at employers that are not companies (SBI and other banks set up by an Act, RBI, ISRO, All India Radio, Indian Railways, BCCI, a foreign bank's branch): the company register cannot list them, marked before the run."),
  ...(FIRST_RUN_3.length
    ? {
        held_out_3: heldOut(FIRST_RUN_3, "Third held-out set: fake employers named on fake experience documents and salaried careers begun in 2005 or later, collected by separate agents after the method was frozen at tag freeze-3 (11 Dec 2026), run once; rows in eval/held_out_3_first_run.jsonl."),
        held_out_3_issuers_only: heldOut(FIRST_RUN_3.filter((r) => r.label === 0 || r.kind === "issuer"), "The same run with only the 10 fake-document names that were set up or used to issue false papers (shells, certificate sellers, firms that falsely showed borrowers as staff); the other 26 were real employers whose letters were forged, which no register check can catch. Split marked before the run."),
        held_out_3_companies_only: heldOut(FIRST_RUN_3.filter((r) => !r.not_a_company), "The same run without careers at employers that are not companies (banks set up by an Act, regulators, ministries, universities), marked before the run."),
      }
    : {}),
  ...(FIRST_RUN_4.length
    ? {
        held_out_4: heldOut(FIRST_RUN_4, "Fourth held-out set: fake employers named on fake experience documents, and employments at Indian companies established in court and tribunal judgments, collected by separate agents after the method was frozen at tag freeze-4 (11 Dec 2026), run once; rows in eval/held_out_4_first_run.jsonl."),
        held_out_4_issuers_only: heldOut(FIRST_RUN_4.filter((r) => r.label === 0 || r.kind === "issuer"), "The same run with only the fake-document names that were set up or used to issue false papers; real employers whose letters were forged are left out. Split marked by the collecting agent before the run."),
      }
    : {}),
  held_out_current_method: heldOut(rows.filter((r) => r.held_out), "The same held-out cases checked by the current method, after later fixes (renamed employers, aliases, namesakes). Not a fresh test: the fixes were made after seeing these cases."),
  baseline_model: process.env.OPENAI_MODEL ?? "gpt-6-luna",
  note: "Labels come from police, court and news reports (fakes) and public bios (genuine), not from the register. 'Founders' are bios that describe starting the company; their pre-incorporation months are flagged by design.",
};
writeFileSync(path.resolve(import.meta.dir, "../numbers.json"), JSON.stringify(numbers, null, 2) + "\n");
console.log(JSON.stringify(numbers, null, 2));
