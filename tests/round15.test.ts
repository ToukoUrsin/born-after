import { expect, test } from "bun:test";
import { extract } from "../server/extract.ts";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";
import { latinise, translitWord } from "../server/indic.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("'For and on behalf of' with the company on the next line is a sign-off, not a second employer", () => {
  const ex = extract("This is to certify that Ms. Sana worked with Amazon Seller Services Private Limited as Associate from 1 July 2019 to 30 June 2021.\n\nFor and on behalf of\nAmazon Seller Services Private Limited\nHR");
  expect(ex.employer).toBe("Amazon Seller Services Private Limited");
  expect(ex.others).toBeUndefined();
});

test("Hindi letters are read by the rules alone", async () => {
  const a = await run("रिलायंस रिटेल लिमिटेड\n\nअनुभव प्रमाण पत्र\n\nयह प्रमाणित किया जाता है कि श्री सुनील शर्मा ने हमारी कंपनी में 1 जुलाई 2015 से 30 जून 2018 तक सेल्स एसोसिएट के पद पर कार्य किया।");
  expect(a.match?.name).toBe("RELIANCE RETAIL LIMITED");
  expect(a.extracted.start?.iso).toBe("2015-07-01");
  expect(a.extracted.end?.iso).toBe("2018-06-30");
  const b = await run("यह प्रमाणित किया जाता है कि सुनील ने हमारी कंपनी इन्फोसिस लिमिटेड, पुणे में 1 जुलाई 2015 से 30 जून 2018 तक कार्य किया।");
  expect(b.match?.name).toBe("INFOSYS LIMITED");
  expect(translitWord("नागपुर")).toBe("Nagpur");
  expect(translitWord("शर्मा")).toBe("Sharma");
  expect(latinise("०१/०४/२०१५ से ३१/०३/२०१९ तक").text).toBe("from 01/04/2015 to 31/03/2019");
});

test("a letterhead without a legal form names the employer when the letter speaks as the employer", () => {
  expect(extract("Vijay Sales Corp\nPlot 12, MIDC, Andheri East, Mumbai\n\nThis is to certify that Mr. Rohan worked with us as Sales Executive from 1 June 2016 to 31 May 2019.").employer).toBe("Vijay Sales Corp");
  expect(extract("ABC Manpower Solutions, Pune\n\nThis is to certify that Mr. Ajay worked in our organisation as Field Executive from 10 January 2018 to 9 January 2020.").employer).toBe("ABC Manpower Solutions");
});

test("State Bank of India on a letterhead line is outside the company register, not unread", async () => {
  const r = await run("State Bank of India, Lucknow Main Branch\n\nThis is to certify that Shri Ramesh worked with us as Clerk from 1 April 2009 to 31 March 2015.");
  expect(r.flags.some((f) => f.code === "outside_register")).toBe(true);
});

test("relieved at the close of business hours on a date ends the job", () => {
  const ex = extract("HDB Financial Services Limited\n\nYou joined us on 2nd May 2016 and you are relieved from the services of the company at the close of business hours on 31st March 2019.");
  expect(ex.end?.iso).toBe("2019-03-31");
});

test("old names of BPO majors map to today's entity", async () => {
  const a = await run("This is to certify that Mr. Rahul worked with Infosys BPO Limited as Process Executive from 5 April 2010 to 31 May 2013.");
  expect(a.match?.name).toBe("INFOSYS BPM LIMITED");
  const b = await run("This is to certify that Ms. Anita worked with IBM Daksh Business Process Services Private Limited from 2 May 2006 to 30 June 2008.");
  expect(b.match?.name).toBe("CONCENTRIX DAKSH SERVICES INDIA PRIVATE LIMITED");
  expect(b.verdict).toBe("clear");
});

test("Cionix: the born-after flag is not followed by an 'ask which entity ran payroll' brand flag", async () => {
  const r = await run("CIONIX\nBengaluru\n\nEXPERIENCE CERTIFICATE\n\nMr. A. Kumar worked with Cionix as Software Engineer from 04 June 2012 to 26 September 2014.\n\nFor CIONIX");
  expect(r.verdict).toBe("verify");
  expect(r.flags.some((f) => f.code === "brand")).toBe(false);
});
