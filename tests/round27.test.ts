import { expect, test } from "bun:test";
import { api, checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string, fields?: { employer?: string; start?: string }) =>
  rulesOnly.run(true, () => checkLetters([{ id: "1", text, ...(fields ? { fields } : {}) }])).then((r) => r[0]!);
const codes = (r: { flags: { level: string; code: string }[] }) => r.flags.map((f) => `${f.level}:${f.code}`);

test("a mixed-case hyphenated letterhead is read", async () => {
  const r = await run("E-Beam Solutions\nBengaluru\n\nThis is to certify that Mr. Ravi Kumar worked with us as Software Engineer from 2 July 2012 to 30 June 2014.");
  expect(r.extracted?.employer).toBe("E-Beam Solutions");
  expect(r.match?.name).toBe("EBEAM SOLUTIONS INDIA PRIVATE LIMITED");
});

test("two letters in one API text are both checked", async () => {
  const res = await api(new Request("http://x/api/check", { method: "POST", body: JSON.stringify({ rulesOnly: true, letters: [{ id: "a", text: "Wipro Limited\nBangalore\n\nMr. A worked with us from 1 June 2015 to 31 May 2018.\n---\nKiranakart Technologies Private Limited\nMumbai\n\nMr. A worked with us from 1 June 2016 to 31 May 2018." }] }) }), new URL("http://x/api/check"));
  const rows = (await res.json()) as { id: string; verdict: string }[];
  expect(rows.map((r) => r.id)).toEqual(["a", "a.2"]);
  expect(rows[1]!.verdict).toBe("verify");
});

test("a brand older than the company behind it is amber, a common first word is no lookalike", async () => {
  const b = await run("", { employer: "Byjus", start: "2010-06-01" });
  expect(codes(b)).toContain("amber:born_after");
  expect(b.verdict).toBe("check");
  const n = await run("Nirmala Software Solutions Private Limited\nPune\n\nThis is to certify that Ms. A worked with us from 1 June 2016 to 31 May 2019.");
  expect(codes(n)).not.toContain("amber:near_name");
});

test("a proprietorship's later namesake company is not shown as its match; one namesake note", async () => {
  const r = await run("SRI LAKSHMI TRADERS\nProprietor: K. Rao\nVijayawada\n\nThis is to certify that Mr. B worked with us as Salesman from 1 June 2014 to 31 May 2018.");
  expect(r.match).toBeNull();
  expect(r.flags.find((f) => f.code === "namesake")?.text).toContain("not this employer");
  const s = await run("Sri Sai Enterprises\nHyderabad\n\nThis is to certify that Mr. G worked with us from 1 June 2015 to 31 May 2018.");
  expect(s.flags.filter((f) => f.code === "namesake").length).toBeLessThanOrEqual(1);
});

test("HTMT Global Solutions maps to Hinduja Global Solutions; Bajaj Auto in Devanagari; Marathi dates", async () => {
  expect((await run("HTMT Global Solutions Limited\nBangalore\n\nThis is to certify that Mr. D worked with us from 15 September 2005 to 31 August 2008.")).verdict).toBe("clear");
  const m = await run("बजाज ऑटो लिमिटेड\nपुणे\n\nप्रमाणित करण्यात येते की श्री राहुल यांनी आमच्या कंपनीत 1 एप्रिल 2010 ते 31 मार्च 2015 पर्यंत काम केले.");
  expect(m.match?.name).toStartWith("BAJAJ AUTO LIMITED");
  expect(m.extracted?.start?.iso).toBe("2010-04-01");
  expect(m.extracted?.end?.iso).toBe("2015-03-31");
});

test("Tata Motors before the 2025 demerger is today's Tata Motors Passenger Vehicles; a date is not a second employer", async () => {
  expect((await run("Tata Motors Limited\nPune\n\nThis is to certify that Mr. A worked with us from 1 June 2015 to 31 May 2019.")).match?.id).toBe("L28920MH1945PLC004520");
  expect((await run("Tata Motors Limited\nMumbai\n\nThis is to certify that Mr. A worked with us from 1 November 2025 to 30 November 2026.")).match?.id).toBe("L29102MH2024PLC427506");
  expect(codes(await run("Ecom Express Private Limited, joined March 2011"))).not.toContain("amber:other_employer");
});

