// Totals over the four blind runs (first runs only), as quoted in the README.
// bun scripts/blind_runs.ts
import { readFileSync } from "fs";
const files = ["held_out_first_run", "held_out_2_first_run", "held_out_3_first_run", "held_out_4_first_run"];
type Row = { label: number; ours: number; llm_cautious: number; not_a_company?: boolean; founder?: boolean | null };
const rows: Row[] = files.flatMap((f) => readFileSync(`eval/${f}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)));
const fakes = rows.filter((r) => r.label === 1);
const real = rows.filter((r) => r.label === 0);
// "At companies": drops careers marked not_a_company: employers that by law are not on the company register
// (government bodies, statutory banks such as SBI, universities, foreign banks' branches, societies such as BCCI).
const atCo = real.filter((r) => !r.not_a_company);
const atCoEmployees = atCo.filter((r) => !r.founder);
const line = (name: string, s: Row[]) => `${name}: ${s.length}; Born-After flagged ${s.filter((r) => r.ours).length}, careful model ${s.filter((r) => r.llm_cautious).length}`;
console.log([line("fake employers", fakes), line("real careers", real), line("real careers at companies", atCo), line("  of them employees (founders left out)", atCoEmployees)].join("\n"));
