// Hindi (Devanagari) letters without the language model: a word list for the words company names and letters use,
// and a plain transliteration for the rest, so the English rules can read the letter and the register can be searched.
// The register is in Latin letters; a transliterated name is matched like any other name (lookalikes stay amber).

const DEV = /[\u0900-\u097F]/;
const TAM = /[\u0B80-\u0BFF]/;
// Bengali, Gurmukhi, Gujarati, Odia, Telugu, Kannada and Malayalam share Devanagari's layout (ISCII), so a letter in
// any of them is read by moving each character to its Devanagari twin and using the same transliteration.
const BRAHMIC = /[\u0980-\u0B7F\u0C00-\u0D7F]/;
export const hasDevanagari = (s: string) => DEV.test(s) || TAM.test(s) || BRAHMIC.test(s);
function toDevanagari(w: string): string {
  return [...w].map((c) => {
    const n = c.charCodeAt(0);
    if ((n >= 0x0980 && n <= 0x0b7f) || (n >= 0x0c00 && n <= 0x0d7f)) {
      let d = 0x0900 + (n & 0x7f);
      if (d === 0x0946) d = 0x0947; // short e, o (South Indian scripts) → e, o
      if (d === 0x094a) d = 0x094b;
      if (d === 0x090e) d = 0x090f;
      if (d === 0x0912) d = 0x0913;
      return String.fromCharCode(d);
    }
    return c;
  }).join("");
}

/** Hinglish in Latin letters ("humari company X mein 1 June 2016 se 30 May 2019 tak kaam kiya"): the same fixed phrases in English. */
export function hinglish(text: string): string {
  return text
    .replace(/\b(?:ye|yah|yeh)\s+pramanit\s+(?:kiya\s+jata\s+hai|karte\s+hain)\s+ki\b/gi, "This is to certify that")
    .replace(/\b(?:[Hh]umari|[Hh]amari|[Hh]amaari)\s+(?:[Cc]ompany|[Kk]ampni|[Ff]irm|[Ss]anstha)\s+([A-Z][^\n]{1,80}?)\s+(?:mein|me|main)\b/g, "worked with $1,")
    .replace(/\b(?:[Hh]umari|[Hh]amari|[Hh]amaari)\s+(?:[Cc]ompany|[Kk]ampni|[Ff]irm|[Ss]anstha)\s+(?=[A-Z])/g, "worked with ")
    .replace(/\b(?:humari|hamari|hamaari)\s+(?:company|kampni|firm|sanstha)\s+(?:mein|me|main)\b/gi, "in our company")
    .replace(/\b(?:humare|hamare)\s+(?:yahan|yaha|saath)\b/gi, "with us")
    .replace(/([0-9][^\n]{0,24}?)\s+se\s+([^\n]{1,28}?)\s+tak\b/gi, "from $1 to $2")
    .replace(/\b(mein|me)\b(?=\s)/gi, "in");
}
export const looksHinglish = (s: string) => /\b(humari|hamari|hamare|humare|kiya|tak|mein|naukri|kaam)\b/i.test(s);

