"""HTTP API over the pipeline, plus the built web app. Run: uvicorn api:app --reload"""
import hmac
import json
import os
import tempfile
from collections import Counter, defaultdict
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path

import pymupdf
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import db
from pipeline import checks, comms, evidence
from pipeline.rules import REQUIRED_DOCS, REQUIRED_FIELDS, RULES
from pipeline.runner import run_case
from seed import SAMPLES, seed

load_dotenv(db.ROOT / ".env")
MAX_FILE = 5 * 1024 * 1024
MANUAL_REVIEW_MINUTES = 25  # assumption used for "hours saved"
ACTIONS = {"APPROVE": "APPROVED", "REJECT": "REJECTED", "REQUEST_INFO": "PENDING"}


@asynccontextmanager
async def lifespan(_):
    if os.environ.get("SEED_DEMO", "1") == "1":
        con = db.connect()
        seed(con)
        con.close()
    yield


app = FastAPI(title="Vendor Onboarding Desk", lifespan=lifespan)


def get_con():
    con = db.connect()
    db.seed_vendors(con)
    try:
        yield con
    finally:
        con.close()


def password_ok(x_review_password: str = Header("")):
    expected = os.environ.get("REVIEW_PASSWORD", "")
    return bool(expected) and hmac.compare_digest(x_review_password.encode(), expected.encode())


def require_password(ok: bool = Depends(password_ok)):
    if not ok:
        raise HTTPException(401, "Reviewer password missing or wrong")


def rows(con, sql, *args):
    return [dict(r) for r in con.execute(sql, args)]


def cases(con, where="", *args):
    """Cases with `status` = the latest human review if any, else the machine decision (kept as machine_status)."""
    out = rows(con, "SELECT c.*, (SELECT action FROM reviews r WHERE r.case_id=c.id ORDER BY r.id DESC LIMIT 1) "
                    f"AS review_action FROM cases c {where} ORDER BY c.id DESC", *args)
    for c in out:
        c["machine_status"] = c["status"]
        c["status"] = ACTIONS.get(c.pop("review_action"), c["status"])
        c["reviewed"] = c["status"] != c["machine_status"] or bool(
            con.execute("SELECT 1 FROM reviews WHERE case_id=?", (c["id"],)).fetchone())
        c.pop("submission_json"), c.pop("portal_token")
    return out


def one_case(con, case_id):
    found = cases(con, "WHERE c.id=?", case_id)
    if not found:
        raise HTTPException(404, "No such case")
    raw = con.execute("SELECT submission_json, portal_token FROM cases WHERE id=?", (case_id,)).fetchone()
    return found[0], json.loads(raw["submission_json"]), raw["portal_token"]


def case_file(case_id, form, slot):
    path = checks.doc_path(db.UPLOADS / str(case_id), form.get("documents", {}).get(slot))
    if not path:
        raise HTTPException(404, "No such document")
    return path


def comparison(form, extracted):
    """Form value next to what each document says."""
    pairs = [("legal_name", "tax_certificate", "legal_name"), ("legal_name", "company_registration", "legal_name"),
             ("tax_id", "tax_certificate", "tax_id"), ("bank_account_holder", "bank_proof", "account_holder"),
             ("legal_name", "bank_proof", "account_holder"),
             ("bank_account_number", "bank_proof", "account_number"), ("bank_code", "bank_proof", "bank_code"),
             ("registration_number", "company_registration", "registration_number")]
    out = []
    for form_key, slot, doc_key in pairs:
        value = checks.doc(extracted, slot).get(doc_key)
        if not value:
            continue
        typed = form.get(form_key, "")
        if "name" in form_key or "holder" in form_key:
            match = checks.similarity(typed, str(value)) >= 95
        else:
            match = checks._clean(typed) == checks._clean(str(value))
        out.append({"field": form_key, "slot": slot, "doc_key": doc_key, "form": typed, "document": value, "match": match})
    return out


