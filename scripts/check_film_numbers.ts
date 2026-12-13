// Fails if any number in the film's captions or on-screen labels is missing from numbers.json "film".
// Run: bun scripts/check_film_numbers.ts CAPTIONS.txt ["LABEL TEXT" ...]
import { readFileSync } from "fs";
const film = JSON.parse(readFileSync("numbers.json", "utf8")).film;
if (!film) { console.error("numbers.json has no film section: run bun scripts/film_numbers.ts"); process.exit(1); }
const known = new Set<string>([...Object.values(film).filter((v) => typeof v === "number").map(String), ...Object.keys(film.facts ?? {})]);
const [capFile, ...labels] = process.argv.slice(2);
const text = [readFileSync(capFile!, "utf8").split("\n").slice(1).map((l) => l.replace(/^\d+(\.\d+)?s /, "")).join("\n"), ...labels].join("\n");
const found = [...text.replace(/hk-aarambh[^\s]*/g, "").replace(/Alt\+B/g, "").matchAll(/\d[\d,]*/g)].map((m) => m[0].replace(/,/g, ""));
const missing = found.filter((n) => !known.has(n));
console.log(`numbers in the film: ${[...new Set(found)].join(", ")}`);
if (missing.length) { console.error(`MISSING from numbers.json film: ${[...new Set(missing)].join(", ")}`); process.exit(1); }
console.log("all film numbers are in numbers.json");
