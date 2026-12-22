from app.invoice_rules import MANUAL_APPROVED, MANUAL_REJECTED, record_decision

WARNING = "Amount ₹53100.0 exceeds the ₹50000.00 threshold. Manager approval required."


def test_approval_keeps_the_original_warning():
    assert record_decision([WARNING], MANUAL_APPROVED) == [MANUAL_APPROVED, WARNING]


def test_changing_the_decision_keeps_only_the_latest_one():
    rejected = record_decision([WARNING], MANUAL_REJECTED)
    assert record_decision(rejected, MANUAL_APPROVED) == [MANUAL_APPROVED, WARNING]


def test_invoice_without_reasons():
    assert record_decision(None, MANUAL_REJECTED) == [MANUAL_REJECTED]
