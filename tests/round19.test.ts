import { expect, test } from "bun:test";
import { checkLetters } from "../server.ts";
import { rulesOnly } from "../server/llm.ts";

const run = (text: string) => rulesOnly.run(true, () => checkLetters([{ id: "1", text }])).then((r) => r[0]!);

test("transliterated names are matched by their consonant skeleton to the register's English spelling", async () => {
  const h = await run("ஹூண்டாய் மோட்டார் இந்தியா லிமிடெட்\nசென்னை\n\nதிரு. ராஜேஷ் 01 ஜூன் 2012 முதல் 30 மே 2016 வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.");
  expect(h.match?.name).toBe("HYUNDAI MOTOR INDIA LIMITED");
  expect(h.flags.some((f) => f.code === "alias" && f.level === "green")).toBe(true);
  expect((await run("ಬಯೋಕಾನ್ ಲಿಮಿಟೆಡ್\n\nಶ್ರೀ ರವಿ ಅವರು ನಮ್ಮ ಸಂಸ್ಥೆ ಬಯೋಕಾನ್ ಲಿಮಿಟೆಡ್ ನಲ್ಲಿ 2014 ರಿಂದ 2018 ರವರೆಗೆ ಕೆಲಸ ಮಾಡಿದ್ದಾರೆ.")).match?.name).toBe("BIOCON LIMITED");
  expect((await run("टेलीपरफॉर्मेंस ग्लोबल सर्विसेज प्राइवेट लिमिटेड\nगुरुग्राम\n\nप्रमाणित किया जाता है कि श्री अमित ने हमारी कंपनी में 1 मार्च 2016 से 28 फरवरी 2019 तक कार्य किया।")).match?.name).toBe("TELEPERFORMANCE GLOBAL SERVICES PRIVATE LIMITED");
  expect((await run("টাটা কনসালটেন্সি সার্ভিসেস লিমিটেড\nকলকাতা\n\nশ্রী অমিত 01/07/2012 থেকে 30/06/2016 পর্যন্ত আমাদের সংস্থায় কাজ করেছেন।")).match?.name).toBe("TATA CONSULTANCY SERVICES LIMITED");
  // A city before a generic word is not dropped to match another firm.
  expect((await run("அனுபவ சான்றிதழ்\n\nதிரு. முருகன் எங்கள் நிறுவனம் சென்னை ரீடெய்ல் பிரைவேட் லிமிடெட் இல் 1 ஜனவரி 2016 முதல் 31 டிசம்பர் 2019 வரை பணியாற்றினார்.")).verdict).toBe("check");
});

test("Hinglish with a capital H, letterheads without a legal form, a city after the name", async () => {
  expect((await run("Humari company Swiggy Limited mein Rakesh ne 2018 se 2021 tak kaam kiya.")).match?.name).toBe("SWIGGY LIMITED");
  expect((await run("Swiggy.\nThis is to certify that Ravi was a delivery executive from 1 June 2018 to 31 May 2020.")).match?.name).toBe("SWIGGY LIMITED");
  expect((await run("CIONIX TECHNOLOGIES, BTM Layout, Bengaluru\n\nThis is to certify that Mr. Kumar was a Software Engineer from 4 June 2012 to 26 September 2014.")).extracted.employer).toBe("CIONIX TECHNOLOGIES");
  expect((await run("This is to certify that Suresh worked as a delivery associate at Ekart Logistics in Hyderabad from 1 June 2016 to 31 May 2019.")).match?.name).toBe("INSTAKART SERVICES PRIVATE LIMITED");
});

test("Tamil year-month order, spelled-out years, a team inside the bank, Rapido", async () => {
  const t = await run("டிவிஎஸ் மோட்டார் கம்பெனி லிமிடெட்\nஓசூர்\n\nதிரு. ராஜா 2012 ஜனவரி முதல் 2016 டிசம்பர் வரை எங்கள் நிறுவனத்தில் பணியாற்றினார்.");
  expect(t.match?.name).toBe("TVS MOTOR COMPANY LIMITED");
  expect(t.extracted.end?.iso).toBe("2016-12-01");
  const s = await run("Bajaj Finance Limited\n\nMr. Rohit Jain was employed with us from his date of joining 7th of November, two thousand eleven; last working day 2nd of March, two thousand fifteen.");
  expect([s.extracted.start?.iso, s.extracted.end?.iso]).toEqual(["2011-11-07", "2015-03-02"]);
  expect((await run("Ms. Neha served as Relationship Manager in our Retail Liabilities team from 1 July 2014 to 30 June 2018.\n\nFor Kotak Mahindra Bank Limited")).verdict).toBe("clear");
  expect((await run("Sunil worked with Rapido as City Lead from 1 June 2016 to 31 May 2019.")).match?.name).toBe("ROPPEN TRANSPORTATION SERVICES PRIVATE LIMITED");
});