// Whole words first. Keys are Devanagari words as written; values are the English the rules know.
const WORDS: Record<string, string> = {
  "मेसर्स": "M/s", "मैसर्स": "M/s", "कृते": "For", "वास्ते": "For", "हेतु": "For",
  "प्राइवेट": "Private", "प्रायवेट": "Private", "प्रा.": "Private", "प्रा०": "Private", "लिमिटेड": "Limited", "लिमिटेड।": "Limited.", "लि.": "Limited", "लि०": "Limited", "एलएलपी": "LLP",
  "कंपनी": "Company", "कम्पनी": "Company", "कॉर्पोरेशन": "Corporation", "कारपोरेशन": "Corporation",
  "इंडिया": "India", "इण्डिया": "India", "भारत": "Bharat", "ग्लोबल": "Global", "इंटरनेशनल": "International",
  "सर्विसेज": "Services", "सर्विसेस": "Services", "सर्विस": "Service", "सॉल्यूशंस": "Solutions", "सोल्यूशंस": "Solutions", "सॉल्यूशन्स": "Solutions",
  "टेक्नोलॉजीज": "Technologies", "टेक्नोलॉजी": "Technology", "टेक": "Tech", "सिस्टम्स": "Systems", "सॉफ्टवेयर": "Software", "इन्फोटेक": "Infotech",
  "ट्रांसपोर्ट": "Transport", "लॉजिस्टिक्स": "Logistics", "कूरियर": "Courier", "ट्रैवल्स": "Travels", "मोटर्स": "Motors",
  "एंटरप्राइजेज": "Enterprises", "एंटरप्राइज़ेज़": "Enterprises", "इंटरप्राइजेज": "Enterprises", "ट्रेडर्स": "Traders", "ट्रेडिंग": "Trading", "एजेंसी": "Agency", "एजेंसीज": "Agencies",
  "इंडस्ट्रीज": "Industries", "स्टोर्स": "Stores", "स्टोर": "Store", "मार्ट": "Mart", "रिटेल": "Retail", "होटल": "Hotel", "रेस्टोरेंट": "Restaurant",
  "बैंक": "Bank", "फाइनेंस": "Finance", "फाइनेंशियल": "Financial", "इंश्योरेंस": "Insurance", "बीमा": "Insurance", "कैपिटल": "Capital",
  "कंसल्टेंसी": "Consultancy", "कंसल्टेंट्स": "Consultants", "एसोसिएट्स": "Associates", "ब्रदर्स": "Brothers", "एंड": "&", "और": "and",
  "सिक्योरिटी": "Security", "सिक्युरिटी": "Security", "मैनपावर": "Manpower", "फार्मा": "Pharma", "हेल्थकेयर": "Healthcare", "हॉस्पिटल": "Hospital",
  "रिलायंस": "Reliance", "इन्फोसिस": "Infosys", "विप्रो": "Wipro", "टाटा": "Tata", "महिंद्रा": "Mahindra", "बजाज": "Bajaj", "ऑटो": "Auto",
  "एचडीएफसी": "HDFC", "आईसीआईसीआई": "ICICI", "एक्सिस": "Axis", "जियो": "Jio", "एयरटेल": "Airtel", "अमेज़न": "Amazon", "अमेजन": "Amazon", "फ्लिपकार्ट": "Flipkart",
  "डीमार्ट": "DMart", "बिग": "Big", "बाज़ार": "Bazaar", "बाजार": "Bazaar", "स्विगी": "Swiggy", "ज़ोमैटो": "Zomato", "जोमैटो": "Zomato", "ओला": "Ola", "उबर": "Uber",
  "दिल्लीवरी": "Delhivery", "डेल्हीवरी": "Delhivery", "ब्लू": "Blue", "डार्ट": "Dart", "टीमलीज": "TeamLease", "क्वेस": "Quess", "जेनपैक्ट": "Genpact", "कॉन्सेंट्रिक्स": "Concentrix",
  "श्री": "Shri", "श्रीमती": "Smt.", "सुश्री": "Ms.", "कुमारी": "Ms.",
  // Letter words
  "से": "from", "तक": "to", "दिनांक": "Date:", "अनुभव": "Experience", "प्रमाण": "Certificate", "पत्र": "", "प्रमाणित": "certify",
  // Kannada, Telugu, Bengali and Gujarati "worked" (moved to Devanagari first): "ಕೆಲಸ ಮಾಡಿದ್ದಾರೆ", "పనిచేశారు", "কাজ করেছেন", "કામ કર્યું".
  "केलस": "worked", "माडिद्दारे": "", "माडिरुत्तारे": "", "पनिचेशारु": "worked", "पनि": "worked", "चेशारु": "", "काज": "worked", "करेछेन": "", "करेछे": "", "कर्युं": "",
  "नम्म": "our", "नम्मल्लि": "with us", "अंगडियल्लि": "in our shop", "आमादेर": "our", "अमादेर": "our",
  "मेडिकल": "Medical", "गारु": "", "गारू": "", "लो": "", "जेन्प्याक्ट": "Genpact", "जेनप्याक्ट": "Genpact", "प्रैवेट": "Private", "प्राइवेट्": "Private",
  "उइप्रो": "Wipro", "उईप्रो": "Wipro", "लिमिटेडे": "Limited", "लिमिटेडेर": "Limited", "इन्फोसिसे": "Infosys", "मेडिकल्स": "Medicals", "इलेक्ट्रिकल्स": "Electricals", "एंटरप्राइसेस": "Enterprises", "एंटरप्राइजेस": "Enterprises",
  "कार्य": "worked", "काम": "worked", "किया": "", "किया।": ".", "किया,": ",", "हमारे": "with us", "हमारी": "our", "यहाँ": "", "यहां": "", "में": "in", "पद": "as", "पर": "",
};
const MONTHS: Record<string, string> = {
  "जनवरी": "January", "फरवरी": "February", "फ़रवरी": "February", "मार्च": "March", "अप्रैल": "April", "अप्रेल": "April", "मई": "May", "जून": "June",
  "जुलाई": "July", "अगस्त": "August", "सितंबर": "September", "सितम्बर": "September", "अक्टूबर": "October", "अक्तूबर": "October", "नवंबर": "November", "नवम्बर": "November", "दिसंबर": "December", "दिसम्बर": "December",
  // Marathi spellings
  "जानेवारी": "January", "फेब्रुवारी": "February", "एप्रिल": "April", "मे": "May", "जुलै": "July", "ऑगस्ट": "August",
  "सप्टेंबर": "September", "ऑक्टोबर": "October", "नोव्हेंबर": "November", "डिसेंबर": "December",
};

