"""Runs one submission through the 7 stages, persisting every stage, and yields events for the live view."""
import json
import shutil
from pathlib import Path

import db
from pipeline import checks, comms, evidence
from pipeline.decide import decide
from pipeline.extract import extract_document
from pipeline.rules import WEIGHTS


def run_case(con, folder, parent_case_id=None):
    """Generator of events: {case_id} first, then {stage, state: running|done|error, output}, then {final, status}.
    parent_case_id links a resubmission to the earlier PENDING case."""
    folder = Path(folder)
    form = json.loads((folder / "submission.json").read_text(encoding="utf-8"))
    case_id = db.create_case(con, form, parent_case_id)
    # keep a private copy per case: the evidence view renders these later
    store = db.UPLOADS / str(case_id)
    shutil.rmtree(store, ignore_errors=True)
    store.mkdir(parents=True)
    for name in form["documents"].values():
        if src := checks.doc_path(folder, name):
            shutil.copy(src, store / name)
    folder = store
    yield {"case_id": case_id}
    hits, ex, proof, result = [], {}, {}, {}

    def intake():
        hits.extend(checks.intake(form, folder))
        return {"hits": hits[:]}

    def extraction():
        providers = {}
        for slot, f in form.get("documents", {}).items():
            if path := checks.doc_path(folder, f):
                ex[slot], providers[slot] = extract_document(con, path)
                proof[slot] = evidence.verify(path, ex[slot])
        return {"extracted": ex, "read_by": providers, "evidence": proof}

    def validation():
        new = checks.validate(form, ex) + checks.confidence(proof)
        hits.extend(new)
        return {"hits": new}

    def crossref():
        new = checks.crossref(form, ex)
        hits.extend(new)
        return {"hits": new}

    def risk():
        new = checks.risk(con, form)
        hits.extend(new)
        return {"hits": new}

    def decision():
        result["status"] = decide(hits)
        for h in hits:
            db.add_hit(con, case_id, h["rule"], h["severity"], h["message"], h["evidence"])
        summary = ", ".join(sorted({h["rule"] for h in hits if h["severity"] != "INFO"})) or "All checks passed"
        score = min(100, sum(WEIGHTS[r] for r in {h["rule"] for h in hits}))
        db.finish_case(con, case_id, result["status"], summary, score)
        if result["status"] == "APPROVED":
            db.add_vendor(con, form)
        return {"status": result["status"], "rules": summary, "risk_score": score}

    def communication():
        msgs = comms.draft(result["status"], form, hits)
        for m in msgs:
            db.save_outbox(con, case_id, m["to"], m["subject"], m["body"], m["kind"])
        return {"messages": [f"{m['kind']}: {m['subject']}" for m in msgs]}

    steps = [("Intake", intake), ("Document extraction", extraction), ("Field validation", validation),
             ("Cross-reference", crossref), ("Risk checks", risk), ("Decision", decision),
             ("Communication", communication)]
    yield {"stages_total": len(steps)}  # lets the UI show "Stage N of M"
    for name, fn in steps:
        yield {"stage": name, "state": "running"}
        started = db.now()
        try:
            out = fn()
        except Exception as e:  # e.g. every free LLM provider down: show it, never crash the demo
            db.log_stage(con, case_id, name, started, "error", {"error": str(e)})
            db.finish_case(con, case_id, "ERROR", f"{name} failed: {str(e)[:200]}")
            yield {"stage": name, "state": "error", "output": {"error": str(e)}}
            yield {"final": True, "status": "ERROR"}
            return
        db.log_stage(con, case_id, name, started, "done", out)
        yield {"stage": name, "state": "done", "output": out}
    yield {"final": True, "status": result["status"]}
