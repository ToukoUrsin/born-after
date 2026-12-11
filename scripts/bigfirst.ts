// Writes data-cache/bigfirst.json: first word -> CIN of the largest live company (paid-up ₹50 crore or more) starting with it.
import { writeFileSync } from "node:fs";
import path from "node:path";
process.env.BIGFIRST_FILE = "/nonexistent";
const { bigFirstIds } = await import("../server/register.ts");
const m = bigFirstIds();
writeFileSync(path.resolve(import.meta.dir, "../data-cache/bigfirst.json"), JSON.stringify(Object.fromEntries(m)) + "\n");
console.log(m.size, "first words");