def stage_outputs(con, case_id):
    stages = rows(con, "SELECT stage, status, started_at, ended_at, output_json FROM stage_events WHERE case_id=? ORDER BY id", case_id)
    for s in stages:
        s["output"] = json.loads(s.pop("output_json"))
    return stages


def extraction_of(stages):
    return next((s["output"] for s in stages if s["stage"] == "Document extraction"), {})


# ---------- submissions ----------

def clean_form(raw):
    try:
        data = json.loads(raw)
        docs = data.get("documents") or {}
        form = {k: str(data.get(k) or "")[:300] for k in REQUIRED_FIELDS}
        form["documents"] = {str(k): str(v) for k, v in docs.items() if k in REQUIRED_DOCS}
    except (ValueError, AttributeError):
        raise HTTPException(400, "submission.json is not a valid submission object")
    return form


def read_pdf(upload):
    data = upload.file.read(MAX_FILE + 1)
    if len(data) > MAX_FILE:
        raise HTTPException(413, f"{upload.filename}: larger than 5 MB")
    if not data.startswith(b"%PDF"):
        raise HTTPException(400, f"{upload.filename}: not a PDF")
    try:
        with pymupdf.open(stream=data) as pdf:
            if not 0 < pdf.page_count <= evidence.MAX_PAGES:
                raise HTTPException(400, f"{upload.filename}: must have 1-{evidence.MAX_PAGES} pages")
    except pymupdf.FileDataError:
        raise HTTPException(400, f"{upload.filename}: damaged PDF")
    return data


def run_events(form, files, parent=None):
    """Stage the submission in a temp folder and run it on a private connection."""
    con = db.connect()
    db.seed_vendors(con)
    try:
        with tempfile.TemporaryDirectory() as tmp:
            for name, data in files.items():
                (Path(tmp) / name).write_bytes(data)
            (Path(tmp) / "submission.json").write_text(json.dumps(form), encoding="utf-8")
            yield from run_case(con, tmp, parent)
    finally:
        con.close()


@app.get("/api/samples")
def samples():
    expected = json.loads((SAMPLES / "expected.json").read_text(encoding="utf-8"))
    return [{"name": k, "note": v["note"], "expected": v["status"]} for k, v in expected.items()]


@app.post("/api/runs")
def run(sample: str = Form(""), parent_case_id: int | None = Form(None), files: list[UploadFile] = File([]),
        authorised: bool = Depends(password_ok), con=Depends(get_con)):
    if parent_case_id is not None and not authorised:
        raise HTTPException(401, "Reviewer password needed to link a resubmission")
    if parent_case_id is not None and one_case(con, parent_case_id)[0]["status"] != "PENDING":
        raise HTTPException(400, "Only a PENDING case can be resubmitted")
    if files:
        if not authorised:
            raise HTTPException(401, "Reviewer password needed to upload files")
        if len(files) > 4:
            raise HTTPException(400, "Upload one .json and up to three PDFs")
        jsons = [f for f in files if f.filename.lower().endswith(".json")]
        if len(jsons) != 1:
            raise HTTPException(400, "Include exactly one submission .json")
        form = clean_form(jsons[0].file.read(64_000))
        blobs = {Path(f.filename).name: read_pdf(f) for f in files if f is not jsons[0]}
    else:
        folder = SAMPLES / sample
        if sample not in {s["name"] for s in samples()}:
            raise HTTPException(404, "Unknown sample")
        form = json.loads((folder / "submission.json").read_text(encoding="utf-8"))
        blobs = {p.name: p.read_bytes() for p in folder.glob("*.pdf")}
    lines = (json.dumps(e, default=str) + "\n" for e in run_events(form, blobs, parent_case_id))
    return StreamingResponse(lines, media_type="application/x-ndjson")


# ---------- cases, review, analytics ----------

@app.get("/api/cases")
def list_cases(con=Depends(get_con)):
    return cases(con)


