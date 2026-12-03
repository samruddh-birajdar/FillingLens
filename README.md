```markdown
# FilingLens

<p align="center">
  <img src="docs/fillinglens-architecture.svg" alt="FillingLens architecture" width="100%">
</p>

**Intelligent Invoice & Document Processing for FinTech**

FilingLens is a hybrid, fail-closed financial pipeline that extracts data from invoices, enforces deterministic business rules, and escalates anomalies to a human-in-the-loop review dashboard. It also features a multi-turn RAG document chat with native voice interaction.

---

## 🎯 The Core Problem

Standard AI invoice extraction is dangerous. If an LLM hallucinates a total or misreads a GST number, the accounting system is corrupted.

FilingLens solves this by splitting the pipeline:

1.  **The AI Layer (Extraction):** Azure Document Intelligence and Gemini/Groq extract the raw data (vendor, totals, dates).
2.  **The Deterministic Layer (Validation):** A hardcoded policy engine checks the math, enforces spending limits, and validates GST numbers. 
3.  **The Human Layer (Review):** If the AI extraction fails the deterministic check, the invoice is escalated to a React dashboard for manual review. It does not auto-approve.

---

## ✨ Key Features

### 🧠 Hybrid AI Extraction
-   Uses **Azure Document Intelligence** to accurately OCR and extract vendor details, dates, and totals from complex PDF invoices.
-   Uses **Gemini / Groq** for semantic understanding and Q&A.

### 🛡️ Fail-Closed Deterministic Policy Engine
-   **Math Validation:** Cross-checks `Subtotal + GST == Total`. If they don't match, the invoice is rejected.
-   **Threshold Enforcement:** Hardcoded spending limits (e.g., `₹50,000`). Any invoice above the limit requires manual manager approval.
-   **Grounding Validator:** The extracted total is checked against the source document text. If the AI hallucinated a number, the validator catches it.

### 📊 Human-in-the-Loop Dashboard
-   A premium React dashboard that shows the health of the accounts payable queue.
-   **Requires Attention Queue:** Prioritizes invoices that broke a rule.
-   **Three-Pane Review Workspace:** Queue (left), PDF Viewer (center), Inspector (right). The reviewer sees exactly *why* the invoice was flagged.

### 💬 Voice-Enabled Document Chat (RAG)
-   **PostgreSQL + pgvector:** Document chunks are embedded and stored in Postgres.
-   **Multi-turn Q&A:** Ask questions about the document. The AI answers with cited source chunks.
-   **Speech-to-Text & Text-to-Speech:** Ask questions with your voice and listen to the AI's answer.

---

## 🏗️ System Architecture

```mermaid
graph TD
    A[User Uploads PDF] -->|React + Vite| B[FastAPI Backend]
    B -->|Azure Doc Intelligence| C[Extract Text & Tables]
    C -->|Gemini / Groq| D[Extract Entities]
    D --> E{Deterministic Policy Engine}
    E -->|Math Fails| F[Reject]
    E -->|Threshold Exceeded| G[Needs Review]
    E -->|All Checks Pass| H[Ready]
    F --> I[Human-in-the-Loop Dashboard]
    G --> I
    H --> I
    I -->|Approve/Reject| J[Update PostgreSQL]
    J --> K[React UI Updates]
```

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 18, Vite, TypeScript, Tailwind CSS, Lucide Icons |
| **Backend** | FastAPI (Python 3.10+), Pydantic |
| **Database** | PostgreSQL with `pgvector` extension |
| **AI / Extraction** | Azure Document Intelligence, Gemini, Groq |
| **Voice AI** | Web Speech API (STT), SpeechSynthesis (TTS) |
| **Infrastructure** | Docker, Azure Cloud |
| **Auth** | Supabase Auth |

---

## 📂 Project Structure

```
filing-lens/
├── src/                      # React Frontend
│   ├── components/           # UI (Dashboard, Chat, InvoiceDetail, UploadModal)
│   ├── hooks/                # useVoice, useInvoiceDesk
│   ├── lib/                  # invoice.ts, findings.ts, supabase.ts
│   ├── App.tsx               # Routing & Auth
│   └── main.tsx              # Entry point
├── backend/                  # FastAPI Backend
│   ├── main.py               # FastAPI entry point
│   ├── routes/               # API endpoints (upload, chat, invoices)
│   ├── services/             # Azure extraction, policy engine, RAG
│   ├── models/               # Pydantic schemas
│   └── requirements.txt
├── docker-compose.yml
├── README.md
└── package.json
```

---

## 🧠 The Grounding Validator (The Secret Sauce)

The most critical part of FilingLens is the **grounding validator**.

When Azure Document Intelligence extracts the `total`, the AI might accidentally pick up a different number (e.g., the `subtotal` or the `tax`).

The validator:
1.  Takes the extracted `total`.
2.  Searches the raw PDF text for that exact string.
3.  If the number appears in the correct context (near the word "Total"), it passes.
4.  If the number cannot be found in the source text, it fails closed and escalates to a human.

This prevents **AI hallucinations** from entering the financial system.

---

## 🚀 Getting Started

### Prerequisites
-   Node.js 18+
-   Python 3.10+
-   PostgreSQL 15+ (with `pgvector` installed)
-   Azure Document Intelligence API Key
-   Gemini / Groq API Key

### 1. Clone the Repository
```bash
git clone https://github.com/your-username/filing-lens.git
cd filing-lens
```

### 2. Backend Setup
```bash
cd backend
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create a `.env` file in `backend/`:
```env
DATABASE_URL=postgresql://user:password@localhost:5432/filinglens
AZURE_DOC_INTELLIGENCE_KEY=your_azure_key
AZURE_DOC_INTELLIGENCE_ENDPOINT=your_azure_endpoint
GEMINI_API_KEY=your_gemini_key
GROQ_API_KEY=your_groq_key
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
```

Start the backend:
```bash
uvicorn main:app --reload --port 8000
```

### 3. Frontend Setup
```bash
cd ../  # Go back to the root
npm install
```

Create a `.env` file in the root:
```env
VITE_API_URL=http://127.0.0.1:8000
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the frontend:
```bash
npm run dev
```

### 4. Run with Docker (Optional)
```bash
docker-compose up --build
```

1.  **Overview Dashboard:** The KPI strip, Financial Activity chart, and Requires Attention queue.
2.  **Review Workspace:** The three-pane layout (Queue, PDF Viewer, Inspector).
3.  **Document Chat:** The RAG chat with sources cited.
4.  **Voice Mode:** The mic button active and the composer in "Listening..." state.

---

## 📈 Roadmap

-   [x] Azure Document Intelligence Integration
-   [x] Deterministic Policy Engine
-   [x] Grounding Validator
-   [x] Human-in-the-Loop React Dashboard
-   [x] RAG Document Chat with pgvector
-   [x] Voice STT & TTS
-   [x] Docker Containerization
-   [ ] Batch Ingest (Bulk Upload)
-   [ ] Export to Tally / QuickBooks
-   [ ] Custom Rule Builder (No-code policy engine)

---

Built for Finance Teams who demand zero hallucinations.
```
