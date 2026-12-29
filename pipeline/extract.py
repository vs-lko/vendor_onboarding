"""Stage 2: read a document and return structured fields. Results are cached by file hash."""
import hashlib
from pathlib import Path

import db
from pipeline import llm
from pipeline.rules import DOC_TYPES

PROMPT = f"""You are reading one business document attached by a vendor during onboarding.
Return JSON with exactly these keys (use null when the document does not show the value):
doc_type: one of {DOC_TYPES}. tax_certificate = government tax registration (GST/EIN/VAT);
  bank_proof = a letter or cheque from a bank showing account holder and account number;
  company_registration = certificate of incorporation/formation; other = anything else (e.g. a utility bill).
legal_name, tax_id, address, registration_number, account_holder, account_number, bank_code, bank_name,
issue_date (the date the document was issued, written as YYYY-MM-DD).
Copy values exactly as printed. Do not guess or infer missing values."""

# Bump when PROMPT changes what existing fields mean. Not bumped for issue_date: older entries just lack it.
CACHE_VERSION = "v1"


def extract_document(con, path):
    """Return (fields, provider). provider is 'cache' on a hit."""
    data = Path(path).read_bytes()
    key = hashlib.sha256(CACHE_VERSION.encode() + data).hexdigest()
    if (hit := db.cache_get(con, key)) is not None:
        return hit, "cache"
    fields, provider = llm.ask(PROMPT, pdf=data, as_json=True)
    if isinstance(fields, list) and len(fields) == 1:  # some models wrap the object in a list
        fields = fields[0]
    if not isinstance(fields, dict):
        raise ValueError(f"Extractor returned {type(fields).__name__}, expected an object ({provider})")
    if fields.get("doc_type") not in DOC_TYPES:
        fields["doc_type"] = "other"
    db.cache_put(con, key, fields, provider)
    return fields, provider
