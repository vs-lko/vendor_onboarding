from pipeline.rules import PENDING, REJECTED


def decide(hits):
    """Precedence: any REJECTED rule -> REJECTED, else any PENDING rule -> PENDING, else APPROVED (INFO never blocks)."""
    severities = {h["severity"] for h in hits}
    return REJECTED if REJECTED in severities else PENDING if PENDING in severities else "APPROVED"
