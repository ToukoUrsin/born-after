import { expect, test } from "bun:test";
import { extract } from "../server/extract.ts";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("dates: apostrophe years, month/year, DOJ and DOL on one line", () => {
  const a = extract("Hinduja Global Solutions Limited\n\nMr. Arun was employed with us, tenure Jun'17 – Jan'20, as Voice Process Executive.");
  expect([a.start?.iso, a.end?.iso]).toEqual(["2017-06-01", "2020-01-01"]);
  const b = extract("DELHIVERY PVT LTD\n\nMr. Raju worked with us as Delivery Associate from 03/2015 to 08/2018.");
  expect([b.start?.iso, b.end?.iso]).toEqual(["2015-03-01", "2018-08-01"]);
  const c = extract("Company: Safexpress Private Limited\nDOJ: 12/06/2017   DOL: 05/01/2020");
  expect([c.start?.iso, c.end?.iso]).toEqual(["2017-06-12", "2020-01-05"]);
});

test("'Experience certificate from X LLP' names the employer", () => {
  expect(extract("Experience certificate from Grant Thornton Bharat LLP\n\nMs. Kavya was an Associate from 01/07/2013 to 30/06/2016.").employer).toBe("Grant Thornton Bharat LLP");
});

test("Hinglish and Tamil letters are read by the rules alone", async () => {
  const h = await run("Ye pramanit kiya jata hai ki Ravi ne humari company Amazon Seller Services Private Limited mein 1 June 2016 se 30 May 2019 tak kaam kiya.");
  expect(h.match?.name).toBe("AMAZON SELLER SERVICES PRIVATE LIMITED");
  expect(h.extracted.end?.iso).toBe("2019-05-30");
  const t = await run("சுந்தரம் ஃபைனான்ஸ் லிமிடெட்\nசென்னை\n\nஅனுபவ சான்றிதழ்\n\nதிரு. ரமேஷ் 01.04.2012 முதல் 31.03.2016 வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.");
  expect(t.match?.name).toBe("SUNDARAM FINANCE LIMITED");
  expect([t.extracted.start?.iso, t.extracted.end?.iso]).toEqual(["2012-04-01", "2016-03-31"]);
});

test("Ola, Shriram Transport Finance and Big Basket map to their registered companies without the model", async () => {
  expect((await run("Sunil worked with Ola as Driver Partner Manager from 1 June 2016 to 31 May 2019.")).match?.name).toBe("ANI TECHNOLOGIES PRIVATE LIMITED");
  expect((await run("Shriram Transport Finance Company Limited\n\nMr. Rao worked with us from 1 April 2012 to 31 March 2016.")).match?.name).toBe("SHRIRAM FINANCE LIMITED");
  expect((await run("Ms. Asha worked with Big Basket as Picker from 1 June 2017 to 31 May 2019.")).match?.name).toBe("SUPERMARKET GROCERY SUPPLIES PRIVATE LIMITED");
});

test("a misspelt division of a big company is amber, not red; an end date in the future is amber", async () => {
  const w = await run("Wipro Technologis Limited, Sarjapur Road, Bengaluru\n\nMr. Ravi worked with us from 1 June 2015 to 31 May 2018 as Engineer.");
  expect(w.verdict).toBe("check");
  const f = await run("Mr. Ravi worked with Infosys Limited from 1 January 2025 to 1 January 2028 as Engineer.");
  expect(f.flags.some((x) => x.code === "start_future")).toBe(true);
});
