import { describe, expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { decodeGstin } from "../server/gstin.ts";

const valid = (first14: string) => first14 + decodeGstin(first14 + "0").expected;
const letter = (date: string, gstin: string, city = "Hubli, Karnataka") =>
  `Sri Ganesh Kirana Stores\nMain Road, ${city}\nGSTIN: ${gstin}\nDate: ${date}\n\nTo whom it may concern\nThis is to certify that the bearer worked with us as store helper from 01/06/2012 to 31/03/2015.\nProprietor`;

describe("round-11 frontline letters", () => {
  test("a letter dated before GST that prints a GSTIN is red", async () => {
    const [r] = await checkLetters([{ id: "e", text: letter("31/03/2015", valid("29ABCPG1234K1Z")) }]);
    expect(r.extracted.issued?.iso).toBe("2015-03-31");
    expect(r.extracted.end?.iso).toBe("2015-03-31");
    expect(r.flags[0].code).toBe("gstin_early");
    expect(r.verdict).toBe("verify");
  });
  test("between enrolment and GST day it is amber", async () => {
    const [r] = await checkLetters([{ id: "m", text: letter("15/03/2017", valid("29ABCPG1234K1Z")) }]);
    expect(r.flags.find((f) => f.code === "gstin_early")?.level).toBe("amber");
  });
  test("a letter dated after GST with a matching GSTIN gets the green note", async () => {
    const [r] = await checkLetters([{ id: "ok", text: letter("31/03/2019", valid("29ABCPG1234K1Z")) }]);
    expect(r.flags.some((f) => f.code === "gstin_early" || f.code === "gstin_state")).toBe(false);
    expect(r.flags.some((f) => f.code === "gstin")).toBe(true);
  });
  test("a GSTIN of another state than the address is amber", async () => {
    const [r] = await checkLetters([{ id: "s", text: letter("31/03/2019", valid("27ABCPG1234K1Z")) }]);
    expect(r.flags.some((f) => f.code === "gstin_state")).toBe(true);
  });
});
