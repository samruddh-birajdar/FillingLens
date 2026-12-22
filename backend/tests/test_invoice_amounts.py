import pytest

from app.invoice_extractor import extract_invoice_data, parse_amount
from app.invoice_rules import InvoiceStatus, evaluate_invoice


def process(monkeypatch, amounts: str, items: str = "") -> tuple[dict, dict]:
    text = f"Vendor Name: Bharat Logistics\nSupplier GSTIN: 22AAAAA0000A1Z5\n{amounts}\n{items}"

    class FakePage:
        def extract_text(self): return text

    class FakeReader:
        def __init__(self, *args): self.pages = [FakePage()]

    monkeypatch.setattr("app.invoice_extractor.PdfReader", FakeReader)
    data = extract_invoice_data(b"")
    return data, evaluate_invoice(data)


@pytest.mark.parametrize("raw, expected", [
    ("53100.00", 53100.0), ("53,100.00", 53100.0), ("1,53,100.50", 153100.5),
    ("153,100", 153100.0), ("₹53,100.00", 53100.0), ("₹ 53100", 53100.0),
    ("Rs. 53,100/-", 53100.0), ("INR 53,100.00", 53100.0), ("53,100.00 only", 53100.0),
    ("0.00", 0.0),
])
def test_reads_common_amount_formats(raw, expected):
    assert parse_amount(raw) == expected


@pytest.mark.parametrize("raw", ["", "N/A", "-500.00", "53.100,00", "53 100.00", "53,10", "1.2.3", "53,100,00"])
def test_unclear_amounts_are_not_guessed(raw):
    assert parse_amount(raw) is None


@pytest.mark.parametrize("prefix", ["", "₹", "Rs. "])
def test_over_limit_invoice_with_commas_needs_review(monkeypatch, prefix):
    # Used to be read as 45 + 8 = 53 and marked READY.
    data, result = process(
        monkeypatch,
        f"Subtotal: {prefix}45,000.00\nGST Amount: {prefix}8,100.00\nTotal Amount: {prefix}53,100.00",
        "1. Freight - Qty: 1 - Unit Price: 45,000.00",
    )
    assert data["total"] == 53100.0
    assert data["line_items"][0]["unit_price"] == 45000.0
    assert result["status"] == InvoiceStatus.NEEDS_REVIEW
    assert "exceeds the ₹50000.00 threshold" in result["reasons"][0]


def test_valid_invoice_with_commas_is_ready(monkeypatch):
    _, result = process(monkeypatch, "Subtotal: 11,000.00\nGST Amount: 1,980.00\nTotal Amount: 12,980.00")
    assert result["status"] == InvoiceStatus.READY


def test_amount_on_the_next_line(monkeypatch):
    data, _ = process(monkeypatch, "Subtotal:\n11,000.00\nGST Amount:\n1,980.00\nTotal Amount:\n12,980.00")
    assert (data["subtotal"], data["gst_amount"], data["total"]) == (11000.0, 1980.0, 12980.0)


def test_missing_amounts_need_review(monkeypatch):
    # Used to be 0 + 0 = 0 and marked READY.
    _, result = process(monkeypatch, "No amounts here")
    assert result["status"] == InvoiceStatus.NEEDS_REVIEW
    assert "Subtotal, GST, Total" in result["reasons"][0]


def test_line_item_number_is_not_read_as_the_total(monkeypatch):
    data, result = process(
        monkeypatch, "Subtotal: 100.00\nGST Amount: 18.00\nTotal Amount:", "1. Freight - Qty: 1 - Unit Price: 100.00"
    )
    assert data["total"] is None
    assert result["status"] == InvoiceStatus.NEEDS_REVIEW


@pytest.mark.parametrize("subtotal, gst, total", [(0, 0, 0), (-100, 0, -100), (200, -100, 100)])
def test_zero_or_negative_amounts_need_review(subtotal, gst, total):
    result = evaluate_invoice({
        "vendor_name": "Bharat Logistics", "gst_number": "22AAAAA0000A1Z5",
        "subtotal": subtotal, "gst_amount": gst, "total": total,
    })
    assert result["status"] == InvoiceStatus.NEEDS_REVIEW
