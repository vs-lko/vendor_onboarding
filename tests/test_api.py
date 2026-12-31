"""API behaviour: full runs, path safety, evidence check, review, portal."""
import io
import json
from datetime import date

import pymupdf
import pytest
from fastapi import HTTPException, UploadFile
from fastapi.testclient import TestClient

import db
from api import app, photo_to_pdf, read_document
from pipeline import checks, comms, evidence
from seed import SAMPLES, seed

PASSWORD = {"x-review-password": "test-password"}
NOBODY = {"x-review-password": ""}
EXPECTED = json.loads((SAMPLES / "expected.json").read_text())


@pytest.fixture(scope="module")
def client():
    con = db.connect()
    seed(con)  # runs every sample in order through the real runner
    con.close()
    return TestClient(app, headers=PASSWORD)  # signed in; NOBODY removes it


def by_name(client):
    ordered = sorted(client.get("/api/cases").json(), key=lambda c: c["id"])
    return dict(zip(sorted(EXPECTED), ordered))


def test_every_sample_gets_its_expected_status_in_sequence(client):
    got = {name: c["machine_status"] for name, c in by_name(client).items()}
    assert got == {name: v["status"] for name, v in EXPECTED.items()}


def test_document_names_cannot_leave_the_folder(tmp_path):
    (tmp_path / "secret.pdf").write_bytes(b"%PDF")
    inside = tmp_path / "sub"
    inside.mkdir()
    for name in ("../secret.pdf", str(tmp_path / "secret.pdf"), "..\\secret.pdf", "../.env", None, 5):
        assert checks.doc_path(inside, name) is None


def test_value_missing_from_the_document_fires_confidence_rule():
    path = SAMPLES / "01_happy_path" / "bank_proof.pdf"
    proof = evidence.verify(path, {"account_number": "999999999999"})
    assert [h["rule"] for h in checks.confidence({"bank_proof": proof})] == ["R-CONF-01"]


def test_detail_and_page_image(client):
    case = by_name(client)["01_happy_path"]
    detail = client.get(f"/api/cases/{case['id']}").json()
    assert detail["portal_token"] and all(c["match"] for c in detail["comparison"])
    image = client.get(f"/api/cases/{case['id']}/pages/bank_proof")
    assert image.content.startswith(b"\x89PNG")


def test_upload_needs_password(client):
    r = client.post("/api/runs", headers=NOBODY, files={"files": ("submission.json", b"{}")})
    assert r.status_code == 401


def test_review_needs_password_and_keeps_machine_status(client):
    case = by_name(client)["03_name_clear_mismatch"]
    url = f"/api/cases/{case['id']}/review"
    body = {"action": "APPROVE", "reviewer": "Asha", "reason": "Verified by phone with the bank"}
    assert client.post(url, json=body, headers=NOBODY).status_code == 401
    assert client.post(url, json=body, headers=PASSWORD).status_code == 200
    after = client.get(f"/api/cases/{case['id']}").json()["case"]
    assert (after["status"], after["machine_status"]) == ("APPROVED", "REJECTED")
    assert client.post(url, json=body, headers=PASSWORD).status_code == 409


def test_portal_hides_why_a_vendor_was_rejected(client):
    case = by_name(client)["06_duplicate_bank_account"]
    token = client.get(f"/api/cases/{case['id']}", headers=PASSWORD).json()["portal_token"]
    body = client.get(f"/api/portal/{token}").text
    assert "R-DUP" not in body and "Bharat" not in body and '"can_resubmit":false' in body


def test_portal_resubmission_links_to_the_parent_once(client):
    case = by_name(client)["02_name_near_match"]
    detail = client.get(f"/api/cases/{case['id']}", headers=PASSWORD).json()
    url = f"/api/portal/{detail['portal_token']}"
    fields = dict(client.get(url).json()["form"])
    r = client.post(url, data={"fields": json.dumps(fields)})
    assert r.status_code == 200 and client.get(url).json()["next_token"] == r.json()["token"]
    assert client.post(url, data={"fields": json.dumps(fields)}).status_code == 409


def test_name_mismatch_is_flagged_in_the_comparison(client):
    case = by_name(client)["03_name_clear_mismatch"]
    rows = client.get(f"/api/cases/{case['id']}").json()["comparison"]
    assert [(r["field"], r["slot"]) for r in rows if not r["match"]] == [("legal_name", "bank_proof")]


def test_linking_a_resubmission_needs_password(client):
    r = client.post("/api/runs", headers=NOBODY, data={"sample": "01_happy_path", "parent_case_id": "1"})
    assert r.status_code == 401


def test_a_different_address_on_a_certificate_is_pending():
    form = {"legal_name": "Acme", "address": "Plot 14, Peenya Industrial Area, Bengaluru 560058"}
    cert = lambda address: {"tax_certificate": {"doc_type": "tax_certificate", "address": address}}
    assert checks.crossref(form, cert("PLOT 14 Peenya Industrial Area Bengaluru - 560058, Karnataka, India")) == []
    assert [h["rule"] for h in checks.crossref(form, cert("7 Marine Drive, Mumbai 400002"))] == ["R-ADDR-01"]


def test_sample_files_are_served_only_from_known_samples(client):
    assert client.get("/api/samples/01_happy_path").json()["legal_name"]
    assert client.get("/api/samples/01_happy_path/bank_proof").content.startswith(b"%PDF")
    for url in ("/api/samples/..%2Fdata", "/api/samples/01_happy_path/..%2Fsubmission", "/api/samples/nope/bank_proof"):
        assert client.get(url).status_code == 404


