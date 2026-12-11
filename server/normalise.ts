// Name normalisation, reproducing exactly how the register's `nsq` column was built.
const DROP = new Set(["PRIVATE", "LIMITED", "PVT", "LTD", "LLP", "OPC", "COMPANY", "CO", "THE"]);

/** Normalised name with spaces (the FTS tokens). */
export function normName(raw: string): string {
  const s = raw
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/\bPVT\.?\s*LTD\.?/g, " ")
    .replace(/[^A-Z0-9 ]/g, " ");
  return s
    .split(" ")
    .filter((w) => w && !DROP.has(w))
    .join(" ");
}

/** Normalised name without spaces (the register's nsq column). */
export function nsq(raw: string): string {
  return normName(raw).replace(/ /g, "");
}

export function tokens(raw: string): string[] {
  const n = normName(raw);
  return n ? n.split(" ") : [];
}
