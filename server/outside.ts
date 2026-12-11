// Employers that are not companies or LLPs, so the company register cannot list them: banks and corporations set up
// by an Act of Parliament, government bodies and services, statutory regulators, universities and institutes,
// societies such as BCCI, and Indian branches of foreign banks (registered as foreign companies, not in the export).
// Only well-known names: a generic "Trust", "Society" or "Foundation" is not enough, because a racket can use one.

const BANKS_BY_ACT = [
  "STATE BANK OF INDIA", "SBI", "STATE BANK OF (HYDERABAD|MYSORE|PATIALA|TRAVANCORE|INDORE|SAURASHTRA|BIKANER( AND| &)? JAIPUR)",
  "RESERVE BANK OF INDIA", "RBI", "BANK OF BARODA", "BANK OF INDIA", "PUNJAB NATIONAL BANK", "PNB", "CANARA BANK", "UNION BANK OF INDIA",
  "INDIAN BANK", "CENTRAL BANK OF INDIA", "BANK OF MAHARASHTRA", "INDIAN OVERSEAS BANK", "IOB", "UCO BANK", "PUNJAB (AND|&) SIND BANK",
  "ALLAHABAD BANK", "ANDHRA BANK", "CORPORATION BANK", "DENA BANK", "VIJAYA BANK", "SYNDICATE BANK", "ORIENTAL BANK OF COMMERCE",
  "UNITED BANK OF INDIA", "NEW BANK OF INDIA", "NABARD", "NATIONAL BANK FOR AGRICULTURE AND RURAL DEVELOPMENT",
  "SIDBI", "SMALL INDUSTRIES DEVELOPMENT BANK OF INDIA", "EXPORT IMPORT BANK OF INDIA", "EXIM BANK", "NATIONAL HOUSING BANK",
  "LIFE INSURANCE CORPORATION( OF INDIA)?", "LIC", "EMPLOYEES'? (PROVIDENT FUND|STATE INSURANCE) (ORGANISATION|CORPORATION)", "EPFO", "ESIC",
  "SEBI", "SECURITIES AND EXCHANGE BOARD OF INDIA", "IRDAI?", "TRAI", "UIDAI", "AIRPORTS AUTHORITY OF INDIA", "FOOD CORPORATION OF INDIA",
  "UNIT TRUST OF INDIA", "UTI", "INDUSTRIAL DEVELOPMENT BANK OF INDIA", "INDUSTRIAL FINANCE CORPORATION OF INDIA",
];
const GOVERNMENT = [
  "ISRO", "INDIAN SPACE RESEARCH ORGANI[SZ]ATION", "DRDO", "DEFEN[CS]E RESEARCH (AND|&) DEVELOPMENT ORGANI[SZ]ATION",
  "BARC", "BHABHA ATOMIC RESEARCH CENTRE", "DEPARTMENT OF ATOMIC ENERGY", "CSIR", "ICAR", "ICMR",
  "INDIAN RAILWAYS?", "[A-Z ]*RAILWAY ZONE", "[A-Z ]+ RAILWAY ZONE OF INDIAN RAILWAYS", "(NORTHERN|SOUTHERN|EASTERN|WESTERN|CENTRAL|[A-Z]+ (EASTERN|WESTERN|CENTRAL)) RAILWAY",
  "INDIAN (ARMY|NAVY|AIR FORCE|COAST GUARD)", "INDIAN (ADMINISTRATIVE|POLICE|FOREIGN|REVENUE|FOREST|ECONOMIC|STATISTICAL) SERVICE",
  "IAS", "IPS", "IFS", "IRS", "ALL INDIA RADIO", "AIR", "DOORDARSHAN", "PRASAR BHARATI", "INDIA POST", "DEPARTMENT OF POSTS",
  "ELECTION COMMISSION( OF INDIA)?", "(SUPREME|HIGH) COURT", "NITI AAYOG", "PLANNING COMMISSION",
  "(MINISTRY|DEPARTMENT|GOVERNMENT|GOVT\\.?) OF [A-Z ]+", "[A-Z ]+ (MUNICIPAL CORPORATION|STATE FINANCE COMMISSION|PUBLIC SERVICE COMMISSION)",
  "UPSC", "UNION PUBLIC SERVICE COMMISSION", "CENTRAL BOARD OF (SECONDARY EDUCATION|DIRECT TAXES|EXCISE AND CUSTOMS)",
  "AIIMS", "ALL INDIA INSTITUTE OF MEDICAL SCIENCES", "(IIT|IIM|NIT|AIIMS)( [A-Z]+)?", "IISC", "INDIAN INSTITUTE OF (TECHNOLOGY|MANAGEMENT|SCIENCE)",
  "[A-Z ]+ UNIVERSITY", "UNIVERSITY OF [A-Z ]+",
  "BCCI", "BOARD OF CONTROL FOR CRICKET IN INDIA",
];
const FOREIGN_BANK_BRANCH = [
  "CITIBANK( N ?A)?", "CITI ?BANK INDIA", "DEUTSCHE BANK( AG)?", "HSBC( BANK)?", "THE HONGKONG AND SHANGHAI BANKING CORPORATION",
  "STANDARD CHARTERED( BANK)?", "BARCLAYS( BANK)?", "BANK OF AMERICA", "JP ?MORGAN CHASE( BANK)?", "ABN AMRO( BANK)?",
  "BNP PARIBAS", "AMERICAN EXPRESS BANKING CORP(ORATION)?",
];

const clean = (s: string) =>
  s.toUpperCase().replace(/\([^)]*\)/g, " ").replace(/[.]/g, " ").replace(/^THE\s+/, "").replace(/\s+/g, " ").trim();
const full = (xs: string[]) => new RegExp(`^(?:${xs.join("|")})$`);
const RE = { act: full(BANKS_BY_ACT), gov: full(GOVERNMENT), foreign: full(FOREIGN_BANK_BRANCH) };

export type Outside = "act" | "gov" | "foreign";
/** Is this employer one the company register cannot list? A place after a comma ("All India Radio, Cuttack") is dropped. */
export function outsideRegister(employer: string): Outside | null {
  const raw = employer.split(",")[0] ?? employer;
  const n = clean(raw);
  if (!n || /\b(PRIVATE|PVT|LIMITED|LTD|LLP)\b/.test(n)) return null;
  for (const k of ["act", "gov", "foreign"] as const) if (RE[k].test(n)) return k;
  return null;
}

export const outsideText: Record<Outside, string> = {
  act: "A bank or corporation set up by an Act of Parliament, or a regulator, is not a company, so the company register cannot vouch for it either way. Verify with its HR or the PF passbook.",
  gov: "A government body, service, university or statutory society is not a company, so the company register cannot vouch for it either way. Verify with the office that issued the letter.",
  foreign: "The Indian branch of a foreign bank is registered as a foreign company, which this register export does not include. Verify with the bank's HR or the PF passbook.",
};
