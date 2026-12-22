import re
from pypdf import PdfReader
import io

# Plain digits ("53100.00") or comma-grouped digits, Indian or Western
# ("1,53,100.00", "153,100.00"). Anything else is treated as unreadable.
_NUMBER = r"(?:\d{1,3}(?:,\d{2,3})*,\d{3}|\d+)(?:\.\d+)?"
_CURRENCY = r"(?:₹|Rs\.?|INR)?[ \t]*"
# The lookahead refuses to stop partway through a number, so "53.100,00" or
# "53 100.00" is unreadable rather than being cut down to 53.
_AMOUNT = re.compile(rf"[ \t]*{_CURRENCY}({_NUMBER})(?![\d.,]*\d)(?![ \t]+\d)", re.IGNORECASE)


def parse_amount(value: str) -> float | None:
    """Reads the amount at the start of a string. Returns None if it is unclear."""
    match = _AMOUNT.match(value)
    return float(match.group(1).replace(",", "")) if match else None


def find_amount(label: str, text: str) -> float | None:
    """Finds the amount after a label, on the same line or alone on the next one."""
    match = re.search(rf"{re.escape(label)}[ \t]*([^\n]*)(?:\n([^\n]*))?", text)
    if not match:
        return None
    same_line, next_line = match.group(1).strip(), (match.group(2) or "").strip()
    if same_line:
        return parse_amount(same_line)
    # Only accept the next line if it holds nothing but the amount.
    amount = _AMOUNT.match(next_line)
    if amount and next_line[amount.end():].strip() in ("", "/-"):
        return parse_amount(next_line)
    return None


def extract_invoice_data(file_bytes: bytes) -> dict:
    """
    Reads a PDF invoice and extracts key fields using Regex.
    An amount that is missing or unclear is returned as None, never as 0,
    so the rules can send the invoice to a person.
    """
    # 1. Read the PDF text
    reader = PdfReader(io.BytesIO(file_bytes))
    text = ""
    for page in reader.pages:
        text += page.extract_text() + "\n"

    # 2. Define the Regex patterns
    # re.IGNORECASE makes it case-insensitive (matches "Vendor" or "vendor")
    vendor_pattern = r"Vendor Name:\s*([^\n]+)"
    gst_pattern = r"Supplier GSTIN:\s*([A-Z0-9]{15})"
    
    # Line item pattern: matches "1. Paint Base - Qty: 10 - Unit Price: 1000.00"
    line_item_pattern = r"\d+\.\s*(.+?)\s*-\s*Qty:\s*(\d+)\s*-\s*Unit Price:\s*([^\n]+)"

    # 3. Extract the data (with fallbacks if not found)
    vendor = re.search(vendor_pattern, text)
    gst = re.search(gst_pattern, text)
    subtotal = find_amount("Subtotal:", text)
    gst_amount = find_amount("GST Amount:", text)
    total = find_amount("Total Amount:", text)
    line_items_raw = re.findall(line_item_pattern, text)

    # 4. Build the line items list
    line_items = []
    for item in line_items_raw:
        unit_price = parse_amount(item[2])
        if unit_price is None:
            continue
        line_items.append({
            "description": item[0].strip(),
            "quantity": int(item[1]),
            "unit_price": unit_price
        })

    # 5. Return the structured dictionary
    return {
        "vendor_name": vendor.group(1).strip() if vendor else "Unknown",
        "gst_number": gst.group(1).strip() if gst else "",
        "subtotal": subtotal,
        "gst_amount": gst_amount,
        "total": total,
        "line_items": line_items
    }
