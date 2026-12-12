# Born-After

Checks Indian experience letters against the company register and flags a job that started before the employer existed.

**Live:** https://hk-aarambh-the-hr-hackath.fly.dev

In June 2015 Bengaluru police arrested two men who sold experience letters, payslips and offer letters on the letterheads of "companies that never existed" to about 840 candidates. They had "a BPO kind of set up" that answered calls from HR executives and told them the candidates had worked at their firm ([Deccan Chronicle](https://www.deccanchronicle.com/150610/nation-crime/article/bengaluru-duo-held-issuing-fake-job-experience-certificates-840)). A phone call cannot catch that. The Ministry of Corporate Affairs' register cannot pick up the phone.

It is not rare. In EY's study of over a million pre-employment screenings in India (29 May 2025), "during background verification for IT sector, 32% candidates submitted fake documents from companies that didn't exist or where the employer denied issuing the documents"; site visits confirmed that the companies did not exist ([EY](https://www.ey.com/en_in/newsroom/2025/05/employment-fraud-on-the-rise-ey-study-calls-for-tech-enabled-vigilance-in-hiring-amidst-rising-risks-across-sectors)). Born-After asks the register before anyone visits or calls, in seconds per letter, so a recruiter knows which letters need the background check's time first.

Born-After reads a letter (PDF, photo, Word .docx, pasted text or a company name and joining date), finds the employer among 3,884,608 companies and LLPs on the MCA register, and draws the job against the company's life: registration date, status, the CIN printed on the letter. It never says "fraud". It says **Verify by hand**, **Check** or **No conflict**, and shows the register row behind every flag.

**Where the letter arrives:** a browser extension ([`extension/`](extension/)) checks a letter inside your mail, ATS or job portal. Select its text, press Alt+B, and the verdict appears beside it before anyone calls the number on the letterhead. For a hiring drive, drop all the letters into the web app and export the verdicts as CSV for the background-check team.

## What it checks
1. **Born after**: the claimed start is more than 31 days before the employer's registration date. A group company of the same brand registered earlier turns this into "ask which entity ran payroll" (amber), not red. So does an employer older than its current legal form: a government company formed from a statutory body (ONGC, 1993) or a partnership firm converted into an LLP (allowed since 2009). A large company (₹100 crore or more paid up) whose business a language model dates before the start, such as TCS (a division of Tata Sons from 1968, incorporated 1995), also gets amber, with the model's answer marked as the model's.
2. **CIN**: not on the register, belongs to another company, or encodes an incorporation year after the start. A letter without a CIN gets a note, not a flag (Companies Act 2013 s.12(3)(c) requires it, but most real experience letters leave it out).
3. **Lookalike name**: the closest registered name differs from the letter's ("Sunrise Global Solutions" vs SUNRISE GLOBAL SOLUTION): amber, because borrowing a near-name of a real small firm is how a fake passes a search. A singular/plural slip on a company with ₹1 crore or more paid up ("Teleperformance Global Service") is a note, since it is usually a typing slip. A misspelt or cut-short big name that a language model maps to a registered company ("Tata Consultancy Servises", "Wipro Limted", "Hinduja Glo") is amber, because a real letterhead spells its own name right. A name one letter off a large company's ("Infosis Technologies" vs INFOSYS LIMITED) gets the same amber even when nothing on the register matches it.
4. **Not on the register**: red when the letter calls the employer a Private Limited, Limited or LLP and no large live company (₹10 crore or more paid up) shares its main words; amber otherwise, because the register lists current names only (a renamed company keeps its CIN) and proprietorships, partnership firms and bodies set up by an Act (banks such as SBI) are not on it. Also amber when the name's rare first word belongs to an established group on the register (two or more companies with ₹1 crore paid-up capital in one state), because a group entity can be missing from the export. Also amber when the name is "<brand> Technologies Limited" or similar and an entity with that first word existed by the start date: companies that merged into another leave the register under their old name, and the export misses some companies (it has no Allsec Technologies). The legal form is part of the name: a Private Limited letter does not match an LLP of the same name formed later (or the reverse), and the red names the entity that only shares the name.
4b. **Not a company**: banks and corporations set up by an Act (SBI, RBI, LIC, the public sector banks), regulators, government bodies and services (ISRO, All India Radio, the IAS), universities and institutes, BCCI, and Indian branches of foreign banks are not companies or LLPs, so the register cannot vouch for them either way. Born-After says so (a note, no flag) instead of reporting them as missing.
5. **Status today**: struck off, dormant or vanished is amber; merged, converted or in insolvency is a note, because it says nothing about a letter from before.
6. **Address cluster**: 10 or more companies registered at the same address, unless the company has ₹10 crore or more paid up (group head offices).
7. **Dates**: a start date in the future, or an end date before the start date (amber).
7a. **Another state**: the letterhead's address is in one state and the matched company, with under ₹1 crore paid up, is registered in another (amber): a small company of the same name elsewhere may be a different business.
7b. **Just born**: the company was under five years old at the start date and has under ₹1 crore paid-up capital (amber). Fake-letter rackets register small new companies, often at the ₹1 lakh minimum, to issue papers; real startups look the same, so it asks for payslips with PF deductions or the UAN service history rather than calling it fake. The paid-up figure is today's, from the register. The rule was found by studying the misses of runs 1–3 below, so those runs cannot test it; held-out run 4 does.
8. **Brands, trade names and renames**: "Ola" maps to ANI TECHNOLOGIES PRIVATE LIMITED, "Zomato" to ETERNAL LIMITED, "Shriram Transport Finance" to SHRIRAM FINANCE LIMITED, and an old legal name to the current one ("Grofers India Private Limited" to BLINK COMMERCE PRIVATE LIMITED, "Bundl Technologies Private Limited" to SWIGGY LIMITED). A language model suggests the registered name; only names the register confirms exactly are used, and the mapping is shown as a note. A short hand-checked list (`data-cache/renames.json`, each entry with its public source) covers renames the model does not know, such as Kiranakart Technologies → Zepto. When a freed old name was taken by a new company (IKYA Human Capital Solutions, Quess Corp's name until 2015, re-registered by an unrelated company in 2021), the note says so instead of a red. When no registered name is confirmed, the closest company sharing the brand word is shown as a guess (amber), never as the employer; it is red only when no entity of that name existed at the start date at all.
9. **GSTIN**: a GST number printed on the letter is read without any lookup. A wrong check character (the 15th, computed from the other 14 under CGST Rules 2017 rule 10) is amber: made-up numbers usually fail it, and so does a misread character. So is a GSTIN whose PAN belongs to another kind of holder (an individual's PAN on a Private Limited letter) or, for a company or firm, to a name with another first letter (the PAN's 5th character). A GSTIN of another state than the letter's address is amber too (a business holds one GSTIN per state). A letter dated before GST that prints a GSTIN was written later than its date: red when the date is before 8 November 2016, when enrolment for GST numbers opened, amber up to 1 July 2017, when GST began. This is the born-after question for the shops and agencies that are not on the company register. A well-formed one is a note that links to the GST portal's free taxpayer search, which is where a proprietorship letter can be checked.

Results can be downloaded as CSV for a BGV tracker, and stay in the browser across reloads until cleared. Each flag links to "how to verify by hand": the company on the MCA site, the EPFO establishment search for PF payments in the claimed months, and Form 16 or the PF passbook from the candidate.

## Measured
Labels the register did not make (`eval/`, each row with its source URL and a quote):
- **37 employers that police, courts or news called fake** (most issued fake experience letters; some were fake recruiter, airline-job or visa fronts; job and certificate rackets in Bengaluru, Hyderabad, Delhi, Noida, Pune, Kochi, Lucknow and others). Sources give no claimed start, so the start is taken as the article date: the letter was in use by then. The film's examples come from one of them: in a 2014 Bengaluru case, "the certificates were issued in the name of Cionix, E-Beam, Tarangi Infomatic Consultancy Service, etc" ([Times of India, 1 Oct 2014](https://timesofindia.indiatimes.com/city/bengaluru/fake-certificate-racket-busted-26-held/articleshow/43918767.cms)). The only Cionix on today's register is an unrelated LLP registered in 2026: the check says no entity of that name existed in 2014, not that the LLP issued the letters.
- **121 real tenures from the Wikipedia biographies of public figures**, 66 of them hard cases (renamed, merged or restructured employers). 56 describe founders starting their company, whose months before incorporation are flagged by design.

**Held out.** 20 of the fakes and 59 of the real tenures (48 of them employees, not founders) were collected after the method was frozen and run once. The last commit before them is 1329cfd (03:37 UTC); df3746f (03:59 UTC) adds the cases and their run, and its only server change is a stored copy of the register counts for a faster cold start (`git show df3746f -- server/`). These are the numbers from that one run (rows in `git show df3746f:eval/rows.jsonl`, `held_out` true; the same 79 rows were copied unchanged to `eval/held_out_first_run.jsonl` in cd9f7c4 at 09:17); "flagged" means sent for a check, red or amber:

| Held out, first run | Fake employers flagged | Real tenures flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | **16 of 20** (80%, 95% CI 60%–95%) | **10 of 59** (17%, 7%–27%) |
| Born-After, red only | 2 of 20 | 6 of 59 |
| Register lookup without the date (same matching, flag only "not on the register") | 15 of 20 | 5 of 59 |
| Plain language model, "is this claim likely false?" | 0 of 20 | 13 of 59 |
| Plain language model, "should HR verify this by hand?" | 20 of 20 | 27 of 59 |

The language model rows are OpenAI's gpt-6-luna asked about each employer and start date with no register access (prompts in `scripts/eval.ts`); they show what asking a chatbot gives, not a strong baseline. The lookup-without-date row is the fair one: most catches come from the register lookup itself. The start date adds Cogent Solutions here (and Cionix in the build set), names that exist on today's register but did not when the letters were in use, and costs 5 false alarms on employers older than their current entity (TCS before its 1995 incorporation, Sun Microsystems, CNBC-TV18).

Three held-out fakes come from one Noida racket that ran fake airline-job websites under the names Bretish, Pragati and Shankh Airways; SHANKH AVIATION PRIVATE LIMITED is a real 2023 company, so that row is a borrowed name rather than an invented one. Most held-out catches are amber (14 of 16): the fakes gave no legal form, so "not on the register" stays a request for the CIN rather than a red. Fixes made after that run (renamed companies) clear one more real tenure, Times Now, and later ones turn red to amber for large companies older than their legal entity (TCS), so the current version flags 18 of 20 fakes (2 red) and 9 of 59 real tenures (1 red; `held_out_current_method` in `numbers.json`); that is not a fresh test, so the table keeps the first run.

**Second held-out run.** Separate agents then collected 40 more fake employers from police and news reports and 100 more salaried careers, after the method was frozen at tag `freeze-2`; the method was run once on them (rows in `eval/held_out_2_first_run.jsonl`). It did much worse:

| Held out 2, first run | Fake employers flagged | Real careers flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | **17 of 40** (43%, 95% CI 28%–58%) | 47 of 100; **15 of 65** at companies |
| Born-After, red only | 4 of 40 | 5 of 100 |
| Register lookup without the date | 17 of 40 | 40 of 100; 9 of 65 at companies |
| Plain language model, "is this claim likely false?" | 0 of 40 | 15 of 100 |
| Plain language model, "should HR verify this by hand?" | 39 of 40 | 36 of 100; 27 of 65 at companies |

Why: this set is mostly job-seeker scams (fake placement agencies, call centres, immigration firms) and loan frauds rather than experience-letter mills, and 23 of the 40 names are real entries on the register: shell companies the rackets actually incorporated (Akreeta Infra, Xevax Pharma, CamelQ Software, Moleque Infotech) or unrelated firms with the same name. A register can only say such a company exists; the date can still catch it when a letter claims a start before incorporation, but the test used the report date, the latest start a letter could claim. 35 of the 100 careers are at employers that are not companies (SBI and other banks set up by an Act, RBI, ISRO, All India Radio, Indian Railways, BCCI, a foreign bank's branch, marked before the run); the register cannot list them, so 32 of them got "not on the register" (amber). Both runs are reported; neither was re-run.

**Third held-out run.** Collected after tag `freeze-3` with a narrower brief (employer names printed on fake experience letters, salary slips or employment proof; careers begun in 2005 or later), run once (`eval/held_out_3_first_run.jsonl`). 26 of the 36 names turned out to be real employers whose letters were forged (IKEA, Marriott, PhonePe, eight public-sector companies in one loan fraud); a register check cannot catch those and does not try to. The other 10 were set up or used to issue false papers (a shell company, certificate sellers, firms that showed loan applicants as staff). The split was marked before the run.

| Held out 3, first run | Fake-document employers flagged | Real careers flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | 12 of 36; **6 of 10** issuers | 23 of 93; **8 of 51** at companies |
| Born-After, red only | 1 of 36 | 1 of 93 |
| Register lookup without the date | 12 of 36 | 22 of 93 |
| Plain language model, "should HR verify this by hand?" | 28 of 36 | 21 of 93; 6 of 51 at companies |

**Fourth held-out run.** Collected by separate agents after tag `freeze-4` and run once (`eval/held_out_4_first_run.jsonl`). The 32 fake-document employers are 22 firms set up or used to issue false papers (20 of them from a 2014 Bengaluru police list of firms selling fake experience certificates) and 10 real employers whose letters were forged; the split was marked before the run. The 64 real employments are ones a court or tribunal found to be real (labour cases, accident-compensation claims), at ordinary small and mid-size Indian companies rather than famous ones.

| Held out 4, first run | Fake-document employers flagged | Real employments flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | 18 of 32; **13 of 22** issuers | **15 of 64** |
| Born-After, red only | 8 of 32; 7 of 22 issuers | 8 of 64 |
| Register lookup without the date | 14 of 32 | 9 of 64 |
| Plain language model, "is this claim likely false?" | 0 of 32 | 1 of 64 |
| Plain language model, "should HR verify this by hand?" | 27 of 32; 22 of 22 issuers | **51 of 64** |

On employees a court later confirmed, the careful model asked HR to check 51 of 64 by hand; Born-After asked for 15. Per 100 honest employees, that is 80 manual checks against 23. All 8 of Born-After's reds on real employments are "not on the register", and at least four are near-misses of its name matcher rather than missing companies (ATLAS LOGISTIC for ATLAS LOGISTICS PRIVATE LIMITED, DISCOVERY JOURNEY for DISCOVERY JOURNEYS, TREAD STONE for TREADSTONE, TRIG DETECTIVE for TRIG DETECTIVES); Novartis India Limited is missing from the register export used. The new "just born" check fired on 2 fakes and 4 real employers.

After this run, so not a fresh test, the matcher drops a leading "M/s" and accepts a singular/plural slip after the first word of a name written with a legal form. On this set that clears three real employers and turns three more reds into amber. It also turns two real ambers into reds: India Offset Printers (incorporated 2008, employee since 2002) and Deccan Charters (incorporated 2007, employee since 2006) are younger than the business that hired them. And it loses one run-3 fake, Parnika Nano System, a real registered company whose name was used for fake salary accounts, caught before only because of the miss. Current method on held-out 4: 18 of 32 fakes, 12 of 64 real employments (4 red).

**All four blind runs together** (first runs only, 128 fake employers, 316 real careers, 239 of them at companies): Born-After flagged 63 of 128 fakes (49%), and 95 of 316 real careers (30%), 48 of 239 at companies (20%). The plain model told to be careful flagged 114 of 128 fakes (89%), and 135 of 316 real careers (43%), 111 of 239 at companies (46%). "At companies" leaves out the 77 careers at employers that by law are not on the company register (government bodies, statutory banks, universities, societies). Leaving out run 1's 11 founders as well gives 46 of 228 against 105. `bun scripts/blind_runs.ts` prints these totals from the four first-run files. A register lookup without the start date flagged 58 of the 128, so the date added 5 catches there. On the current code, 19 of the 145 fake employers in `eval/rows.jsonl` are flagged only by a date check: the company is on the register, but it was registered after the job began or only months before it (Cionix, Geoquest Consultants, CamelQ Software). So Born-After is not a fraud detector. It is a fast first pass that shows the register row behind each answer, catches employers that were never registered, and tells HR which letters to verify first, through the company's registered office rather than the number printed on the letter.

All 145 fakes and 378 tenures, current method (the first 17 fakes and 62 tenures were seen while building; the held-out ones were seen after their run):

| All | Fake employers flagged | Real tenures flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | **60%** (95% CI 52%–68%) | 23% (19%–28%); employees 21% |
| Born-After, red only | 12% (7%–17%) | 5% (3%–8%); employees 3% |
| Plain language model, "is this claim likely false?" | 0% | 17% |
| Plain language model, "should HR verify this by hand?" | 90% | 49% |

Red alone is not a detector: most fakes give no legal form, so "not on the register" stays amber, and red fires mostly on founders' months before incorporation (flagged by design) and on employers older than their current entity. Use red to order the hand checks, and amber as "ask for the CIN".

**Frontline format test.** 40 made-up letters from small shops, agencies and transport firms, in two plain formats ("worked as telecaller at …", "This is to certify … employed with us"): the employer was read in 40 of 40, none went red, and all 40 came back amber, because the company register cannot vouch for a proprietorship or partnership firm. For such letters Born-After's answer is "check the GST registration", not a verdict. Reproduce: `bun scripts/frontline.ts` (writes `eval/frontline.json`).

What the date adds over a plain company-existence check: such a check passes the Cionix letter, because a Cionix exists on today's register. Born-After asks whether it existed when the job began, and it did not.

The model (gpt-6-luna) believes every fake name when asked if it is false, and doubts about half of real careers when asked to be careful, with no record behind either answer. Born-After's misses are fakes that borrowed a real registered name (Nokia's NSN, G4S; E-Beam matches a real company, since struck off, so it gets only an amber status flag, which the count above does not include); its false alarms are employers older than their current entity (TCS before its 1995 incorporation, Indian arms of foreign firms) and names the register no longer carries (Star News, Times Now). 95% intervals are bootstrap (2,000 resamples). Reproduce: `bun scripts/eval.ts` (writes `numbers.json` and `eval/rows.jsonl`; model answers are cached in `eval/llm_cache.json`).

## Data
MCA company and LLP master data from the Ministry of Corporate Affairs' Corporate Data Management portal (mcacdm.nic.in), exported 11 Dec 2026 with registrations to 3 Dec 2026: 3,278,826 companies and 605,782 LLPs, all states. Name, CIN/LLPIN, registration date, status, class, paid-up capital and registered address. The register file is not in this repo (866 MB); the app ships it read-only in its image.

## Real and synthetic
- Real: the register, every company row and date, the labelled evaluation sets.
- Synthetic: the 24 sample letters on the first screen. They name real companies with invented employees and invented dates; the companies did nothing wrong.

## Limits
- The register holds today's name of each company. A renamed company is found when the language model knows the rename (Zomato → Eternal). Otherwise a letter that gives the old legal name comes up "not on the register": amber when a large live company shares its main words (Bajaj Allianz General Insurance → BAJAJ GENERAL INSURANCE LIMITED), red when nothing close exists. The CIN settles it, because it stays the same after a rename. Companies that merged into another or closed leave the export: when the model knows such a company by its exact legal name (Daksh eServices, part of IBM since 2004), its red becomes amber with the model's note.
- The export is not complete: some live companies are missing from it (ICICI Prudential Life Insurance is one). Such a letter gets the amber above, not a clear. A name written in an Indian script (Devanagari, Tamil, Bengali, Kannada …) is spelled in Latin letters by the language model before it is matched; if that spelling is not on the register, the letter gets amber, not red, since the register's spelling may differ.
- A letter naming two employers is checked for one of them. Split it or use the quick check for the second.
- It checks that the employer existed, not that the candidate worked there: a fake letter on a real company's name passes, and still needs the employer's or the PF record's answer.
- Proprietorships, partnership firms and foreign employers are not on it. A letter that says it comes from a proprietorship, or gives no legal form and an address in another state than the same-name company on the register, gets an amber "same name, other firm?" instead of a born-after flag. So does a plain trade name with no legal form or CIN ("Sharma Enterprises", "Sai Enterprises"), which many proprietorships share.
- Founders' months before incorporation are real work and still flagged: the letter, not the person, is what is checked.
- Born-After never contacts the employer and stores nothing on the server; the list of checked letters stays in the browser until cleared. PDFs and photos are turned into text in the browser, and that text is sent to the server to be checked. When the rules cannot find the employer or the dates, the text also goes to a third-party language model (an OpenAI-compatible API), and a trade name goes to it to suggest the registered name. Each check that uses the model costs a model call. Ticking "Rules only" keeps the text away from the model. A letter names a person, so under India's DPDP Act 2023 its text is personal data: run the check with the candidate's consent, as for any background check.

## Architecture
- `server.ts`: Bun HTTP server, `/api/check`, `/api/company`, `/api/stats`, `/api/health` (shows the model the language-model API last said answered).
- `server/`: letter extraction with spans (rules first, a language model only for what the rules miss), CIN decoding, name normalisation identical to the register's, exact, fuzzy (Jaro-Winkler and token-set, first word must match) and brand matching on bun:sqlite with FTS5.
- `src/`: React, TypeScript, Vite, Tailwind, shadcn/ui. PDF text with pdf.js, photos with tesseract.js, both in the browser.
- `extension/`: Chrome extension (Manifest V3), also served as [a zip](https://hk-aarambh-the-hr-hackath.fly.dev/born-after-extension.zip) to load unpacked (it is not on the Chrome Web Store); the selected text goes to `/api/check`. `demo.html` is a made-up inbox to try it on.
- `tests/`: `bun test` on real register rows.

AARAMBH 2027 team code AAR27-XJ9W-N5QA. MIT licence.

Built by AI agents (Claude) run by Touko Ursin.
