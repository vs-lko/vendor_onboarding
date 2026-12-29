"""Stage 7: build the outgoing messages from the rule hits. Template-based on purpose: the content is fully
determined by the hits, so no LLM call, no rate limit and nothing invented."""
from pipeline.rules import PENDING

ASK = {
    "R-FORM-01": "Please complete the missing field on the onboarding form.",
    "R-DOC-01": "Please upload the missing document.",
    "R-DOC-02": "Please upload the correct document (for bank proof: a bank letter or cancelled cheque).",
    "R-DOC-03": "Please send a bank letter issued within the last 6 months.",
    "R-TAX-01": "Please provide the tax registration number issued in your country of registration.",
    "R-TAX-02": "Please confirm the correct tax ID and send a certificate that matches it.",
    "R-BANK-01": "Please re-check your bank details and send a bank letter that matches them.",
    "R-BANK-02": "Please confirm the exact legal name on the bank account, or send a bank letter explaining the difference.",
    "R-CONF-01": "If you have a digital copy of this document, please send it.",
    "R-ADDR-01": "Please confirm your registered address and send a certificate that shows it.",
    "R-GEO-01": "Please confirm your country of registration and that your bank account is held in that country.",
}


def draft(status, form, hits):
    """Return a list of messages: {to, subject, body, kind}."""
    name, to = form.get("legal_name", "vendor"), form.get("contact_email", "")
    if status == "APPROVED":
        return [dict(to=to, kind="vendor", subject="Vendor onboarding approved",
                     body=f"Dear {name},\n\nYour onboarding is complete and you have been approved as a vendor.\n\nAccounts Payable")]
    if status == "PENDING" and {h["rule"] for h in hits if h["severity"] == PENDING} == {"R-CONF-01"}:
        # nothing is wrong with the vendor's details: a person just has to read a photo or scan
        return [dict(to=to, kind="vendor", subject="We are checking your documents",
                     body=f"Dear {name},\n\nWe received your documents and our team is checking them by hand. "
                          "You do not need to do anything now.\n\nAccounts Payable")]
    if status == "PENDING":
        todo = "\n".join(f"- {h['message']}. {ASK[h['rule']]}" for h in hits if h["severity"] == PENDING)
        return [dict(to=to, kind="vendor", subject="Action needed to complete your vendor onboarding",
                     body=f"Dear {name},\n\nWe could not complete your onboarding yet. Please help with the following:\n\n"
                          f"{todo}\n\nReply with the corrected details or documents and we will re-check right away.\n\nAccounts Payable")]
    # REJECTED: never tell the vendor which fraud/risk check fired; route the detail to a human instead.
    why = "\n".join(f"- {h['rule']}: {h['message']} ({h['evidence']})" for h in hits if h["severity"] != "INFO")
    return [dict(to=to, kind="vendor", subject="Your vendor onboarding request",
                 body=f"Dear {name},\n\nThank you for your interest. We are unable to proceed with your onboarding at this time.\n\nAccounts Payable"),
            dict(to="risk-review@buyer.example", kind="escalation", subject=f"Vendor rejected, review needed: {name}",
                 body=f"Vendor '{name}' was rejected automatically. Reasons:\n\n{why}")]