@app.get("/api/cases/{case_id}")
def case_detail(case_id: int, authorised: bool = Depends(password_ok), con=Depends(get_con)):
    case, form, token = one_case(con, case_id)
    stages = stage_outputs(con, case_id)
    ex = extraction_of(stages)
    documents = []
    for slot in form.get("documents", {}):
        path = checks.doc_path(db.UPLOADS / str(case_id), form["documents"][slot])
        if path:
            with pymupdf.open(path) as pdf:
                documents.append({"slot": slot, "pages": min(pdf.page_count, evidence.MAX_PAGES)})
    return {
        "case": case, "form": form, "stages": stages, "documents": documents,
        "evidence": ex.get("evidence", {}), "read_by": ex.get("read_by", {}),
        "comparison": comparison(form, ex.get("extracted", {})),
        "hits": [{**h, "title": RULES.get(h["rule_id"], ("", h["rule_id"]))[1]} for h in
                 rows(con, "SELECT rule_id, severity, message, evidence FROM rule_hits WHERE case_id=?", case_id)],
        "messages": rows(con, "SELECT to_addr, subject, body, kind FROM outbox WHERE case_id=? ORDER BY id", case_id),
        "reviews": rows(con, "SELECT action, reviewer, reason, created_at FROM reviews WHERE case_id=? ORDER BY id", case_id),
        "children": [c["id"] for c in cases(con, "WHERE c.parent_case_id=?", case_id)],
        "portal_token": token if authorised else None,
    }


@app.get("/api/cases/{case_id}/pages/{slot}")
def page_image(case_id: int, slot: str, page: int = 0, con=Depends(get_con)):
    _, form, _ = one_case(con, case_id)
    path = case_file(case_id, form, slot)
    stages = stage_outputs(con, case_id)
    ex = extraction_of(stages)
    wrong = {c["doc_key"] for c in comparison(form, ex.get("extracted", {})) if c["slot"] == slot and not c["match"]}
    boxes = [(*b[1:], key not in wrong) for key, e in ex.get("evidence", {}).get(slot, {}).items()
             for b in e["boxes"] if b[0] == page]
    try:
        return Response(evidence.render(path, page, boxes), media_type="image/png")
    except IndexError:
        raise HTTPException(404, "No such page")


class Review(BaseModel):
    action: str
    reviewer: str = Field(min_length=2, max_length=60)
    reason: str = Field(min_length=5, max_length=1000)


@app.post("/api/cases/{case_id}/review", dependencies=[Depends(require_password)])
def review(case_id: int, body: Review, con=Depends(get_con)):
    case, form, _ = one_case(con, case_id)
    if body.action not in ACTIONS:
        raise HTTPException(400, "Unknown action")
    if case["status"] not in ("PENDING", "REJECTED"):
        raise HTTPException(409, f"A {case['status']} case cannot be reviewed")
    con.execute("INSERT INTO reviews (case_id, action, reviewer, reason, created_at) VALUES (?,?,?,?,?)",
                (case_id, body.action, body.reviewer.strip(), body.reason.strip(), db.now()))
    con.commit()
    if body.action == "REQUEST_INFO":  # the only action whose text goes to the vendor
        msg = dict(to=form.get("contact_email", ""), kind="vendor", subject="More information needed",
                   body=f"Dear {form.get('legal_name')},\n\n{body.reason.strip()}\n\nAccounts Payable")
    else:
        msg = comms.draft(ACTIONS[body.action], form, [])[0]
    db.save_outbox(con, case_id, msg["to"], msg["subject"], msg["body"], msg["kind"])
    if body.action == "APPROVE":
        db.add_vendor(con, form)
    return {"status": ACTIONS[body.action]}


