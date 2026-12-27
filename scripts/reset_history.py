"""Clear run history (cases, stages, hits, outbox) but KEEP the extraction cache and vendors on file.
Usage: python scripts/reset_history.py [path-to-db]"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # so `import db` works from scripts/
import db

con = db.connect(sys.argv[1] if len(sys.argv) > 1 else db.DB_PATH)
for table in ("cases", "stage_events", "rule_hits", "outbox", "reviews"):
    con.execute(f"DELETE FROM {table}")
con.commit()
print("History cleared. Cached documents kept:", con.execute("SELECT COUNT(*) FROM extraction_cache").fetchone()[0])
