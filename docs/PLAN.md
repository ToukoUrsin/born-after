# Born-After — build plan

## What it is
A focused tool for the background-verification (BGV) desk of an Indian employer. It checks experience letters against India's official company register (Ministry of Corporate Affairs company + LLP master data, 3,884,608 entities, export of 11 Dec 2026) and asks one question first: **did this company exist when the job started?**

The opening case (public, sourced): Bengaluru, June 2015. Police arrested two men who issued experience letters, salary slips and offer letters from "companies that never existed" to about 840 candidates. They ran a "BPO kind of set up and answered calls from HR executives", so the usual phone check confirmed every fake. (Deccan Chronicle, https://www.deccanchronicle.com/150610/nation-crime/article/bengaluru-duo-held-issuing-fake-job-experience-certificates-840). A public register cannot be phoned.

Tone everywhere: never "fraud" or "fake". Verdicts are **Verify by hand** (red), **Check** (amber), **No conflict with the register** (green). Every flag cites the register row or the law it rests on.

## Data
- `data/mca.db` (SQLite, read-only, ~866 MB, gitignored; `data/mca_slim.db.zst` is the compressed copy used by the Docker build).
  - table `co(rid INTEGER PRIMARY KEY, id TEXT /* CIN or LLPIN */, kind INTEGER /* 0 company, 1 LLP */, name TEXT, nsq TEXT /* normalised name, no spaces */, reg TEXT /* YYYY-MM-DD registration */, status TEXT, state TEXT, pin TEXT, cls TEXT /* industrial class */, paid REAL /* paid-up capital INR */, cluster INTEGER /* entities registered at the same address */, addr TEXT /* only when cluster>=10 */)`; unique index on id, index on nsq.
  - FTS5 table `fts(nname)` contentless, rowid = co.rid, tokens of the normalised name (use `SELECT co.* FROM fts JOIN co ON co.rid=fts.rowid WHERE fts MATCH ? LIMIT 50`).
  - Normalisation used to build nsq (must be reproduced exactly in TS): uppercase; "&" -> " AND "; non [A-Z0-9 ] -> space; remove the words PRIVATE LIMITED, PVT LTD / PVT. LTD., PVT, PRIVATE, LIMITED, LTD, LLP, OPC, COMPANY, CO, THE; collapse spaces; nsq = that with spaces removed.
  - Source: MCA Corporate Data Management portal (https://mcacdm.nic.in/company-master-details.php), public statutory records. Show "Source: MCA company & LLP master data, exported 11 Dec 2026 (registrations to 3 Dec 2026)" wherever a register fact appears.

## Checks (server, deterministic, <5 ms per letter)
1. Extract from the letter text: employer name (letterhead line / "employed with X" / "For X" sign-off), CIN or LLPIN, start and end dates (DD/MM/YYYY, DD-MM-YYYY, "29 February 2020", "Feb 29, 2020", "February 2020", "2019"), designation, signatory. Return the character spans so the UI can highlight them.
2. CIN present? If not: amber "No CIN on the letter — Companies Act 2013 s.12(3)(c) requires it on business letters." (LLPs: LLPIN.)
3. CIN decode: listed/unlisted, NIC industry code, state, **year**, type (PTC, PLC, OPC, FTC, GOI, NPL...), number. If CIN year > start year: red.
4. CIN on register? If not: red "CIN not on the register". If it belongs to a different name: red.
5. Resolve the name: exact nsq; else FTS candidates scored by token-set similarity + Jaro-Winkler on nsq, accept >= 0.92; else amber "Not on the company or LLP register — proprietorships and partnership firms are not on it; check GST or Shops & Establishments registration", with the 3 closest register names.
6. **Born after**: start date earlier than registration date (more than 31 days) => red: "Incorporated 14 Jul 2021 — 501 days after the letter's start date 29 Feb 2020."
   - Group-company guard: if another register entity sharing the first brand token(s) of the name existed before the start date (e.g. FLIPKART ONLINE SERVICES 2008 vs FLIPKART INTERNET 2012), downgrade to amber "A group company of the same name existed since 2008 — the employer may have restructured; ask which entity issued payroll."
7. Status today not Active (Strike Off, Dissolved, Amalgamated, Converted to LLP, Under liquidation...) => amber with the status and what it means.
8. Address cluster >= 10 => amber "N companies registered at this address".
9. Verdict: any red => Verify by hand; else any amber => Check; else No conflict.

## API (Bun server, bun:sqlite)
- `POST /api/check` {letters:[{id,text}]} -> [{id, extracted{...spans}, match{id,name,reg,status,state,cls,paid,cluster,addr,score}, siblings[], flags[{level,code,text,source}], verdict}]
- `GET /api/company?q=` -> top matches (for the quick check form).
- `GET /api/stats` -> register counts (from the db).
- Optional LLM extraction for letters where regex finds no employer or no date: OpenAI-compatible endpoint from env `OPENAI_BASE_URL`/`OPENAI_API_KEY` (model gpt-6-luna), JSON-only answer, cached by text hash; if unset or failing, the deterministic path stands.
- Serves the built frontend from `dist/`. First byte of the page must not wait for the db.

## Frontend (React + TypeScript + Vite + Tailwind + shadcn/ui)
Light, calm, minimal; one thing per screen; works at 390 px. No dense text, no jargon. Fonts: one clean sans (Inter or Geist), tabular numbers.
1. **Batch board (first screen, product visible within 5 s, nothing to click):** one line of title — "Did this company exist when the job started?" — and one line under it with the register size and source. Below: the sample batch (24 synthetic letters, pre-checked, labelled "Sample letters: synthetic people, real companies — the companies did nothing wrong") as **life-lines**, red first:
   - each row: employer as written -> register name + CIN chip; a time axis (years); a small seal marker at the company's registration date ("born 14 Jul 2021"); the claimed employment as a bar; the part of the bar before the birth marker is red and visibly cracked; amber/green chips for status, cluster, CIN.
   - counters on top: Verify by hand N · Check N · No conflict N.
2. **Add letters:** drop zone (PDF text via pdfjs in the browser; images via tesseract.js loaded lazily; .txt), paste box, and a quick form "Company name + joining date".
3. **Letter detail (drawer/page):** the letter text with the extracted fields highlighted; the life-line large; each flag with its source (register row or Companies Act section); "How to verify by hand" (open the company on the MCA site with the CIN; EPFO establishment search https://unifiedportal-emp.epfindia.gov.in/publicPortal/no-auth/misReport/home/loadEstSearchHome to see PF payments in the claimed months; ask the candidate for Form 16 / PF passbook); "Print verification note" (print CSS).
4. **Footer on every screen:** "AARAMBH 2027 team code AAR27-XJ9W-N5QA" · "Register data: MCA, public records" · link to the repo.

## Sample batch
`scripts/make_sample.ts` builds 24 synthetic letters from real register rows (fictional employee and signatory names, varied Indian letter formats): 7 born-after (start before incorporation), 3 employers that are not on the register (invented names), 2 CIN printed that belong to another company or encode a later year, 2 struck-off employers, 1 address-cluster employer, 1 group-company restructure case (amber, not red), 8 genuine (start after incorporation, Active). Seeded, deterministic; output `public/sample.json`. Prefer well-known companies for the red cases.

## Proof
`scripts/eval.ts` writes `numbers.json` (every number in the UI comes from it): results on labelled sets in `eval/` (register-labelled synthetic letters, and real-world labels from police/court/news and public career histories), against the baseline of a plain LLM prompt.

## Deploy
- Dockerfile (oven/bun slim): build frontend, copy `data/mca_slim.db.zst`, decompress at build time to /app/data/mca.db, run `bun server.ts` on 0.0.0.0:8080.
- fly.toml: app `hk-aarambh-the-hr-hackath`, primary region bom or sin, shared-cpu-1x, 512 MB, `auto_stop_machines = "stop"`, `auto_start_machines = true`, `min_machines_running = 0`, http_service internal_port 8080, force_https.

## README
One line, live URL, the measured number and how to reproduce, architecture, what is real / synthetic, limits, MIT licence, and at the end one line: "Built by AI agents (Claude) run by Touko Ursin".
