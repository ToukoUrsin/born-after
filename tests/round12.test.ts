import { expect, test } from "bun:test";
import { extract } from "../server/extract.ts";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

test("a Hindi header date is the letter's date, not the start", () => {
  const ex = extract("दिनांक: 10/05/2016\n\nप्रमाणित किया जाता है कि श्री राहुल शर्मा ने 01/06/2012 से 30/04/2016 तक कार्य किया।");
  expect(ex.issued?.iso).toBe("2016-05-10");
  expect(ex.start?.iso).toBe("2012-06-01");
  expect(ex.end?.iso).toBe("2016-04-30");
});

test("an inline 'Date:' after a sentence is the letter's date", () => {
  const ex = extract("SHARMA KIRANA STORES, Indore. GSTIN: 23ABCPS1234D1Z9. Date: 15/06/2014. This is to certify that Mr Ravi worked with us as a helper from 01/04/2011 to 31/05/2014.");
  expect(ex.issued?.iso).toBe("2014-06-15");
  expect(ex.start?.iso).toBe("2011-04-01");
});

test("'Joining date:' is not the letter's date", () => {
  const ex = extract("This is to certify that Mr Ravi worked with Wipro Limited. Joining date: 01/04/2011. Relieving date: 31/05/2014.");
  expect(ex.issued).toBeUndefined();
});

test("a description is not an employer name", () => {
  expect(extract("I worked at a call center in Noida for some time").employer).toBeUndefined();
});

test("a later job in the same text is named", () => {
  const ex = extract("This is to certify that Ms Priya worked with Wipro Limited from 1 June 2010 to 31 May 2012, and then with Cionix Technologies Private Limited from 1 June 2012 to 30 June 2014.");
  expect(ex.employer).toBe("Wipro Limited");
  expect(ex.others).toEqual(["Cionix Technologies Private Limited"]);
});

test("a place in the firm or a bare legal form is not another employer", () => {
  expect(extract("This is to certify that Mr Arun worked with Safexpress Private Limited at our Gurgaon hub from 1 March 2015 to 31 March 2019 as Loader.").others).toBeUndefined();
});

test("a GSTIN held by a person makes the shop a proprietorship", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "This is to certify that Mr Deepak worked with Om Sai Logistics, Indore (GSTIN 23ABCPS1234D1Z9) from 1 April 2015 to 31 March 2018 as Driver." }]));
  expect(r!.flags.some((f) => f.code === "namesake" && /held by a person/.test(f.text))).toBe(true);
  expect(r!.flags.some((f) => f.code === "just_born" || f.code === "other_state")).toBe(false);
});

test("Aegis Customer Support Services before 2017 points to Aegis Ltd", async () => {
  const [r] = await rulesOnly.run(true, () => checkLetters([{ id: "1", text: "This is to certify that Ms Neha worked with Aegis Customer Support Services Private Limited from 1 August 2016 to 31 July 2019 as Customer Care Executive." }]));
  const f = r!.flags.find((f) => f.code === "born_after");
  expect(f?.level).toBe("amber");
  expect(f?.text).toContain("AEGIS LIMITED");
});
