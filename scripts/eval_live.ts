export {};
// Re-runs every row of eval/rows.jsonl against the live app's /api/check (no register file needed) and compares
// the result with the committed one. Run: bun scripts/eval_live.ts [base URL]
const BASE = process.argv[2] ?? "https://hk-aarambh-the-hr-hackath.fly.dev";
const REGISTER_FLAGS = new Set(["not_found", "born_after", "just_born", "cin_unknown", "cin_other", "cin_year"]);
type Row = { label: number; employer: string; start: string; ours: number };
const rows: Row[] = (await Bun.file("eval/rows.jsonl").text()).trim().split("\n").map((l) => JSON.parse(l));
let same = 0, fakes = 0, fakesFlagged = 0, real = 0, realFlagged = 0;
const diffs: string[] = [];
for (let i = 0; i < rows.length; i += 100) {
  const batch = rows.slice(i, i + 100);
  const res = await fetch(BASE + "/api/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ letters: batch.map((r, k) => ({ id: String(i + k), fields: { employer: r.employer, start: r.start } })) }),
  });
  const out = (await res.json()) as { id: string; flags: { code: string }[] }[];
  for (const o of out) {
    const r = rows[Number(o.id)]!;
    const ours = o.flags.some((f) => REGISTER_FLAGS.has(f.code)) ? 1 : 0;
    if (ours === r.ours) same++; else diffs.push(`${r.employer} (${r.start}): live ${ours}, committed ${r.ours}`);
    if (r.label === 1) { fakes++; fakesFlagged += ours; } else { real++; realFlagged += ours; }
  }
}
console.log(`rows: ${rows.length}; live answer equals the committed one: ${same}`);
console.log(`live: ${fakesFlagged} of ${fakes} fake employers flagged, ${realFlagged} of ${real} real careers flagged`);
if (diffs.length) console.log("differences:\n" + diffs.join("\n"));
