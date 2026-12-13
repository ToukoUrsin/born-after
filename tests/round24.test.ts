import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("Tamil case endings on the legal form; a two-letter lookalike of a long name; a month-first date", async () => {
  expect((await run("திரு. ராஜேஷ் ஹூண்டாய் மோட்டார் இந்தியா லிமிடெட்டில் 01 ஜூன் 2012 முதல் 30 மே 2016 வரை பணியாற்றினார்.")).match?.name).toBe("HYUNDAI MOTOR INDIA LIMITED");
  const a = await run("Mr. A worked with Accenchure Solutions Private Limited from 1 June 2015 to 31 May 2018.");
  expect(a.flags.some((f) => f.code === "near_name")).toBe(true);
  expect(a.flags.some((f) => f.level === "red")).toBe(false);
  expect((await run("Infosys Limited\n\nMr. A worked with us from 12/25/2016 to 06/30/2019.")).extracted.start?.iso).toBe("2016-12-25");
});
