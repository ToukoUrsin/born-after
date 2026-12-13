// Writes numbers.json "film": every number the film and the submission quote, measured on this commit.
// First-run totals come from the committed first-run files; "today" re-checks blind test 4's real jobs as plain letters.
// Run: bun scripts/film_numbers.ts   (needs data/mca.db)
import { readFileSync, writeFileSync } from "fs";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";
type Row = { label: number; ours: number; llm_cautious: number; employer: string; start: string; not_a_company?: boolean };
const load = (f: string): Row[] => readFileSync(`eval/${f}.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l));
const all = ["held_out_first_run", "held_out_2_first_run", "held_out_3_first_run", "held_out_4_first_run"].flatMap(load);
const h4 = load("held_out_4_first_run");
const fakes = all.filter((r) => r.label === 1), real = all.filter((r) => r.label === 0), atCo = real.filter((r) => !r.not_a_company);
const h4real = h4.filter((r) => r.label === 0);
const today = await rulesOnly.run(true, () => checkLetters(h4real.map((r, i) => ({ id: String(i), text: `${r.employer}\nIndia\n\nTo whom it may concern\n\nThis is to certify that Mr. A worked with us from ${r.start} till 2022.\n\nFor ${r.employer}\nHR Manager` }))));
const film = {
  blind_tests: 4,
  fake_employers: fakes.length,
  fake_employers_flagged: fakes.filter((r) => r.ours).length,
  fake_employers_flagged_model: fakes.filter((r) => r.llm_cautious).length,
  real_careers_at_companies: atCo.length,
  real_careers_at_companies_flagged: atCo.filter((r) => r.ours).length,
  real_careers_at_companies_flagged_model: atCo.filter((r) => r.llm_cautious).length,
  test4_real_jobs: h4real.length,
  test4_real_flagged: h4real.filter((r) => r.ours).length,
  test4_real_flagged_model: h4real.filter((r) => r.llm_cautious).length,
  test4_real_sent_to_check_today_as_letters: today.filter((o) => o.verdict !== "clear").length,
  register_entities: 3884608,
  // Dates the film states, each with its source (not measurements).
  facts: {
    "2015": "Bengaluru racket, Deccan Chronicle 10 Jun 2015",
    "2014": "Bengaluru certificate racket naming Cionix, E-Beam, Tarangi, Times of India 1 Oct 2014",
    "2026": "CIONIX INNOVATIONS SERVICES LLP (ACX-4170) registered 20 Apr 2026, MCA register",
  },
};
const numbers = JSON.parse(readFileSync("numbers.json", "utf8"));
numbers.film = film;
writeFileSync("numbers.json", JSON.stringify(numbers, null, 2) + "\n");
console.log(JSON.stringify(film));
process.exit(0);
