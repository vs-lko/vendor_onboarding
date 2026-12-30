"""Every test runs on a throwaway database and uploads folder, never on onboarding.db."""
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp())
os.environ.update(DB_PATH=str(tmp / "test.db"), UPLOADS_DIR=str(tmp / "uploads"),
                  REVIEW_PASSWORD="test-password", REQUIRE_PASSWORD="1", SEED_DEMO="0")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