const V: Record<string, string> = { "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e" };
const M: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const C: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
  "क़": "q", "ख़": "kh", "ग़": "g", "ज़": "z", "ड़": "r", "ढ़": "rh", "फ़": "f", "य़": "y",
};
const NUKTA: Record<string, string> = { "क": "q", "ख": "kh", "ग": "g", "ज": "z", "ड": "r", "ढ": "rh", "फ": "f" };

/** One Devanagari word in Latin letters ("गणेश" → "Ganesh", "नागपुर" → "Nagpur"): inherent a, dropped at the end of a
 *  word and between a vowel-led syllable and a full syllable (Hindi schwa deletion); anusvara as n, or m before p/b/bh/m. */
export function translitWord(w: string): string {
  type U = { c: string; v: string; inherent: boolean; nasal: string };
  const us: U[] = [];
  const ch = [...w];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (V[c]) us.push({ c: "", v: V[c], inherent: false, nasal: "" });
    else if (C[c]) {
      let base = C[c];
      if (ch[i + 1] === "\u093C") { base = NUKTA[c] ?? base; i++; }
      const after = ch[i + 1];
      if (after === "\u094D") { us.push({ c: base, v: "", inherent: false, nasal: "" }); i++; }
      else if (after && M[after]) { us.push({ c: base, v: M[after], inherent: false, nasal: "" }); i++; }
      else us.push({ c: base, v: "a", inherent: true, nasal: "" });
    } else if (c === "\u0902" || c === "\u0901") { if (us.length) us[us.length - 1].nasal = "N"; }
    else if (c === "\u0903") us.push({ c: "h", v: "", inherent: false, nasal: "" });
    else if (/[\u0966-\u096F]/.test(c)) us.push({ c: String(c.charCodeAt(0) - 0x0966), v: "", inherent: false, nasal: "" });
    else if (!DEV.test(c)) us.push({ c, v: "", inherent: false, nasal: "" });
  }
  const n = us.length;
  for (let i = n - 1; i >= 1; i--) {
    const u = us[i];
    if (!u.inherent || u.nasal) continue;
    if (i === n - 1) { if (n > 2 || us[0].v) u.v = ""; continue; }
    const prev = us[i - 1], next = us[i + 1];
    if (prev.v && next.c && next.v) u.v = "";
  }
  let out = "";
  for (let i = 0; i < n; i++) {
    const u = us[i];
    out += u.c + u.v;
    if (u.nasal) out += /^(p|b|bh|m)$/.test(us[i + 1]?.c ?? "") ? "m" : "n";
  }
  return out ? out[0].toUpperCase() + out.slice(1) : out;
}

