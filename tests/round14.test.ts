import { expect, test } from "bun:test";
import { extract } from "../server/extract.ts";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const letter = (employer: string) => `This is to certify that Mr Ravi worked with ${employer} from 1 March 2004 to 30 June 2008 as Process Associate.`;

test("old legal names of renamed employers are green, with a note that reads as a sentence", async () => {
  const rs = await rulesOnly.run(true, () => checkLetters(["Infosys Technologies Limited", "ICICI OneSource Limited", "HDFC Standard Life Insurance Company Limited", "UTI Bank Limited", "Allsec Technologies Limited"].map((e, i) => ({ id: String(i), text: letter(e) }))));
  for (const r of rs) {
    expect(r.verdict).toBe("clear");
    const f = r.flags.find((x) => x.code === "alias")!;
    expect(f.text).toMatch(/^"[^"]+" was renamed /);
  }
});

test("a sign-off that shortens Limited to Ltd is not a second employer", () => {
  const ex = extract(letter("Firstsource Solutions Limited") + "\n\nFor Firstsource Solutions Ltd.\nAuthorised Signatory");
  expect(ex.others).toBeUndefined();
});

test("an invented Pvt Ltd name is not matched to a firm that shares only its first word", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "SUNSHINE INFOTECH SOLUTIONS PVT LTD\nThis is to certify that Mr. Ravi worked with us from 1 June 2015 to 2 May 2018." }]));
  expect(r!.flags.some((x) => x.code === "brand")).toBe(false);
  expect(r!.verdict).toBe("verify");
});

test("a letterhead name followed by a full stop on the same line is read", () => {
  expect(extract("Tata Consultancy Servises Limited. This is to certify that Ms. Ritu worked as IT Analyst from 3 March 2014 to 5 May 2016.").employer).toBe("Tata Consultancy Servises Limited");
});
