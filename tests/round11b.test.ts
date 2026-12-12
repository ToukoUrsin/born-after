import { describe, expect, test } from "bun:test";
import { checkLetters } from "../server.ts";

describe("round-11 judge B letters", () => {
  test("Cionix with a Bengaluru address stays red: its namesake was born 12 years after the job", async () => {
    const [r] = await checkLetters([{ id: "c", text: "Cionix\nBTM Layout, Bengaluru, Karnataka\nThis is to certify that the bearer worked with Cionix as Software Engineer from 4 June 2012 to 26 September 2014." }]);
    expect(r.flags[0].code).toBe("born_after");
    expect(r.verdict).toBe("verify");
  });
  test("'employed with our organisation' reads the letterhead", async () => {
    const [r] = await checkLetters([{ id: "o", text: "SHARMA TRADERS\nKarol Bagh, New Delhi\n\nThis is to certify that the bearer was employed with our organisation as cashier from 1 April 2016 to 31 March 2019." }]);
    expect(r.extracted.employer?.toUpperCase()).toContain("SHARMA TRADERS");
  });
  test("a legal name in brackets is the one matched", async () => {
    const [r] = await checkLetters([{ id: "s", text: "This is to certify that the bearer worked with Startek (Aegis Customer Support Services Pvt Ltd) as Customer Care Executive from 1 June 2018 to 30 June 2020." }]);
    expect(r.match?.name).toBe("AEGIS CUSTOMER SUPPORT SERVICES PRIVATE LIMITED");
  });
  test("a second employer is named in a note", async () => {
    const [r] = await checkLetters([{ id: "two", text: "The bearer worked with Genpact India Private Limited as Process Associate from 1 June 2015 to 31 May 2017, and then worked with Wipro Limited from 1 June 2017 to 31 May 2019." }]);
    expect(r.flags.some((f) => f.code === "other_employer")).toBe(true);
  });
  test("Janalakshmi is the old name of Jana Small Finance Bank", async () => {
    const [r] = await checkLetters([{ id: "j", text: "This is to certify that the bearer worked with Janalakshmi Financial Services Pvt Ltd as Loan Officer from 1 June 2013 to 31 May 2016." }]);
    expect(r.match?.name).toBe("JANA SMALL FINANCE BANK LIMITED");
    expect(r.verdict).toBe("clear");
  });
});
