"""Generate the demo scenarios: samples/<scenario>/{submission.json, 3 PDFs} and samples/expected.json.

All data is invented. Tax IDs are made checksum-valid with python-stdnum so only the *intended* defect fires.
"""
import json
import string
import tempfile
import zipfile
from datetime import date
from pathlib import Path

import pymupdf
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from stdnum.gb import vat as gb_vat
from stdnum.in_ import gstin as in_gstin

OUT = Path(__file__).resolve().parent.parent / "samples"
PACK = OUT.parent / "web" / "public" / "test-vendor.zip"


def make_gstin(state: str, pan: str) -> str:
    base = f"{state}{pan}1Z"
    for c in string.digits + string.ascii_uppercase:
        try:
            return in_gstin.validate(base + c)
        except Exception:
            continue
    raise ValueError(base)


def make_gb_vat(start: int) -> str:
    for n in range(start, start + 1000):
        try:
            gb_vat.validate(str(n))
            return "GB" + str(n)
        except Exception:
            continue
    raise ValueError(start)


def pdf(path: Path, title: str, issuer: str, rows, footer: str = "") -> None:
    c = canvas.Canvas(str(path), pagesize=A4)
    w, h = A4
    c.setFont("Helvetica-Bold", 16)
    c.drawCentredString(w / 2, h - 60, issuer)
    c.setFont("Helvetica-Bold", 13)
    c.drawCentredString(w / 2, h - 90, title)
    c.line(50, h - 105, w - 50, h - 105)
    y = h - 140
    for label, value in rows:
        c.setFont("Helvetica", 10)
        c.drawString(60, y, label)
        c.setFont("Helvetica-Bold", 11)
        c.drawString(230, y, str(value))
        y -= 26
    if footer:
        c.setFont("Helvetica-Oblique", 9)
        c.drawString(60, 70, footer)
    c.save()


def docs(folder: Path, v: dict, bank_proof_kind: str = "bank") -> None:
    """Write the three PDFs for vendor dict v."""
    tax_issuer, tax_title, tax_label = {
        "IN": ("Goods and Services Tax Network", "Certificate of Registration (GST)", "GSTIN"),
        "US": ("Internal Revenue Service", "EIN Confirmation Letter (CP 575)", "Employer Identification Number"),
        "GB": ("HM Revenue & Customs", "VAT Registration Certificate", "VAT Registration Number"),
    }[v["country"]]
    pdf(folder / "tax_certificate.pdf", tax_title, tax_issuer,
        [("Legal name", v["legal_name"]), (tax_label, v["doc_tax_id"]), ("Registered address", v["address"]),
         ("Date of registration", "14 March 2019")], "This is a computer generated certificate.")
    reg_issuer, reg_title = {
        "IN": ("Ministry of Corporate Affairs", "Certificate of Incorporation"),
        "US": ("Secretary of State", "Certificate of Formation"),
        "GB": ("Companies House", "Certificate of Incorporation"),
    }[v["country"]]
    pdf(folder / "company_registration.pdf", reg_title, reg_issuer,
        [("Company name", v["legal_name"]), ("Registration number", v["registration_number"]),
         ("Registered office", v["address"]), ("Date of incorporation", "02 February 2018")])
    if bank_proof_kind == "bank":
        pdf(folder / "bank_proof.pdf", "Bank Account Confirmation Letter", v["bank_name"],
            [("Account holder name", v["bank_account_holder"]), ("Account number", v["bank_account_number"]),
             ("Bank code (IFSC / routing / sort code)", v["bank_code"]), ("Branch", "Main Branch"),
             ("Account type", "Current account")]
            + ([("Date of issue", v["letter_date"])] if "letter_date" in v else []),
            "Issued by the bank on request of the account holder.")
    else:  # wrong document: a utility bill instead of bank proof
        pdf(folder / "bank_proof.pdf", "Electricity Bill - Billing Period Oct 2026", "Pennine Power & Light plc",
            [("Customer name", v["legal_name"]), ("Service address", v["address"]),
             ("Meter number", "PM-88213-7"), ("Units consumed", "1,284 kWh"), ("Amount due", "GBP 412.60")],
            "Pay online at pennine-power.example")


