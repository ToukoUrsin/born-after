import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("two employers in one letter: each takes its own dates and both are checked", async () => {
  const r = await run("This is to certify that Mr. Ravi worked with Wipro Limited from 2010 to 2012 and later joined Zomato Private Limited from 2006 to 2009.");
  expect(r.verdict).toBe("verify");
  expect(r.flags.some((f) => f.code === "born_after" && f.level === "red")).toBe(true);
  const r2 = await run("This is to certify that Mr. Ravi worked with Infosys Limited from 2010 to 2012 and later joined Zomato Private Limited from 2006 to 2009.");
  expect(r2.flags.some((f) => f.level === "red" && /Zomato|ETERNAL/i.test(f.text + (r2.match?.name ?? "")))).toBe(true);
});

test("a large company's first word points at that company", async () => {
  expect((await run("Mr. A worked with Infosys Technolgies Ltd from 1 June 2010 to 31 May 2014.")).flags.some((f) => f.text.includes("INFOSYS LIMITED"))).toBe(true);
  expect((await run("Mr. A worked with Sodexo Food Solutions India Private Limited from 1 June 2012 to 31 May 2016.")).flags.some((f) => f.text.includes("SODEXO INDIA SERVICES"))).toBe(true);
});