// Tamil: a word list for company and letter words and a plain transliteration (Tamil writes every inherent a).
const TWORDS: Record<string, string> = {
  "லிமிடெட்": "Limited", "லிமிடட்": "Limited", "லிட்": "Ltd", "பிரைவேட்": "Private", "பிரைவெட்": "Private", "பிரைவேட்.": "Private", "பி.": "Private",
  "நிறுவனம்": "Company", "நிறுவனத்தில்": "with the company", "கம்பெனி": "Company", "கம்பனி": "Company", "இந்தியா": "India",
  "ஃபைனான்ஸ்": "Finance", "பைனான்ஸ்": "Finance", "லாஜிஸ்டிக்ஸ்": "Logistics", "டெக்னாலஜிஸ்": "Technologies", "டெக்னாலஜீஸ்": "Technologies", "சர்வீசஸ்": "Services", "ரீடெய்ல்": "Retail", "ரீடெயில்": "Retail", "டிஜிட்டல்": "Digital", "இந்தியா,": "India,",
  "சொல்யூஷன்ஸ்": "Solutions", "டிரான்ஸ்போர்ட்": "Transport", "சிஸ்டம்ஸ்": "Systems", "சாஃப்ட்வேர்": "Software", "இன்ஃபோடெக்": "Infotech", "குளோபல்": "Global",
  "என்டர்பிரைசஸ்": "Enterprises", "டிரேடர்ஸ்": "Traders", "இண்டஸ்ட்ரீஸ்": "Industries", "மோட்டார்ஸ்": "Motors", "ஹோட்டல்": "Hotel", "பேங்க்": "Bank", "வங்கி": "Bank",
  "சென்னை": "Chennai", "கோயம்புத்தூர்": "Coimbatore", "மதுரை": "Madurai", "சுந்தரம்": "Sundaram", "டிவிஎஸ்": "TVS", "இன்ஃபோசிஸ்": "Infosys", "விப்ரோ": "Wipro", "டாடா": "Tata",
  "முதல்": "from", "வரை": "to", "சான்றிதழ்": "Certificate", "அனுபவ": "Experience", "பணியாற்றினார்": "worked", "பணிபுரிந்தார்": "worked", "தேதி": "Date",
  "திரு.": "Mr.", "திருமதி": "Mrs.", "செல்வி": "Ms.", "திரு": "Mr.",
};
const TMONTHS: Record<string, string> = {
  "ஜனவரி": "January", "பிப்ரவரி": "February", "மார்ச்": "March", "ஏப்ரல்": "April", "மே": "May", "ஜூன்": "June", "ஜூலை": "July", "ஆகஸ்ட்": "August",
  "செப்டம்பர்": "September", "அக்டோபர்": "October", "நவம்பர்": "November", "டிசம்பர்": "December",
};
const TV: Record<string, string> = { "அ": "a", "ஆ": "a", "இ": "i", "ஈ": "i", "உ": "u", "ஊ": "u", "எ": "e", "ஏ": "e", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au" };
const TM: Record<string, string> = { "ா": "a", "ி": "i", "ீ": "i", "ு": "u", "ூ": "u", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au" };
const TC: Record<string, string> = {
  "க": "k", "ங": "ng", "ச": "s", "ஞ": "nj", "ட": "d", "ண": "n", "த": "th", "ந": "n", "ப": "p", "ம": "m", "ய": "y", "ர": "r", "ல": "l", "வ": "v",
  "ழ": "zh", "ள": "l", "ற": "r", "ன": "n", "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h",
};
function tamilWord(w: string): string {
  let out = "";
  const ch = [...w];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i]!;
    if (c === "ஃ" && ch[i + 1] === "ப") { out += "f"; i++; const a = ch[i + 1]; if (a === "\u0BCD") i++; else if (a && TM[a]) { out += TM[a]; i++; } else out += "a"; continue; }
    if (TV[c]) out += TV[c];
    else if (TC[c]) {
      const a = ch[i + 1];
      if (a === "\u0BCD") { out += TC[c]; i++; }
      else if (a && TM[a]) { out += TC[c] + TM[a]; i++; }
      else out += TC[c] + "a";
    } else if (/[\u0BE6-\u0BEF]/.test(c)) out += String(c.charCodeAt(0) - 0x0BE6);
    else if (!TAM.test(c)) out += c;
  }
  return out ? out[0]!.toUpperCase() + out.slice(1) : out;
}

/** A month name spelled in Latin letters from another script ("Janavari", "DiseMbar") → the English month. */
function latinMonth(t: string): string | undefined {
  const s = t.toLowerCase().replace(/[^a-z]/g, "");
  const M: [RegExp, string][] = [
    [/^jan[aeu]?[vwy]?a?ri$/, "January"], [/^(ph|f)[aeiu]?b?r[aeu]?[vwy]?a?ri$|^(ph|f)ebruari$/, "February"], [/^marc?h$|^marchi$/, "March"], [/^e?pr[ie]l$|^epril$/, "April"],
    [/^m[ea]i?$/, "May"], [/^ju[un]n?$/, "June"], [/^jul[ae]i?$/, "July"], [/^a?ga[as]?st$|^aagast$/, "August"], [/^s[ei]p?t[ae]m?bar$|^sitambar$/, "September"],
    [/^a?kt[ou]bar$/, "October"], [/^nav[ae]m?bar$/, "November"], [/^d[ie]s[ae]m?bar$|^disembar$/, "December"],
  ];
  return M.find(([re]) => re.test(s))?.[1];
}