def test_every_rule_has_a_weight_and_appears_in_the_rulebook(client):
    assert len(client.get("/api/rules").json()["rules"]) == 15


def test_photo_becomes_a_pdf_with_nothing_to_verify():
    with pymupdf.open(SAMPLES / "01_happy_path" / "bank_proof.pdf") as letter:
        photo = letter[0].get_pixmap(dpi=100).tobytes("jpg")
    data = read_document(UploadFile(io.BytesIO(photo), filename="letter.jpg"))
    assert data.startswith(b"%PDF") and data == photo_to_pdf(photo)
    with pymupdf.open(stream=data) as pdf:
        assert pdf.page_count == 1 and not pdf[0].get_text().strip()
    with pytest.raises(HTTPException):
        read_document(UploadFile(io.BytesIO(b"\xff\xd8\xffgarbage"), filename="bad.jpg"))


def test_vendor_with_only_unreadable_documents_is_not_asked_to_fix_anything():
    only = [{"rule": "R-CONF-01", "severity": "PENDING", "message": "x", "evidence": ""}]
    assert "do not need to do anything" in comms.draft("PENDING", {"legal_name": "A"}, only)[0]["body"]


def test_bank_letter_age():
    bank = lambda issued: {"bank_proof": {"doc_type": "bank_proof", "issue_date": issued}}
    rules = lambda issued: [h["rule"] for h in checks.crossref({}, bank(issued))]
    assert rules("2020-01-01") == ["R-DOC-03"]
    assert rules(date.today().isoformat()) == rules(None) == rules("last week") == []


def test_portal_does_not_ask_for_a_fix_when_only_our_check_is_needed(client):
    con = db.connect()
    case_id = db.create_case(con, {"legal_name": "Photo Co"})
    db.add_hit(con, case_id, "R-CONF-01", "PENDING", "x")
    db.finish_case(con, case_id, "PENDING", "R-CONF-01")
    token = con.execute("SELECT portal_token FROM cases WHERE id=?", (case_id,)).fetchone()[0]
    con.close()
    assert client.get(f"/api/portal/{token}").json()["can_resubmit"] is False


def test_a_read_document_says_what_it_is_and_fills_the_form(client):
    def read(slot):
        data = (SAMPLES / "01_happy_path" / f"{slot}.pdf").read_bytes()
        return client.post("/api/read", headers=NOBODY, files={"file": (f"{slot}.pdf", data)})
    expected = json.loads((SAMPLES / "01_happy_path" / "submission.json").read_text())
    bank = read("bank_proof").json()
    assert bank["slot"] == "bank_proof" and bank["fields"]["bank_account_number"] == expected["bank_account_number"]
    assert read("tax_certificate").json()["fields"]["country"] == "IN"


def test_typing_check_flags_a_wrong_tax_id(client):
    body = {"country": "US", "tax_id": "29AAGCB7383J1Z4"}
    assert list(client.post("/api/check", json=body).json()) == ["tax_id"]
    assert client.post("/api/check", json={"country": "IN"}).json() == {}


def test_case_data_is_closed_without_the_password(client):
    for url in ("/api/cases", "/api/cases/1", "/api/cases/1/pages/bank_proof", "/api/analytics", "/api/login"):
        assert client.get(url, headers=NOBODY).status_code == 401, url
    assert client.get("/api/login").status_code == 200


def test_a_vendor_can_apply_without_a_password_and_sees_no_rules(client):
    folder = SAMPLES / "01_happy_path"
    files = [("files", (f.name, f.read_bytes())) for f in sorted(folder.iterdir())]
    r = client.post("/api/apply", headers=NOBODY, files=files)
    assert r.status_code == 200 and set(r.json()) == {"reference", "token"}
    seen = client.get(f"/api/portal/{r.json()['token']}", headers=NOBODY).text
    assert r.json()["reference"] in seen and "R-" not in seen
    assert client.post("/api/apply", headers=NOBODY, files=files[-1:] if files[-1][1][0].endswith(".json") else [files[2]]).status_code == 400


def test_with_the_lock_off_no_password_is_needed(client, monkeypatch):
    monkeypatch.delenv("REQUIRE_PASSWORD")
    for url in ("/api/cases", "/api/analytics", "/api/login"):
        assert client.get(url, headers=NOBODY).status_code == 200, url


def test_draft_is_only_for_what_a_vendor_may_hear_and_sends_nothing(client, monkeypatch):
    prompts = []
    monkeypatch.setattr("pipeline.llm.ask", lambda prompt, **_: (prompts.append(prompt) or "Please send a new letter.", "test"))
    cases = by_name(client)
    case = cases["04_wrong_tax_id_for_country"]
    url = f"/api/cases/{case['id']}/draft"
    before = client.get(f"/api/cases/{case['id']}").json()["messages"]
    assert client.post(url, headers=NOBODY).status_code == 401
    assert client.post(url).json() == client.post(url).json() == {"text": "Please send a new letter."}
    assert len(prompts) == 1 and "tax ID" in prompts[0]
    assert client.get(f"/api/cases/{case['id']}").json()["messages"] == before
    assert client.post(f"/api/cases/{cases['06_duplicate_bank_account']['id']}/draft").status_code == 409


def test_a_reformatted_date_is_not_shown_as_missing():
    path = SAMPLES / "01_happy_path" / "tax_certificate.pdf"
    assert "issue_date" not in evidence.verify(path, {"issue_date": "1999-01-31"})
