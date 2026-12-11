import { describe, expect, test } from "bun:test";
import { extract } from "../server/extract.ts";

const at = (text: string, ex: ReturnType<typeof extract>, field: string) =>
  ex.spans.filter((s) => s.field === field).map((s) => text.slice(s.start, s.end));

describe("extraction", () => {
  const letter = `FLIPKART INTERNET PRIVATE LIMITED
Regd. Office: Embassy Tech Village, Bengaluru 560103
CIN: U51109KA2012PTC066107

Date: 15/04/2016

TO WHOMSOEVER IT MAY CONCERN

This is to certify that Candidate 01 was employed with M/s. Flipkart Internet Pvt. Ltd. as Senior Analyst from 01/06/2010 to 31/03/2016.

For Flipkart Internet Private Limited

Sample Signer One
Authorised Signatory`;
  const ex = extract(letter);

  test("employer, CIN, dates, designation, signatory", () => {
    expect(ex.employer).toMatch(/flipkart internet/i);
    expect(ex.cin).toBe("U51109KA2012PTC066107");
    expect(ex.start?.iso).toBe("2010-06-01");
    expect(ex.end?.iso).toBe("2016-03-31");
    expect(ex.designation).toBe("Senior Analyst");
    expect(ex.signatory).toBe("Sample Signer One");
  });
  test("spans point at the text", () => {
    expect(at(letter, ex, "cin")).toEqual(["U51109KA2012PTC066107"]);
    expect(at(letter, ex, "start")).toEqual(["01/06/2010"]);
    expect(at(letter, ex, "end")).toEqual(["31/03/2016"]);
    expect(at(letter, ex, "employer")).toContain("Flipkart Internet Pvt. Ltd.");
  });
  test("the letter's own date is not the start date", () => {
    const t = `Date: 01/01/2023\nThis is to certify that Candidate 03 worked with Swiggy Limited as Rider Lead from 5th March 2019 to 31st Dec 2022.`;
    const e = extract(t);
    expect(e.start?.iso).toBe("2019-03-05");
    expect(e.end?.iso).toBe("2022-12-31");
  });
  test("Date of joining / relieving labels", () => {
    const t = `To whom it may concern\nEmployee: Candidate 04\nDate of Joining: 01-Jun-2015\nDate of Relieving: 30-Nov-2018\nFor ZEPTO LIMITED`;
    const e = extract(t);
    expect(e.start?.iso).toBe("2015-06-01");
    expect(e.end?.iso).toBe("2018-11-30");
    expect(e.employer).toBe("ZEPTO LIMITED");
  });
  test("still working", () => {
    const e = extract("This is to certify that Candidate 05 is working with Meesho Limited as Product Manager since February 2018 till date.");
    expect(e.start?.precision).toBe("month");
    expect(e.end).toBeUndefined();
    expect(e.current).toBe(true);
    expect(e.employer).toBe("Meesho Limited");
  });
  test("LLPIN", () => {
    const e = extract("JASUJA CONSULTANTS LLP\nLLPIN: AAA-0024\nThis is to certify that Candidate 06 worked with Jasuja Consultants LLP from 2012 to 2014.");
    expect(e.cin).toBe("AAA-0024");
    expect(e.cinKind).toBe("LLPIN");
    expect(e.start?.iso).toBe("2012-01-01");
  });

  test("a relieving date after 'with effect from' is the end, not the start", () => {
    const e = extract("Kotak Mahindra Bank Limited\nRelieving Letter\nThis is to confirm that Candidate 07 has been relieved from the services of the bank with effect from 30 April 2012. Candidate 07 joined us on 2 June 2008 as Branch Manager.");
    expect(e.start?.iso).toBe("2008-06-02");
  });
});
