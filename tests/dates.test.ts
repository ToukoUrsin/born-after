import { describe, expect, test } from "bun:test";
import { daysBetween, findDates, fmtDate, parseDate } from "../server/dates.ts";

describe("date formats from the plan", () => {
  test.each([
    ["29/02/2020", "2020-02-29", "day"],
    ["29-02-2020", "2020-02-29", "day"],
    ["29 February 2020", "2020-02-29", "day"],
    ["Feb 29, 2020", "2020-02-29", "day"],
    ["1st June 2015", "2015-06-01", "day"],
    ["30-Nov-2014", "2014-11-30", "day"],
    ["February 2020", "2020-02-01", "month"],
    ["2019", "2019-01-01", "year"],
  ])("%s", (text, iso, precision) => {
    const d = parseDate(text)!;
    expect(d.iso).toBe(iso);
    expect(d.precision).toBe(precision as "day");
  });

  test("month and year carry their latest possible day", () => {
    expect(parseDate("February 2020")!.latest).toBe("2020-02-29");
    expect(parseDate("2019")!.latest).toBe("2019-12-31");
  });
  test("invalid day rejected", () => expect(parseDate("30/02/2021")).toBeNull());
  test("bare year needs a start/end word in letter text", () => {
    expect(findDates("Plot 2019, Sector 5").length).toBe(0);
    expect(findDates("worked here since 2019").map((d) => d.value.iso)).toEqual(["2019-01-01"]);
  });
  test("plan example: 29 Feb 2020 to 14 Jul 2021 is 501 days", () => {
    expect(daysBetween("2020-02-29", "2021-07-14")).toBe(501);
    expect(fmtDate("2021-07-14")).toBe("14 Jul 2021");
  });
});
