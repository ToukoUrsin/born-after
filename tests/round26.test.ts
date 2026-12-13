import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("an invented Pvt Ltd with a generic first word stays red; OCR digits inside names; DMart; a sweets shop is a trade name", async () => {
  expect((await run("Global Tech Solutions Pvt Ltd\nHyderabad\n\nMr. A worked with us from 1 June 2018 to 31 May 2021.")).verdict).toBe("verify");
  expect((await run("Mr. A worked with Te1eperformance G1obal Services Pvt. Ltd from 1 June 2015 to 31 May 2018.")).match?.name).toBe("TELEPERFORMANCE GLOBAL SERVICES PRIVATE LIMITED");
  expect((await run("Ms. Asha worked with D-Mart as Cashier from 1 June 2015 to 31 May 2018.")).match?.name).toBe("AVENUE SUPERMARTS LIMITED");
  expect((await run("Annapurna Sweets, Jaipur\n\nRavi worked with us as Helper from 1 June 2015 to 31 May 2018.")).flags.some((f) => f.code === "namesake")).toBe(true);
});
