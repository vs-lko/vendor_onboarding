"""Single source of truth: rule catalogue, thresholds and country config.

The LLM never decides a status. Every status comes from rules defined here.
"""

PENDING, REJECTED, INFO = "PENDING", "REJECTED", "INFO"

# Name-match tiers for legal name vs bank account holder (0-100 similarity).
NAME_NEAR_MATCH = 80   # below this: clear mismatch -> REJECTED
NAME_EXACT_MATCH = 95  # at or above this: treated as the same name
ADDRESS_MATCH = 80     # below this: a document shows a different address

MAX_BANK_PROOF_AGE_DAYS = 183

# Rule id -> (outcome, short title)
RULES = {
    "R-FORM-01": (PENDING, "Required field missing"),
    "R-DOC-01": (PENDING, "Required document missing"),
    "R-DOC-02": (PENDING, "Wrong document type attached"),
    "R-TAX-01": (PENDING, "Tax ID format invalid for the claimed country"),
    "R-TAX-02": (PENDING, "Tax ID on document differs from the form"),
    "R-BANK-01": (PENDING, "Bank account / IBAN / routing details invalid"),
    "R-BANK-02": (PENDING, "Bank holder name is close to, but not the same as, the legal name"),
    "R-BANK-03": (REJECTED, "Bank holder name does not match the legal name"),
    "R-GEO-01": (PENDING, "Country inconsistent across form, tax ID and bank"),
    "R-DUP-01": (REJECTED, "Bank account or tax ID already registered to a different vendor"),
    "R-SAN-01": (REJECTED, "Name matches the sanctions / blocklist"),
    "R-INFO-01": (INFO, "Free-email domain used for a company contact"),
    "R-ADDR-01": (PENDING, "Address on a document differs from the form"),
    "R-DOC-03": (PENDING, "Bank proof is older than 6 months"),
    "R-CONF-01": (PENDING, "Value read by AI could not be verified in the document"),
}

# Risk score (0-100) = sum over the distinct rules fired. It only orders the review queue; it never sets a status.
WEIGHTS = {
    "R-DUP-01": 90, "R-SAN-01": 90, "R-BANK-03": 75, "R-BANK-02": 30, "R-TAX-02": 30, "R-GEO-01": 25,
    "R-DOC-02": 20, "R-DOC-03": 15, "R-ADDR-01": 20, "R-BANK-01": 20, "R-TAX-01": 20, "R-CONF-01": 20, "R-DOC-01": 15, "R-FORM-01": 10, "R-INFO-01": 5,
}

COUNTRIES = ("IN", "US", "GB")

REQUIRED_FIELDS = [
    "legal_name", "country", "tax_id", "address", "contact_email",
    "bank_account_holder", "bank_account_number", "bank_code", "registration_number",
]

# Documents every submission must carry, and the doc_type the extractor must label each one.
REQUIRED_DOCS = ["tax_certificate", "bank_proof", "company_registration"]
DOC_TYPES = REQUIRED_DOCS + ["other"]

FREE_EMAIL_DOMAINS = {"gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "proton.me", "icloud.com"}

# Order matters for precedence in decide.py: REJECTED > PENDING > APPROVED.
