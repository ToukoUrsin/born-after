import type { DateValue } from "../shared/types.ts";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = String.raw`(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)`;

export interface FoundDate {
  value: DateValue;
  start: number;
  end: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const monthOf = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const okYear = (y: number) => y >= 1900 && y <= 2100;

export function makeDate(y: number, m: number | null, d: number | null, text: string): DateValue | null {
  if (!okYear(y)) return null;
  if (m == null) return { iso: iso(y, 1, 1), latest: iso(y, 12, 31), precision: "year", text };
  if (m < 1 || m > 12) return null;
  if (d == null) return { iso: iso(y, m, 1), latest: iso(y, m, daysIn(y, m)), precision: "month", text };
  if (d < 1 || d > daysIn(y, m)) return null;
  return { iso: iso(y, m, d), latest: iso(y, m, d), precision: "day", text };
}

/** Parse one free-standing date string (quick form input, LLM answers). */
export function parseDate(s: string): DateValue | null {
  const t = s.trim();
  if (!t) return null;
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return makeDate(+m[1], +m[2], +m[3], t);
  m = t.match(/^(\d{4})-(\d{1,2})$/);
  if (m) return makeDate(+m[1], +m[2], null, t);
  const found = findDates(t, true);
  // The date must be most of the string: "30/02/2021" must not fall back to the bare year.
  return found.length && found[0].end - found[0].start >= t.length - 3 ? found[0].value : null;
}

/** All dates in a text, with spans, most specific forms first and non-overlapping. */
export function findDates(text: string, allowBareYear = false): FoundDate[] {
  const out: FoundDate[] = [];
  const taken: [number, number][] = [];
  const free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y);
  const add = (a: number, b: number, v: DateValue | null) => {
    if (!v || !free(a, b)) return;
    taken.push([a, b]);
    out.push({ value: v, start: a, end: b });
  };
  const run = (re: RegExp, fn: (m: RegExpExecArray) => DateValue | null) => {
    for (const m of text.matchAll(re)) add(m.index!, m.index! + m[0].length, fn(m as RegExpExecArray));
  };

  // 29/02/2020, 29-02-2020, 29.02.2020 (Indian order: day first)
  run(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g, (m) => makeDate(+m[3], +m[2], +m[1], m[0]));
  // 2020-02-29
  run(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m) => makeDate(+m[1], +m[2], +m[3], m[0]));
  // 29 February 2020, 29th Feb, 2020, 29-Feb-2020, 1st day of June 2015
  run(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)?(?:\s+day\s+of)?[\s-]+${MON}\.?[\s,-]+(\d{4})\b`, "gi"), (m) =>
    makeDate(+m[3], monthOf(m[2]), +m[1], m[0]),
  );
  // Feb 29, 2020 / February 29th 2020
  run(new RegExp(String.raw`\b${MON}\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b`, "gi"), (m) =>
    makeDate(+m[3], monthOf(m[1]), +m[2], m[0]),
  );
  // February 2020 / Feb'20 is not accepted (two-digit years are ambiguous)
  run(new RegExp(String.raw`\b${MON}\.?,?\s+(\d{4})\b`, "gi"), (m) => makeDate(+m[2], monthOf(m[1]), null, m[0]));
  // Jun'17, Jan’19: an apostrophe marks a two-digit year (20xx up to next year, else 19xx).
  const yy = (s: string) => { const n = +s; const now = new Date().getUTCFullYear() % 100; return n <= now + 1 ? 2000 + n : 1900 + n; };
  run(new RegExp(String.raw`\b${MON}\.?\s*['’‘](\d{2})\b`, "gi"), (m) => makeDate(yy(m[2]), monthOf(m[1]), null, m[0]));
  // 03/2015, 08-2018: month and year
  run(/(?<!\d[/.-])\b(0?[1-9]|1[0-2])[/.-]((?:19|20)\d{2})\b(?![/.-]\d)/g, (m) => makeDate(+m[2], +m[1], null, m[0]));
  // 2019 alone: only after a start/end word ("since 2019", "from 2016 to 2019") or when asked
  const bare = allowBareYear
    ? /\b(19[5-9]\d|20[0-4]\d)\b/g
    : /(?<=\b(?:since|from|in|joined|to|till|until|upto|during)\s+(?:the\s+year\s+)?)(19[5-9]\d|20[0-4]\d)\b(?![/.-]\d)/gi;
  run(bare, (m) => makeDate(+m[1], null, null, m[0]));

  return out.sort((a, b) => a.start - b.start);
}

export function fmtDate(v: string | DateValue): string {
  const d = typeof v === "string" ? { iso: v, precision: "day" as const } : v;
  const [y, m, day] = d.iso.split("-").map(Number);
  const mon = MONTHS[m - 1][0].toUpperCase() + MONTHS[m - 1].slice(1);
  if (d.precision === "year") return String(y);
  if (d.precision === "month") return `${mon} ${y}`;
  return `${day} ${mon} ${y}`;
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}
