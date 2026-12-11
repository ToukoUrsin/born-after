import { describe, expect, test } from "bun:test";
import { normName, nsq } from "../server/normalise.ts";
import { decodeCin } from "../server/cin.ts";
import { jaroWinkler, nameScore } from "../server/similarity.ts";

describe("normalisation (reproduces the register's nsq)", () => {
  test.each([
    ["INFOSYS LIMITED", "INFOSYS"],
    ["ONE 97 COMMUNICATIONS LIMITED", "ONE97COMMUNICATIONS"],
    ["Flipkart Internet Pvt. Ltd.", "FLIPKARTINTERNET"],
    ["THINK & LEARN PRIVATE LIMITED", "THINKANDLEARN"],
    ["HANDOO & HANDOO LEGAL CONSULTANTS LLP", "HANDOOANDHANDOOLEGALCONSULTANTS"],
    ["DESTINY FINCO PVTLTD", "DESTINYFINCO"],
    ["ARPAN VINIMAY PVT.LTDD.", "ARPANVINIMAYD"],
    ["The Bombay Dyeing & Mfg. Co. Ltd", "BOMBAYDYEINGANDMFG"],
    ["FSN E-COMMERCE VENTURES LIMITED", "FSNECOMMERCEVENTURES"],
  ])("%s -> %s", (raw, want) => expect(nsq(raw)).toBe(want));

  test("tokens keep spaces", () => expect(normName("Flipkart Online Services Pvt Ltd")).toBe("FLIPKART ONLINE SERVICES"));
});

describe("CIN decode", () => {
  test("INFOSYS LIMITED", () => {
    const c = decodeCin("L85110KA1981PLC013115")!;
    expect(c).toMatchObject({ listed: true, nic: "85110", stateCode: "KA", state: "Karnataka", year: 1981, type: "PLC", number: "013115" });
    expect(c.typeLabel).toBe("Public limited company");
  });
  test("FLIPKART INTERNET is an unlisted private company from 2012", () => {
    expect(decodeCin("U51109KA2012PTC066107")).toMatchObject({ listed: false, year: 2012, type: "PTC", typeLabel: "Private company" });
  });
  test("rejects malformed", () => expect(decodeCin("U51109KA2012PTC06610")).toBeNull());
});

describe("similarity", () => {
  test("jaro-winkler classic", () => expect(jaroWinkler("MARTHA", "MARHTA")).toBeCloseTo(0.961, 3));
  test("plural typo still accepted", () => {
    const s = nameScore(["TATA", "CONSULTANCY", "SERVICE"], "TATACONSULTANCYSERVICE", ["TATA", "CONSULTANCY", "SERVICES"], "TATACONSULTANCYSERVICES");
    expect(s).toBeGreaterThanOrEqual(0.92);
  });
  test("different company not accepted", () => {
    const s = nameScore(["NEXORA", "QUANTLYTICS", "SOLUTIONS"], "NEXORAQUANTLYTICSSOLUTIONS", ["NEXORA", "SOLUTIONS"], "NEXORASOLUTIONS");
    expect(s).toBeLessThan(0.92);
  });
});