test("renames in any spelling; a month-old LLP is just born; a tiny namesake of a brand", async () => {
  expect((await run("Ikya Human Capital Solutions Pvt. Ltd.\nBangalore\n\nThis is to certify that Mr. A worked with us from 1 June 2010 to 31 May 2013.")).match?.name).toBe("QUESS CORP LIMITED");
  expect((await run("TVS Logistics Services Limited\nChennai\n\nThis is to certify that Mr. A worked with us from 1 June 2012 to 31 May 2016.")).match?.name).toBe("TVS SUPPLY CHAIN SOLUTIONS LIMITED");
  expect(codes(await run("Cionix Innovations Services LLP\nBangalore\n\nThis is to certify that Mr. A worked with us from 1 June 2026 to 30 November 2026."))).toContain("amber:just_born");
  expect(codes(await run("Amazon India\nHyderabad, Telangana\n\nThis is to certify that Mr. A worked with us from 1 June 2014 to 31 May 2017."))).toContain("amber:namesake");
});

test("two columns on one header line; a letterhead-only employer; Hindi initials", async () => {
  const g = await run("SRI GANESH KIRANA STORES\nMG Road, Bengaluru\nGSTIN: 29AAAPZ9999Z1ZH      Date: 12/03/2015\n\nTo whom it may concern\n\nThis is to certify that Ravi worked in our shop as Helper from 1 June 2012 to 28 February 2015.\n\nProprietor");
  expect(codes(g)).toContain("red:gstin_early");
  expect((await run("SRI GANESH KIRANA STORES      Date: 12/03/2015\nMG Road, Bengaluru\n\nThis is to certify that Ravi worked in our shop as Helper from 1 June 2012 to 28 February 2015.")).extracted?.employer).toBe("SRI GANESH KIRANA STORES");
  expect((await run("State Bank of India\nBranch: Patna Main\nPatna, Bihar\n\nThis is to certify that Shri Ravi Kumar worked as a Clerk in our branch from 1 June 2010 to 31 May 2015.")).extracted?.employer).toBe("State Bank of India");
  expect((await run("एबीसी लॉजिस्टिक्स प्राइवेट लिमिटेड\nदिल्ली\n\nप्रमाणित किया जाता है कि श्री राहुल ने हमारी कंपनी में 1 अप्रैल 2012 से 31 मार्च 2015 तक काम किया।")).extracted?.employer).toStartWith("ABC");
});

test("a CIN from before the company went public; a brand with its registered words", async () => {
  const z = await run("Zomato Media Private Limited\nCIN: U93030DL2010PTC198141\nGurgaon\n\nThis is to certify that Mr. A worked with us from 1 May 2014 to 31 January 2017.");
  expect(z.verdict).toBe("clear");
  expect(codes(z)).toContain("green:cin_earlier");
  expect((await run("XpressBees Logistics Solutions Private Limited\nPune\n\nThis is to certify that Mr. A worked with us from 1 June 2016 to 31 May 2019.")).match?.name).toBe("BUSYBEES LOGISTICS SOLUTIONS PRIVATE LIMITED");
});

test("hand-checked brands beat tiny namesakes; markup in a name; an LLP fuzzy match before 2009", async () => {
  expect((await run("Domino's Pizza\nNew Delhi\n\nThis is to certify that Mr. A worked with us from 1 June 2015 to 31 May 2017.")).match?.name).toBe("JUBILANT FOODWORKS LIMITED");
  expect((await run("Café Coffee Day\nBengaluru\n\nThis is to certify that Mr. A worked with us from 1 June 2015 to 31 May 2017.")).match?.name).toBe("COFFEE DAY GLOBAL LIMITED");
  expect((await run("Reliance Fresh Limited\nMumbai\n\nThis is to certify that Mr. A worked with us from 1 June 2009 to 31 May 2012.")).match?.name).toBe("RELIANCE RETAIL LIMITED");
  expect((await run("Pantaloons Fashion & Retail Limited\nMumbai\n\nThis is to certify that Mr. A worked with us from 1 June 2012 to 31 May 2015.")).verdict).toBe("clear");
  expect(codes(await run("Kapoor & Associates LLP\nDelhi\n\nThis is to certify that Mr. A worked with us from 1 June 2004 to 31 May 2007."))).toContain("red:llp_early");
  expect((await run("Grofers\nGurgaon\n\nThis is to certify that Mr. A worked with us from 1 June 2016 to 31 May 2017.")).flags.some((f) => f.code === "just_born")).toBe(false);
});

test("a person's name before a big company in Telugu; Tamil Infosys; a labelled company in a note; not a letter", async () => {
  expect((await run("శ్రీ రాము ఇన్ఫోసిస్ లిమిటెడ్ లో 1 జూన్ 2015 నుండి 31 మే 2018 వరకు పనిచేశారు.")).match?.name).toBe("INFOSYS LIMITED");
  expect((await run("இன்போசிஸ் லிமிடெட்\nசென்னை\n\nதிரு ராமு 1 ஜூன் 2015 முதல் 31 மே 2018 வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.")).match?.name).toBe("INFOSYS LIMITED");
  expect((await run("Experience letter. Company: Paytm. Employee worked from 2005 to 2009 as sales.")).match?.name).toBe("ONE 97 COMMUNICATIONS LIMITED");
  const res = await api(new Request("http://x/api/check", { method: "POST", body: JSON.stringify({ letters: [{ id: "w", text: "It was very hot in Pune in May 2019 and the monsoon came late." }] }) }), new URL("http://x/api/check"));
  expect(res.status).toBe(400);
});

