"""Fill an empty database with the sample scenarios (marked as demo data). Uses the shipped cache, so no API calls."""
import json

import db
from pipeline.runner import run_case

SAMPLES = db.ROOT / "samples"


def load_cache(con):
    for key, row in json.loads((db.ROOT / "data" / "extraction_cache.json").read_text(encoding="utf-8")).items():
        if db.cache_get(con, key) is None:
            db.cache_put(con, key, row["result"], row["provider"])


def seed(con):
    db.seed_vendors(con)
    load_cache(con)
    if con.execute("SELECT COUNT(*) FROM cases").fetchone()[0]:
        return
    ids = {}
    for folder in sorted(p for p in SAMPLES.iterdir() if p.is_dir()):
        parent = ids.get("05_wrong_document") if folder.name.startswith("05b") else None
        for event in run_case(con, folder, parent):
            if "case_id" in event:
                ids[folder.name] = event["case_id"]
                con.execute("UPDATE cases SET is_demo=1 WHERE id=?", (event["case_id"],))
                con.commit()
