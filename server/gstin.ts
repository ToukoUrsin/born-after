// GSTIN: 2-digit state code, the holder's PAN, entity number, "Z", and a check character (CGST Rules 2017, rule 10).
// Everything here is read from the number itself; nothing is looked up.

export const GSTIN_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]Z[0-9A-Z]\b/;

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The check character GSTN computes from the first 14 characters (a Luhn mod-36 scheme). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARS.indexOf(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36]!;
}

const STATE: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand",
  "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
  "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya",
  "18": "Assam", "19": "West Bengal", "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
  "24": "Gujarat", "25": "Daman and Diu", "26": "Dadra and Nagar Haveli and Daman and Diu", "27": "Maharashtra",
  "28": "Andhra Pradesh (before 2014)", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala",
  "33": "Tamil Nadu", "34": "Puducherry", "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh",
  "38": "Ladakh", "97": "Other territory", "99": "Centre jurisdiction",
};

/** The 4th character of a PAN says what kind of holder it is. */
const HOLDER: Record<string, string> = {
  P: "an individual (a proprietor)", C: "a company", F: "a firm or LLP", H: "a Hindu undivided family",
  A: "an association of persons", B: "a body of individuals", T: "a trust", L: "a local authority",
  J: "an artificial juridical person", G: "a government body",
};

export interface GstinInfo {
  gstin: string;
  valid: boolean;
  /** The check character the first 14 characters give. */
  expected: string;
  state: string | null;
  pan: string;
  holderCode: string;
  holder: string | null;
}

export function decodeGstin(raw: string): GstinInfo {
  const g = raw.toUpperCase();
  const expected = gstinCheckChar(g.slice(0, 14));
  const pan = g.slice(2, 12);
  return {
    gstin: g,
    valid: expected === g[14] && !!STATE[g.slice(0, 2)],
    expected,
    state: STATE[g.slice(0, 2)] ?? null,
    pan,
    holderCode: pan[3]!,
    holder: HOLDER[pan[3]!] ?? null,
  };
}
