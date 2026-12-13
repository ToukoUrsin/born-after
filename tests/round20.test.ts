import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);
const quick = (employer: string, start: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", fields: { employer, start } }])).then((r) => r[0]!);

test("household names on a quick check: one live large entity settles the name; a brand goes to its listed or large company", async () => {
  expect((await quick("Wipro", "2019-06-01")).verdict).toBe("clear");
  expect((await quick("IBM India", "2015-06-01")).verdict).toBe("clear");
  expect((await quick("Blue Dart", "2015-06-01")).match?.name).toBe("BLUE DART EXPRESS LIMITED");
  expect((await quick("Capgemini", "2015-06-01")).verdict).toBe("clear");
  expect((await quick("Startek", "2019-06-01")).verdict).toBe("clear");
  expect((await quick("Bajaj Allianz", "2015-06-01")).match?.name).toBe("BAJAJ GENERAL INSURANCE LIMITED");
});

test("Telugu and Bengali letters with words spelled unlike English; Hinglish with a misspelt name; OCR l for 1", async () => {
  const t = await run("హిందుజా గ్లోబల్ సొల్యూషన్స్ లిమిటెడ్\nహైదరాబాద్\n\nశ్రీ కిరణ్ 1 మార్చి 2016 నుండి 28 ఫిబ్రవరి 2020 వరకు మా సంస్థలో పనిచేశారు.");
  expect(t.match?.name).toBe("HINDUJA GLOBAL SOLUTIONS LIMITED");
  expect(t.extracted.end?.iso).toBe("2020-02-28");
  const b = await run("শ্রী অরিন্দম বসু আমাদের কোম্পানি উইপ্রো লিমিটেড-এ ১ জানুয়ারি ২০১৬ থেকে ৩১ ডিসেম্বর ২০১৯ পর্যন্ত কাজ করেছেন।");
  expect(b.match?.name).toBe("WIPRO LIMITED");
  expect(b.extracted.start?.iso).toBe("2016-01-01");
  expect((await run("humari company Tata Consultancy Servises mein Rohit ne 2015 se 2018 tak kaam kiya.")).match?.name).toBe("TATA CONSULTANCY SERVICES LIMITED");
  expect((await run("Infosys Limited\n\nMr. Ravi worked with us from 0l/06/2015 to 3l/12/2018.")).extracted.end?.iso).toBe("2018-12-31");
});
