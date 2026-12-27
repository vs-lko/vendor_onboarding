"""SQLite persistence: cases, stage audit log, rule hits, outbox, vendors on file, extraction cache."""
import json
import os
import secrets
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("DB_PATH") or ROOT / "onboarding.db")
UPLOADS = Path(os.environ.get("UPLOADS_DIR") or ROOT / "uploads")

SCHEMA = """
CREATE TABLE IF NOT EXISTS vendors (
  id INTEGER PRIMARY KEY, legal_name TEXT, tax_id TEXT, bank_account TEXT, country TEXT);
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY, created_at TEXT, parent_case_id INTEGER, status TEXT,
  vendor_name TEXT, country TEXT, summary TEXT, submission_json TEXT,
  score INTEGER DEFAULT 0, portal_token TEXT, is_demo INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY, case_id INTEGER, action TEXT, reviewer TEXT, reason TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS stage_events (
  id INTEGER PRIMARY KEY, case_id INTEGER, stage TEXT, started_at TEXT, ended_at TEXT,
  status TEXT, output_json TEXT);
CREATE TABLE IF NOT EXISTS rule_hits (
  id INTEGER PRIMARY KEY, case_id INTEGER, rule_id TEXT, severity TEXT, message TEXT, evidence TEXT);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY, case_id INTEGER, to_addr TEXT, subject TEXT, body TEXT, kind TEXT);
CREATE TABLE IF NOT EXISTS extraction_cache (
  file_hash TEXT PRIMARY KEY, result_json TEXT, provider TEXT, created_at TEXT);
"""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def connect(path=DB_PATH) -> sqlite3.Connection:
    # check_same_thread off: a streamed response resumes on different threadpool threads, one connection per request
    con = sqlite3.connect(path, check_same_thread=False, timeout=15)
    con.row_factory = sqlite3.Row
    con.executescript(SCHEMA)
    have = {r["name"] for r in con.execute("PRAGMA table_info(cases)")}
    for col in ("score INTEGER DEFAULT 0", "portal_token TEXT", "is_demo INTEGER DEFAULT 0"):
        if col.split()[0] not in have:  # databases created by v1
            con.execute(f"ALTER TABLE cases ADD COLUMN {col}")
    return con


def seed_vendors(con, path=ROOT / "data" / "vendors_existing.json") -> None:
    """Load the vendors already on file (used by the duplicate check). Idempotent."""
    if con.execute("SELECT COUNT(*) FROM vendors").fetchone()[0] or not Path(path).exists():
        return
    for v in json.loads(Path(path).read_text(encoding="utf-8")):
        con.execute("INSERT INTO vendors (legal_name, tax_id, bank_account, country) VALUES (?,?,?,?)",
                    (v["legal_name"], v["tax_id"], v["bank_account"], v["country"]))
    con.commit()


def create_case(con, submission: dict, parent_case_id=None) -> int:
    cur = con.execute(
        "INSERT INTO cases (created_at, parent_case_id, status, vendor_name, country, submission_json, portal_token) "
        "VALUES (?,?,?,?,?,?,?)",
        (now(), parent_case_id, "RUNNING", submission.get("legal_name"), submission.get("country"),
         json.dumps(submission), secrets.token_urlsafe(24)))
    con.commit()
    return cur.lastrowid


def log_stage(con, case_id, stage, started_at, status, output) -> None:
    con.execute("INSERT INTO stage_events (case_id, stage, started_at, ended_at, status, output_json) "
                "VALUES (?,?,?,?,?,?)", (case_id, stage, started_at, now(), status, json.dumps(output, default=str)))
    con.commit()


def add_hit(con, case_id, rule_id, severity, message, evidence="") -> None:
    con.execute("INSERT INTO rule_hits (case_id, rule_id, severity, message, evidence) VALUES (?,?,?,?,?)",
                (case_id, rule_id, severity, message, evidence))
    con.commit()


def save_outbox(con, case_id, to_addr, subject, body, kind) -> None:
    con.execute("INSERT INTO outbox (case_id, to_addr, subject, body, kind) VALUES (?,?,?,?,?)",
                (case_id, to_addr, subject, body, kind))
    con.commit()


def finish_case(con, case_id, status, summary, score=0) -> None:
    con.execute("UPDATE cases SET status=?, summary=?, score=? WHERE id=?", (status, summary, score, case_id))
    con.commit()


def add_vendor(con, form) -> None:
    """Put an approved vendor on file, so later submissions are compared against it."""
    row = tuple(str(form.get(k) or "") for k in ("legal_name", "tax_id", "bank_account_number", "country"))
    if not con.execute("SELECT 1 FROM vendors WHERE legal_name=? AND tax_id=? AND bank_account=? AND country=?", row).fetchone():
        con.execute("INSERT INTO vendors (legal_name, tax_id, bank_account, country) VALUES (?,?,?,?)", row)
        con.commit()


def cache_get(con, file_hash):
    row = con.execute("SELECT result_json FROM extraction_cache WHERE file_hash=?", (file_hash,)).fetchone()
    return json.loads(row["result_json"]) if row else None


def cache_put(con, file_hash, result, provider) -> None:
    con.execute("INSERT OR REPLACE INTO extraction_cache VALUES (?,?,?,?)",
                (file_hash, json.dumps(result), provider, now()))
    con.commit()
