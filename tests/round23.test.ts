import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";
import { splitLetters } from "../shared/split.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("'employed in our organisation X', Tamil Ashok Leyland, 'certificate from' an agency, run-in letterhead", async () => {
  expect((await run("Mr. Rohit was employed in our organisation Bajaj Finance Limited as Sales Officer from 1 June 2015 to 31 May 2018.")).verdict).toBe("clear");
  expect((await run("அசோக் லேலண்ட் லிமிடெட்\nசென்னை\n\nதிரு. ராஜா 2012 ஜனவரி முதல் 2016 டிசம்பர் வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.")).match?.name).toBe("ASHOK LEYLAND LIMITED");
  expect((await run("Experience certificate from Sai Krupa Manpower Services, Pune\n\nRavi worked as Security Guard from 1 June 2016 to 31 May 2019.")).extracted.employer).toBe("Sai Krupa Manpower Services");
  expect((await run("State Bank of India. This is to certify that Mr. Prakash worked as Probationary Officer from 1 July 2008 to 30 June 2012.")).extracted.employer).toBe("State Bank of India");
});

test("no false red or false green: a near-spelling born later is amber; a statutory body is amber; a trade name gets no company guess", async () => {
  const s = await run("Mr. A worked with Sunrise Global Solutions Pvt Ltd from 1 June 2010 to 31 May 2013.");
  expect(s.flags.some((f) => f.level === "red")).toBe(false);
  expect((await run("Mr. K worked with State Bank of India as Clerk from 1 April 2010 to 31 March 2015.")).verdict).toBe("check");
  expect((await run("Balaji Traders, Chennai\n\nRavi worked with us as Helper from 1 June 2015 to 31 May 2018.")).match).toBeNull();
});

test("two letters pasted together are split", () => {
  const t = "INFOSYS LIMITED\n\nEXPERIENCE CERTIFICATE\n\nThis is to certify that A worked with us from 1 June 2010 to 31 May 2014.\n\nFor Infosys Limited\nAuthorised Signatory\n\nCONCENTRIX DAKSH SERVICES INDIA PRIVATE LIMITED\n\nEXPERIENCE CERTIFICATE\n\nThis is to certify that B worked with us from 1 June 2015 to 31 May 2018.";
  const p = splitLetters(t);
  expect(p.length).toBe(2);
  expect(p[1]!.startsWith("CONCENTRIX")).toBe(true);
  expect(splitLetters("A\n---\nB").length).toBe(2);
});
