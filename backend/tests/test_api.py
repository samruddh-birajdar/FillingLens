"""Runs the real API against a local Postgres (the one GitHub Actions starts). The AI model is faked."""
import datetime
import io
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

if not any(h in os.getenv("DATABASE_URL", "") for h in ("@localhost", "@127.0.0.1")):
    pytest.skip("Needs a local test database", allow_module_level=True)

os.environ["GEMINI_API_KEY"] = os.getenv("GEMINI_API_KEY") or "test"
os.environ["GROQ_API_KEY"] = os.getenv("GROQ_API_KEY") or "test"

from fastapi import UploadFile
from sqlalchemy import inspect, text

from app import main
from app.database import Base, SessionLocal, engine
from app.embeddings import embed_texts
from app.invoice_router import list_invoices, upload_invoice
from app.models.chat_history import ChatHistory
from app.models.chunk import Chunk
from app.models.company import Company
from app.models.filing import Filing


@pytest.fixture(autouse=True)
def database():
    with engine.begin() as conn:
        conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield
    engine.dispose()


@pytest.fixture
def prompts(monkeypatch):
    seen = []

    def create(model, messages, temperature):
        prompt = messages[0]["content"]
        seen.append(prompt)
        reply = "REWRITTEN QUESTION" if "Standalone question:" in prompt else "PASSED" if "fact-checker" in prompt else "Sales were 10."
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=reply))])

    completions = SimpleNamespace(completions=SimpleNamespace(create=create))
    monkeypatch.setattr(main, "groq_client", SimpleNamespace(chat=completions))
    return seen


def add_document() -> int:
    with SessionLocal() as db:
        company = db.query(Company).first() or Company(ticker="T", name="Test")
        db.add(company)
        db.flush()
        filing = Filing(company_id=company.id, filing_type="Upload", filing_date=datetime.date.today(), source_url="a.pdf")
        db.add(filing)
        db.flush()
        db.add(Chunk(filing_id=filing.id, content="Sales were 10.", embedding=embed_texts(["Sales were 10."])[0]))
        db.commit()
        return filing.id


def ask(filing_id, conversation_id, query):
    return main.chat(main.ChatRequest(query=query, filing_id=filing_id, conversation_id=conversation_id))


def test_follow_up_uses_only_its_own_conversation(prompts):
    first, second = add_document(), add_document()
    assert ask(first, "a", "SECRET QUESTION")["answer"] == "Sales were 10."
    prompts.clear()

    # Another document, another chat and a client without an id start with no memory.
    for filing_id, conversation in ((second, "a"), (first, "b"), (first, None)):
        ask(filing_id, conversation, "And last year?")
    assert not any("SECRET QUESTION" in p for p in prompts)

    prompts.clear()
    ask(first, "a", "And last year?")
    assert "SECRET QUESTION" in prompts[0]
    assert "Question: REWRITTEN QUESTION" in prompts[1]


def test_deleting_a_document_deletes_only_its_chats(prompts):
    first, second = add_document(), add_document()
    ask(first, "a", "One")
    ask(second, "a", "Two")
    main.delete_document(first)
    with SessionLocal() as db:
        assert [m.content for m in db.query(ChatHistory).filter_by(role="user")] == ["Two"]


def test_upload_and_list_an_invoice():
    pdf = (Path(__file__).parent.parent / "test_invoice.pdf").read_bytes()
    uploaded = upload_invoice(UploadFile(io.BytesIO(pdf), filename="invoice.pdf"))
    [invoice] = list_invoices()
    assert invoice["id"] == uploaded["invoice_id"]
    assert (invoice["vendor"], invoice["total"], invoice["status"]) == ("Titanium Dioxide Ltd", 12980.0, "READY")


def test_chunks_are_indexed_by_document():
    assert any(i["column_names"] == ["filing_id"] for i in inspect(engine).get_indexes("chunks"))
