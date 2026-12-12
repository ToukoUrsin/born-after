import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { extract } from "../server/extract.ts";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";
import { docxText, UnsupportedFile } from "../src/lib/docx.ts";

test("a Word .docx letter is read as text", async () => {
  const buf = readFileSync(new URL("./fixtures/letter.docx", import.meta.url));
  const text = await docxText(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  expect(text).toContain("worked with Wipro Limited from 1 June 2010");
  expect(text).toContain("R&D\tHR");
});

test("a file that is not a zip is unsupported", async () => {
  await expect(docxText(new TextEncoder().encode("hello, not a zip file at all, just text").buffer)).rejects.toBeInstanceOf(UnsupportedFile);
});

test("a relieving date written before the joining date is the end", () => {
  const ex = extract("Genpact India Private Limited\n15/07/2019\n\nRELIEVING LETTER\n\nDear Rahul Sharma,\nThis is to inform you that you have been relieved from the services of Genpact India Private Limited with effect from close of business hours on 15/07/2019. You joined us on 02/01/2016 as Process Associate.\n\nFor Genpact India Private Limited\nHR");
  expect(ex.start?.iso).toBe("2016-01-02");
  expect(ex.end?.iso).toBe("2019-07-15");
  expect(ex.designation).toBe("Process Associate");
});

test("the designation stops at the end of its line", () => {
  const ex = extract("This is to certify that Mr. Rahul Sharma was employed with Allsec Technologies Limited from 1 March 2015 to 30 June 2019 as Process Associate.\n\nFor Allsec Technologies Limited\nHR Manager");
  expect(ex.designation).toBe("Process Associate");
});

test("a lookalike names the word that is one letter off", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "This is to certify that Mr Ravi worked with Nexgen Infotech Solutions Pvt Ltd from 1 March 2015 to 30 June 2019 as Process Associate." }]));
  const f = r!.flags.find((x) => x.code === "near_name");
  expect(f?.text).toContain('its first word "Nexgen" is one letter off');
});

test("renamed listed employers resolve to their current register names", async () => {
  const [a, b] = await rulesOnly.run(true, () => checkLetters([
    { id: "1", text: "This is to certify that Mr Ravi worked with Allsec Technologies Limited from 1 March 2015 to 30 June 2019 as Process Associate." },
    { id: "2", text: "This is to certify that Mr Ravi worked with ICICI Prudential Life Insurance Company Limited from 1 March 2015 to 30 June 2019 as Sales Manager." },
  ]));
  expect(a!.match?.name).toBe("ALLDIGI TECH LIMITED");
  expect(b!.match?.name).toBe("ICICI LIFE INSURANCE LIMITED");
  expect(a!.verdict).not.toBe("red");
});

test("an amalgamated employer says the register has no merger date", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "This is to certify that Mr Ravi worked with Wipro BPO Solutions Limited from 1 March 2016 to 30 June 2019 as Process Associate." }]));
  expect(r!.flags.some((f) => f.code === "status" && /no merger date/.test(f.text))).toBe(true);
});

test("a script block in pasted text is not part of the employer", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "This is to certify that Mr Ravi worked with <script>alert(2)</script> Vexora Infotech Private Limited from 1 March 2015 to 30 June 2019 as Process Associate." }]));
  expect(r!.extracted.employer).toBe("Vexora Infotech Private Limited");
});

test("a year the letter gives alone stays a year", async () => {
  const { asWritten } = await import("../server/llm.ts");
  const { parseDate } = await import("../server/dates.ts");
  expect(asWritten(parseDate("2018-01-01"), "Ramesh ne 2018 se 2023 tak kaam kiya")?.precision).toBe("year");
  expect(asWritten(parseDate("2018-03-01"), "from March 2018 to 2023")?.precision).not.toBe("year");
});
