// Register-backed checks on real MCA rows (needs data/mca.db).
import { describe, expect, test } from "bun:test";
import { misspelt, checkLetter } from "../server/check.ts";
import { byId, resolveName } from "../server/register.ts";

const letter = (employer: string, start: string, opts: { cin?: string; end?: string } = {}) =>
  `${employer.toUpperCase()}\n${opts.cin ? `CIN: ${opts.cin}\n` : ""}\nTO WHOMSOEVER IT MAY CONCERN\n\nThis is to certify that Candidate 02 was employed with ${employer} as Engineer from ${start} to ${opts.end ?? "31/03/2024"}.\n\nFor ${employer}\n\nSample Signer Two\nAuthorised Signatory`;

const codes = (r: ReturnType<typeof checkLetter>) => r.flags.map((f) => `${f.level}:${f.code}`);

describe("register rows", () => {
  test("INFOSYS LIMITED registered 1981-07-02", () => {
    expect(byId("L85110KA1981PLC013115")).toMatchObject({ name: "INFOSYS LIMITED", reg: "1981-07-02", status: "Active" });
  });
  test("ONE 97 COMMUNICATIONS LIMITED registered 2000-12-22", () => {
    expect(resolveName("One 97 Communications Ltd").match).toMatchObject({ id: "L72200DL2000PLC108985", reg: "2000-12-22" });
  });
  test("FLIPKART INTERNET 2012, FLIPKART ONLINE SERVICES 2008", () => {
    expect(resolveName("Flipkart Internet Pvt Ltd").match?.reg).toBe("2012-10-01");
    expect(resolveName("Flipkart Online Services Private Limited").match?.reg).toBe("2008-10-14");
  });
  test("fuzzy name accepted at >= 0.92", () => {
    const r = resolveName("Tata Consultancy Service Ltd");
    expect(r.match?.name).toBe("TATA CONSULTANCY SERVICES LIMITED");
    expect(r.match!.score!).toBeGreaterThanOrEqual(0.92);
  });
});

