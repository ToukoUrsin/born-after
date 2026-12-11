// Re-ask the model for cached trade names whose suggestions the register does not confirm (prompt now asks for current names after renames).
import { readFileSync, writeFileSync } from "node:fs";
import { aliases, aliasKey } from "../server/alias.ts";
import { resolveName } from "../server/register.ts";
const FILE = process.env.ALIAS_CACHE ?? "data-cache/aliases.json";
const extra: string[] = process.argv.slice(2);
const cache: Record<string, string[]> = JSON.parse(readFileSync(FILE, "utf8"));
const stale = Object.keys(cache).filter((k) => !cache[k].some((n) => resolveName(n).via === "exact"));
for (const k of [...stale, ...extra.map(aliasKey)]) {
  const before = cache[k];
  delete cache[k];
  writeFileSync(FILE, JSON.stringify(cache, null, 1));
  // aliases() re-reads nothing: it uses its module cache, so clear it there too.
  const out = await aliases(k, true);
  cache[k] = out;
  console.log(k, JSON.stringify(before), "->", JSON.stringify(out));
  await Bun.sleep(2100);
}
writeFileSync(FILE, JSON.stringify(cache, null, 1));
