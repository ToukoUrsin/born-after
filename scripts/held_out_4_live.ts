export {};
// The 64 court-confirmed real jobs of blind test 4, sent to the live app as plain letters: how many leave "No conflict",
// and how many of those carry a register flag (the measure of the first run). Run: bun scripts/held_out_4_live.ts [base URL]
const BASE = process.argv[2] ?? "https://hk-aarambh-the-hr-hackath.fly.dev";
const REGISTER_FLAGS = new Set(["not_found", "born_after", "just_born", "cin_unknown", "cin_other", "cin_year"]);
const rows = (await Bun.file("eval/held_out_4_first_run.jsonl").text()).trim().split("\n").map((l) => JSON.parse(l)).filter((r: { label: number }) => r.label === 0);
const letters = rows.map((r: { employer: string; start: string }, i: number) => ({
  id: String(i),
  text: `${r.employer}\nIndia\n\nTo whom it may concern\n\nThis is to certify that Mr. A worked with us from ${r.start} till 2022.\n\nFor ${r.employer}\nHR Manager`,
}));
const out = (await (await fetch(BASE + "/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ letters }) })).json()) as { verdict: string; flags: { level: string; code: string }[] }[];
const notClear = out.filter((o) => o.verdict !== "clear");
const register = notClear.filter((o) => o.flags.some((f) => f.level !== "green" && REGISTER_FLAGS.has(f.code)));
console.log(`real jobs: ${rows.length}; not "No conflict": ${notClear.length} (red ${out.filter((o) => o.verdict === "verify").length}); with a register flag: ${register.length}`);
