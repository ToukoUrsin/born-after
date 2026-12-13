import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("a renamed company's own CIN is that company under its former name, not another company's CIN", async () => {
  const r = await run("IDEA CELLULAR LIMITED\nCIN: L32100GJ1996PLC030976\n\nMr. Raj worked with us as Sales Manager from 10 June 2005 to 31 August 2018.");
  expect(r.match?.name).toBe("VODAFONE IDEA LIMITED");
  expect(r.flags.some((f) => f.level === "red")).toBe(false);
  // A fake name with a big company's CIN stays red.
  const f = await run("Cionix Technologies Private Limited\nCIN: L85110KA1981PLC013115\n\nMr. A worked with us from 1 June 2012 to 31 May 2014.");
  expect(f.flags.some((x) => x.code === "cin_other" && x.level === "red")).toBe(true);
});

test("old names of telecom and retail employers; a brand before the legal name; a large group's young subsidiary", async () => {
  expect((await run("Ms. Asha worked with Bharti Tele-Ventures Limited from 1 June 2001 to 31 May 2005.")).match?.name).toBe("BHARTI AIRTEL LIMITED");
  expect((await run("Mr. K worked with Hutchison Essar Limited from 1 June 2005 to 31 May 2007.")).match?.name).toBe("VODAFONE IDEA LIMITED");
  expect((await run("Ms. P worked at Big Bazaar, Pantaloon Retail (India) Limited from 1 June 2006 to 31 May 2009.")).match?.name).toBe("FUTURE ENTERPRISES LIMITED");
  expect((await run("Mr. R worked with Amazon Development Centre (India) Private Limited from 1 July 2006 to 30 June 2010.")).verdict).toBe("clear");
  expect((await run("Mr. Kulkarni served State Bank of India as Clerk from 1 April 2010 to 31 March 2015.")).flags.some((f) => f.code === "outside_register")).toBe(true);
  expect((await run("Experience Letter\nM/s Sharma Enterprises, Lucknow\nThis is to certify that Deepak worked with us as Helper from April 2014 to March 2017.")).extracted.employer).toBe("Sharma Enterprises");
});