export interface Latinised { text: string; words: { from: string; to: string }[] }

/** The letter with every Devanagari word put in Latin letters; digits and the danda too. */
export function latinise(text: string): Latinised {
  const words: { from: string; to: string }[] = [];
  // Zero-width joiners (Telugu "హెచ్‌సిఎల్") only steer glyph shapes.
  text = text.replace(/[\u200c\u200d]/g, "");
  // Fixed phrases of a Hindi certificate, so the English rules find "certify that <person> worked with <employer>".
  text = text
    .replace(/(?:यह\s+)?प्रमाणित\s+किया\s+जाता\s+है\s+कि/g, "This is to certify that")
    .replace(/हमारी\s+(?:कंपनी|कम्पनी|संस्था|फर्म)\s+में/g, "in our company")
    .replace(/हमारी\s+(?:कंपनी|कम्पनी|संस्था|फर्म)\s+/g, "worked with ")
    // "श्री X ने <company> में … कार्य किया": the company follows ने.
    .replace(/(^|\s)ने\s+(?!हमारी|हमारे|हमें|इस\s|worked\s+with|in\s+our)/g, "$1worked with ")
    .replace(/(^|\s)ने(?=\s)/g, "$1");
  // Tamil "X முதல் Y வரை" is "from X to Y"; "சான்றளிக்கப்படுகிறது" closes "certify that".
  text = text
    .replace(/([0-9][^\n]{0,24}?)\s+முதல்\s+([^\n]{1,28}?)\s+வரை/g, "from $1 to $2")
    // "எங்கள் நிறுவனம் X இல்" (in our company X)
    .replace(/எங்கள்\s+(?:நிறுவனம்|நிறுவனமான|கம்பெனி)\s+/g, "worked with ")
    .replace(/(லிமிடெட்|லிமிடட்|எல்எல்பி)\s*(?:இல்|இல|ல்)(?=\s)/g, "$1 ");
  // Kannada "X ರಿಂದ Y ರವರೆಗೆ", Telugu "X నుండి Y వరకు", Bengali "X থেকে Y পর্যন্ত", Gujarati "X થી Y સુધી": from X to Y.
  text = text
    .replace(/([0-9೦-೯][^\n]{0,24}?)\s*ರಿಂದ\s+([^\n]{1,28}?)\s*(?:ರವರೆಗೆ|ವರೆಗೆ)/g, "from $1 to $2")
    .replace(/([0-9౦-౯][^\n]{0,24}?)\s*నుండి\s+([^\n]{1,28}?)\s*వరకు/g, "from $1 to $2")
    .replace(/([0-9০-৯][^\n]{0,24}?)\s*থেকে\s+([^\n]{1,28}?)\s*পর্যন্ত/g, "from $1 to $2")
    .replace(/([0-9૦-૯][^\n]{0,24}?)\s*થી\s+([^\n]{1,28}?)\s*સુધી/g, "from $1 to $2");
  // Other Brahmic scripts: each word moved to Devanagari, then read like Hindi; the original word is kept for display.
  text = text.replace(/[\u0980-\u0B7F\u0C00-\u0D7F]+[.]?/g, (w) => {
    const bare = w.replace(/\.+$/, "");
    const dv = toDevanagari(bare).replace(/्$/, ""); // Kannada and Telugu write a final virama
    if (/^[०-९]+$/.test(dv)) return [...dv].map((d) => String(d.charCodeAt(0) - 0x0966)).join("") + w.slice(bare.length);
    const to = MONTHS[dv] ?? WORDS[dv] ?? latinMonth(translitWord(dv)) ?? translitWord(dv);
    words.push({ from: bare, to });
    return to + w.slice(bare.length);
  });
  // "X से Y तक" is "from X to Y"; Marathi "X ते Y पर्यंत" / "X पासून Y पर्यंत" too.
  text = text.replace(/([0-9०-९][^\n]{0,24}?)\s+से\s+([^\n]{1,28}?)\s+तक/g, "from $1 to $2");
  text = text.replace(/([0-9०-९][^\n]{0,24}?)\s+(?:ते|पासून)\s+([^\n]{1,28}?)\s+पर्यंत/g, "from $1 to $2");
  text = text.replace(/([0-9०-९][^\n]{0,24}?[0-9०-९]{4})\s+ते\s+([0-9०-९][^\n]{0,24}?[0-9०-९]{4})/g, "from $1 to $2");
  text = text.replace(/[\u0B80-\u0BFF][\u0B80-\u0BFF.]*/g, (w) => {
    let bare = w.replace(/\.+$/, "");
    // Case endings glued to a word ("லிமிடெட்டில்" = at … Limited): drop them when the stem is a known word.
    if (!TWORDS[bare] && !TMONTHS[bare]) {
      let best = "";
      for (const k of Object.keys(TWORDS)) {
        const s = k.replace(/[.்]+$/, "");
        if (s.length >= 3 && bare.startsWith(s) && bare.length - k.length <= 6 && /(?:ில்|இல்|ின்|இன்|க்கு|ை)$/.test(bare) && k.length > best.length) best = k;
      }
      if (best) { words.push({ from: bare, to: TWORDS[best]! }); return TWORDS[best]!; }
    }
    const to = TMONTHS[bare] ?? TWORDS[w] ?? TWORDS[bare] ?? tamilWord(bare);
    words.push({ from: bare, to });
    return to + (TWORDS[w] !== undefined ? "" : w.slice(bare.length));
  });
  const out = text.replace(/[\u0900-\u097F][\u0900-\u097F.०-९]*/g, (w) => {
    const bare = w.replace(/[।.]+$/, "");
    const tail = w.slice(bare.length).replace(/।/g, ".");
    const to = MONTHS[bare] ?? WORDS[w] ?? WORDS[bare] ?? (/^[०-९]+$/.test(bare) ? [...bare].map((d) => String(d.charCodeAt(0) - 0x0966)).join("") : translitWord(bare));
    words.push({ from: bare, to });
    return to + (WORDS[w] !== undefined ? "" : tail);
  }).replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966));
  return { text: out, words };
}