def scenario(name: str, v: dict, expected_status: str, expected_rules: list, note: str, bank_proof_kind="bank"):
    folder = OUT / name
    if (folder / "submission.json").exists():  # keep existing PDFs byte-identical: the extraction cache is keyed by file hash
        return name, {"status": expected_status, "rules": expected_rules, "note": note}
    folder.mkdir(parents=True, exist_ok=True)
    v = dict(v)
    v.setdefault("doc_tax_id", v["tax_id"])
    docs(folder, v, bank_proof_kind)
    sub = {k: v[k] for k in FORM_KEYS}
    sub["documents"] = {d: f"{d}.pdf" for d in ("tax_certificate", "bank_proof", "company_registration")}
    (folder / "submission.json").write_text(json.dumps(sub, indent=2), encoding="utf-8")
    return name, {"status": expected_status, "rules": expected_rules, "note": note}


FORM_KEYS = ["legal_name", "country", "tax_id", "address", "contact_email", "bank_account_holder",
             "bank_account_number", "bank_code", "registration_number"]


def test_pack(v: dict) -> None:
    """web/public/test-vendor.zip: values to type, three PDFs and a "photo" of the bank letter."""
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        docs(folder, {**v, "doc_tax_id": v["tax_id"]})
        with pymupdf.open(folder / "bank_proof.pdf") as letter:
            letter[0].get_pixmap(dpi=120).save(folder / "bank_proof_photo.jpg")
        (folder / "type_these.txt").write_text(
            "Invented test vendor. Type these into New vendor > Fill a form, then attach the three PDFs.\n"
            "To try a photo, attach bank_proof_photo.jpg as the bank proof instead.\n\n"
            + "".join(f"{k.replace('_', ' ')}: {v[k]}\n" for k in FORM_KEYS), encoding="utf-8")
        PACK.parent.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(PACK, "w", zipfile.ZIP_DEFLATED) as z:
            for f in sorted(folder.iterdir()):
                z.write(f, f.name)


