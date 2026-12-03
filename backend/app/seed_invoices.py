import requests
from fpdf import FPDF

API_URL = "https://fillinglens.onrender.com"

def create_and_upload(filename, vendor, gst, subtotal, gst_amt, total):
    # Generate the PDF
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    pdf.cell(200, 10, text="INVOICE", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text=f"Vendor Name: {vendor}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text=f"Supplier GSTIN: {gst}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text="1. Paint Supplies - Qty: 1 - Unit Price: 1000.00", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text=f"Subtotal: {subtotal}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text=f"GST Amount: {gst_amt}", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(200, 10, text=f"Total Amount: {total}", new_x="LMARGIN", new_y="NEXT")
    
    pdf_bytes = pdf.output()
    
    # Upload to backend
    files = {'file': (filename, pdf_bytes, 'application/pdf')}
    print(f"Uploading {vendor} for ₹{total}...")
    res = requests.post(f"{API_URL}/invoices/upload", files=files)
    
    if res.status_code == 200:
        print(f"✅ Success: {res.json()['status']}")
    else:
        print(f"❌ Failed: {res.text}")

# 1. Ready (Normal)
create_and_upload("1.pdf", "Titanium Dioxide Ltd", "22AAAAA0000A1Z5", "11000.00", "1980.00", "12980.00")

# 2. Needs Review (Over 50k)
create_and_upload("2.pdf", "Bharat Logistics", "22AAAAA0000A1Z5", "45000.00", "8100.00", "53100.00")

# 3. Ready (Small)
create_and_upload("3.pdf", "Resin Masters Inc", "22AAAAA0000A1Z5", "7200.00", "1300.00", "8500.00")

# 4. Rejected (Bad GST)
create_and_upload("4.pdf", "Packaging Solutions", "12345", "20000.00", "4000.00", "24000.00")

# 5. Needs Review (High value)
create_and_upload("5.pdf", "Titanium Dioxide Ltd", "22AAAAA0000A1Z5", "105000.00", "20000.00", "125000.00")

# 6. Ready (Normal)
create_and_upload("6.pdf", "Bharat Logistics", "22AAAAA0000A1Z5", "14000.00", "2400.00", "16400.00")

print("All done!")