// Hindi (Devanagari) letters without the language model: a word list for the words company names and letters use,
// and a plain transliteration for the rest, so the English rules can read the letter and the register can be searched.
// The register is in Latin letters; a transliterated name is matched like any other name (lookalikes stay amber).

const DEV = /[\u0900-\u097F]/;
export const hasDevanagari = (s: string) => DEV.test(s);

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
  "रिलायंस": "Reliance", "इन्फोसिस": "Infosys", "विप्रो": "Wipro", "टाटा": "Tata", "महिंद्रा": "Mahindra", "बजाज": "Bajaj",
  "एचडीएफसी": "HDFC", "आईसीआईसीआई": "ICICI", "एक्सिस": "Axis", "जियो": "Jio", "एयरटेल": "Airtel", "अमेज़न": "Amazon", "अमेजन": "Amazon", "फ्लिपकार्ट": "Flipkart",
  "डीमार्ट": "DMart", "बिग": "Big", "बाज़ार": "Bazaar", "बाजार": "Bazaar", "स्विगी": "Swiggy", "ज़ोमैटो": "Zomato", "जोमैटो": "Zomato", "ओला": "Ola", "उबर": "Uber",
  "दिल्लीवरी": "Delhivery", "डेल्हीवरी": "Delhivery", "ब्लू": "Blue", "डार्ट": "Dart", "टीमलीज": "TeamLease", "क्वेस": "Quess", "जेनपैक्ट": "Genpact", "कॉन्सेंट्रिक्स": "Concentrix",
  "श्री": "Shri", "श्रीमती": "Smt.", "सुश्री": "Ms.", "कुमारी": "Ms.",
  // Letter words
  "से": "from", "तक": "to", "दिनांक": "Date:", "अनुभव": "Experience", "प्रमाण": "Certificate", "पत्र": "", "प्रमाणित": "certify",
  "कार्य": "worked", "काम": "worked", "किया": "", "किया।": ".", "किया,": ",", "हमारे": "with us", "हमारी": "our", "यहाँ": "", "यहां": "", "में": "in", "पद": "as", "पर": "",
};
const MONTHS: Record<string, string> = {
  "जनवरी": "January", "फरवरी": "February", "फ़रवरी": "February", "मार्च": "March", "अप्रैल": "April", "अप्रेल": "April", "मई": "May", "जून": "June",
  "जुलाई": "July", "अगस्त": "August", "सितंबर": "September", "सितम्बर": "September", "अक्टूबर": "October", "अक्तूबर": "October", "नवंबर": "November", "नवम्बर": "November", "दिसंबर": "December", "दिसम्बर": "December",
};

const V: Record<string, string> = { "अ": "a", "आ": "a", "इ": "i", "ई": "i", "उ": "u", "ऊ": "u", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au", "ऑ": "o", "ऍ": "e" };
const M: Record<string, string> = { "ा": "a", "ि": "i", "ी": "i", "ु": "u", "ू": "u", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ॉ": "o", "ॅ": "e" };
const C: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh", "ष": "sh", "स": "s", "ह": "h",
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

export interface Latinised { text: string; words: { from: string; to: string }[] }

/** The letter with every Devanagari word put in Latin letters; digits and the danda too. */
export function latinise(text: string): Latinised {
  const words: { from: string; to: string }[] = [];
  // Fixed phrases of a Hindi certificate, so the English rules find "certify that <person> worked with <employer>".
  text = text
    .replace(/(?:यह\s+)?प्रमाणित\s+किया\s+जाता\s+है\s+कि/g, "This is to certify that")
    .replace(/हमारी\s+(?:कंपनी|कम्पनी|संस्था|फर्म)\s+में/g, "in our company")
    .replace(/हमारी\s+(?:कंपनी|कम्पनी|संस्था|फर्म)\s+/g, "worked with ")
    .replace(/(^|\s)ने(?=\s)/g, "$1");
  // "X से Y तक" is "from X to Y".
  text = text.replace(/([0-9०-९][^\n]{0,24}?)\s+से\s+([^\n]{1,28}?)\s+तक/g, "from $1 to $2");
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
