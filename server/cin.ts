import type { CinInfo } from "../shared/types.ts";

export const CIN_RE = /\b[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b/;
export const LLPIN_RE = /\b[A-Z]{3}-\d{4}\b/;

const STATES: Record<string, string> = {
  AN: "Andaman and Nicobar Islands", AP: "Andhra Pradesh", AR: "Arunachal Pradesh", AS: "Assam",
  BR: "Bihar", CH: "Chandigarh", CT: "Chhattisgarh", DD: "Daman and Diu", DL: "Delhi",
  DN: "Dadra and Nagar Haveli", GA: "Goa", GJ: "Gujarat", HP: "Himachal Pradesh", HR: "Haryana",
  JH: "Jharkhand", JK: "Jammu and Kashmir", KA: "Karnataka", KL: "Kerala", LA: "Ladakh",
  LD: "Lakshadweep", MH: "Maharashtra", ML: "Meghalaya", MN: "Manipur", MP: "Madhya Pradesh",
  MZ: "Mizoram", NL: "Nagaland", OR: "Odisha", PB: "Punjab", PY: "Puducherry", RJ: "Rajasthan",
  SK: "Sikkim", TG: "Telangana", TN: "Tamil Nadu", TR: "Tripura", UP: "Uttar Pradesh",
  UR: "Uttarakhand", WB: "West Bengal",
};

const TYPES: Record<string, string> = {
  PTC: "Private company",
  PLC: "Public limited company",
  OPC: "One person company",
  FTC: "Private subsidiary of a foreign company",
  FLC: "Public subsidiary of a foreign company",
  GOI: "Central government company",
  SGC: "State government company",
  GAP: "Public company limited by guarantee",
  GAT: "Private company limited by guarantee",
  NPL: "Not-for-profit (section 8) company",
  ULL: "Public unlimited company",
  ULT: "Private unlimited company",
  GOV: "Government company",
};

export function decodeCin(cin: string): CinInfo | null {
  const c = cin.toUpperCase();
  if (!CIN_RE.test(c) || c.length !== 21) return null;
  const stateCode = c.slice(6, 8);
  const type = c.slice(12, 15);
  return {
    cin: c,
    listed: c[0] === "L",
    nic: c.slice(1, 6),
    stateCode,
    state: STATES[stateCode] ?? stateCode,
    year: Number(c.slice(8, 12)),
    type,
    typeLabel: TYPES[type] ?? type,
    number: c.slice(15),
  };
}
