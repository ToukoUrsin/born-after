import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("Indian-script letters in sentence form: the person's words are not part of the employer", async () => {
  expect((await run("ಶ್ರೀ ಮಂಜುನಾಥ್ ಅವರು ಇನ್ಫೋಸಿಸ್ ಲಿಮಿಟೆಡ್ ನಲ್ಲಿ 2015ರಿಂದ 2018ರವರೆಗೆ ಕೆಲಸ ಮಾಡಿದ್ದಾರೆ.")).match?.name).toBe("INFOSYS LIMITED");
  const t = await run("శ్రీ సురేష్ గారు విప్రో లిమిటెడ్ లో 1 జనవరి 2016 నుండి 31 డిసెంబర్ 2019 వరకు పనిచేశారు.");
  expect(t.match?.name).toBe("WIPRO LIMITED");
  expect([t.extracted.start?.iso, t.extracted.end?.iso]).toEqual(["2016-01-01", "2019-12-31"]);
  const ta = await run("அனுபவ சான்றிதழ்\n\nதிரு. முருகன் எங்கள் நிறுவனம் சென்னை ரீடெய்ல் பிரைவேட் லிமிடெட் இல் 1 ஜனவரி 2016 முதல் 31 டிசம்பர் 2019 வரை பணியாற்றினார்.");
  expect(ta.extracted.employer).toBe("Chennai Retail Private Limited");
  expect(ta.verdict).not.toBe("verify");
});

test("a letterhead without a legal form names the employer when the letter says 'worked as'", async () => {
  const s = await run("State Bank of India\nLucknow\n\nThis is to certify that Mr. Ramesh worked as Probationary Officer from 01 April 2010 to 31 March 2014.");
  expect(s.flags.some((f) => f.code === "outside_register")).toBe(true);
  const b = await run("M/s Sri Balaji Enterprises (Proprietor: K. Venkatesh), Hyderabad\n\nThis is to certify that Raju worked as Delivery Boy from June 2017 to May 2019.");
  expect(b.extracted.employer).toBe("Sri Balaji Enterprises");
});