describe("checks", () => {
  test("Infosys, joined 2010 with its real CIN: no conflict", () => {
    const r = checkLetter({ id: "a", text: letter("Infosys Limited", "12/07/2010", { cin: "L85110KA1981PLC013115" }) });
    expect(r.match?.id).toBe("L85110KA1981PLC013115");
    expect(r.flags).toEqual([]);
    expect(r.verdict).toBe("clear");
  });

  test("One 97 Communications, start 1998: born after (red)", () => {
    const r = checkLetter({ id: "b", text: letter("One 97 Communications Limited", "01/06/1998", { cin: "L72200DL2000PLC108985" }) });
    expect(codes(r)).toContain("red:born_after");
    expect(codes(r)).toContain("red:cin_year");
    expect(r.flags.find((f) => f.code === "born_after")!.text).toBe(
      "Incorporated 22 Dec 2000 — 935 days after the letter's start date 1 Jun 1998.",
    );
    expect(r.flags.find((f) => f.code === "born_after")!.source).toContain("L72200DL2000PLC108985");
    expect(r.verdict).toBe("verify");
  });

  test("plan wording: 29 Feb 2020 vs a company incorporated 14 Jul 2021", () => {
    const r = checkLetter({ id: "c", text: letter("Birdcall Private Limited", "29 February 2020", { cin: "U70109HR2021PTC096332" }) });
    expect(r.flags.find((f) => f.code === "born_after")!.text).toBe(
      "Incorporated 14 Jul 2021 — 501 days after the letter's start date 29 Feb 2020.",
    );
  });

  test("within 31 days of incorporation is not raised", () => {
    const r = checkLetter({ id: "d", text: letter("Birdcall Private Limited", "01/07/2021", { cin: "U70109HR2021PTC096332" }) });
    expect(codes(r)).not.toContain("red:born_after");
  });

  test("Flipkart Internet, start 2010: group company since 2008 -> amber, not red", () => {
    const r = checkLetter({ id: "e", text: letter("Flipkart Internet Private Limited", "01/06/2010") });
    expect(r.match?.reg).toBe("2012-10-01");
    expect(codes(r)).toContain("amber:group_restructure");
    expect(codes(r).some((c) => c.startsWith("red"))).toBe(false);
    expect(r.flags.find((f) => f.code === "group_restructure")!.text).toBe(
      "A group company of the same name existed since 2008 — the employer may have restructured; ask which entity issued payroll.",
    );
    expect(r.siblings.map((s) => s.name)).toContain("FLIPKART ONLINE SERVICES PRIVATE LIMITED");
    expect(r.verdict).toBe("check");
  });

  test("no CIN -> a note with the law, not a flag", () => {
    const r = checkLetter({ id: "f", text: letter("Swiggy Limited", "01/01/2016") });
    const f = r.flags.find((x) => x.code === "no_cin")!;
    expect(f.level).toBe("green");
    expect(f.text).toStartWith("No CIN on the letter (Companies Act 2013 s.12(3)(c) requires it on business letters).");
  });

  test("CIN of another company -> red", () => {
    const r = checkLetter({ id: "g", text: letter("Swiggy Limited", "01/01/2016", { cin: "L85110KA1981PLC013115" }) });
    expect(codes(r)).toContain("red:cin_other");
    expect(r.cinCompany?.name).toBe("INFOSYS LIMITED");
    expect(r.match?.name).toBe("SWIGGY LIMITED");
  });

  test("CIN not on the register -> red", () => {
    const r = checkLetter({ id: "h", text: letter("Swiggy Limited", "01/01/2016", { cin: "L74110KA2013PLC999999" }) });
    expect(codes(r)).toContain("red:cin_unknown");
  });

  test("invented employer calling itself Pvt. Ltd. -> red not found, with closest names", () => {
    const r = checkLetter({ id: "i", text: letter("Nexora Quantlytics Solutions Pvt. Ltd.", "01/01/2019") });
    expect(r.match).toBeNull();
    expect(codes(r)).toContain("red:not_found");
    expect(r.candidates.length).toBeGreaterThan(0);
    expect(r.verdict).toBe("verify");
  });

  test("invented name without a company suffix -> amber not found (could be a proprietorship)", () => {
    const r = checkLetter({ id: "p", fields: { employer: "Veltrix Infoserve Technologies", start: "2020-01-06" } });
    expect(r.match).toBeNull();
    expect(codes(r)).toContain("amber:not_found");
  });

  test("brand on a CV -> the group entity registered by the start date, no born-after", () => {
    const r = checkLetter({ id: "b", fields: { employer: "Flipkart", start: "2010-06-01" } });
    expect(r.matchedBy).toBe("brand");
    expect(r.match?.name).toBe("FLIPKART ONLINE SERVICES PRIVATE LIMITED");
    // The only live company of the brand with ₹10 crore or more paid up that existed by the start date: a green note.
    expect(codes(r)).toContain("green:brand");
    expect(codes(r)).not.toContain("red:born_after");
  });

  test("one-letter slip in the first word is not a match (PATNI is not PATLI)", () => {
    const r = checkLetter({ id: "s", fields: { employer: "Patni Computer Systems", start: "1990-01-01" } });
    expect(r.match?.name ?? "").not.toContain("PATLI");
  });

  test("struck-off employer -> amber status", () => {
    const r = checkLetter({ id: "j", text: letter("Durafast Automotive Private Limited", "01/04/2009", { cin: "U34102AP2005PTC047854" }) });
    const f = r.flags.find((x) => x.code === "status")!;
    expect(f.level).toBe("amber");
    expect(f.text).toStartWith("Status today: Strike Off — removed from the register");
  });

  test("Think & Learn under CIRP -> status note (insolvency says nothing about the letter)", () => {
    const r = checkLetter({ id: "k", text: letter("Think & Learn Private Limited", "01/04/2019", { cin: "U80903KA2011PTC061427" }) });
    expect(codes(r)).toEqual(["green:status"]);
  });

  test("address cluster >= 10 -> amber", () => {
    const r = checkLetter({ id: "l", text: letter("Kintsugi Technologies Private Limited", "01/04/2024", { cin: "U62011AP2024PTC113629" }) });
    expect(r.flags.find((f) => f.code === "cluster")!.text).toBe("17 companies registered at this address.");
  });

  test("quick form: company + joining date", () => {
    const r = checkLetter({ id: "m", fields: { employer: "Zepto", start: "2019-06-01" } });
    expect(r.match?.name).toBe("ZEPTO LIMITED");
    expect(codes(r)).toContain("red:born_after");
  });

  test("each letter checks in under 5 ms (warm)", () => {
    const t = letter("One 97 Communications Limited", "01/06/1998", { cin: "L72200DL2000PLC108985" });
    checkLetter({ id: "w", text: t });
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) checkLetter({ id: String(i), text: t });
    expect((performance.now() - t0) / 20).toBeLessThan(5);
  });

  test("lookalike of a real name -> amber near_name", () => {
    const r = checkLetter({ id: "n1", fields: { employer: "Sunrise Global Solutions Pvt Ltd", start: "2016-05" } });
    expect(r.flags.map((f) => f.code)).toContain("near_name");
    expect(r.verdict).toBe("check");
  });

  test("start date in the future -> amber", () => {
    const r = checkLetter({ id: "n2", fields: { employer: "Infosys Limited", start: "2031-01" } });
    expect(r.flags.map((f) => f.level + ":" + f.code)).toContain("amber:start_future");
  });

  test("hyphenated single letter finds the joined register name", () => {
    const r = checkLetter({ id: "n3", fields: { employer: "E-Beam Solutions", start: "2014-10" } });
    expect(r.match?.name).toStartWith("EBEAM SOLUTIONS");
  });

  test("large group head office is not an address cluster", () => {
    const r = checkLetter({ id: "n4", fields: { employer: "Reliance Jio Infocomm Limited", start: "2017-01" } });
    expect(r.flags.map((f) => f.code)).not.toContain("cluster");
  });

  test("brand with no entity old enough -> red, worded as no entity of that name existed", () => {
    const r = checkLetter({ id: "n5", fields: { employer: "Cionix", start: "2014-10" } });
    const f = r.flags.find((x) => x.code === "born_after")!;
    expect(f.level).toBe("red");
    expect(f.text).toStartWith('No registered entity named "Cionix" existed');
  });
});


