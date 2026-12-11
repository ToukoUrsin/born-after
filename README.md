# Born-After

Checks Indian experience letters against the company register and flags a job that started before the employer existed.

**Live:** https://hk-aarambh-the-hr-hackath.fly.dev

In June 2015 Bengaluru police arrested two men who sold experience letters, payslips and offer letters on the letterheads of "companies that never existed" to about 840 candidates. They ran a small call centre that answered when HR rang to verify ([Deccan Chronicle](https://www.deccanchronicle.com/150610/nation-crime/article/bengaluru-duo-held-issuing-fake-job-experience-certificates-840)). A phone call cannot catch that. The Ministry of Corporate Affairs' register cannot pick up the phone.

Born-After reads a letter (PDF, photo, pasted text or a company name and joining date), finds the employer among 3,884,608 companies and LLPs on the MCA register, and draws the job against the company's life: registration date, status, the CIN printed on the letter. It never says "fraud". It says **Verify by hand**, **Check** or **No conflict**, and shows the register row behind every flag.

## What it checks
1. **Born after**: the claimed start is more than 31 days before the employer's registration date. A group company of the same brand registered earlier turns this into "ask which entity ran payroll" (amber), not red. So does an employer older than its current legal form: a government company formed from a statutory body (ONGC, 1993) or a partnership firm converted into an LLP (allowed since 2009).
2. **CIN**: missing from a letter that was read (Companies Act 2013 s.12(3)(c) requires it on business letters; a name typed into the quick form is not flagged for it); not on the register; belongs to another company; or encodes an incorporation year after the start.
3. **Not on the register**: red when the letter calls the employer a Private Limited, Limited or LLP; amber otherwise, because proprietorships, partnership firms and bodies set up by an Act (banks such as SBI) are not on the register. Also amber when the name's rare first word belongs to an established group on the register (two or more companies with ₹1 crore paid-up capital in one state), because a group entity can be missing from the export.
4. **Status today**: struck off, amalgamated, dormant, under liquidation.
5. **Address cluster**: 10 or more companies registered at the same address.
6. **Brands and trade names**: "Flipkart" on a CV matches the FLIPKART ... group entities; "Ola" maps to ANI TECHNOLOGIES PRIVATE LIMITED. A language model suggests the registered name; only names the register confirms exactly are used. When no registered name is confirmed, the closest company sharing the brand word is shown as a guess (with its status), never as the employer.

Each flag links to "how to verify by hand": the company on the MCA site, the EPFO establishment search for PF payments in the claimed months, and Form 16 or the PF passbook from the candidate.

## Measured
Labels the register did not make (`eval/`, each row with its source URL and a quote):
- **37 employers that police, courts or news called fake** (job and certificate rackets in Bengaluru, Hyderabad, Delhi, Noida, Pune, Kochi, Lucknow and others). Sources give no claimed start, so the start is taken as the article date: the letter was in use by then.
- **121 real tenures from public career histories**, 66 of them hard cases (renamed, merged or restructured employers). 56 describe founders starting their company, whose months before incorporation are flagged by design.

**Held out.** 20 of the fakes and 59 of the real tenures (48 of them employees, not founders) were collected after the method was frozen and run once, unchanged:

| Held out | Fake employers flagged | Real tenures flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | **16 of 20** (80%, 95% CI 60%–95%) | **10 of 59** (17%, 7%–27%) |
| Plain language model, "is this claim likely false?" | 0 of 20 | 13 of 59 |
| Plain language model, "should HR verify this by hand?" | 20 of 20 | 27 of 59 |

All cases (the first 17 fakes and 62 tenures were seen while building):

| All | Fake employers flagged | Real tenures flagged (false alarms) |
|---|---|---|
| Born-After, any register flag | **76%** (95% CI 62%–89%) | 30% (22%–38%); employees 25% |
| Plain language model, "is this claim likely false?" | 0% | 39% |
| Plain language model, "should HR verify this by hand?" | 100% | 64% |

The model (gpt-6-luna) believes every fake name when asked if it is false, and doubts about half of real careers when asked to be careful, with no record behind either answer. Born-After's misses are fakes that borrowed a real registered name (a struck-off E-Beam, Nokia's NSN); its false alarms are employers older than their current entity (TCS before its 1995 incorporation, Indian arms of foreign firms) and names the register no longer carries (Star News, Times Now). 95% intervals are bootstrap (2,000 resamples). Reproduce: `bun scripts/eval.ts` (writes `numbers.json` and `eval/rows.jsonl`; model answers are cached in `eval/llm_cache.json`).

## Data
MCA company and LLP master data from the Ministry of Corporate Affairs' Corporate Data Management portal (mcacdm.nic.in), exported 11 Dec 2026 with registrations to 3 Dec 2026: 3,278,826 companies and 605,782 LLPs, all states. Name, CIN/LLPIN, registration date, status, class, paid-up capital and registered address. The register file is not in this repo (866 MB); the app ships it read-only in its image.

## Real and synthetic
- Real: the register, every company row and date, the labelled evaluation sets.
- Synthetic: the 24 sample letters on the first screen. They name real companies with invented employees and invented dates; the companies did nothing wrong.

## Limits
- The register holds today's name of each company. A letter from a company that was later renamed (Patni, iGATE) can come up "not on the register" until the old name is checked by hand.
- Proprietorships, partnership firms and foreign employers are not on it.
- Founders' months before incorporation are real work and still flagged: the letter, not the person, is what is checked.
- Born-After never contacts the employer and keeps nothing. PDFs and photos are read in the browser; the server sees the text. When the rules cannot find the employer or the dates, that text goes to a language model to read them.

## Architecture
- `server.ts`: Bun HTTP server, `/api/check`, `/api/company`, `/api/stats`.
- `server/`: letter extraction with spans (rules first, a language model only for what the rules miss), CIN decoding, name normalisation identical to the register's, exact, fuzzy (Jaro-Winkler and token-set, first word must match) and brand matching on bun:sqlite with FTS5.
- `src/`: React, TypeScript, Vite, Tailwind, shadcn/ui. PDF text with pdf.js, photos with tesseract.js, both in the browser.
- `tests/`: `bun test` on real register rows.

AARAMBH 2027 team code AAR27-XJ9W-N5QA. MIT licence.

Built by AI agents (Claude) run by Touko Ursin.
