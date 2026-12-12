import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("Kannada and Telugu letters are read through their Devanagari twins", async () => {
  const k = await run("ಇನ್ಫೋಸಿಸ್ ಲಿಮಿಟೆಡ್\nಬೆಂಗಳೂರು\n\nಶ್ರೀ ರಮೇಶ್ ಅವರು 01/04/2014 ರಿಂದ 31/03/2018 ರವರೆಗೆ ನಮ್ಮ ಸಂಸ್ಥೆಯಲ್ಲಿ ಕೆಲಸ ಮಾಡಿದ್ದಾರೆ.");
  expect(k.match?.name).toBe("INFOSYS LIMITED");
  expect([k.extracted.start?.iso, k.extracted.end?.iso]).toEqual(["2014-04-01", "2018-03-31"]);
  const t = await run("విప్రో లిమిటెడ్\nహైదరాబాద్\n\nశ్రీ సురేష్ 01/06/2013 నుండి 31/05/2017 వరకు మా సంస్థలో పనిచేశారు.");
  expect(t.match?.name).toBe("WIPRO LIMITED");
});

test("Hindi: 'श्री X ने <company> में' names the company, not the person", async () => {
  const r = await run("प्रमाणित किया जाता है कि श्री राजेश कुमार ने इन्फोसिस लिमिटेड में 1 जनवरी 2015 से 31 दिसंबर 2018 तक कार्य किया।");
  expect(r.match?.name).toBe("INFOSYS LIMITED");
});

test("old legal names and brands from sourced notes: Byjus, Fashnear, Zomato Media", async () => {
  const [b] = await rulesOnly.run(true, () => checkLetters([{ id: "1", fields: { employer: "Byjus", start: "2018-06-01" } }]));
  expect(b!.match?.name).toBe("THINK & LEARN PRIVATE LIMITED");
  expect((await run("Ms. Riya worked with Fashnear Technologies Private Limited from 1 April 2019 to 31 March 2022.")).match?.name).toBe("MEESHO LIMITED");
  expect((await run("Mr. Aman worked with Zomato Media Private Limited from 1 June 2016 to 31 May 2018.")).match?.name).toBe("ETERNAL LIMITED");
});

test("a site after the name ('Zepto dark store') is not part of the employer", async () => {
  expect((await run("Mr. Vikram worked with Zepto dark store, Andheri as Picker from 1 August 2022 to 31 July 2024.")).match?.name).toBe("ZEPTO LIMITED");
});