describe("frontline and renamed employers", () => {
  test("renamed big insurer written with its old legal name is amber, not red", () => {
    const r = checkLetter({ id: "x", text: letter("Bajaj Allianz General Insurance Company Limited", "01/06/2019") });
    expect(r.verdict).toBe("check");
    expect(codes(r)).toContain("amber:not_found");
    expect(r.flags.find((f) => f.code === "not_found")!.source).toContain("BAJAJ GENERAL INSURANCE LIMITED");
  });
  test("an invented company with a legal suffix stays red", () => {
    const r = checkLetter({ id: "x", text: letter("Nexora Quantlytics Solutions Pvt. Ltd.", "01/06/2016") });
    expect(codes(r)).toContain("red:not_found");
  });
  test("a proprietorship is not matched to a same-name company", () => {
    const text = "SHARMA ENTERPRISES\nProprietor: Anil Sharma\n12, Karol Bagh, New Delhi 110005\n\nTO WHOM IT MAY CONCERN\nThis is to certify that Mr. Rohit Verma was employed with Sharma Enterprises as Sales Executive from 1 April 2012 to 31 March 2016.\n\nFor Sharma Enterprises\nAnil Sharma\nProprietor";
    const r = checkLetter({ id: "x", text });
    expect(r.verdict).toBe("check");
    expect(codes(r)).toContain("amber:namesake");
    expect(codes(r)).not.toContain("red:born_after");
  });
  test("no legal form and an address in another state: namesake, not red", () => {
    const text = "SHARMA ENTERPRISES\n12, Karol Bagh, New Delhi 110005\n\nTO WHOM IT MAY CONCERN\nThis is to certify that Mr. Rohit Verma was employed with Sharma Enterprises as Sales Executive from 1 April 2012 to 31 March 2016.\n\nFor Sharma Enterprises\nAuthorised Signatory";
    const r = checkLetter({ id: "x", text });
    expect(codes(r)).toContain("amber:namesake");
    expect(r.verdict).toBe("check");
  });
  test("'worked as <role> at' a proprietorship found by brand: namesake, not red", () => {
    const text = "TO WHOM IT MAY CONCERN\nThis is to certify that Anita Verma worked as telecaller at Shree Balaji Enterprises, Lucknow from 01/06/2017 to 31/03/2019.\nFor Shree Balaji Enterprises\n(Proprietor: R. K. Gupta)";
    const r = checkLetter({ id: "x", text });
    expect(r.extracted.employer).toBe("Shree Balaji Enterprises");
    expect(codes(r)).toContain("amber:namesake");
    expect(codes(r)).not.toContain("red:born_after");
  });
  test("a plain trade name with no legal form or CIN is not cleared silently", () => {
    const r = checkLetter({ id: "x", text: "This is to certify that Ms. Priya worked at Sharma Enterprises from April 2016 to March 2019 as office assistant." });
    expect(r.verdict).toBe("check");
    expect(codes(r)).toContain("amber:namesake");
  });
  test("one letter off a big company's name is flagged as a lookalike", () => {
    const r = checkLetter({ id: "x", text: "This is to certify that Mr. Ajit was employed with Infosis Technologies Limited from 2018 to 2020 as software engineer." });
    expect(codes(r)).toContain("amber:near_name");
    expect(r.flags.find((f) => f.code === "near_name")!.text).toContain("INFOSYS LIMITED");
  });
  test("a bank set up by an Act or a government body is outside the company register: a 'check' note, not a red and not a green", () => {
    for (const employer of ["State Bank of India", "SBI", "ISRO", "All India Radio, Cuttack", "Citibank", "Industrial Development Bank of India (IDBI)"]) {
      const r = checkLetter({ id: "x", text: "", fields: { employer, start: "1990-01-01" } } as any);
      expect(codes(r)).toContain("amber:outside_register");
      expect(r.verdict).toBe("check");
    }
    // A company that only shares the words is not exempt.
    const air = checkLetter({ id: "x", text: "", fields: { employer: "Air India Limited", start: "1990-01-01" } } as any);
    expect(codes(air)).not.toContain("amber:outside_register");
  });
  test("a lookalike names the bare brand's company, not a larger group entity", () => {
    const r = checkLetter({ id: "x", text: "This is to certify that Mr. Ravi worked with Wiprro Limited as Project Engineer from 1 July 2019 to 30 June 2022." });
    expect(r.flags.find((f) => f.code === "near_name")!.text).toContain("off WIPRO LIMITED");
  });
  test("a '<brand> Technologies Limited' missing from the export, with older same-word entities, is amber", () => {
    const r = checkLetter({ id: "x", text: "This is to certify that Ms. Kavya worked at Allsec Technologies Limited, Chennai as Customer Support Executive from 1 June 2014 to 30 May 2017." });
    expect(codes(r)).toContain("amber:not_found");
    expect(codes(r)).not.toContain("red:not_found");
  });
  test("'in our showroom' is not read as the employer", () => {
    const r = checkLetter({ id: "x", text: "SHARMA ELECTRONICS\n(Prop. Ramesh Sharma)\nThis is to certify that Mr. Vikas worked as Sales Executive in our showroom from 2015 to 2018.\nFor Sharma Electronics" });
    expect(r.extracted.employer).toBe("Sharma Electronics");
  });
  test("a partnership firm missing from the register says to check its GST registration", () => {
    const r = checkLetter({ id: "x", text: "This is to certify that Mr. Imran worked as driver with Royal Transport Company (partnership firm) from 2010 to 2014." });
    expect(r.extracted.employer).toBe("Royal Transport Company");
    expect(r.flags.find((f) => f.code === "not_found")!.text).toContain("GST");
  });
});