def main() -> None:
    OUT.mkdir(exist_ok=True)

    meridian = dict(
        legal_name="Meridian Precision Tools Pvt Ltd", country="IN",
        tax_id=make_gstin("29", "AABCM4821K"), address="Plot 14, Peenya Industrial Area, Bengaluru 560058",
        contact_email="accounts@meridian-tools.co.in", bank_account_holder="Meridian Precision Tools Pvt Ltd",
        bank_account_number="918020047731205", bank_code="UTIB0001532", bank_name="Axis Bank Ltd",
        registration_number="U29299KA2018PTC112233")

    kestrel = dict(
        legal_name="Kestrel Trading Pvt Ltd", country="IN",
        tax_id=make_gstin("27", "AAECK6120M"), address="Unit 8, Andheri East, Mumbai 400093",
        contact_email="finance@kestreltrading.in", bank_account_holder="Kestrel Trading Corp",
        bank_account_number="004510087219", bank_code="HDFC0000045", bank_name="HDFC Bank Ltd",
        registration_number="U51909MH2017PTC298145")

    lakeshore = dict(
        legal_name="Lakeshore Fabrication LLC", country="US",
        tax_id=make_gstin("27", "AABCL3345Q"),  # an Indian GSTIN on a US vendor: the defect
        address="2210 Harbor Blvd, Cleveland, OH 44113", contact_email="ap@lakeshorefab.com",
        bank_account_holder="Lakeshore Fabrication LLC", bank_account_number="4417820093",
        bank_code="021000021", bank_name="JPMorgan Chase Bank, N.A.", registration_number="OH-2019-0048821")

    pennine = dict(
        legal_name="Pennine Packaging Ltd", country="GB", tax_id=make_gb_vat(200000000),
        address="Unit 3, Calder Park, Wakefield WF4 3QZ", contact_email="accounts@penninepack.co.uk",
        bank_account_holder="Pennine Packaging Ltd", bank_account_number="GB82WEST12345698765432",
        bank_code="12-34-56", bank_name="West Bank plc", registration_number="09876543")

    zenith = dict(
        legal_name="Zenith Industrial Supply Pvt Ltd", country="IN",
        tax_id=make_gstin("24", "AAFCZ7788R"), address="12 GIDC Estate, Vadodara 390010",
        contact_email="billing@zenith-industrial.in", bank_account_holder="Zenith Industrial Supply Pvt Ltd",
        bank_account_number="50100234567890",  # already on file for Bharat Components Pvt Ltd: the defect
        bank_code="HDFC0004562", bank_name="HDFC Bank Ltd", registration_number="U74999GJ2020PTC115577")

    cauvery = dict(
        legal_name="Cauvery Agro Exports Pvt Ltd", country="IN",
        tax_id=make_gstin("33", "AAGCC5512P"), address="21 Avinashi Road, Coimbatore 641018",
        contact_email="accounts@cauveryagro.co.in", bank_account_holder="Cauvery Agro Exports Pvt Ltd",
        bank_account_number="30211984456701", bank_code="SBIN0000827", bank_name="State Bank of India",
        registration_number="U01100TZ2016PTC027654", letter_date="2025-03-10")

    # not a sample: a new vendor someone can upload by hand, so the AI really reads it
    nilgiri = dict(
        legal_name="Nilgiri Instruments Pvt Ltd", country="IN",
        tax_id=make_gstin("36", "AAHCN9021L"), address="5 Jubilee Hills, Hyderabad 500033",
        contact_email="finance@nilgiri-instruments.in", bank_account_holder="Nilgiri Instruments Pvt Ltd",
        bank_account_number="62340187559012", bank_code="ICIC0000084", bank_name="ICICI Bank Ltd",
        registration_number="U33112TG2019PTC131415", letter_date=date.today().isoformat())

    expected = dict([
        scenario("01_happy_path", meridian, "APPROVED", [], "Clean Indian vendor, everything consistent."),
        scenario("02_name_near_match", kestrel, "PENDING", ["R-BANK-02"],
                 "Bank holder 'Kestrel Trading Corp' vs legal 'Kestrel Trading Pvt Ltd': close (~86%), so ask to clarify."),
        scenario("03_name_clear_mismatch", {**kestrel, "legal_name": "Kestrel Trading Pvt Ltd",
                                            "bank_account_holder": "Sunrise Enterprises"},
                 "REJECTED", ["R-BANK-03"], "Bank holder is a completely different name: fraud signal."),
        scenario("04_wrong_tax_id_for_country", lakeshore, "PENDING", ["R-TAX-01"],
                 "US vendor submitted an Indian GSTIN as its tax ID."),
        scenario("05_wrong_document", pennine, "PENDING", ["R-DOC-02"],
                 "Utility bill attached where bank proof is required.", bank_proof_kind="utility"),
        scenario("05b_wrong_document_resubmitted", pennine, "APPROVED", [],
                 "Vendor resubmits scenario 05 with the real bank letter: approved, linked to the earlier PENDING case."),
        scenario("06_duplicate_bank_account", zenith, "REJECTED", ["R-DUP-01"],
                 "Bank account already registered to Bharat Components Pvt Ltd."),
        scenario("07_old_bank_letter", cauvery, "PENDING", ["R-DOC-03"],
                 "Everything matches, but the bank letter is dated March 2025: ask for a recent one."),
    ])
    test_pack(nilgiri)
    (OUT / "expected.json").write_text(json.dumps(expected, indent=2), encoding="utf-8")
    print(f"Wrote {len(expected)} scenarios to {OUT}")


if __name__ == "__main__":
    main()
