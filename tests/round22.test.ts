import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";
import { acronymOf } from "../server/indic.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("company initials spelled out in an Indian script are read as initials", async () => {
  expect(acronymOf("Aitisi")).toBe("ITC");
  expect((await run("आईटीसी लिमिटेड, कोलकाता\n\nप्रमाणित किया जाता है कि श्री अमित ने हमारी कंपनी में 1 जुलाई 2012 से 30 जून 2016 तक कार्य किया।")).match?.name).toBe("ITC LIMITED");
  expect((await run("హెచ్‌సిఎల్ టెక్నాలజీస్ లిమిటెడ్\nహైదరాబాద్\n\nశ్రీ రవి గారు 1 మార్చి 2016 నుండి 28 ఫిబ్రవరి 2020 వరకు మా సంస్థలో పనిచేశారు.")).match?.name).toBe("HCL TECHNOLOGIES LIMITED");
});

test("a transliterated name never gets a red born-after or not-found", async () => {
  const r = await run("ஜாக்ஸ்ட்ரா இன்ஃபோடெக் லிமிடெட்\nசென்னை\n\nதிரு. ராஜா 2012 ஜனவரி முதல் 2016 டிசம்பர் வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.");
  expect(r.flags.some((f) => f.level === "red" && (f.code === "born_after" || f.code === "not_found"))).toBe(false);
});

test("Hinglish names are not trimmed; OCR slips; offer letters; Hyderabad letters for Andhra Pradesh registrations", async () => {
  expect((await run("humari company Sai Krupa Enterprises mein Ravi ne 2015 se 2018 tak kaam kiya.")).extracted.employer).toBe("Sai Krupa Enterprises");
  const o = await run("EXPERlENCE CERT1FICATE\n\nThis is to certify that Mr. Ravi worked with Tech Mahindra Lirnited from O1 June 2O15 to 3l May 2O18.");
  expect(o.match?.name).toBe("TECH MAHINDRA LIMITED");
  expect(o.extracted.start?.iso).toBe("2015-06-01");
  expect((await run("Infosys Limited\n\nOFFER LETTER\n\nDear Ravi, we are pleased to offer you the position of Systems Engineer. Your date of joining will be 1 March 2027.")).flags.some((f) => f.code === "not_experience")).toBe(true);
  expect((await run("Raacom Infosystems Private Limited\nMadhapur, Hyderabad, Telangana\n\nMr. K worked with us from 1 June 2015 to 31 May 2018.")).flags.some((f) => f.code === "other_state")).toBe(false);
});