describe("round-8 letters", () => {
  test("'Employer:' label line gives the name without the label", () => {
    const r = checkLetter({ id: "x", text: "EXPERIENCE CERTIFICATE\n\nEmployee Name: Candidate 05\nEmployer: Quess Corp Limited\nDate of Joining: 01/04/2016\nDate of Leaving: 31/03/2019\n" });
    expect(r.extracted.employer).toBe("Quess Corp Limited");
    expect(r.match?.name).toBe("QUESS CORP LIMITED");
  });
  test("relieving 'with effect from' dates the end, not the start", () => {
    const r = checkLetter({ id: "x", text: "HINDUJA GLOBAL SOLUTIONS LIMITED\n\nYour date of joining was 15 June 2015. You have been relieved from the services of Hinduja Global Solutions Limited with effect from the close of business hours on 9 February 2018.\n" });
    expect(r.extracted.start?.iso).toBe("2015-06-15");
    expect(r.extracted.end?.iso).toBe("2018-02-09");
  });
  test("an end date before the start date is flagged", () => {
    const r = checkLetter({ id: "x", text: "INFOSYS LIMITED\nThis is to certify that Candidate 06 was employed with Infosys Limited as Engineer from 1 June 2016 to 1 June 2014." });
    expect(r.flags.find((f) => f.code === "dates_order")?.level).toBe("amber");
  });
  test("one letter off a large company's name is amber, not red (scan slip or lookalike)", () => {
    const r = checkLetter({ id: "x", text: "TELEPERFORMNCE GLOBAL SERVICES PRIVATE LIMITED\nThis is to certify that Candidate 07 was employed with Teleperformnce Global Services Private Limited as Associate from 01/03/2015 to 31/12/2018." });
    expect(r.verdict).toBe("check");
  });
});

