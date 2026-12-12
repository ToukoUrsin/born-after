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
});
