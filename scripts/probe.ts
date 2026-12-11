import { checkLetters } from "../server.ts";
const cases = JSON.parse(await Bun.file(process.argv[2]).text());
const out = await checkLetters(cases.map((c: any, i: number) => c.text ? { id: String(i), text: c.text } : { id: String(i), fields: c }));
for (const r of out) console.log(JSON.stringify({ e: r.extracted.employer, s: r.extracted.start?.latest, v: r.verdict, by: r.matchedBy, m: r.match && `${r.match.name} ${r.match.reg} ${r.match.status}`, f: r.flags.map((f) => f.level[0] + ":" + f.code + ":" + f.text.slice(0, 110)) }));
