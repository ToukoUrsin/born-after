import { expect, test } from "bun:test";

test("letters without ids keep their own results", async () => {
  const { api } = await import("../server.ts");
  const res = await api(new Request("http://x/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ rulesOnly: true, letters: [{ text: "lorem ipsum dolor sit amet qwerty" }, { text: "This is to certify that the bearer worked with Wipro Limited from 1 June 2016 to 30 June 2019 as Analyst." }] }) }), new URL("http://x/api/check"));
  const rows = (await res.json()) as { id: string; extracted: { employer?: string } }[];
  expect(rows.map((r) => r.id)).toEqual(["1", "2"]);
  expect(rows[0].extracted.employer).toBeUndefined();
  expect(rows[1].extracted.employer).toBe("Wipro Limited");
});