test("LTIMindtree and its CIN, L&T Infotech, iGATE, KFC, Startek; the relieving date ends the job", async () => {
  const L = (e: string, a: string, b: string, extra = "") => e + "\n" + extra + "Mumbai\n\nThis is to certify that Mr. A worked with us from " + a + " to " + b + ".";
  expect((await run(L("LTIMindtree Limited", "1 June 2023", "31 May 2025", "CIN: L72900MH1996PLC104693\n"))).verdict).toBe("clear");
  expect((await run(L("Larsen & Toubro Infotech Limited", "1 June 2015", "31 May 2018"))).match?.name).toBe("LTM LIMITED");
  expect((await run(L("iGATE Global Solutions Limited", "1 June 2010", "31 May 2014"))).verdict).toBe("clear");
  expect((await run(L("KFC", "1 June 2016", "31 May 2018"))).verdict).toBe("clear");
  expect((await run(L("Startek", "1 June 2019", "31 May 2021"))).match?.name).toBe("AEGIS CUSTOMER SUPPORT SERVICES PRIVATE LIMITED");
  expect((await run("Wipro Limited\nBangalore\n\nThis is to certify that Mr. A resigned on 15-06-2019 and was relieved with effect from 15-07-2019. He joined us on 02-01-2016.")).extracted?.end?.iso).toBe("2019-07-15");
});

test("a Kannada shop letter; Blinkit Commerce; Zomato before its company is amber", async () => {
  expect((await run("ಶ್ರೀ ಗಣೇಶ್ ಸ್ಟೋರ್ಸ್\nಬೆಂಗಳೂರು\n\nಶ್ರೀ ರಾಮು ಅವರು ನಮ್ಮ ಅಂಗಡಿಯಲ್ಲಿ 1 ಜೂನ್ 2015 ರಿಂದ 31 ಮೇ 2018 ರವರೆಗೆ ಕೆಲಸ ಮಾಡಿದ್ದಾರೆ.")).extracted?.employer).toBe("Ganesh Stores");
  expect((await run("Blinkit Commerce Private Limited\nGurgaon\n\nThis is to certify that Mr. A worked with us from 1 June 2016 to 31 May 2018.")).match?.name).toBe("BLINK COMMERCE PRIVATE LIMITED");
  expect((await run("Zomato\nGurgaon\n\nThis is to certify that Mr. A worked with us from 1 June 2008 to 31 May 2012.")).verdict).toBe("check");
});

test("a brand named beside its own company is not another employer; written month in quick check", async () => {
  const b = await run("Bundl Technologies Private Limited (Swiggy)\nBengaluru\n\nThis is to certify that Mr. A worked with us at Swiggy from 1 June 2015 to 31 May 2018.");
  expect(codes(b)).not.toContain("amber:other_employer");
  expect((await run("", { employer: "Infosys Limited", start: "June 2012" })).extracted?.start?.iso).toStartWith("2012-06");
});

test("trade names before a later company are amber; Telugu Genpact; Bengali Wipro; a name and a comma", async () => {
  expect((await run("Shree Ganesh Logistics\nPune\n\nThis is to certify that Mr. A worked with us from 1 March 2015 to 31 May 2017.")).verdict).toBe("check");
  expect((await run("శ్రీ సురేష్ గారు జెన్‌ప్యాక్ట్ ఇండియా ప్రైవేట్ లిమిటెడ్ లో 2014 నుండి 2018 వరకు పనిచేశారు.")).match?.name).toBe("GENPACT INDIA PRIVATE LIMITED");
  expect((await run("শ্রী রমেশ উইপ্রো লিমিটেডে ২০১৫ থেকে ২০১৯ পর্যন্ত কাজ করেছেন।")).match?.name).toBe("WIPRO LIMITED");
  expect((await run("Cionix, joined 4 June 2012")).verdict).toBe("verify");
});

test("a malformed CIN is amber; an LLP before 2009 is red", async () => {
  const c = await run("Wipro Limited\nCIN: L123\nBangalore\n\nThis is to certify that Mr. E worked with us from 1 June 2015 to 31 May 2018.");
  expect(codes(c)).toContain("amber:cin_malformed");
  const l = await run("Greenleaf Advisory LLP\nMumbai\n\nThis is to certify that Mr. F worked with us from 1 June 2005 to 31 May 2008.");
  expect(codes(l)).toContain("red:llp_early");
});
