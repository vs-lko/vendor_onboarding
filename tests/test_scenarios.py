"""Each sample scenario must produce exactly its expected status and rule IDs (INFO rules ignored)."""
import json
from pathlib import Path

import pytest

import db
from pipeline import checks
from pipeline.decide import decide
from pipeline.extract import extract_document
from seed import load_cache

ROOT = Path(__file__).resolve().parent.parent
EXPECTED = json.loads((ROOT / "samples" / "expected.json").read_text())


@pytest.fixture(scope="module")
def con():
    c = db.connect()
    db.seed_vendors(c)
    load_cache(c)
    return c


@pytest.mark.parametrize("name", EXPECTED)
def test_scenario(con, name):
    folder = ROOT / "samples" / name
    form = json.loads((folder / "submission.json").read_text())
    ex = {slot: extract_document(con, folder / f)[0] for slot, f in form["documents"].items() if (folder / f).exists()}
    hits = checks.intake(form, folder) + checks.validate(form, ex) + checks.crossref(form, ex) + checks.risk(con, form)
    rules = {h["rule"] for h in hits} - {"R-INFO-01"}
    assert rules == set(EXPECTED[name]["rules"]), [(h["rule"], h["evidence"]) for h in hits]
    assert decide(hits) == EXPECTED[name]["status"]
