// Re-asks the model for every cached alias with the current prompt (after a prompt change). 30 requests a minute.
import { readFileSync } from "node:fs";
import { aliases } from "../server/alias.ts";
const keys = Object.keys(JSON.parse(readFileSync(process.env.ALIAS_CACHE ?? "data-cache/aliases.json", "utf8")));
let changed = 0;
for (const k of keys) {
  const before = JSON.stringify(JSON.parse(readFileSync(process.env.ALIAS_CACHE ?? "data-cache/aliases.json", "utf8"))[k]);
  const after = JSON.stringify(await aliases(k, true));
  if (before !== after) changed++;
  await Bun.sleep(2100);
}
console.log(keys.length, "names,", changed, "changed");
