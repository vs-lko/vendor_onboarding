"""Stages 1, 3, 4, 5: deterministic checks. Each returns a list of rule hits. No LLM here.

`ex` maps upload slot -> fields the extractor read from that file.
"""
import json
import re
from datetime import date
from pathlib import Path

from rapidfuzz import fuzz
from stdnum import iban
from stdnum.exceptions import ValidationError
from stdnum.gb import vat as gb_vat
from stdnum.in_ import gstin, pan
from stdnum.us import ein, rtn

from pipeline.rules import (ADDRESS_MATCH, FREE_EMAIL_DOMAINS, MAX_BANK_PROOF_AGE_DAYS, NAME_EXACT_MATCH, NAME_NEAR_MATCH, REQUIRED_DOCS,
                            REQUIRED_FIELDS, RULES)

BLOCKLIST = json.loads((Path(__file__).resolve().parent.parent / "data" / "blocklist.json").read_text())
SUFFIXES = {"pvt", "ltd", "private", "limited", "llc", "inc", "co", "plc"}
KEY_FIELDS = {"legal_name", "tax_id", "account_holder", "account_number"}
IFSC = r"[A-Z]{4}0[A-Z0-9]{6}"


def hit(rule, message, evidence=""):
    return {"rule": rule, "severity": RULES[rule][0], "message": message, "evidence": evidence}


def _valid(fn, value):
    try:
        fn(value)
        return True
    except ValidationError:
        return False


def _clean(s):
    return re.sub(r"[\s-]", "", s or "").upper()


def similarity(a, b):
    """0-100 name similarity, ignoring case, punctuation and company suffixes (Pvt, Ltd, LLC...)."""
    norm = lambda s: " ".join(w for w in re.sub(r"[^a-z0-9 ]", "", (s or "").lower()).split() if w not in SUFFIXES)
    a, b = norm(a), norm(b)
    return max(fuzz.ratio(a, b), fuzz.token_sort_ratio(a, b))


def same_address(a, b):
    """Word order, punctuation and an extra line (state, country) do not make two addresses different."""
    norm = lambda s: re.sub(r"[^a-z0-9]+", " ", str(s).lower()).strip()
    return fuzz.token_set_ratio(norm(a), norm(b)) >= ADDRESS_MATCH


def age_in_days(iso_date):
    """None when there is no usable date.
    shortcut: an undated letter is not flagged; flag it once the real letters are known to carry dates."""
    try:
        return (date.today() - date.fromisoformat(str(iso_date))).days
    except ValueError:
        return None


def doc(ex, slot):
    """A document counts only if the extractor read it as the type of the slot it was uploaded to."""
    d = ex.get(slot)
    return d if d and d.get("doc_type") == slot else {}


TAX_OK = {
    "IN": lambda v: _valid(gstin.validate, v) or _valid(pan.validate, v),
    "US": lambda v: _valid(ein.validate, v),
    "GB": lambda v: _valid(gb_vat.validate, v),
}
BANK_OK = {
    "IN": lambda code, acct: re.fullmatch(IFSC, code) and re.fullmatch(r"\d{9,18}", acct),
    "US": lambda code, acct: _valid(rtn.validate, code) and re.fullmatch(r"\d{4,17}", acct),
    "GB": lambda code, acct: re.fullmatch(r"\d\d-\d\d-\d\d", code) and acct.startswith("GB") and _valid(iban.validate, acct),
}


def _bank_country(code, acct):
    if re.fullmatch(IFSC, code):
        return "IN"
    if _valid(rtn.validate, code):
        return "US"
    return acct[:2] if _valid(iban.validate, acct) else None


def doc_path(folder, name):
    """The uploaded file, or None. `name` comes from the vendor, so only a plain .pdf name inside `folder` counts."""
    if not isinstance(name, str) or name != Path(name).name or re.search(r"[\\/:]", name):
        return None
    path = Path(folder) / name
    return path if name.lower().endswith(".pdf") and path.is_file() else None


def intake(form, folder):
    hits = [hit("R-FORM-01", f"Missing field: {f}", f) for f in REQUIRED_FIELDS if not str(form.get(f) or "").strip()]
    docs = form.get("documents", {})
    return hits + [hit("R-DOC-01", f"Missing document: {d}", d)
                   for d in REQUIRED_DOCS if not doc_path(folder, docs.get(d))]