describe("GSTIN on the letter", () => {
  const rel = (gstin: string, name = "Reliance Industries Limited") => checkLetter({ id: "x", text: `${name.toUpperCase()}\nGSTIN: ${gstin}\n\nThis is to certify that Candidate 08 was employed with ${name} as Engineer from 01/04/2012 to 31/03/2018.\n\nFor ${name}` });
  const code = (r: ReturnType<typeof checkLetter>, c: string) => r.flags.find((f) => f.code === c)?.level;
  test("a published GSTIN of the named company is green", () => expect(code(rel("27AAACR5055K1Z7"), "gstin")).toBe("green"));
  test("a wrong check character is amber", () => expect(code(rel("27AAACR5055K1Z8"), "gstin_invalid")).toBe("amber"));
  test("an individual's GSTIN on a company letter is amber", () => {
    // check character computed for this made-up individual PAN
    const r = rel("27ABCPK1234L1Z" + require("../server/gstin.ts").gstinCheckChar("27ABCPK1234L1Z"));
    expect(code(r, "gstin_holder")).toBe("amber");
  });
  test("a company GSTIN whose PAN initial is another name is amber", () => expect(code(rel("27AAACR5055K1Z7", "Infosys Limited"), "gstin_holder")).toBe("amber"));
});

describe("legal form and common prefixes", () => {
  test("a Private Limited letter is not excused by an LLP of the same name formed later", () => {
    const r = checkLetter({ id: "x", text: "Nexora Infotech Solutions Private Limited\nThis is to certify that Candidate 03 worked with Nexora Infotech Solutions Private Limited from 1 June 2014 to 31 May 2017 as Developer." });
    const f = r.flags.find((f) => f.code === "not_found");
    expect(f?.level).toBe("red");
    expect(f?.text).toContain("only shares the name");
  });
  test("'Sri' does not tie an invented company to an unrelated large one", () => {
    const r = checkLetter({ id: "x", text: "Sri Lakshmi Facility Services Private Limited\nThis is to certify that Candidate 04 worked with Sri Lakshmi Facility Services Private Limited from 1 June 2016 to 31 May 2019 as Supervisor." });
    expect(r.flags.find((f) => f.code === "not_found")?.level).toBe("red");
  });
});

describe("misspelt names of real firms", () => {
  test("typos and cut-short names", () => {
    expect(misspelt("Tata Consultancy Servises", "TATA CONSULTANCY SERVICES LIMITED")).toBe(true);
    expect(misspelt("Wipro Limted", "WIPRO LIMITED")).toBe(true);
    expect(misspelt("Hinduja Glo", "HINDUJA GLOBAL SOLUTIONS LIMITED")).toBe(true);
  });
  test("trade names and legal-form variants are not misspellings", () => {
    expect(misspelt("Wipro Ltd", "WIPRO LIMITED")).toBe(false);
    expect(misspelt("TCS", "TATA CONSULTANCY SERVICES LIMITED")).toBe(false);
    expect(misspelt("HCL", "HCL TECHNOLOGIES LIMITED")).toBe(false);
    expect(misspelt("Infosys", "INFOSYS LIMITED")).toBe(false);
  });
});