/** The Devanagari words behind a Latin name made by latinise ("Ganesh Transport Company" → "गणेश ट्रांसपोर्ट कंपनी"). */
export function originalOf(latin: string, words: Latinised["words"]): string | undefined {
  const want = latin.toUpperCase().split(/\s+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const got: string[] = [];
    let j = i;
    while (j < words.length && got.length < want.length) {
      const parts = words[j].to.toUpperCase().split(/\s+/).filter(Boolean);
      if (!parts.length) { j++; continue; }
      got.push(...parts);
      j++;
    }
    if (got.join(" ") === want.join(" ")) return words.slice(i, j).map((w) => w.from).join(" ");
  }
  return undefined;
}

/** A word spelled out letter by letter ("आईटीसी" → Aitisi → ITC, "एचसीएल" → Echsiel → HCL), or null. */
const LETTERS: [string, string][] = [["dablyu", "W"], ["dabalyu", "W"], ["kyu", "Q"], ["eks", "X"], ["ech", "H"], ["hech", "H"], ["aich", "H"], ["vai", "Y"], ["vay", "Y"], ["jed", "Z"], ["zed", "Z"], ["ai", "I"], ["bi", "B"], ["si", "C"], ["sii", "C"], ["di", "D"], ["ef", "F"], ["ji", "G"], ["je", "J"], ["ke", "K"], ["el", "L"], ["em", "M"], ["en", "N"], ["pi", "P"], ["ar", "R"], ["aar", "R"], ["es", "S"], ["ti", "T"], ["yu", "U"], ["vi", "V"], ["wi", "V"], ["a", "A"], ["e", "A"], ["i", "E"], ["o", "O"]];
export function acronymOf(latin: string): string | null {
  const s = latin.toLowerCase().replace(/[^a-z]/g, "");
  if (s.length < 3 || s.length > 18) return null;
  const best: (string | null)[] = new Array(s.length + 1).fill(null);
  best[0] = "";
  for (let i = 0; i < s.length; i++) {
    if (best[i] === null) continue;
    for (const [n, l] of LETTERS) if (s.startsWith(n, i) && (best[i + n.length] === null || best[i + n.length]!.length > best[i]!.length + 1)) best[i + n.length] = best[i] + l;
  }
  const a = best[s.length];
  return a && a.length >= 2 && a.length <= 5 ? a : null;
}