def confidence(evidence):
    """Deciding values the AI reported that do not appear in the document's own text (scan, or a misread)."""
    return [hit("R-CONF-01", f"Could not verify the {f.replace('_', ' ')} in the {slot.replace('_', ' ')}", str(e["value"]))
            for slot, fields in evidence.items() for f, e in fields.items() if f in KEY_FIELDS and not e["found"]]


def validate(form, ex):
    hits = [hit("R-DOC-02", f"The '{slot}' upload looks like a different document (read as '{d['doc_type']}')", slot)
            for slot, d in ex.items() if d.get("doc_type") != slot]
    country, tax_id = form.get("country"), form.get("tax_id") or ""
    if country not in TAX_OK:
        return hits + [hit("R-GEO-01", f"Unsupported country: {country}", str(country))]
    if tax_id and not TAX_OK[country](tax_id):
        hits.append(hit("R-TAX-01", f"Tax ID '{tax_id}' is not a valid {country} tax ID", tax_id))
    code, acct = (form.get("bank_code") or "").strip(), _clean(form.get("bank_account_number"))
    if code and acct:
        bank_country = _bank_country(code, acct)
        if bank_country and bank_country != country:
            hits.append(hit("R-GEO-01", f"Bank details look like {bank_country} but vendor country is {country}", code))
        elif not BANK_OK[country](code, acct):
            hits.append(hit("R-BANK-01", f"Bank code/account number is not valid for {country}", f"{code} / {acct}"))
    return hits


def crossref(form, ex):
    hits, cert, bank = [], doc(ex, "tax_certificate"), doc(ex, "bank_proof")
    if cert.get("tax_id") and _clean(cert["tax_id"]) != _clean(form.get("tax_id")):
        hits.append(hit("R-TAX-02", "Tax ID on the certificate differs from the form", f"{cert['tax_id']} vs {form.get('tax_id')}"))
    if bank.get("account_number") and _clean(bank["account_number"]) != _clean(form.get("bank_account_number")):
        hits.append(hit("R-BANK-01", "Account number on the bank proof differs from the form", bank["account_number"]))
    issued = bank.get("issue_date")
    if (age_in_days(issued) or 0) > MAX_BANK_PROOF_AGE_DAYS:
        hits.append(hit("R-DOC-03", "The bank proof is older than 6 months", f"dated {issued}"))
    # the bank proof is skipped: the address printed there is often the bank branch's
    for slot in ("tax_certificate", "company_registration"):
        address = doc(ex, slot).get("address")
        if address and form.get("address") and not same_address(form["address"], address):
            hits.append(hit("R-ADDR-01", f"Address on the {slot.replace('_', ' ')} differs from the form", str(address)))
    holder = bank.get("account_holder") or form.get("bank_account_holder")
    if holder and form.get("legal_name"):
        score = similarity(form["legal_name"], holder)
        evidence = f"'{holder}' vs '{form['legal_name']}': {score:.0f}% similar"
        if score < NAME_NEAR_MATCH:
            hits.append(hit("R-BANK-03", "Bank account holder does not match the legal name", evidence))
        elif score < NAME_EXACT_MATCH:
            hits.append(hit("R-BANK-02", "Bank account holder is close to, but not the same as, the legal name", evidence))
    return hits


def risk(con, form):
    hits, name = [], form.get("legal_name") or ""
    acct, tax_id = _clean(form.get("bank_account_number")), _clean(form.get("tax_id"))
    for v in con.execute("SELECT * FROM vendors"):
        shared = (acct and _clean(v["bank_account"]) == acct) or (tax_id and _clean(v["tax_id"]) == tax_id)
        if shared and similarity(v["legal_name"], name) < NAME_EXACT_MATCH:
            hits.append(hit("R-DUP-01", f"Bank account or tax ID already registered to '{v['legal_name']}'", v["legal_name"]))
    hits += [hit("R-SAN-01", f"Name resembles blocklisted '{b}'", b) for b in BLOCKLIST if similarity(b, name) >= 90]
    if (form.get("contact_email") or "").rsplit("@", 1)[-1].lower() in FREE_EMAIL_DOMAINS:
        hits.append(hit("R-INFO-01", "Free-email domain used for a company contact", form["contact_email"]))
    return hits
