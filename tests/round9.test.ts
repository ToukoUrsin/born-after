import { describe, expect, test } from "bun:test";
import { checkLetters } from "../server.ts";

describe("round-9 letters", () => {
  test("HTML tags around a name do not make it a lookalike", async () => {
    const [r] = await checkLetters([{ id: "h", text: "This is to certify that the bearer worked with <b>Wipro Limited</b> from 1 June 2016 to 30 June 2019 as Analyst." }]);
    expect(r.match?.name).toBe("WIPRO LIMITED");
    expect(r.flags.some((f) => f.code === "near_name")).toBe(false);
  });
  test("a small company registered in another state than the letterhead is amber", async () => {
    const [r] = await checkLetters([{ id: "g", text: "Greenline Facility Services Private Limited\nAndheri East, Mumbai 400069\nThis is to certify that the bearer worked as Supervisor from 1 April 2016 to 31 March 2019." }]);
    expect(r.flags.some((f) => f.code === "other_state")).toBe(true);
    expect(r.verdict).toBe("check");
  });
  test("a city in Devanagari counts as the letter's place", async () => {
    const { extract } = await import("../server/extract.ts");
    expect(extract("सुपर लॉजिस्टिक्स प्राइवेट लिमिटेड, दिल्ली").place).toBe("Delhi");
  });
  test("several jobs in one text: an earlier job's dates are not this job's end", async () => {
    const { extract } = await import("../server/extract.ts");
    const ex = extract("Work history: Firstsource Solutions Limited, Customer Support Executive, Jan 2015 - Dec 2017. Aegis Limited, Telecaller, Jan 2012 - Dec 2014.");
    expect(ex.employer).toBe("Firstsource Solutions Limited");
    expect(ex.end?.iso).toBe("2017-12-01");
  });
  test("a hand-checked old legal name is a green rename note", async () => {
    const [r] = await checkLetters([{ id: "b", text: "Bundl Technologies Private Limited\nThis is to certify that the bearer worked as Associate from 1 March 2016 to 28 February 2018." }]);
    expect(r.match?.name).toBe("SWIGGY LIMITED");
    expect(r.verdict).toBe("clear");
  });
});
