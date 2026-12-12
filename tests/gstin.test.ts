import { describe, expect, test } from "bun:test";
import { decodeGstin } from "../server/gstin.ts";

// Reliance Industries' published GSTINs (knowyourgst.com, taxadda.com listings).
const REAL = ["27AAACR5055K1Z7", "27AAACR5055K2Z6", "27AAACR5055K5Z3", "08AAACR5055K1Z7", "15AAACR5055K1ZC"];

describe("GSTIN", () => {
  test.each(REAL)("%s passes its check character", (g) => expect(decodeGstin(g).valid).toBe(true));
  test("a changed or swapped digit fails", () => {
    expect(decodeGstin("27AAACR5055K1Z8").valid).toBe(false);
    expect(decodeGstin("27AAACR5505K1Z7").valid).toBe(false);
  });
  test("state and holder type", () => {
    const g = decodeGstin("27AAACR5055K1Z7");
    expect(g.state).toBe("Maharashtra");
    expect(g.holderCode).toBe("C");
    expect(g.pan).toBe("AAACR5055K");
  });
});
