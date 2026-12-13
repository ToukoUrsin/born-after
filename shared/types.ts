// Types shared by the server and the frontend.

export type Level = "red" | "amber" | "green";
export type Verdict = "verify" | "check" | "clear";
export type Field = "employer" | "cin" | "gstin" | "start" | "end" | "designation" | "signatory" | "issued";

export interface Span {
  field: Field;
  start: number;
  end: number;
}

export interface DateValue {
  /** Earliest day the text can mean, YYYY-MM-DD. */
  iso: string;
  /** Latest day the text can mean ("February 2020" -> 2020-02-29). */
  latest: string;
  precision: "day" | "month" | "year";
  text: string;
}

export interface Extracted {
  employer?: string;
  cin?: string;
  cinKind?: "CIN" | "LLPIN";
  /** Printed after a "CIN:" label but not a CIN ("L123"). */
  cinBad?: string;
  /** GST identification number printed on the letter. */
  gstin?: string;
  start?: DateValue;
  end?: DateValue;
  /** The date the letter itself was written ("Date: 12/03/2016"), when it is labelled. */
  issued?: DateValue;
  /** True when the letter says the person still works there ("till date"). */
  current?: boolean;
  designation?: string;
  signatory?: string;
  spans: Span[];
  via: "rules" | "llm" | "form";
  /** Set when the letter's trade name was mapped to a registered name the register confirms. */
  alias?: { asWritten: string; suggested: string[]; reused?: { name: string; id: string; reg: string }; curated?: { kind: "renamed" | "brand" | "successor" | "merged"; source: string; url: string } };
  /** The letter says the employer is a proprietorship or partnership firm: such firms are not on the company register. */
  firm?: "proprietorship" | "partnership";
  /** The employer as the letter wrote it in an Indian script (Devanagari, Tamil, Bengali …), when the name was spelled in Latin letters before matching. */
  latinFrom?: string;
  /** The text reads as an offer or appointment letter. */
  offer?: boolean;
  /** Other employers the text names; only `employer` is checked. */
  others?: string[];
  /** Other jobs on the same letter, each with the dates that follow its name. */
  otherJobs?: { employer: string; start: DateValue; end?: DateValue }[];
  /** The one Indian state the letter's address names, when it names exactly one. */
  place?: string;
}

export interface CinInfo {
  cin: string;
  listed: boolean;
  nic: string;
  stateCode: string;
  state: string;
  year: number;
  type: string;
  typeLabel: string;
  number: string;
}

export interface Company {
  id: string;
  kind: 0 | 1;
  name: string;
  reg: string;
  status: string;
  state: string;
  cls: string;
  paid: number | null;
  cluster: number;
  addr: string | null;
  score?: number;
}

export interface Flag {
  level: Level;
  code:
    | "no_employer"
    | "not_experience"
    | "cin_malformed"
    | "cin_earlier"
    | "llp_early"
    | "no_cin"
    | "cin_year"
    | "cin_unknown"
    | "cin_other"
    | "not_found"
    | "born_after"
    | "just_born"
    | "group_restructure"
    | "outside_register"
    | "brand"
    | "alias"
    | "status"
    | "cluster"
    | "no_start"
    | "near_name"
    | "namesake"
    | "start_future"
    | "dates_order"
    | "other_state"
    | "gstin_invalid"
    | "gstin_holder"
    | "gstin_early"
    | "gstin_state"
    | "other_employer"
    | "gstin";
  text: string;
  source: string;
}

export interface CheckResult {
  id: string;
  extracted: Extracted;
  cinInfo: CinInfo | null;
  /** Register entity the letter's employer resolves to. */
  match: Company | null;
  /** How the employer name was matched. */
  matchedBy: "exact" | "fuzzy" | "brand" | "alias" | "cin" | null;
  /** Register entity that owns the CIN printed on the letter, when it differs from `match`. */
  cinCompany: Company | null;
  /** Closest register names when the employer is not found. */
  candidates: Company[];
  /** Other register entities of the same brand (group companies). */
  siblings: Company[];
  flags: Flag[];
  verdict: Verdict;
  ms: number;
}

export interface LetterInput {
  id: string;
  text?: string;
  /** Quick-form fields; override what is read from the text. */
  fields?: { employer?: string; start?: string; end?: string; cin?: string };
}

export interface Stats {
  total: number;
  companies: number;
  llps: number;
  active: number;
  exported: string;
  through: string;
}

export const SOURCE_LINE =
  "Source: MCA company & LLP master data, exported 11 Dec 2026 (registrations to 3 Dec 2026)";
