// Runs inputs.jsonl ({id, input:{letters}}) through the same check the server runs, against the local register.
import { readFileSync } from "node:fs";
import { checkLetters } from "../server.ts";
import { openRegister } from "../server/register.ts";
openRegister(process.env.MCA_DB);
const rows = readFileSync(process.argv[2], "utf8").trim().split("\n").map((l) => JSON.parse(l));
for (const r of rows) {
  if (process.env.PACE_MS) await Bun.sleep(Number(process.env.PACE_MS)); // the LLM endpoint allows 30 requests a minute
  const [res] = await checkLetters(r.input.letters);
  if (!res) { console.log(r.id, "NO RESULT"); continue; }
  console.log(r.id, "|", res.extracted.employer, "|", res.extracted.start?.iso, "|", res.verdict, "|", res.matchedBy, "|", res.match ? res.match.name + " " + res.match.reg + " " + res.match.status : "-", "|", res.flags.map((f) => f.level[0] + ":" + f.code).join(","));
}
