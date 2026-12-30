# Vendor Onboarding Desk

Takes a vendor submission (a form plus three PDFs) and returns **APPROVED / PENDING / REJECTED** with the reasoning, an audit trail, and the message to send back. Built for the Zamp AI Solutions Analyst case study (PS-2).

**Design principle: the AI reads, plain code decides.** An LLM extracts fields from the documents and, when asked, drafts the message to a vendor for the reviewer to edit. Every status comes from named, deterministic rules (`R-BANK-03`, ...), so any decision can be explained and audited.

## Run it
```
python -m venv .venv
.venv/Scripts/pip install -r requirements-dev.txt        # macOS/Linux: .venv/bin/pip
cd web && npm install && npm run build && cd ..
# .env: GEMINI_API_KEY=...  OPENROUTER_API_KEY=...  REVIEW_PASSWORD=...
.venv/Scripts/python -m uvicorn api:app                  # open http://127.0.0.1:8000
.venv/Scripts/python -m pytest tests                     # runs on a throwaway database, no API calls
.venv/Scripts/python scripts/reset_history.py            # clear history; the samples are re-seeded on next start
```
Frontend development: `npm run dev` in `web/` (proxies `/api` to port 8000).

## Deploy (Render, free)
Push this folder to a GitHub repository, then in Render choose **New > Blueprint** and pick it (`render.yaml`). Enter the three keys when asked. The free host sleeps when idle and wipes its disk on restart, so the sample cases are re-seeded from `data/extraction_cache.json`.

## What the app does

Two sides, chosen on the start page:

- **Vendor** (open): drop three documents, check the pre-filled form, submit, get a reference number and a private status link. No rules or risk score are shown.
- **Reviewer**: everything below. Open to anyone in this demo; set `REQUIRE_PASSWORD=1` (and `REVIEW_PASSWORD`) and the server locks every case endpoint.

After a decision the next case waiting for review opens, and common reasons are one click.
| Screen | Purpose |
|---|---|
| Dashboard | Key numbers, cases needing attention, latest submissions, daily trend, why vendors get stopped, countries |
| New vendor | Drop the three documents together: each is recognised and the form is filled from them, with format checks as you type. Or run a sample. Each stage is shown as it executes |
| Rulebook | Every rule, its outcome and the matching thresholds, in plain words |
| Cases | Two tabs: Needs review (unreviewed pending and rejected, highest risk first) and All cases (search, filter, CSV export) |
| Case | Reasons, form vs documents, highlighted evidence on the PDF, approve / reject / request info, messages, audit trail, printable report |
| Batch | Several samples, or a folder with one subfolder per vendor |
| Vendor portal | Private link where a pending vendor fixes and resubmits; it never shows why someone was rejected |

## The 7 stages
| # | Stage | Done by |
|---|---|---|
| 1 | Intake: required fields and documents present | code |
| 2 | Document extraction: read each PDF into fields, label its type | LLM (Gemini, then OpenRouter `:free`), cached by file hash |
| 3 | Field validation: tax ID per country (GSTIN/PAN, EIN, VAT), bank details (IFSC, US routing, UK IBAN + sort code), wrong document type | code (`python-stdnum`) |
| 4 | Cross-reference: form vs documents, legal name vs bank account holder (fuzzy, two tiers) | code (`rapidfuzz`) |
| 5 | Risk checks: bank account / tax ID already used by a different vendor, blocklist, free-email domain | code + SQLite |
| 6 | Decision: any REJECTED rule gives REJECTED, else any PENDING gives PENDING, else APPROVED | code |
| 7 | Communication: vendor message from a template, plus an internal escalation on rejection | code |

Every stage is written to SQLite as it runs (that is the audit trail and what feeds the dashboard).

## Rules
| Rule | Meaning | Outcome |
|---|---|---|
| R-FORM-01 | Required field missing | PENDING |
| R-DOC-01 / 02 | Document missing / wrong document type | PENDING |
| R-TAX-01 / 02 | Tax ID invalid for the country / differs from the certificate | PENDING |
| R-BANK-01 | Bank details invalid or differ from the bank proof | PENDING |
| R-BANK-02 | Bank holder name close (80-95%) but not the same as the legal name | PENDING |
| R-BANK-03 | Bank holder name clearly different (below 80%) | REJECTED |
| R-GEO-01 | Country inconsistent (or unsupported) | PENDING |
| R-DUP-01 | Bank account or tax ID already registered to a different vendor | REJECTED |
| R-SAN-01 | Name resembles the blocklist | REJECTED |
| R-ADDR-01 | Address on a certificate differs from the form | PENDING |
| R-DOC-03 | Bank proof dated more than 6 months ago | PENDING |
| R-CONF-01 | A value the AI read is not in the document's text (scan or misread) | PENDING |
| R-INFO-01 | Free-email domain | info only |

PENDING means the vendor can fix it. REJECTED means a fraud or risk signal: the vendor gets a neutral decline (never the reason) and the detail goes to a human.

## Sample scenarios (`samples/`)
Happy path; near-match name (PENDING); clear name mismatch (REJECTED); wrong tax ID for the country (PENDING); wrong document attached (PENDING); the same vendor resubmitting corrected documents (APPROVED, linked to the earlier case); duplicate bank account (REJECTED); bank letter older than 6 months (PENDING). Expected results live in `samples/expected.json` and are enforced by `tests/`.

## Assumptions
- Countries in scope: India, US, UK.
- All data is invented. The existing-vendor list and blocklist are small mock files in `data/`.
- Messages are stored in an outbox, not actually sent.
- Name thresholds (80% and 95%) and risk weights are starting values, not tuned on real data.
- "Hours saved" assumes 25 minutes of manual review per auto-approved vendor.
- Extraction results are cached by file hash, so repeat runs are identical and use no API quota.

## Known limits

- Vendor submissions are open and not rate limited, so they can use up the free AI quota.
- A form filled from the documents agrees with them by construction. The documents are still checked against each other and against the rules.
- Photos (JPG/PNG) and scanned PDFs are read by the AI but have no text to verify against, so the case goes to a person.
- A bank letter with no date is not flagged as old.
- The blocklist is a plain fuzzy name match, not a real sanctions screening.
- One shared reviewer password, no user accounts. Case pages are readable by anyone with the link: test data only.
- The risk score only orders the review queue; it never sets a status.