@app.get("/api/analytics")
def analytics(con=Depends(get_con)):
    all_cases = cases(con)
    by_day = defaultdict(Counter)
    for c in all_cases:
        by_day[c["created_at"][:10]][c["status"]] += 1
    durations = defaultdict(list)
    for s in rows(con, "SELECT stage, started_at, ended_at FROM stage_events"):
        durations[s["stage"]].append(
            (datetime.fromisoformat(s["ended_at"]) - datetime.fromisoformat(s["started_at"])).total_seconds())
    reviewed = [c for c in all_cases if c["reviewed"]]
    auto = sum(c["machine_status"] == "APPROVED" for c in all_cases)
    return {
        "total": len(all_cases),
        "demo": sum(c["is_demo"] for c in all_cases),
        "statuses": Counter(c["status"] for c in all_cases),
        "by_day": [{"day": d, **n} for d, n in sorted(by_day.items())],
        "rules": [{**r, "title": RULES.get(r["rule"], ("", ""))[1]} for r in rows(
            con, "SELECT rule_id AS rule, COUNT(DISTINCT case_id) AS cases FROM rule_hits GROUP BY rule_id ORDER BY cases DESC")],
        "countries": [{"country": k or "?", "cases": v} for k, v in Counter(c["country"] for c in all_cases).most_common()],
        "stages": [{"stage": k, "seconds": round(sum(v) / len(v), 3)} for k, v in durations.items()],
        "reviewed": len(reviewed),
        "overridden": sum(c["status"] != c["machine_status"] for c in reviewed),
        "auto_approved": auto,
        "hours_saved": round(auto * MANUAL_REVIEW_MINUTES / 60, 1),
        "minutes_per_manual_review": MANUAL_REVIEW_MINUTES,
    }


# ---------- vendor portal ----------

def portal_case(con, token):
    row = con.execute("SELECT id FROM cases WHERE portal_token=?", (token,)).fetchone()
    if not row:
        raise HTTPException(404, "This link is not valid")
    return one_case(con, row["id"])


@app.get("/api/portal/{token}")
def portal(token: str, con=Depends(get_con)):
    """Only what the vendor may see: never rule ids, evidence or escalations."""
    case, form, _ = portal_case(con, token)
    msg = con.execute("SELECT body FROM outbox WHERE case_id=? AND kind='vendor' ORDER BY id DESC", (case["id"],)).fetchone()
    child = con.execute("SELECT portal_token FROM cases WHERE parent_case_id=?", (case["id"],)).fetchone()
    can_fix = case["status"] == "PENDING" and not child
    return {"vendor": case["vendor_name"], "status": case["status"], "message": msg["body"] if msg else "",
            "can_resubmit": can_fix, "next_token": child["portal_token"] if child else None,
            "form": {k: form.get(k, "") for k in REQUIRED_FIELDS} if can_fix else None,
            "documents": REQUIRED_DOCS if can_fix else []}


@app.post("/api/portal/{token}")
def portal_resubmit(token: str, fields: str = Form(...), tax_certificate: UploadFile | None = File(None),
                    bank_proof: UploadFile | None = File(None), company_registration: UploadFile | None = File(None),
                    con=Depends(get_con)):
    case, old, _ = portal_case(con, token)
    if not portal(token, con)["can_resubmit"]:
        raise HTTPException(409, "This submission can no longer be changed")
    form = clean_form(fields)
    files = {}
    for slot, upload in zip(REQUIRED_DOCS, (tax_certificate, bank_proof, company_registration)):
        previous = checks.doc_path(db.UPLOADS / str(case["id"]), old.get("documents", {}).get(slot))
        if upload:
            files[f"{slot}.pdf"] = read_pdf(upload)
        elif previous:
            files[f"{slot}.pdf"] = previous.read_bytes()
        if f"{slot}.pdf" in files:
            form["documents"][slot] = f"{slot}.pdf"
    events = list(run_events(form, files, case["id"]))  # not streamed: stage details are internal
    new_id = events[0]["case_id"]
    return {"token": con.execute("SELECT portal_token FROM cases WHERE id=?", (new_id,)).fetchone()[0]}


if (db.ROOT / "web" / "dist").exists():
    app.mount("/", StaticFiles(directory=db.ROOT / "web" / "dist", html=True), name="web")
